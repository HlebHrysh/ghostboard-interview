import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OWNED_SERVERS = new Set();
let hooksRegistered = false;

const DEFAULT_PROBE_TIMEOUT_MS = 6000;
const WARMUP_TIMEOUT_MS = 15000;
const LOCK_WAIT_TIMEOUT_MS = 20000;
const POLL_INTERVAL_MS = 500;

function collectErrorCodes(err) {
  const codes = new Set();
  const queue = [err];
  const seen = new Set();
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || typeof cur !== 'object' || seen.has(cur)) continue;
    seen.add(cur);
    if (typeof cur.code === 'string' && cur.code) {
      codes.add(cur.code);
    }
    if (cur.cause) queue.push(cur.cause);
    if (Array.isArray(cur.errors)) {
      for (const sub of cur.errors) queue.push(sub);
    }
  }
  return codes;
}

function registerServerCleanupHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;

  const killOwnedSync = () => {
    for (const child of OWNED_SERVERS) {
      if (child && child.exitCode === null && child.signalCode === null && !child.killed) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      }
    }
    OWNED_SERVERS.clear();
  };

  process.on('exit', killOwnedSync);
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      killOwnedSync();
      process.exit(sig === 'SIGINT' ? 130 : 143);
    });
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err && err.code === 'EPERM') return true;
    return false;
  }
}

export async function probeHealth(baseUrl, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS) {
  const normalized = baseUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${normalized}/api/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return {
      reachable: true,
      connectionRefused: false,
      timedOut: false,
      errorCode: null,
      status: res.status,
      ready: res.status === 200 && json?.ready === true,
      json,
    };
  } catch (err) {
    const codes = collectErrorCodes(err);
    const timedOut =
      err?.name === 'AbortError' ||
      err?.name === 'TimeoutError' ||
      codes.has('UND_ERR_HEADERS_TIMEOUT') ||
      codes.has('UND_ERR_BODY_TIMEOUT');
    const connectionRefused =
      !timedOut &&
      (codes.has('ECONNREFUSED') ||
        codes.has('ENOTFOUND') ||
        codes.has('EHOSTUNREACH') ||
        codes.has('ENETUNREACH') ||
        codes.has('EADDRNOTAVAIL'));
    return {
      reachable: false,
      connectionRefused,
      timedOut,
      errorCode: [...codes][0] || (timedOut ? 'ABORT_ERR' : null),
      status: 0,
      ready: false,
      error: err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function ensureServer({
  baseUrl = 'http://localhost:3001',
  noServer = false,
  prod = false,
  timeoutMs = 60000,
  cwd = process.cwd(),
} = {}) {
  registerServerCleanupHooks();

  const ensureStart = Date.now();
  const normalizedUrl = baseUrl.replace(/\/+$/, '');
  const probeTimeoutMs = Math.min(DEFAULT_PROBE_TIMEOUT_MS, Math.max(1000, timeoutMs));
  const initialProbe = await probeHealth(normalizedUrl, probeTimeoutMs);
  if (initialProbe.ready) {
    return {
      baseUrl: normalizedUrl,
      owned: false,
      mode: 'external',
      close: async () => {},
    };
  }

  let lastProbe = initialProbe;
  if (!initialProbe.connectionRefused) {
    // Port is listening / warming up (e.g. HTTP 503 not ready, or initial Turbopack compile timed out).
    // Bound total warmup from ensureStart so an initial 6s timeout + retries stays within 15s.
    const warmDeadline = ensureStart + Math.min(timeoutMs, WARMUP_TIMEOUT_MS);
    while (Date.now() < warmDeadline) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      const remainingMs = warmDeadline - Date.now();
      if (remainingMs <= 0) break;
      const check = await probeHealth(
        normalizedUrl,
        Math.min(probeTimeoutMs, Math.max(1500, remainingMs))
      );
      lastProbe = check;
      if (check.ready) {
        return {
          baseUrl: normalizedUrl,
          owned: false,
          mode: 'external',
          close: async () => {},
        };
      }
      if (check.connectionRefused) {
        // Port is no longer listening — stop waiting immediately.
        break;
      }
    }
  }

  if (noServer) {
    const codeSuffix = lastProbe.errorCode ? ` [${lastProbe.errorCode}]` : '';
    throw new Error(
      `Server at ${normalizedUrl}/api/health is not ready (status=${lastProbe.status}, error=${lastProbe.error || 'not ready'}${codeSuffix}) and --no-server was specified.`
    );
  }

  const parsed = new URL(normalizedUrl);
  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(
      `Cannot auto-start Next.js for non-local baseUrl "${normalizedUrl}". Pass --no-server for remote targets.`
    );
  }
  const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');

  if (!lastProbe.connectionRefused) {
    const codeSuffix = lastProbe.errorCode ? ` [${lastProbe.errorCode}]` : '';
    throw new Error(
      `External server is already listening at ${normalizedUrl}/api/health (port ${port}) but is not ready (status=${lastProbe.status}, error=${lastProbe.error || 'not ready'}${codeSuffix}). Refusing to spawn a conflicting server.`
    );
  }

  const buildIdPath = path.resolve(cwd, '.next', 'BUILD_ID');
  const useProd = prod === true && fs.existsSync(buildIdPath);
  if (prod === true && !useProd) {
    console.warn(
      `[e2e/server] --prod requested, but ${buildIdPath} does not exist. Falling back to "npx next dev -p ${port}".`
    );
  }

  if (!useProd) {
    const lockPath = path.resolve(cwd, '.next', 'dev', 'lock');
    if (fs.existsSync(lockPath)) {
      let lockPid = null;
      try {
        const lockRaw = fs.readFileSync(lockPath, 'utf8');
        const lockJson = JSON.parse(lockRaw);
        lockPid = Number(lockJson?.pid);
      } catch {
        lockPid = null;
      }

      if (lockPid && isPidAlive(lockPid)) {
        // Another next dev process is alive; wait for it to finish starting
        const lockDeadline = Date.now() + Math.min(timeoutMs, LOCK_WAIT_TIMEOUT_MS);
        while (Date.now() < lockDeadline) {
          await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
          const remainingMs = lockDeadline - Date.now();
          if (remainingMs <= 0) break;
          const check = await probeHealth(
            normalizedUrl,
            Math.min(probeTimeoutMs, Math.max(1500, remainingMs))
          );
          if (check.ready) {
            return {
              baseUrl: normalizedUrl,
              owned: false,
              mode: 'external',
              close: async () => {},
            };
          }
        }
        throw new Error(
          `Found active .next/dev/lock (pid=${lockPid}), but ${normalizedUrl}/api/health did not become ready.`
        );
      } else {
        // Dead PID or unreadable stale lockfile — clean it up so next dev can boot
        try {
          fs.unlinkSync(lockPath);
        } catch {
          // ignore
        }
      }
    }
  }

  const args = useProd
    ? ['next', 'start', '-p', String(port)]
    : ['next', 'dev', '-p', String(port)];

  const child = spawn('npx', args, {
    cwd,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ...(useProd ? { NODE_ENV: 'production' } : {}),
    },
  });

  OWNED_SERVERS.add(child);

  let logs = '';
  const appendLog = (chunk) => {
    logs += chunk.toString('utf8');
    if (logs.length > 16384) {
      logs = logs.slice(-8192);
    }
  };
  child.stdout.on('data', appendLog);
  child.stderr.on('data', appendLog);

  const close = async () => {
    try {
      if (child.exitCode !== null || child.signalCode !== null) return;
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
      await new Promise((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) return resolve();
        const t = setTimeout(() => {
          try {
            process.kill(-child.pid, 'SIGKILL');
          } catch {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
          resolve();
        }, 3000);
        child.once('exit', () => {
          clearTimeout(t);
          resolve();
        });
      });
    } finally {
      OWNED_SERVERS.delete(child);
    }
  };

  let earlyExitError = null;
  const exitListener = (code, signal) => {
    earlyExitError = new Error(
      `Next.js (${args.join(' ')}) exited prematurely (code=${code}, signal=${signal}).\nLogs:\n${logs.slice(-3000)}`
    );
  };
  const errorListener = (err) => {
    earlyExitError = new Error(
      `Failed to spawn Next.js (${args.join(' ')}): ${err?.message || String(err)}\nLogs:\n${logs.slice(-3000)}`
    );
  };
  child.once('exit', exitListener);
  child.once('error', errorListener);

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (earlyExitError) {
      child.off('exit', exitListener);
      child.off('error', errorListener);
      OWNED_SERVERS.delete(child);
      throw earlyExitError;
    }
    const probe = await probeHealth(normalizedUrl, 3000);
    if (probe.ready) {
      child.off('exit', exitListener);
      child.off('error', errorListener);
      return {
        baseUrl: normalizedUrl,
        owned: true,
        mode: useProd ? 'start' : 'dev',
        pid: child.pid,
        close,
      };
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  child.off('exit', exitListener);
  child.off('error', errorListener);
  await close();
  throw new Error(
    `Timed out waiting for ${normalizedUrl}/api/health to report ready=true after ${timeoutMs}ms.\nLogs:\n${logs.slice(-3000)}`
  );
}
