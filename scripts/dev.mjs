#!/usr/bin/env node

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const DEFAULT_PORT = 3001;
const PROJECT_ROOT = fs.realpathSync(process.cwd());

function parseArgs(argv) {
  let port = Number(process.env.PORT) || DEFAULT_PORT;
  const passthroughArgs = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === '-p' || arg === '--port') && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
        port = parsed;
        i += 1;
        continue;
      }
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
        port = parsed;
        continue;
      }
    }
    passthroughArgs.push(arg);
  }

  return { port, passthroughArgs };
}

function probeListen(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();

    server.once('error', (err) => {
      if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
        resolve(false);
        return;
      }
      // If IPv6 is unavailable on this host, treat :: probe as non-blocking.
      if (host === '::' && err && (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL')) {
        resolve(true);
        return;
      }
      resolve(false);
    });

    server.once('listening', () => {
      server.close(() => resolve(true));
    });

    if (host) {
      server.listen({ port, host, exclusive: true });
    } else {
      server.listen({ port, exclusive: true });
    }
  });
}

async function isPortFree(port) {
  const anyFree = await probeListen(port);
  if (!anyFree) return false;
  const loopbackFree = await probeListen(port, '127.0.0.1');
  return loopbackFree;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getListeningPids(port) {
  if (process.platform === 'win32') return [];
  const pids = new Set();

  // Try `ss -tlnp` on Linux first (fast and always present on modern Linux)
  if (process.platform === 'linux') {
    try {
      const out = execFileSync('ss', ['-tlnp', `sport = :${port}`], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      for (const match of out.matchAll(/pid=(\d+)/g)) {
        const pid = Number(match[1]);
        if (pid && pid !== process.pid) pids.add(pid);
      }
    } catch {
      // Fallback to lsof below
    }
  }

  if (pids.size === 0) {
    try {
      const out = execFileSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      for (const line of out.split(/\s+/)) {
        const pid = Number(line.trim());
        if (pid && pid !== process.pid) pids.add(pid);
      }
    } catch {
      // lsof unavailable or no matching process
    }
  }

  return [...pids];
}

function getProcessInfo(pid) {
  try {
    const out = execFileSync('ps', ['-p', String(pid), '-o', 'ppid=,args='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!out) return null;
    const match = out.match(/^(\d+)\s+([\s\S]+)$/);
    if (!match) return null;
    const ppid = Number(match[1]);
    const cmd = match[2];

    let cwd = null;
    if (process.platform === 'linux') {
      try {
        cwd = fs.realpathSync(`/proc/${pid}/cwd`);
      } catch {
        cwd = null;
      }
    } else if (process.platform === 'darwin') {
      try {
        const lsofOut = execFileSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const line = lsofOut.split('\n').find((entry) => entry.startsWith('n'));
        if (line) cwd = fs.realpathSync(line.slice(1));
      } catch {
        cwd = null;
      }
    }

    return { pid, ppid, cmd, cwd };
  } catch {
    return null;
  }
}

function isNextProcess(cmd) {
  return /next-server|next(?:\.js)?\s+dev|node_modules\/\.bin\/next|next\/dist\/bin\/next/i.test(cmd);
}

function isSameProjectNextProcess(info) {
  if (!info) return false;
  if (!isNextProcess(info.cmd)) return false;
  if (info.cwd && info.cwd === PROJECT_ROOT) return true;
  return info.cmd.includes(PROJECT_ROOT);
}

function tryKill(pid, signal) {
  try {
    process.kill(pid, signal);
  } catch {
    // Process already exited
  }
}

async function stopStaleProjectServer(port) {
  const listeningPids = getListeningPids(port);
  if (listeningPids.length === 0) return false;

  const infos = listeningPids.map(getProcessInfo).filter(Boolean);
  if (infos.length === 0 || !infos.every(isSameProjectNextProcess)) {
    return false;
  }

  const pidsToStop = new Set();
  for (const info of infos) {
    pidsToStop.add(info.pid);
    if (info.ppid > 1 && info.ppid !== process.pid) {
      const parentInfo = getProcessInfo(info.ppid);
      if (isSameProjectNextProcess(parentInfo)) {
        pidsToStop.add(parentInfo.pid);
      }
    }
  }

  console.log(
    `[dev] Port ${port} is held by an existing Ghostboard Next.js server (PID ${[...pidsToStop].join(', ')}). Restarting cleanly...`
  );

  for (const pid of pidsToStop) {
    tryKill(pid, 'SIGTERM');
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    await sleep(150);
    if (await isPortFree(port)) {
      return true;
    }
  }

  for (const pid of pidsToStop) {
    tryKill(pid, 'SIGKILL');
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    await sleep(100);
    if (await isPortFree(port)) {
      return true;
    }
  }

  return false;
}

async function findFallbackPort(preferredPort) {
  const candidates = [3000];
  for (let offset = 1; offset <= 20; offset += 1) {
    candidates.push(preferredPort + offset);
  }

  const seen = new Set([preferredPort]);
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (await isPortFree(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function main() {
  const { port: preferredPort, passthroughArgs } = parseArgs(process.argv.slice(2));
  let targetPort = preferredPort;

  if (!(await isPortFree(preferredPort))) {
    const freed = await stopStaleProjectServer(preferredPort);
    if (!freed) {
      const fallbackPort = await findFallbackPort(preferredPort);
      if (!fallbackPort) {
        console.error(
          `[dev] Port ${preferredPort} is already in use and no fallback port could be found.`
        );
        process.exit(1);
      }
      console.warn(
        `[dev] Port ${preferredPort} is in use by another application. Starting Next.js on http://localhost:${fallbackPort} instead.`
      );
      targetPort = fallbackPort;
    }
  }

  const nextBin = path.join(
    PROJECT_ROOT,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'next.cmd' : 'next'
  );

  const child = spawn(nextBin, ['dev', '-p', String(targetPort), ...passthroughArgs], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: String(targetPort),
    },
  });

  const forwardSignal = (signal) => {
    if (!child.killed) {
      child.kill(signal);
    }
  };

  process.on('SIGINT', () => forwardSignal('SIGINT'));
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));

  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('[dev] Failed to launch Next.js dev server:', err);
  process.exit(1);
});
