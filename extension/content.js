// Ghostboard Universal Coding Copilot — Content Script v2.0.0
// Extracts coding problems from LeetCode, HackerRank, Codeforces, CodeSignal,
// or any highlighted text on the web via Alt+Shift+G (scoped to supported platforms) or the toolbar/command and sends to Ghostboard HUD.

(function () {
  const MAX_COPILOT_QUESTION_LENGTH = 3000;
  let isProcessing = false;

  function clampCopilotQuestion(text, maxLen = MAX_COPILOT_QUESTION_LENGTH) {
    const clean = String(text ?? '').trim();
    if (!clean || clean.length <= maxLen) return clean;
    const suffix = '\n...[truncated]';
    if (maxLen <= suffix.length) return clean.slice(0, maxLen);
    return `${clean.slice(0, maxLen - suffix.length).trimEnd()}${suffix}`.slice(0, maxLen);
  }

  function showToast(text, isError = false, durationMs = 4500) {
    if (typeof document === 'undefined') return;
    let toast = document.getElementById('ghostboard-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'ghostboard-toast';
      toast.style.cssText = `
        position: fixed; bottom: 24px; right: 24px; z-index: 9999999;
        background: #09090b; color: #f4f4f5; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12px; font-weight: 600; padding: 12px 18px; border-radius: 14px;
        border: 1px solid rgba(200, 241, 53, 0.4);
        box-shadow: 0 20px 40px rgba(0, 0, 0, 0.85), 0 0 25px rgba(200, 241, 53, 0.2);
        display: flex; align-items: center; gap: 10px; transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
        max-width: 440px; pointer-events: none;
      `;
      document.body.appendChild(toast);
    }
    toast.style.borderColor = isError ? 'rgba(244, 63, 94, 0.7)' : 'rgba(200, 241, 53, 0.6)';
    toast.style.boxShadow = isError
      ? '0 20px 40px rgba(0, 0, 0, 0.85), 0 0 25px rgba(244, 63, 94, 0.25)'
      : '0 20px 40px rgba(0, 0, 0, 0.85), 0 0 25px rgba(200, 241, 53, 0.25)';

    // Clear previous toast children and render safely via textContent (prevents DOM XSS)
    while (toast.firstChild) {
      toast.removeChild(toast.firstChild);
    }
    const iconSpan = document.createElement('span');
    iconSpan.style.color = isError ? '#f43f5e' : '#c8f135';
    iconSpan.style.fontSize = '14px';
    if (isError) iconSpan.style.fontWeight = 'bold';
    iconSpan.textContent = isError ? '✕' : '⚡';

    const msgSpan = document.createElement('span');
    msgSpan.style.lineHeight = '1.4';
    msgSpan.textContent = String(text ?? '');

    toast.appendChild(iconSpan);
    toast.appendChild(msgSpan);

    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0) scale(1)';

    if (toast._timer) clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      if (toast) {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(12px) scale(0.97)';
      }
    }, durationMs);
  }

  // ───────────────────────── Starter Code Extractors ─────────────────────────
  function extractEditorCode() {
    // 1. Monaco Editor lines
    const monacoLines = document.querySelectorAll('.monaco-editor .view-lines .view-line');
    if (monacoLines && monacoLines.length > 0) {
      const text = Array.from(monacoLines)
        .map((l) => l.innerText)
        .join('\n')
        .trim();
      if (text) return text;
    }

    // 2. CodeMirror
    const cm = document.querySelector('.CodeMirror');
    if (cm && cm.CodeMirror) {
      try {
        const val = cm.CodeMirror.getValue();
        if (val?.trim()) return val.trim();
      } catch {}
    }
    const cmLines = document.querySelectorAll('.CodeMirror-code .CodeMirror-line');
    if (cmLines && cmLines.length > 0) {
      const text = Array.from(cmLines)
        .map((l) => l.innerText)
        .join('\n')
        .trim();
      if (text) return text;
    }

    // 3. Fallback textarea
    const textarea = document.querySelector('textarea.custominput, textarea.code-editor, textarea[class*="editor"]');
    if (textarea && textarea.value?.trim()) {
      return textarea.value.trim();
    }

    return '';
  }

  // ───────────────────────── Platform 1: LeetCode ─────────────────────────
  function extractLeetCodeProblem() {
    const titleEl =
      document.querySelector('div[class*="text-title-large"]') ||
      document.querySelector('[data-cy="question-title"]') ||
      document.querySelector('a[href*="/problems/"][class*="title"]') ||
      document.querySelector('div[class*="title__"]');
    const title = titleEl?.innerText?.trim() || document.title.replace(/- LeetCode.*$/i, '').trim();

    const diffEl =
      document.querySelector('div[class*="text-difficulty-"]') ||
      document.querySelector('div[class*="text-olive"], div[class*="text-yellow"], div[class*="text-pink"]') ||
      document.querySelector('span[class*="difficulty-"]');
    const difficulty = diffEl?.innerText?.trim() || 'Medium';

    const contentEl =
      document.querySelector('[data-track-load="description_content"]') ||
      document.querySelector('.elfjS') ||
      document.querySelector('div[class*="_1l1M"]') ||
      document.querySelector('.question-content__JfgR') ||
      document.querySelector('div[class*="question-content"]');
    const description = contentEl?.innerText?.trim();
    if (!description && !title) return null;

    const langBtn =
      document.querySelector('button[id*="headlessui-listbox-button"]') ||
      document.querySelector('div[class*="lang-select"]');
    const language = langBtn?.innerText?.trim() || 'Python3 / TypeScript';
    const starterCode = extractEditorCode();

    const promptParts = [
      `Platform: LeetCode`,
      `Problem: ${title} [${difficulty}]`,
      `Language Target: ${language}`,
      `URL: ${window.location.href}`,
    ];
    if (starterCode) {
      promptParts.push(`\nStarter Template Code:\n\`\`\`\n${starterCode}\n\`\`\``);
    }
    promptParts.push(`\nProblem Description & Constraints:\n${description || title}`);

    return {
      platform: 'LeetCode',
      title,
      difficulty,
      language,
      url: window.location.href,
      starterCode,
      tag: `#LeetCode [${difficulty}]`,
      fullPrompt: promptParts.join('\n'),
    };
  }

  // ───────────────────────── Platform 2: HackerRank ─────────────────────────
  function extractHackerRankProblem() {
    const titleEl =
      document.querySelector('.challenge-page-label') ||
      document.querySelector('h1.ui-icon-label') ||
      document.querySelector('h1[class*="challenge-title"]') ||
      document.querySelector('h2.hr_tour-challenge-name') ||
      document.querySelector('.challenge-interface h1');
    const title = titleEl?.innerText?.trim() || document.title.replace(/- HackerRank.*$/i, '').trim();

    const diffEl =
      document.querySelector('.difficulty-badge') ||
      document.querySelector('[class*="difficulty-tag"]') ||
      document.querySelector('.challenge-sidebar [class*="difficulty"]');
    const difficulty = diffEl?.innerText?.trim() || 'Medium';

    const bodyEl =
      document.querySelector('.challenge-body-html') ||
      document.querySelector('.challenge_problem_statement') ||
      document.querySelector('.problem-statement') ||
      document.querySelector('.hackerrank-content') ||
      document.querySelector('.challenge_content');
    const description = bodyEl?.innerText?.trim();
    if (!description && !title) return null;

    const langSelect =
      document.querySelector('.hr-monaco-compile-lang') ||
      document.querySelector('.select-language') ||
      document.querySelector('[class*="select-language"]');
    const language = langSelect?.innerText?.trim() || 'Python / C++ / Java';
    const starterCode = extractEditorCode();

    const promptParts = [
      `Platform: HackerRank`,
      `Problem: ${title} [${difficulty}]`,
      `Language Target: ${language}`,
      `URL: ${window.location.href}`,
    ];
    if (starterCode) {
      promptParts.push(`\nStarter Template Code:\n\`\`\`\n${starterCode}\n\`\`\``);
    }
    promptParts.push(`\nProblem Statement & Constraints:\n${description || title}`);

    return {
      platform: 'HackerRank',
      title,
      difficulty,
      language,
      url: window.location.href,
      starterCode,
      tag: `#HackerRank [${difficulty}]`,
      fullPrompt: promptParts.join('\n'),
    };
  }

  // ───────────────────────── Platform 3: Codeforces ─────────────────────────
  function extractCodeforcesProblem() {
    const headerEl = document.querySelector('.problem-statement .header');
    const titleEl = headerEl?.querySelector('.title') || document.querySelector('.title');
    const title = titleEl?.innerText?.trim() || document.title.replace(/Codeforces/i, '').trim();

    const timeLimit = headerEl?.querySelector('.time-limit')?.innerText?.trim() || '';
    const memoryLimit = headerEl?.querySelector('.memory-limit')?.innerText?.trim() || '';

    const statementEl = document.querySelector('.problem-statement');
    if (!statementEl && !titleEl) return null;

    // Clone and remove sample tests or header for cleaner description
    const fullText = statementEl ? statementEl.innerText.trim() : document.body.innerText.slice(0, 4000);
    const starterCode = extractEditorCode();

    const promptParts = [
      `Platform: Codeforces`,
      `Problem: ${title}`,
      timeLimit ? `Time Limit: ${timeLimit}` : '',
      memoryLimit ? `Memory Limit: ${memoryLimit}` : '',
      `URL: ${window.location.href}`,
    ].filter(Boolean);

    if (starterCode) {
      promptParts.push(`\nStarter Template Code:\n\`\`\`\n${starterCode}\n\`\`\``);
    }
    promptParts.push(`\nProblem Statement, Input/Output & Constraints:\n${fullText}`);

    return {
      platform: 'Codeforces',
      title,
      difficulty: 'Competitive',
      language: 'C++ / Python / Go',
      url: window.location.href,
      starterCode,
      tag: `#Codeforces [${title.split('.')[0] || 'Problem'}]`,
      fullPrompt: promptParts.join('\n'),
    };
  }

  // ───────────────────────── Platform 4: CodeSignal ─────────────────────────
  function extractCodeSignalProblem() {
    const titleEl =
      document.querySelector('[data-name="task-title"]') ||
      document.querySelector('h2[class*="title"]') ||
      document.querySelector('.task-title') ||
      document.querySelector('.task-header h2');
    const title = titleEl?.innerText?.trim() || document.title.replace(/CodeSignal/i, '').trim();

    const descEl =
      document.querySelector('[data-name="task-description"]') ||
      document.querySelector('.task-description') ||
      document.querySelector('.markdown') ||
      document.querySelector('.task-details');
    const description = descEl?.innerText?.trim();
    if (!description && !title) return null;

    const starterCode = extractEditorCode();
    const promptParts = [
      `Platform: CodeSignal`,
      `Problem: ${title}`,
      `URL: ${window.location.href}`,
    ];
    if (starterCode) {
      promptParts.push(`\nStarter Template Code:\n\`\`\`\n${starterCode}\n\`\`\``);
    }
    promptParts.push(`\nTask Description & Constraints:\n${description || title}`);

    return {
      platform: 'CodeSignal',
      title,
      difficulty: 'Assessment',
      language: 'JavaScript / Python',
      url: window.location.href,
      starterCode,
      tag: `#CodeSignal`,
      fullPrompt: promptParts.join('\n'),
    };
  }

  // ───────────────────────── Platform 5: Codility ─────────────────────────
  function extractCodilityProblem() {
    const titleEl =
      document.querySelector('[data-testid="task-title"]') ||
      document.querySelector('.task-title') ||
      document.querySelector('h1[class*="task"]') ||
      document.querySelector('h2.title') ||
      document.querySelector('.task-name') ||
      document.querySelector('.task-header h1');
    const title = titleEl?.innerText?.trim() || document.title.replace(/Codility.*$/i, '').trim();

    const descEl =
      document.querySelector('[data-testid="task-description"]') ||
      document.querySelector('.task-description') ||
      document.querySelector('#task-description') ||
      document.querySelector('.task-body') ||
      document.querySelector('.task-details') ||
      document.querySelector('.description');
    const description = descEl?.innerText?.trim();
    if (!description && !title) return null;

    const starterCode = extractEditorCode();
    const promptParts = [
      `Platform: Codility`,
      `Problem: ${title}`,
      `URL: ${window.location.href}`,
    ];
    if (starterCode) {
      promptParts.push(`\nStarter Template Code:\n\`\`\`\n${starterCode}\n\`\`\``);
    }
    promptParts.push(`\nTask Description & Constraints:\n${description || title}`);

    return {
      platform: 'Codility',
      title,
      difficulty: 'Assessment',
      language: 'JavaScript / Python / C++',
      url: window.location.href,
      starterCode,
      tag: `#Codility`,
      fullPrompt: promptParts.join('\n'),
    };
  }

  // ───────────────────────── Global Highlight / Selection ─────────────────────────
  function extractSelectedText() {
    const selection = window.getSelection ? (window.getSelection()?.toString() || '').trim() : '';
    if (!selection || selection.length < 5) return null;

    const firstLine = selection.split('\n')[0].replace(/[#*`]/g, '').trim().slice(0, 60);
    const title = firstLine || `Web Code Snippet (${window.location.hostname})`;

    return {
      platform: 'WebSelection',
      title,
      difficulty: 'Snippet',
      language: 'Auto',
      url: window.location.href,
      starterCode: '',
      tag: `#WebSnippet [${window.location.hostname}]`,
      fullPrompt: `Source: ${window.location.href} (${document.title})\nSelected Question / Code:\n\n${selection}`,
    };
  }

  // ───────────────────────── Universal Router ─────────────────────────
  function detectAndExtract() {
    // Priority 1: User explicitly highlighted text on ANY page
    const selected = extractSelectedText();
    if (selected) return selected;

    const host = window.location.hostname.toLowerCase();

    // Priority 2: LeetCode
    if (host.includes('leetcode.com') || host.includes('leetcode.cn')) {
      const leet = extractLeetCodeProblem();
      if (leet) return leet;
    }

    // Priority 3: HackerRank
    if (host.includes('hackerrank.com')) {
      const hr = extractHackerRankProblem();
      if (hr) return hr;
    }

    // Priority 4: Codeforces
    if (host.includes('codeforces.com')) {
      const cf = extractCodeforcesProblem();
      if (cf) return cf;
    }

    // Priority 5: CodeSignal
    if (host.includes('codesignal.com')) {
      const cs = extractCodeSignalProblem();
      if (cs) return cs;
    }

    // Priority 6: Codility
    if (host.includes('codility.com')) {
      const cdl = extractCodilityProblem();
      if (cdl) return cdl;
    }

    // Fallback: Check if there's any code block or article on the page
    return null;
  }

  async function triggerExtractAndSolve() {
    if (isProcessing) {
      return { success: false, error: 'Extraction is already in progress' };
    }

    const problem = detectAndExtract();
    if (!problem) {
      const errMsg =
        'No problem detected. Select text with your cursor or open LeetCode / HackerRank / Codeforces / CodeSignal / Codility.';
      showToast(errMsg, true);
      return { success: false, error: errMsg };
    }

    isProcessing = true;
    showToast(`⚡ Extracting "${problem.title.slice(0, 42)}..." & delivering to Ghostboard HUD...`, false, 6000);

    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        return await new Promise((resolve) => {
          chrome.runtime.sendMessage(
            {
              type: 'SOLVE_PROBLEM',
              payload: {
                platform: problem.platform,
                title: problem.title,
                question: clampCopilotQuestion(problem.fullPrompt || problem.title),
                sessionMode: 'interview',
                difficulty: problem.difficulty,
                language: problem.language,
                tag: problem.tag,
                url: problem.url,
              },
            },
            (response) => {
              isProcessing = false;
              if (chrome.runtime.lastError || !response?.success) {
                const err = response?.error || chrome.runtime.lastError?.message || 'Connection failed';
                showToast(`Ghostboard Delivery Error: ${err}`, true, 6000);
                resolve({ success: false, error: err, title: problem.title });
              } else {
                const serverInfo = response.serverUsed ? `via ${response.serverUsed}` : 'synced';
                showToast(`✓ Solution generated & ${serverInfo}! (${problem.title.slice(0, 30)})`, false, 5000);
                resolve({
                  success: true,
                  serverUsed: response.serverUsed,
                  title: problem.title,
                  data: response.data,
                });
              }
            }
          );
        });
      }
      isProcessing = false;
      const errMsg = 'Chrome runtime extension API not available in this tab context';
      showToast(errMsg, true);
      return { success: false, error: errMsg };
    } catch (err) {
      isProcessing = false;
      const errMsg = err?.message || String(err);
      showToast(`Error: ${errMsg}`, true);
      return { success: false, error: errMsg };
    }
  }

  // ───────────────────────── Hotkey Listeners ─────────────────────────
  // Scoped: the in-page hotkey (Alt+Shift+G) only fires on supported coding platforms.
  // On every other site we never touch keyboard events (no preventDefault, no listener
  // side effects) — users invoke the extension via the toolbar popup or the browser-level
  // `send_to_ghostboard` command, which injects this script on demand through activeTab.
  const SUPPORTED_HOST_RE =
    /(^|\.)(leetcode\.com|leetcode\.cn|hackerrank\.com|codeforces\.com|codesignal\.com|codility\.com)$/i;

  function isSupportedProblemPage() {
    if (typeof window === 'undefined' || !window.location) return false;
    return SUPPORTED_HOST_RE.test(window.location.hostname || '');
  }

  if (typeof window !== 'undefined' && !window.__ghostboardContentLoaded) {
    window.__ghostboardContentLoaded = true;
    window.addEventListener('keydown', (e) => {
      if (!isSupportedProblemPage()) return;
      const isAltShiftG =
        e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey &&
        (e.code === 'KeyG' || e.key === 'g' || e.key === 'G');
      if (isAltShiftG) {
        e.preventDefault();
        triggerExtractAndSolve();
      }
    });

    // Background commands & popup messaging listener
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'EXTRACT_AND_SOLVE' || message.action === 'EXTRACT_SELECTION') {
          triggerExtractAndSolve()
            .then((result) => sendResponse(result))
            .catch((err) =>
              sendResponse({
                success: false,
                error: err?.message || 'Failed to extract and solve problem',
              })
            );
          return true;
        }
        if (message.action === 'GET_PROBLEM_DATA' || message.action === 'EXTRACT_ONLY') {
          let problem = detectAndExtract();
          if (!problem) {
            const rawSelection = window.getSelection ? window.getSelection()?.toString()?.trim() || '' : '';
            if (rawSelection) {
              const host = window.location?.hostname || 'web';
              problem = {
                platform: 'WebSelection',
                title: rawSelection.split('\n')[0].replace(/[#*`]/g, '').trim().slice(0, 60) || `Web Selection (${host})`,
                difficulty: 'Snippet',
                language: 'Auto',
                url: window.location?.href || '',
                starterCode: '',
                tag: `#WebSnippet [${host}]`,
                question: rawSelection,
                fullPrompt: `Source: ${window.location?.href || ''} (${document.title || ''})\nSelected Question / Code:\n\n${rawSelection}`,
              };
            }
          }
          sendResponse({ ok: !!problem, problem });
          return false;
        }
        return false;
      });
    }

    console.log('⚡ Ghostboard Universal Coding Copilot v2.0.0 active. Press Alt+Shift+G.');
  }

  // Export for unit tests in Node / Vitest
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      MAX_COPILOT_QUESTION_LENGTH,
      clampCopilotQuestion,
      detectAndExtract,
      extractLeetCodeProblem,
      extractHackerRankProblem,
      extractCodeforcesProblem,
      extractCodeSignalProblem,
      extractCodilityProblem,
      extractSelectedText,
      extractEditorCode,
      showToast,
      isSupportedProblemPage,
    };
  }
})();

