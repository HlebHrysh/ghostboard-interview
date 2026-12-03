import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_CHROME_BIN = '/usr/bin/google-chrome-stable';
const ACTIVE_BROWSERS = new Set();
let signalHooksRegistered = false;

function registerCleanupHooks() {
  if (signalHooksRegistered) return;
  signalHooksRegistered = true;

  const cleanupSync = () => {
    for (const entry of ACTIVE_BROWSERS) {
      try {
        if (
          entry.proc &&
          entry.proc.exitCode === null &&
          entry.proc.signalCode === null &&
          !entry.proc.killed
        ) {
          try {
            process.kill(-entry.proc.pid, 'SIGKILL');
          } catch {
            try {
              entry.proc.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // ignore
      }
      if (entry.userDataDir) {
        try {
          fs.rmSync(entry.userDataDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
    }
    ACTIVE_BROWSERS.clear();
  };

  process.on('exit', cleanupSync);
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      cleanupSync();
      process.exit(sig === 'SIGINT' ? 130 : 143);
    });
  }
}

const SPECIAL_KEY_MAP = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  Esc: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  ' ': { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
  Home: { key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 },
  End: { key: 'End', code: 'End', windowsVirtualKeyCode: 35 },
  '/': { key: '/', code: 'Slash', windowsVirtualKeyCode: 191, text: '/' },
  '+': { key: '+', code: 'Equal', windowsVirtualKeyCode: 187, text: '+' },
  '-': { key: '-', code: 'Minus', windowsVirtualKeyCode: 189, text: '-' },
  F9: { key: 'F9', code: 'F9', windowsVirtualKeyCode: 120 },
  F12: { key: 'F12', code: 'F12', windowsVirtualKeyCode: 123 },
};

function resolveKeyDef(key) {
  if (SPECIAL_KEY_MAP[key]) {
    return SPECIAL_KEY_MAP[key];
  }
  if (typeof key === 'string' && key.length === 1) {
    const upper = key.toUpperCase();
    const codeNum = upper.charCodeAt(0);
    let code = `Key${upper}`;
    if (key >= '0' && key <= '9') {
      code = `Digit${key}`;
    }
    return {
      key,
      code,
      windowsVirtualKeyCode: codeNum,
      text: key,
    };
  }
  return { key: String(key), code: String(key), windowsVirtualKeyCode: 0 };
}

function modifierBitmask(modifiers = {}) {
  let mask = 0;
  if (modifiers.alt) mask |= 1;
  if (modifiers.ctrl) mask |= 2;
  if (modifiers.meta) mask |= 4;
  if (modifiers.shift) mask |= 8;
  return mask;
}

function buildCookieParam(cookie, defaultBaseUrl = 'http://localhost:3001') {
  const c = { ...cookie };
  if (!c.url && !c.domain) {
    c.url = defaultBaseUrl;
  }
  if (!c.path) {
    c.path = '/';
  }
  return c;
}

async function spawnChromeOnce({ chromeBin, headless, noSandbox, fakeMedia, userDataDir, timeoutMs }) {
  const args = [];
  if (headless) args.push('--headless=new');
  args.push(
    '--remote-debugging-port=0',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-renderer-backgrounding',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--disable-sync',
    '--mute-audio',
    '--window-size=1440,900',
    `--user-data-dir=${userDataDir}`,
  );
  if (noSandbox) {
    args.push('--no-sandbox', '--disable-setuid-sandbox');
  }
  if (fakeMedia) {
    args.push('--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream');
  }
  args.push('about:blank');

  const proc = spawn(chromeBin, args, {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const wsUrl = await new Promise((resolve, reject) => {
    let settled = false;
    let stderrBuf = '';
    const activePortPath = path.join(userDataDir, 'DevToolsActivePort');

    const cleanupTimers = () => {
      clearTimeout(timer);
      clearInterval(portPoll);
    };

    const onStderr = (chunk) => {
      const str = chunk.toString('utf8');
      stderrBuf += str;
      if (stderrBuf.length > 16384) {
        stderrBuf = stderrBuf.slice(-8192);
      }
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        finishOk(match[1].trim());
      }
    };

    const onError = (err) => {
      finishErr(new Error(`Failed to spawn Chrome (${chromeBin}): ${err.message}`));
    };

    const onExit = (code, signal) => {
      if (!settled) {
        finishErr(
          new Error(
            `Chrome exited before emitting DevTools WS URL (code=${code}, signal=${signal}).\nStderr:\n${stderrBuf.slice(-2000)}`
          )
        );
      }
    };

    const cleanupListeners = () => {
      proc.stderr?.off('data', onStderr);
      proc.off('error', onError);
      proc.off('exit', onExit);
    };

    const killTimedOutProc = () => {
      if (proc.exitCode === null && proc.signalCode === null && !proc.killed) {
        try {
          process.kill(-proc.pid, 'SIGKILL');
        } catch {
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      }
    };

    const finishOk = (url) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      cleanupListeners();
      resolve(url);
    };

    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      cleanupListeners();
      killTimedOutProc();
      reject(err);
    };

    const timer = setTimeout(() => {
      finishErr(new Error(`Timed out waiting for Chrome DevTools WS URL after ${timeoutMs}ms.\nStderr:\n${stderrBuf.slice(-2000)}`));
    }, timeoutMs);

    const portPoll = setInterval(() => {
      if (fs.existsSync(activePortPath)) {
        try {
          const lines = fs.readFileSync(activePortPath, 'utf8').trim().split(/\r?\n/);
          const port = lines[0]?.trim();
          const wsPath = lines[1]?.trim();
          if (port && wsPath && wsPath.startsWith('/')) {
            finishOk(`ws://127.0.0.1:${port}${wsPath}`);
          }
        } catch {
          // ignore race while Chrome writes file
        }
      }
    }, 100);

    proc.stderr.on('data', onStderr);
    proc.on('error', onError);
    proc.on('exit', onExit);
  });

  return { proc, wsUrl };
}

class CdpConnection {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString('utf8'));
      } catch {
        return;
      }

      if (typeof msg.id === 'number') {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          const detail = msg.error.data ? ` (${msg.error.data})` : '';
          entry.reject(new Error(`CDP ${entry.method} failed [${msg.error.code}]: ${msg.error.message}${detail}`));
        } else {
          entry.resolve(msg.result || {});
        }
        return;
      }

      if (msg.method) {
        const sessionKey = msg.sessionId || '__browser__';
        const sessionMap = this.listeners.get(sessionKey);
        if (sessionMap) {
          const set = sessionMap.get(msg.method);
          if (set) {
            for (const fn of [...set]) {
              try {
                fn(msg.params || {});
              } catch {
                // listener error should not break message pump
              }
            }
          }
        }
      }
    });

    ws.addEventListener('close', () => {
      this.closed = true;
      for (const [id, entry] of this.pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`CDP WebSocket closed while awaiting ${entry.method} (id=${id})`));
      }
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId = undefined, timeoutMs = 15000) {
    if (this.closed || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP connection is not open (cannot send ${method})`));
    }
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  on(eventName, handler, sessionId = undefined) {
    const sessionKey = sessionId || '__browser__';
    let sessionMap = this.listeners.get(sessionKey);
    if (!sessionMap) {
      sessionMap = new Map();
      this.listeners.set(sessionKey, sessionMap);
    }
    let set = sessionMap.get(eventName);
    if (!set) {
      set = new Set();
      sessionMap.set(eventName, set);
    }
    set.add(handler);
    return () => this.off(eventName, handler, sessionId);
  }

  off(eventName, handler, sessionId = undefined) {
    const sessionKey = sessionId || '__browser__';
    const sessionMap = this.listeners.get(sessionKey);
    if (!sessionMap) return;
    const set = sessionMap.get(eventName);
    if (!set) return;
    set.delete(handler);
  }

  clearSessionListeners(sessionId) {
    if (!sessionId) return;
    this.listeners.delete(sessionId);
  }

  close() {
    this.closed = true;
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(`CDP connection closed while awaiting ${entry.method} (id=${id})`));
    }
    this.pending.clear();
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

export async function launchBrowser(opts = {}) {
  registerCleanupHooks();

  const chromeBin = opts.chromeBin || process.env.E2E_CHROME_BIN || DEFAULT_CHROME_BIN;
  const headless = opts.headless ?? process.env.E2E_HEADLESS !== '0';
  const requestedNoSandbox = opts.noSandbox ?? process.env.E2E_CHROME_NO_SANDBOX === '1';
  const fakeMedia = opts.fakeMedia ?? false;
  const launchTimeoutMs = opts.timeoutMs ?? 20000;
  const defaultBaseUrl = opts.baseUrl || 'http://localhost:3001';

  let userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-e2e-chrome-'));
  let proc;
  let wsUrl;

  try {
    ({ proc, wsUrl } = await spawnChromeOnce({
      chromeBin,
      headless,
      noSandbox: requestedNoSandbox,
      fakeMedia,
      userDataDir,
      timeoutMs: launchTimeoutMs,
    }));
  } catch (firstErr) {
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    if (requestedNoSandbox) {
      throw firstErr;
    }
    // Retry once with --no-sandbox in restricted container environments
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-e2e-chrome-'));
    try {
      ({ proc, wsUrl } = await spawnChromeOnce({
        chromeBin,
        headless,
        noSandbox: true,
        fakeMedia,
        userDataDir,
        timeoutMs: launchTimeoutMs,
      }));
    } catch (retryErr) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      throw new Error(
        `Chrome failed to launch both with and without --no-sandbox.\nFirst error: ${firstErr.message}\nRetry error: ${retryErr.message}`
      );
    }
  }

  const registryEntry = { proc, userDataDir };
  ACTIVE_BROWSERS.add(registryEntry);

  const ws = new WebSocket(wsUrl);
  try {
    await new Promise((resolve, reject) => {
      let settled = false;
      const cleanupWsWait = () => {
        clearTimeout(timer);
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onError);
      };
      const onOpen = () => {
        if (settled) return;
        settled = true;
        cleanupWsWait();
        resolve();
      };
      const onError = (err) => {
        if (settled) return;
        settled = true;
        cleanupWsWait();
        reject(new Error(`CDP WebSocket error: ${err?.message || 'connection failed'}`));
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanupWsWait();
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error(`Timed out connecting WebSocket to ${wsUrl}`));
      }, 10000);
      ws.addEventListener('open', onOpen);
      ws.addEventListener('error', onError);
    });
  } catch (wsErr) {
    ACTIVE_BROWSERS.delete(registryEntry);
    if (proc && proc.exitCode === null && proc.signalCode === null && !proc.killed) {
      try {
        process.kill(-proc.pid, 'SIGKILL');
      } catch {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    throw wsErr;
  }

  const cdp = new CdpConnection(ws);

  const closeBrowser = async () => {
    try {
      let closeTimer;
      try {
        await Promise.race([
          cdp.send('Browser.close').catch(() => {}),
          new Promise((r) => {
            closeTimer = setTimeout(r, 1500);
          }),
        ]).finally(() => clearTimeout(closeTimer));
      } catch {
        // ignore
      }
      cdp.close();

      if (proc && proc.exitCode === null && proc.signalCode === null) {
        try {
          process.kill(-proc.pid, 'SIGTERM');
        } catch {
          try {
            proc.kill('SIGTERM');
          } catch {
            // ignore
          }
        }
        await new Promise((resolve) => {
          if (proc.exitCode !== null || proc.signalCode !== null) return resolve();
          const t = setTimeout(() => {
            try {
              process.kill(-proc.pid, 'SIGKILL');
            } catch {
              try {
                proc.kill('SIGKILL');
              } catch {
                // ignore
              }
            }
            resolve();
          }, 2000);
          proc.once('exit', () => {
            clearTimeout(t);
            resolve();
          });
        });
      }

      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    } finally {
      ACTIVE_BROWSERS.delete(registryEntry);
    }
  };

  async function newPage(pageOpts = {}) {
    let browserContextId = null;
    let targetId = null;
    let sessionId = null;

    try {
      ({ browserContextId } = await cdp.send('Target.createBrowserContext', {
        disposeOnDetach: true,
      }));
      ({ targetId } = await cdp.send('Target.createTarget', {
        url: 'about:blank',
        browserContextId,
      }));
      ({ sessionId } = await cdp.send('Target.attachToTarget', {
        targetId,
        flatten: true,
      }));

      const send = (method, params = {}, timeoutMs = 15000) =>
        cdp.send(method, params, sessionId, timeoutMs);
      const on = (eventName, handler) => cdp.on(eventName, handler, sessionId);
      const off = (eventName, handler) => cdp.off(eventName, handler, sessionId);

      await Promise.all([
        send('Page.enable'),
        send('Runtime.enable'),
        send('Network.enable'),
        send('DOM.enable'),
      ]);

    const consoleErrors = [];
    const pageErrors = [];
    const http5xx = [];
    const httpErrors = [];
    const networkFailed = [];
    const requestMap = new Map();
    const inflightRequests = new Set();
    let lastDocumentStatus = null;
    let lastDocumentUrl = null;
    let fetchInterceptorCleanup = null;

    on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const text = (params.args || [])
          .map((a) => a.value ?? a.description ?? a.unserializableValue ?? '[object]')
          .join(' ');
        consoleErrors.push({
          text,
          timestamp: params.timestamp || Date.now(),
          stackTrace: params.stackTrace || null,
        });
      }
    });

    on('Runtime.exceptionThrown', (params) => {
      const details = params.exceptionDetails || {};
      const message =
        details.exception?.description ||
        details.exception?.value ||
        details.text ||
        'Uncaught exception';
      pageErrors.push({
        message: String(message),
        lineNumber: details.lineNumber ?? null,
        columnNumber: details.columnNumber ?? null,
        url: details.url || null,
        timestamp: params.timestamp || Date.now(),
      });
    });

    on('Network.requestWillBeSent', (params) => {
      if (params.requestId) {
        requestMap.set(params.requestId, {
          url: params.request?.url || '',
          method: params.request?.method || 'GET',
          type: params.type || 'Other',
        });
        inflightRequests.add(params.requestId);
      }
    });

    on('Network.responseReceived', (params) => {
      const status = params.response?.status ?? 0;
      const url = params.response?.url || requestMap.get(params.requestId)?.url || '';
      const method = requestMap.get(params.requestId)?.method || 'GET';

      if (params.type === 'Document') {
        lastDocumentStatus = status;
        lastDocumentUrl = url;
      }
      if (status >= 500) {
        http5xx.push({
          url,
          status,
          statusText: params.response?.statusText || '',
          method,
          resourceType: params.type || 'Other',
          requestId: params.requestId,
          timestamp: Date.now(),
        });
      }
      if (status >= 400) {
        httpErrors.push({
          url,
          status,
          statusText: params.response?.statusText || '',
          method,
          resourceType: params.type || 'Other',
          requestId: params.requestId,
          timestamp: Date.now(),
        });
      }
    });

    on('Network.loadingFinished', (params) => {
      if (params.requestId) {
        inflightRequests.delete(params.requestId);
        requestMap.delete(params.requestId);
      }
    });

    on('Network.loadingFailed', (params) => {
      const reqInfo = requestMap.get(params.requestId) || {};
      inflightRequests.delete(params.requestId);
      requestMap.delete(params.requestId);
      // Ignore benign aborted requests from SPA navigations if canceled === true
      networkFailed.push({
        url: reqInfo.url || '',
        method: reqInfo.method || 'GET',
        type: params.type || reqInfo.type || 'Other',
        errorText: params.errorText || 'loadingFailed',
        canceled: Boolean(params.canceled),
        requestId: params.requestId,
        timestamp: Date.now(),
      });
    });

    async function runWithLifecycle(targetEvent, timeoutMessage, timeoutMs, actionFn) {
      let timer = null;
      let unlisten = null;
      let settle = null;

      const cleanup = () => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (unlisten) {
          unlisten();
          unlisten = null;
        }
      };

      const lifecyclePromise = new Promise((resolve, reject) => {
        let done = false;
        settle = (err) => {
          if (done) return;
          done = true;
          cleanup();
          if (err) reject(err);
          else resolve();
        };

        timer = setTimeout(() => {
          settle(new Error(timeoutMessage));
        }, timeoutMs);

        unlisten = on(targetEvent, () => {
          settle();
        });
      });

      // Prevent Node UnhandledPromiseRejection if actionFn throws before `await lifecyclePromise`
      lifecyclePromise.catch(() => {});

      try {
        await actionFn();
        await lifecyclePromise;
      } finally {
        if (settle) settle();
        else cleanup();
      }
    }

    const viewport = pageOpts.viewport || { width: 1440, height: 900 };

    const page = {
      targetId,
      browserContextId,
      sessionId,
      consoleErrors,
      pageErrors,
      http5xx,
      httpErrors,
      networkFailed,

      send,
      on,
      off,

      clearDiagnostics() {
        consoleErrors.length = 0;
        pageErrors.length = 0;
        http5xx.length = 0;
        httpErrors.length = 0;
        networkFailed.length = 0;
      },

      async setViewport(width, height, vpOpts = {}) {
        const isMobile = vpOpts.isMobile ?? width < 768;
        const deviceScaleFactor = vpOpts.deviceScaleFactor ?? (isMobile ? 2 : 1);
        const hasTouch = vpOpts.hasTouch ?? isMobile;
        await send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor,
          mobile: isMobile,
          screenWidth: width,
          screenHeight: height,
        });
        await send('Emulation.setTouchEmulationEnabled', {
          enabled: hasTouch,
        });
      },

      async emulateReducedMotion(enabled = true) {
        await send('Emulation.setEmulatedMedia', {
          features: [
            {
              name: 'prefers-reduced-motion',
              value: enabled ? 'reduce' : 'no-preference',
            },
          ],
        });
      },

      async setCookies(cookies) {
        const list = Array.isArray(cookies) ? cookies : [cookies];
        for (const c of list) {
          const param = buildCookieParam(c, defaultBaseUrl);
          const res = await send('Network.setCookie', param);
          if (!res.success) {
            throw new Error(`Network.setCookie failed for cookie "${param.name}"`);
          }
        }
      },

      async clearCookies() {
        await send('Network.clearBrowserCookies');
      },

      async goto(url, { waitUntil = 'load', timeoutMs = 20000 } = {}) {
        lastDocumentStatus = null;
        lastDocumentUrl = null;

        const targetEvent =
          waitUntil === 'domcontentloaded' ? 'Page.domContentEventFired' : 'Page.loadEventFired';

        await runWithLifecycle(
          targetEvent,
          `page.goto(${url}) timed out waiting for ${targetEvent} after ${timeoutMs}ms`,
          timeoutMs,
          async () => {
            const navRes = await send('Page.navigate', { url }, timeoutMs);
            if (navRes.errorText) {
              throw new Error(`Page.navigate(${url}) failed: ${navRes.errorText}`);
            }
          }
        );

        if (waitUntil === 'networkidle') {
          const deadline = Date.now() + Math.min(timeoutMs, 8000);
          let quietSince = inflightRequests.size === 0 ? Date.now() : null;
          while (Date.now() < deadline) {
            if (inflightRequests.size === 0) {
              if (!quietSince) quietSince = Date.now();
              if (Date.now() - quietSince >= 350) break;
            } else {
              quietSince = null;
            }
            await new Promise((r) => setTimeout(r, 50));
          }
        } else {
          // Small settle for React hydration/effects
          await new Promise((r) => setTimeout(r, 150));
        }

        const currentUrl = await page.eval(() => window.location.href).catch(() => lastDocumentUrl || url);
        return {
          url: currentUrl,
          status: lastDocumentStatus,
        };
      },

      async reload(opts = {}) {
        const waitUntil = opts.waitUntil ?? 'load';
        const timeoutMs = opts.timeoutMs ?? 20000;
        const targetEvent =
          waitUntil === 'domcontentloaded' ? 'Page.domContentEventFired' : 'Page.loadEventFired';

        await runWithLifecycle(
          targetEvent,
          `page.reload() timed out after ${timeoutMs}ms`,
          timeoutMs,
          async () => {
            await send('Page.reload', { ignoreCache: Boolean(opts.ignoreCache) }, timeoutMs);
          }
        );
        await new Promise((r) => setTimeout(r, 150));
      },

      async eval(fnOrExpr, ...args) {
        let expression;
        if (typeof fnOrExpr === 'function') {
          const serializedArgs = args.map((a) => JSON.stringify(a)).join(', ');
          expression = `(${fnOrExpr.toString()})(${serializedArgs})`;
        } else {
          expression = String(fnOrExpr);
        }

        const res = await send('Runtime.evaluate', {
          expression,
          returnByValue: true,
          awaitPromise: true,
          userGesture: true,
        });

        if (res.exceptionDetails) {
          const desc =
            res.exceptionDetails.exception?.description ||
            res.exceptionDetails.exception?.value ||
            res.exceptionDetails.text ||
            'Evaluation error';
          throw new Error(`page.eval failed: ${desc}`);
        }
        return res.result ? res.result.value : undefined;
      },

      async waitFor(fnOrSelector, { timeoutMs = 10000, intervalMs = 100, args = [] } = {}) {
        const deadline = Date.now() + timeoutMs;
        let lastErr = null;
        while (Date.now() < deadline) {
          try {
            let result;
            if (typeof fnOrSelector === 'string') {
              result = await page.eval((sel) => {
                const el = document.querySelector(sel);
                if (!el) return false;
                const rect = el.getBoundingClientRect();
                const cs = window.getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden' && (rect.width > 0 || rect.height > 0);
              }, fnOrSelector);
            } else {
              result = await page.eval(fnOrSelector, ...args);
            }
            if (result) return result;
          } catch (err) {
            lastErr = err;
          }
          await new Promise((r) => setTimeout(r, intervalMs));
        }
        const label = typeof fnOrSelector === 'string' ? `selector "${fnOrSelector}"` : 'predicate function';
        throw new Error(`waitFor(${label}) timed out after ${timeoutMs}ms${lastErr ? ` (last error: ${lastErr.message})` : ''}`);
      },

      async click(selector, { timeoutMs = 5000 } = {}) {
        await page.waitFor(selector, { timeoutMs });
        const pt = await page.eval((sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return null;
          return {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
        }, selector);

        if (!pt) {
          throw new Error(`click(${selector}): element has zero bounding box or vanished`);
        }

        await send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: pt.x,
          y: pt.y,
        });
        await send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: pt.x,
          y: pt.y,
          button: 'left',
          clickCount: 1,
        });
        await send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: pt.x,
          y: pt.y,
          button: 'left',
          clickCount: 1,
        });
      },

      async type(selector, text, { clear = false, delayMs = 0, timeoutMs = 5000 } = {}) {
        await page.click(selector, { timeoutMs });
        await page.eval((sel) => {
          const el = document.querySelector(sel);
          if (el && typeof el.focus === 'function') el.focus();
        }, selector);

        if (clear) {
          await page.pressKey('a', { ctrl: true });
          await page.pressKey('Backspace');
        }

        const str = String(text);
        if (delayMs > 0) {
          for (const ch of str) {
            await send('Input.insertText', { text: ch });
            await new Promise((r) => setTimeout(r, delayMs));
          }
        } else {
          await send('Input.insertText', { text: str });
        }
      },

      async pressKey(key, modifiers = {}) {
        const def = resolveKeyDef(key);
        const modMask = modifierBitmask(modifiers);
        const hasCtrlOrMeta = Boolean(modifiers.ctrl || modifiers.meta || modifiers.alt);

        await send('Input.dispatchKeyEvent', {
          type: def.text && !hasCtrlOrMeta ? 'keyDown' : 'rawKeyDown',
          key: def.key,
          code: def.code,
          windowsVirtualKeyCode: def.windowsVirtualKeyCode,
          nativeVirtualKeyCode: def.windowsVirtualKeyCode,
          modifiers: modMask,
          ...(def.text && !hasCtrlOrMeta ? { text: def.text, unmodifiedText: def.text } : {}),
        });

        await send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: def.key,
          code: def.code,
          windowsVirtualKeyCode: def.windowsVirtualKeyCode,
          nativeVirtualKeyCode: def.windowsVirtualKeyCode,
          modifiers: modMask,
        });
      },

      async getComputedStyle(selector, props = [], pseudoElt = null) {
        return page.eval(
          (sel, propList, pseudo) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = window.getComputedStyle(el, pseudo || null);
            const list =
              Array.isArray(propList) && propList.length > 0
                ? propList
                : [
                    'display',
                    'visibility',
                    'opacity',
                    'color',
                    'backgroundColor',
                    'backgroundImage',
                    'borderColor',
                    'cursor',
                    'fontSize',
                    'fontWeight',
                    'overflowX',
                    'animationName',
                    'animationDuration',
                  ];
            const out = {};
            for (const p of list) {
              out[p] = cs[p] ?? cs.getPropertyValue(p);
            }
            return out;
          },
          selector,
          props,
          pseudoElt
        );
      },

      async getBoundingBox(selector) {
        return page.eval((sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            left: r.left,
          };
        }, selector);
      },

      async screenshot(filePath) {
        const abs = path.resolve(filePath);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(abs, Buffer.from(data, 'base64'));
        return abs;
      },

      async interceptRequests(matcherFn, responseFn) {
        if (fetchInterceptorCleanup) {
          await fetchInterceptorCleanup();
        }

        const unlisten = on('Fetch.requestPaused', async (params) => {
          const { requestId } = params;
          try {
            const matched = await matcherFn(params);
            if (!matched) {
              await send('Fetch.continueRequest', { requestId }).catch(() => {});
              return;
            }
            const res = (await responseFn(params)) || {};
            const status = res.status ?? 200;
            const headersObj = res.headers || { 'Content-Type': 'application/json' };
            const responseHeaders = Object.entries(headersObj).map(([name, value]) => ({
              name,
              value: String(value),
            }));
            const bodyStr =
              typeof res.body === 'string'
                ? res.body
                : res.body !== undefined
                  ? JSON.stringify(res.body)
                  : '';
            await send('Fetch.fulfillRequest', {
              requestId,
              responseCode: status,
              responseHeaders,
              body: Buffer.from(bodyStr, 'utf8').toString('base64'),
            }).catch(() => {});
          } catch {
            await send('Fetch.continueRequest', { requestId }).catch(() => {});
          }
        });

        try {
          await send('Fetch.enable', {
            patterns: [{ urlPattern: '*', requestStage: 'Request' }],
          });
        } catch (err) {
          unlisten();
          throw err;
        }

        const cleanup = async () => {
          unlisten();
          fetchInterceptorCleanup = null;
          await send('Fetch.disable').catch(() => {});
        };
        fetchInterceptorCleanup = cleanup;
        return cleanup;
      },

      async close() {
        if (fetchInterceptorCleanup) {
          await fetchInterceptorCleanup().catch(() => {});
        }
        cdp.clearSessionListeners(sessionId);
        await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
        await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
      },
    };

      await page.setViewport(viewport.width, viewport.height, {
        isMobile: viewport.isMobile,
        deviceScaleFactor: viewport.deviceScaleFactor,
        hasTouch: viewport.hasTouch,
      });

      return page;
    } catch (initErr) {
      if (sessionId) {
        cdp.clearSessionListeners(sessionId);
      }
      if (targetId) {
        await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
      }
      if (browserContextId) {
        await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
      }
      throw initErr;
    }
  }

  return {
    wsUrl,
    userDataDir,
    cdp,
    newPage,
    close: closeBrowser,
  };
}
