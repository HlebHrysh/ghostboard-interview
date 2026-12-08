// Ghostboard Universal Coding Copilot — Popup Script v2.0.0

document.addEventListener('DOMContentLoaded', async () => {
  const apiUrlInput = document.getElementById('apiUrl');
  const outputLangSelect = document.getElementById('outputLang');
  const btnSolve = document.getElementById('btnSolve');
  const btnPushProblem = document.getElementById('btnPushProblem');
  const statusMsg = document.getElementById('statusMsg');
  const statusDot = document.getElementById('statusDot');
  const statusLabel = document.getElementById('statusLabel');
  const statusHost = document.getElementById('statusHost');

  const solutionPreview = document.getElementById('solutionPreview');
  const previewHook = document.getElementById('previewHook');
  const previewPillars = document.getElementById('previewPillars');
  const previewCode = document.getElementById('previewCode');
  const previewTrap = document.getElementById('previewTrap');

  // Load saved preferences
  const settingsToggle = document.getElementById('settingsToggle');
  const settingsDrawer = document.getElementById('settingsDrawer');
  const authTokenInput = document.getElementById('authToken');
  const btnSaveSettings = document.getElementById('btnSaveSettings');
  const btnClearToken = document.getElementById('btnClearToken');

  // Settings live in chrome.storage.local (session token is never synced); migrate legacy sync values.
  const legacy = await chrome.storage.sync.get(['apiUrl', 'outputLanguage', 'authToken']).catch(() => ({}));
  const stored = await chrome.storage.local.get({
    apiUrl: legacy.apiUrl || 'https://ghostboard.ai',
    outputLanguage: legacy.outputLanguage || 'bilingual',
    authToken: legacy.authToken || '',
  });

  if (authTokenInput) authTokenInput.value = stored.authToken;

  apiUrlInput.value = stored.apiUrl;
  outputLangSelect.value = stored.outputLanguage;

  function getOriginSafe(urlStr) {
    try {
      return new URL(urlStr).origin;
    } catch {
      return '';
    }
  }

  // Live Connectivity Ping
  async function checkConnectivity() {
    statusDot.className = 'status-dot checking';
    statusLabel.textContent = 'Checking connection...';

    const rawCandidates = [stored.apiUrl, 'https://ghostboard.ai', 'http://localhost:3001', 'http://localhost:3000'].filter(Boolean);
    const candidates = Array.from(new Set(rawCandidates.map((u) => u.replace(/\/$/, ''))));
    const configuredOrigin = getOriginSafe(stored.apiUrl || 'https://ghostboard.ai');

    let connected = false;
    let authRequired = false;
    let foundHost = '';

    for (const clean of candidates) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 1500);
        const tokenForCandidate =
          stored.authToken && configuredOrigin && getOriginSafe(clean) === configuredOrigin
            ? stored.authToken
            : '';
        const headers = tokenForCandidate ? { Authorization: `Bearer ${tokenForCandidate}` } : {};
        const res = await fetch(`${clean}/api/sessions/me`, {
          method: 'GET',
          headers,
          credentials: 'include',
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (res.ok) {
          connected = true;
          foundHost = clean.replace(/^https?:\/\//, '');
          break;
        }
        if (res.status === 401 || res.status === 403) {
          authRequired = true;
          foundHost = clean.replace(/^https?:\/\//, '');
          break;
        }
      } catch {}
    }

    if (connected) {
      statusDot.className = 'status-dot connected';
      statusLabel.textContent = 'Connected';
      statusHost.textContent = foundHost;
    } else if (authRequired) {
      statusDot.className = 'status-dot auth-required';
      statusLabel.textContent = 'Sign in / Set Token';
      statusHost.textContent = foundHost || 'ghostboard.ai';
    } else {
      statusDot.className = 'status-dot';
      statusLabel.textContent = 'Offline';
      statusHost.textContent = 'ghostboard.ai';
    }
  }

  checkConnectivity();

  // Auto-save on change
  if (settingsToggle && settingsDrawer) {
    settingsToggle.addEventListener('click', () => {
      const open = settingsDrawer.hidden;
      settingsDrawer.hidden = !open;
      settingsToggle.setAttribute('aria-expanded', String(open));
    });
  }

  async function saveSettings() {
    const url = apiUrlInput.value.trim().replace(/\/$/, '');
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      showStatus('Invalid backend URL', '#f43f5e');
      return;
    }
    if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
      showStatus('Backend must use https:// (or localhost for dev)', '#f43f5e');
      return;
    }
    // Local dev hosts are optional host permissions — ask the user explicitly.
    if (parsed.protocol === 'http:' && chrome.permissions?.request) {
      const granted = await chrome.permissions
        .request({ origins: [`${parsed.origin}/*`] })
        .catch(() => false);
      if (!granted) {
        showStatus('Permission to reach the local backend was denied', '#f43f5e');
        return;
      }
    }
    const nextToken = authTokenInput ? authTokenInput.value.trim() : '';
    await chrome.storage.local.set({
      apiUrl: url,
      authToken: nextToken,
    });
    stored.apiUrl = url;
    stored.authToken = nextToken;
    showStatus('✓ Settings saved', '#c8f135');
    checkConnectivity();
  }

  if (btnSaveSettings) btnSaveSettings.addEventListener('click', saveSettings);
  apiUrlInput.addEventListener('change', saveSettings);
  if (btnClearToken) {
    btnClearToken.addEventListener('click', async () => {
      if (authTokenInput) authTokenInput.value = '';
      stored.authToken = '';
      await chrome.storage.local.remove('authToken');
      showStatus('✓ Session token cleared', '#c8f135');
      checkConnectivity();
    });
  }

  outputLangSelect.addEventListener('change', () => {
    chrome.storage.local.set({ outputLanguage: outputLangSelect.value });
    showStatus('✓ Language saved', '#c8f135');
  });

  function showStatus(text, color = '#a1a1aa') {
    statusMsg.textContent = text;
    statusMsg.style.color = color;
    setTimeout(() => {
      if (statusMsg.textContent === text) statusMsg.textContent = '';
    }, 4500);
  }

  function displayParsedSolution(parsed, qa) {
    if (!solutionPreview) return;

    if (previewHook) {
      previewHook.textContent = parsed?.hook || qa?.startHook || 'Optimal solution ready.';
    }

    if (previewPillars) {
      previewPillars.innerHTML = '';
      const pillars = (parsed?.pillars && parsed.pillars.length > 0) ? parsed.pillars : (qa?.hints || []);
      pillars.forEach((p) => {
        const li = document.createElement('li');
        li.textContent = p.replace(/^-\s*/, '');
        previewPillars.appendChild(li);
      });
    }

    if (previewCode) {
      previewCode.textContent = qa?.codeSnippet || parsed?.deepDive || '// Solution generated';
    }

    if (previewTrap) {
      if (parsed?.followUpTrap) {
        previewTrap.textContent = `⚠️ Trap: ${parsed.followUpTrap.question} — ${parsed.followUpTrap.answer}`;
        previewTrap.style.display = 'block';
      } else if (qa?.deliveryTip) {
        previewTrap.textContent = `💡 Tip: ${qa.deliveryTip}`;
        previewTrap.style.display = 'block';
      } else {
        previewTrap.style.display = 'none';
      }
    }

    solutionPreview.style.display = 'block';
  }

  function sendTabMessage(tabId, message) {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ __runtimeError: chrome.runtime.lastError.message || 'Tab unreachable' });
        } else {
          resolve(response || null);
        }
      });
    });
  }

  async function sendMessageWithInject(tab, message) {
    const first = await sendTabMessage(tab.id, message);
    if (!first?.__runtimeError) return first;

    const tabUrl = tab.url || '';
    if (tabUrl && !/^https?:\/\//i.test(tabUrl)) {
      return { __runtimeError: 'Open an https:// or http:// coding page first' };
    }
    if (!chrome.scripting?.executeScript) {
      return first;
    }

    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      return await sendTabMessage(tab.id, message);
    } catch (err) {
      return { __runtimeError: err?.message || first.__runtimeError };
    }
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message || 'Runtime messaging failed' });
        } else {
          resolve(response || { success: false, error: 'Empty response from background worker' });
        }
      });
    });
  }

  // 1-Click Push directly to /api/companion/push-problem
  if (btnPushProblem) {
    btnPushProblem.addEventListener('click', async () => {
      btnPushProblem.disabled = true;
      if (btnSolve) btnSolve.disabled = true;
      showStatus('🚀 1-Click Pushing problem to Ghostboard HUD...', '#c8f135');

      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) {
          showStatus('No active browser tab found', '#f43f5e');
          return;
        }

        const res = await sendMessageWithInject(tab, { action: 'GET_PROBLEM_DATA' });
        if (res?.__runtimeError) {
          showStatus(res.__runtimeError, '#f43f5e');
          return;
        }

        if (!res?.ok || !res?.problem) {
          const fallbackRes = await sendMessageWithInject(tab, { action: 'EXTRACT_AND_SOLVE' });
          if (fallbackRes?.__runtimeError) {
            showStatus(fallbackRes.__runtimeError, '#f43f5e');
          } else if (!fallbackRes?.success) {
            showStatus(fallbackRes?.error || 'No problem or highlighted text found', '#f43f5e');
          } else {
            showStatus('✓ Extracted and sent to HUD!', '#c8f135');
            if (fallbackRes.data) {
              displayParsedSolution(fallbackRes.data?.parsed, fallbackRes.data?.qa || fallbackRes.data);
            }
          }
          return;
        }

        const problem = res.problem;
        const pushRes = await sendRuntimeMessage({
          type: 'PUSH_PROBLEM_DIRECT',
          payload: {
            title: problem.title,
            description: problem.fullPrompt || problem.question,
            language: problem.language,
            starterCode: problem.starterCode,
            url: problem.url,
            outputLanguage: outputLangSelect.value,
          },
        });

        if (!pushRes?.success) {
          showStatus(`Push failed: ${pushRes?.error || 'Connection failed'}`, '#f43f5e');
        } else {
          showStatus(`✓ Pushed to HUD! (${problem.title.slice(0, 24)})`, '#c8f135');
          displayParsedSolution(pushRes.data?.parsed, pushRes.data?.qa);
        }
      } catch (e) {
        showStatus(e?.message || 'Push failed', '#f43f5e');
      } finally {
        btnPushProblem.disabled = false;
        if (btnSolve) btnSolve.disabled = false;
      }
    });
  }

  // Trigger solve on current active tab
  if (btnSolve) {
    btnSolve.addEventListener('click', async () => {
      btnSolve.disabled = true;
      if (btnPushProblem) btnPushProblem.disabled = true;
      showStatus('Extracting problem from tab...', '#c8f135');

      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) {
          showStatus('No active browser tab found', '#f43f5e');
          return;
        }

        const result = await sendMessageWithInject(tab, { action: 'EXTRACT_AND_SOLVE' });
        if (result?.__runtimeError) {
          showStatus(result.__runtimeError, '#f43f5e');
        } else if (!result?.success) {
          showStatus(result?.error || 'Failed to capture or deliver problem', '#f43f5e');
        } else {
          const suffix = result.serverUsed ? ` (${result.serverUsed})` : '';
          showStatus(`✓ Captured & sent to Ghostboard${suffix}!`, '#c8f135');
          if (result.data) {
            displayParsedSolution(result.data?.parsed, result.data?.qa || result.data);
          }
        }
      } catch (e) {
        showStatus(e?.message || 'Capture failed', '#f43f5e');
      } finally {
        btnSolve.disabled = false;
        if (btnPushProblem) btnPushProblem.disabled = false;
      }
    });
  }
});
