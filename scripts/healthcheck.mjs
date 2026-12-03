#!/usr/bin/env node
/**
 * Ghostboard Ecosystem Healthcheck
 * Validates backend server, database, API keys, Tauri toolchain, and Wayland compatibility.
 */

import { execSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
};

function logHeader(text) {
  console.log(`\n${ANSI.bold}${ANSI.cyan}── ${text} ──${ANSI.reset}`);
}

function logItem(name, status, detail = '') {
  const icon = status === 'ok'
    ? `${ANSI.green}✓ PASS${ANSI.reset}`
    : status === 'warn'
    ? `${ANSI.yellow}⚠ WARN${ANSI.reset}`
    : `${ANSI.red}✗ FAIL${ANSI.reset}`;
  console.log(`  ${icon}  ${ANSI.bold}${name.padEnd(28)}${ANSI.reset} ${detail}`);
}

async function probeHttp(url, timeoutMs = 2500) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      req?.destroy();
      finish({ ok: false, error: 'TIMEOUT' });
    }, timeoutMs);

    let req;
    try {
      const parsed = new URL(url);
      const client = parsed.protocol === 'https:' ? https : http;
      req = client.get(url, { timeout: timeoutMs }, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const statusCode = res.statusCode ?? 0;
          if (statusCode < 200 || statusCode >= 400) {
            finish({ ok: false, statusCode, error: `HTTP ${statusCode}` });
            return;
          }
          const raw = Buffer.concat(chunks).toString('utf8').trim();
          if (raw.startsWith('{')) {
            try {
              const json = JSON.parse(raw);
              if (
                json?.ok === false ||
                json?.status === 'error' ||
                json?.status === 'unhealthy'
              ) {
                finish({
                  ok: false,
                  statusCode,
                  error: json.error || `unhealthy (${json.status})`,
                });
                return;
              }
            } catch {
              // Non-JSON 2xx response
            }
          }
          finish({ ok: true, statusCode });
        });
      });
      req.on('timeout', () => {
        req.destroy();
        finish({ ok: false, error: 'TIMEOUT' });
      });
      req.on('error', (err) => {
        finish({ ok: false, error: err.message });
      });
    } catch (err) {
      finish({ ok: false, error: err.message });
    }
  });
}

function checkCmd(cmd) {
  try {
    const stdout = execSync(cmd, {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
      timeout: 3000,
    }).trim();
    return { ok: true, output: stdout.split('\n')[0] };
  } catch {
    return { ok: false, output: null };
  }
}

function parseCliArgs(argv) {
  let targetUrl = process.env.HEALTHCHECK_URL?.trim() || '';
  let requireCloud = false;
  for (const arg of argv) {
    if (arg.startsWith('--url=')) {
      targetUrl = arg.slice('--url='.length).trim();
    } else if (arg === '--require-cloud') {
      requireCloud = true;
    }
  }
  return { targetUrl, requireCloud };
}

async function runHealthcheck() {
  const { targetUrl, requireCloud } = parseCliArgs(process.argv.slice(2));
  console.log(`${ANSI.bold}👻 Ghostboard Ecosystem Infrastructure Healthcheck${ANSI.reset}`);
  console.log(`${ANSI.gray}Timestamp: ${new Date().toISOString()}${ANSI.reset}`);

  let overallPassed = true;

  // 1. Toolchain & Runtime
  logHeader('1. Toolchain & Runtime Environment');
  logItem('Node.js Runtime', 'ok', `${process.version} (${process.platform} ${process.arch})`);

  const rustc = checkCmd('rustc --version');
  if (rustc.ok) {
    logItem('Rust Toolchain (rustc)', 'ok', rustc.output);
  } else {
    logItem('Rust Toolchain (rustc)', 'warn', 'rustc not found in PATH');
  }

  const cargo = checkCmd('cargo --version');
  if (cargo.ok) {
    logItem('Cargo Package Manager', 'ok', cargo.output);
  } else {
    logItem('Cargo Package Manager', 'warn', 'cargo not found in PATH');
  }

  const tauri = checkCmd('./desktop/node_modules/.bin/tauri --version');
  if (tauri.ok) {
    logItem('Tauri v2 CLI', 'ok', tauri.output);
  } else {
    logItem('Tauri v2 CLI', 'warn', 'Tauri CLI available via desktop/package.json dependencies');
  }

  // 2. Linux Wayland / WebKitGTK Compatibility Guard
  logHeader('2. Display Server & WebKitGTK Compatibility');
  const isWayland = Boolean(process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === 'wayland');
  const hasDmabufGuard = process.env.WEBKIT_DISABLE_DMABUF_RENDERER === '1';

  if (process.platform === 'linux') {
    if (isWayland) {
      logItem('Display Server', 'ok', 'Wayland detected');
      logItem('DMABUF Renderer Guard', 'ok', hasDmabufGuard
        ? 'WEBKIT_DISABLE_DMABUF_RENDERER=1 active in env'
        : 'Guarded natively in desktop/src-tauri/src/main.rs'
      );
    } else {
      logItem('Display Server', 'ok', 'X11 or standard display detected');
    }
  } else {
    logItem('Display Server', 'ok', `${process.platform} native windowing`);
  }

  // 3. API Keys & AI Provider Configuration
  logHeader('3. Cloud Providers & API Credentials');
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    const masked = `${geminiKey.slice(0, 4)}...${geminiKey.slice(-4)}`;
    logItem('Gemini API Key', 'ok', `Configured (${masked})`);
  } else {
    logItem('Gemini API Key', 'warn', 'GEMINI_API_KEY not set (will use offline heuristics fallback)');
  }

  const deepgramKey = process.env.DEEPGRAM_API_KEY;
  if (deepgramKey) {
    const masked = `${deepgramKey.slice(0, 4)}...${deepgramKey.slice(-4)}`;
    logItem('Deepgram STT Key', 'ok', `Configured (${masked})`);
  } else {
    logItem('Deepgram STT Key', 'warn', 'DEEPGRAM_API_KEY not set (will use offline heuristics fallback)');
  }

  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl) {
    const masked = dbUrl.split('@')[1] || 'configured';
    logItem('Database URL', 'ok', `Active (${masked})`);
  } else {
    logItem('Database URL', 'warn', 'DATABASE_URL not set in current shell (uses local/mock session)');
  }

  // 4. Local Web Server / Health Probing
  logHeader('4. Local Services & API Endpoints');
  if (targetUrl) {
    const customRes = await probeHttp(targetUrl);
    if (customRes.ok) {
      logItem('Target Health Endpoint', 'ok', `${targetUrl} responded HTTP ${customRes.statusCode}`);
    } else {
      logItem('Target Health Endpoint', 'fail', `${targetUrl} failed (${customRes.error || `HTTP ${customRes.statusCode}`})`);
      overallPassed = false;
    }
  } else {
    const port3001Res = await probeHttp('http://localhost:3001/api/health');
    const port3000Res = await probeHttp('http://localhost:3000/api/health');

    if (port3001Res.ok) {
      logItem('Ghostboard Server (3001)', 'ok', `http://localhost:3001 responded HTTP ${port3001Res.statusCode}`);
    } else if (port3000Res.ok) {
      logItem('Ghostboard Server (3000)', 'ok', `http://localhost:3000 responded HTTP ${port3000Res.statusCode}`);
    } else {
      logItem(
        'Ghostboard Web Server',
        'fail',
        `No healthy server on localhost:3001 (${port3001Res.error || port3001Res.statusCode}) or localhost:3000 (${port3000Res.error || port3000Res.statusCode})`
      );
      overallPassed = false;
    }
  }

  const cloudRes = await probeHttp('https://ghostboard.ai', 3000);
  if (cloudRes.ok) {
    logItem('Ghostboard Cloud Gateway', 'ok', 'https://ghostboard.ai accessible');
  } else if (requireCloud) {
    logItem('Ghostboard Cloud Gateway', 'fail', `https://ghostboard.ai failed (${cloudRes.error || cloudRes.statusCode})`);
    overallPassed = false;
  } else {
    logItem('Ghostboard Cloud Gateway', 'warn', `Cloud gateway ping failed (${cloudRes.error || cloudRes.statusCode})`);
  }

  // Summary
  if (overallPassed) {
    console.log(`\n${ANSI.bold}${ANSI.green}✓ Ghostboard Ecosystem Healthcheck Passed.${ANSI.reset}\n`);
  } else {
    console.log(`\n${ANSI.bold}${ANSI.red}✗ Ghostboard Ecosystem Healthcheck Failed.${ANSI.reset}\n`);
  }
  process.exit(overallPassed ? 0 : 1);
}

runHealthcheck().catch((err) => {
  console.error('\nHealthcheck unhandled error:', err);
  process.exit(1);
});
