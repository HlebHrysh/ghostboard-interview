// Ghostboard Universal Coding Copilot — Background Service Worker v2.0.0 (Manifest V3)
// Smart resilient routing with local dev auto-discovery, cloud fallback & retries

if (typeof chrome !== 'undefined' && chrome.commands) {
  chrome.commands.onCommand.addListener(async (command) => {
    if (command === 'send_to_ghostboard') {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_AND_SOLVE' });
      } catch {
        // Not a supported platform page (no content script): inject on demand via activeTab.
        // Explicit user command invocation only — nothing runs on unrelated sites otherwise.
        try {
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
          await chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_AND_SOLVE' });
        } catch (err) {
          console.warn('[Ghostboard] Could not run on this page:', err?.message || err);
        }
      }
    }
  });
}

async function fetchWithRetry(url, options, maxRetries = 1, timeoutMs = 4500) {
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok || res.status < 500) {
        return res;
      }
      lastErr = new Error(`Server returned HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

const DEFAULT_PROD_API_URL = 'https://ghostboard.ai';
const DEFAULT_LOCAL_API_URL = 'http://localhost:3001'; // matches root `npm run dev` (next dev -p 3001)
const LEGACY_LOCAL_API_URL = 'http://localhost:3000';

// Settings live in chrome.storage.local (never synced across devices — holds a session token).
// Falls back to legacy chrome.storage.sync values for users upgrading.
async function loadSettings() {
  const keys = ['apiUrl', 'outputLanguage', 'authToken'];
  const local = (chrome.storage?.local?.get ? await chrome.storage.local.get(keys) : null) || {};
  let legacy = {};
  if (keys.some((k) => local[k] === undefined) && chrome.storage.sync) {
    try { legacy = await chrome.storage.sync.get(keys); } catch { legacy = {}; }
  }
  return {
    apiUrl: local.apiUrl ?? legacy.apiUrl ?? DEFAULT_PROD_API_URL,
    outputLanguage: local.outputLanguage ?? legacy.outputLanguage ?? 'bilingual',
    authToken: local.authToken ?? legacy.authToken ?? '',
  };
}

function resolveOutputLanguage(value, fallback = 'bilingual') {
  const raw = typeof value === 'string' ? value.trim() : '';
  return VALID_OUTPUT_LANGUAGES.has(raw) ? raw : fallback;
}
const MAX_COPILOT_QUESTION_LENGTH = 3000;
const VALID_SESSION_MODES = new Set(['interview', 'meeting']);
const VALID_OUTPUT_LANGUAGES = new Set([
  'uk',
  'en',
  'ru',
  'pl',
  'de',
  'fr',
  'es',
  'pt',
  'it',
  'cs',
  'nl',
  'bilingual',
  'bilingual_uk',
  'bilingual_ru',
  'auto',
]);

function normalizeCopilotQuestion(payload, maxLen = MAX_COPILOT_QUESTION_LENGTH) {
  const raw =
    payload?.question ||
    payload?.fullPrompt ||
    payload?.description ||
    payload?.title ||
    '';
  const clean = String(raw).trim();
  if (!clean || clean.length <= maxLen) return clean;
  const suffix = '\n...[truncated]';
  if (maxLen <= suffix.length) return clean.slice(0, maxLen);
  return `${clean.slice(0, maxLen - suffix.length).trimEnd()}${suffix}`.slice(0, maxLen);
}

function buildCopilotRequestPayload(payload, outputLanguage = 'uk') {
  const question = normalizeCopilotQuestion(payload, MAX_COPILOT_QUESTION_LENGTH);
  const rawLang = typeof outputLanguage === 'string' ? outputLanguage.trim() : '';
  const safeLang = VALID_OUTPUT_LANGUAGES.has(rawLang) ? rawLang : 'uk';
  const rawMode =
    typeof payload?.sessionMode === 'string'
      ? payload.sessionMode.trim().toLowerCase()
      : '';
  const safeSessionMode = VALID_SESSION_MODES.has(rawMode) ? rawMode : 'interview';

  return {
    question,
    locale: safeLang,
    outputLanguage: safeLang,
    sessionMode: safeSessionMode,
    isConcise: false,
  };
}

function getOriginSafe(urlStr) {
  try {
    return new URL(urlStr).origin;
  } catch {
    return '';
  }
}

function buildHeadersForCandidate(candidateBase, configuredOrigin, authToken) {
  const baseOrigin = getOriginSafe(candidateBase);
  const allowToken = Boolean(authToken) && (!configuredOrigin || baseOrigin === configuredOrigin);
  return {
    'Content-Type': 'application/json',
    'x-ghostboard-client': 'chrome-extension-v2',
    ...(allowToken ? { Authorization: `Bearer ${authToken}` } : {}),
  };
}

async function deliverProblem(payload) {
  const { apiUrl, outputLanguage, authToken } = await loadSettings();

  const requestPayload = buildCopilotRequestPayload(payload, outputLanguage);
  if (!requestPayload.question) {
    throw new Error('No question content extracted to send to Ghostboard');
  }

  const configuredUrl = (apiUrl || DEFAULT_PROD_API_URL).trim();
  const configuredOrigin = getOriginSafe(configuredUrl);

  // Candidate servers in priority order:
  // 1. User-custom / configured URL (if defined)
  // 2. Ghostboard Production Cloud (https://ghostboard.ai)
  // 3. Local 3001 (default dev port)
  // 4. Local 3000 (legacy dev port)
  const candidates = [];
  if (configuredUrl) candidates.push(configuredUrl);
  if (!candidates.includes(DEFAULT_PROD_API_URL)) candidates.push(DEFAULT_PROD_API_URL);
  if (!candidates.includes(DEFAULT_LOCAL_API_URL)) candidates.push(DEFAULT_LOCAL_API_URL);
  if (!candidates.includes(LEGACY_LOCAL_API_URL)) candidates.push(LEGACY_LOCAL_API_URL);

  let responseData = null;
  let successfulServer = null;
  let lastError = null;

  for (const base of candidates) {
    const cleanBase = base.replace(/\/$/, '');
    const copilotUrl = `${cleanBase}/api/ai/interview-copilot`;
    const candidateHeaders = buildHeadersForCandidate(cleanBase, configuredOrigin, authToken);
    try {
      const res = await fetchWithRetry(
        copilotUrl,
        {
          method: 'POST',
          headers: candidateHeaders,
          credentials: 'include',
          body: JSON.stringify(requestPayload),
        },
        1,
        5000
      );

      if (res.ok) {
        responseData = await res.json();
        successfulServer = cleanBase.replace(/^https?:\/\//, '');

        // Broadcast to Ghostboard Real-Time HUD (/interview or sync store)
        const syncUrl = `${cleanBase}/api/ai/interview-sync`;
        const qaId = `problem_${Date.now()}`;
        const tag = payload?.tag || `#${payload?.platform || 'Coding'}`;
        const displayTitle = payload?.title || requestPayload.question.slice(0, 120);

        await fetch(syncUrl, {
          method: 'POST',
          headers: candidateHeaders,
          credentials: 'include',
          body: JSON.stringify({
            action: 'ADD_OR_UPDATE_QA',
            activeId: qaId,
            qa: {
              id: qaId,
              question: displayTitle,
              quickAnswer: responseData.quickAnswer || responseData.answer || 'Analyzing problem...',
              startHook: responseData.startHook || `Let's solve ${displayTitle} with optimal complexity.`,
              hints: responseData.hints || [],
              codeSnippet: responseData.codeSnippet || responseData.code || '',
              deliveryTip: responseData.deliveryTip || 'Clarify constraints and edge cases before coding.',
              tag: tag,
              timestamp: Date.now(),
            },
          }),
        }).catch(() => {
          // Best effort sync
        });

        // Remember working server for next time
        chrome.storage.local.set({ lastSuccessfulServer: successfulServer });
        break;
      } else {
        const errJson = await res.json().catch(() => ({}));
        lastError = new Error(errJson.error || `Server ${cleanBase} returned HTTP ${res.status}`);
        // Never forward Authorization headers or problem payloads to fallback hosts on 400/401/403
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          break;
        }
      }
    } catch (err) {
      lastError = err;
      // Continue to next candidate server
    }
  }

  if (responseData) {
    return { success: true, serverUsed: successfulServer, data: responseData };
  }

  throw lastError || new Error('Could not connect to any Ghostboard server (ghostboard.ai, localhost:3001, localhost:3000)');
}

async function pushProblemDirect(payload) {
  const { apiUrl, outputLanguage: storedLanguage, authToken } = await loadSettings();
  // Preserve bilingual / auto (and every other valid mode) — never silently collapse to 'en'.
  const outputLanguage = resolveOutputLanguage(payload?.outputLanguage || storedLanguage);

  const configuredUrl = (apiUrl || DEFAULT_PROD_API_URL).trim();
  const configuredOrigin = getOriginSafe(configuredUrl);
  const candidates = [];
  if (configuredUrl) candidates.push(configuredUrl);
  if (!candidates.includes(DEFAULT_PROD_API_URL)) candidates.push(DEFAULT_PROD_API_URL);
  if (!candidates.includes(DEFAULT_LOCAL_API_URL)) candidates.push(DEFAULT_LOCAL_API_URL);
  if (!candidates.includes(LEGACY_LOCAL_API_URL)) candidates.push(LEGACY_LOCAL_API_URL);

  let responseData = null;
  let successfulServer = null;
  let lastError = null;

  for (const base of candidates) {
    const cleanBase = base.replace(/\/$/, '');
    const pushUrl = `${cleanBase}/api/companion/push-problem`;
    const candidateHeaders = buildHeadersForCandidate(cleanBase, configuredOrigin, authToken);
    try {
      const res = await fetchWithRetry(
        pushUrl,
        {
          method: 'POST',
          headers: candidateHeaders,
          credentials: 'include',
          body: JSON.stringify({
            title: payload.title,
            description: payload.question || payload.description || payload.fullPrompt,
            language: payload.language || 'TypeScript',
            starterCode: payload.starterCode || '',
            url: payload.url || '',
            outputLanguage: outputLanguage,
          }),
        },
        1,
        8000
      );

      if (res.ok) {
        responseData = await res.json();
        successfulServer = cleanBase.replace(/^https?:\/\//, '');
        chrome.storage.local.set({ lastSuccessfulServer: successfulServer });
        break;
      } else {
        const errJson = await res.json().catch(() => ({}));
        lastError = new Error(errJson.error || `Server ${cleanBase} returned HTTP ${res.status}`);
        // Never forward Authorization headers or problem payloads to fallback hosts on 400/401/403
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          break;
        }
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (responseData) {
    return { success: true, serverUsed: successfulServer, data: responseData };
  }

  throw lastError || new Error('Could not push problem to any Ghostboard server');
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'PUSH_PROBLEM_DIRECT') {
      (async () => {
        try {
          const res = await pushProblemDirect(message.payload);
          sendResponse(res);
        } catch (err) {
          console.error('[Ghostboard Push Problem Direct Error]', err);
          sendResponse({ success: false, error: err?.message || 'Push failed' });
        }
      })();
      return true;
    }

    if (message.type === 'SOLVE_PROBLEM' || message.type === 'SOLVE_LEETCODE') {
      (async () => {
        try {
          const res = await deliverProblem(message.payload);
          sendResponse(res);
        } catch (err) {
          console.error('[Ghostboard Extension Delivery Error]', err);
          sendResponse({ success: false, error: err?.message || 'Delivery failed' });
        }
      })();
      return true; // Keep sendResponse open for async response
    }

    if (message.type === 'CHECK_CONNECTION') {
      (async () => {
        const { apiUrl, authToken } = await loadSettings();
        const clean = (apiUrl || DEFAULT_PROD_API_URL).trim().replace(/\/$/, '');
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4000);
          const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};
          const res = await fetch(`${clean}/api/sessions/me`, {
            method: 'GET',
            headers,
            credentials: 'include',
            signal: controller.signal,
          });
          clearTimeout(timer);
          sendResponse({
            connected: res.ok,
            authenticated: res.ok,
            authRequired: res.status === 401 || res.status === 403,
            status: res.status,
            url: clean,
          });
        } catch {
          sendResponse({ connected: false, authenticated: false, url: clean });
        }
      })();
      return true;
    }
  });
}

// Export for unit tests
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MAX_COPILOT_QUESTION_LENGTH,
    normalizeCopilotQuestion,
    buildCopilotRequestPayload,
    fetchWithRetry,
    loadSettings,
    resolveOutputLanguage,
    deliverProblem,
    pushProblemDirect,
  };
}

