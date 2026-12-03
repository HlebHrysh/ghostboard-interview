#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { launchBrowser } from './lib/cdp.mjs';
import { ensureServer } from './lib/server.mjs';
import * as auth from './lib/auth.mjs';
import * as checks from './lib/checks.mjs';
import { discoverSuites, filterTests } from './lib/suites.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SUITES_DIR = path.join(__dirname, 'suites');
const ARTIFACTS_DIR = path.join(__dirname, '.artifacts');

function parseArgs(argv) {
  const opts = {
    tier: 'all',
    includeSmoke: false,
    filter: '',
    baseUrl: 'http://localhost:3001',
    json: '',
    noServer: false,
    prod: false,
    reportOnly: false,
    strict: true,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--no-server') {
      opts.noServer = true;
    } else if (arg === '--prod') {
      opts.prod = true;
    } else if (arg === '--include-smoke') {
      opts.includeSmoke = true;
    } else if (arg === '--report-only') {
      opts.reportOnly = true;
      opts.strict = false;
    } else if (arg === '--strict') {
      opts.strict = true;
      opts.reportOnly = false;
    } else if (arg.startsWith('--tier=')) {
      opts.tier = arg.slice('--tier='.length);
    } else if (arg === '--tier' && argv[i + 1]) {
      opts.tier = argv[++i];
    } else if (arg.startsWith('--filter=')) {
      opts.filter = arg.slice('--filter='.length);
    } else if (arg === '--filter' && argv[i + 1]) {
      opts.filter = argv[++i];
    } else if (arg.startsWith('--base-url=')) {
      opts.baseUrl = arg.slice('--base-url='.length);
    } else if (arg === '--base-url' && argv[i + 1]) {
      opts.baseUrl = argv[++i];
    } else if (arg.startsWith('--json=')) {
      opts.json = arg.slice('--json='.length);
    } else if (arg === '--json' && argv[i + 1]) {
      opts.json = argv[++i];
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return opts;
}

function printHelp() {
  console.log(`Ghostboard Opaque-Box Browser E2E Runner

Usage:
  node e2e/run.mjs [options]

Options:
  --tier=smoke|1|2|3|4|all   Tiers to run (comma-separated, e.g. 1,2). "all" runs Tiers 1-4 (default: all)
  --include-smoke            Include smoke tests when --tier=all
  --filter=<pattern>         Substring or /regex/ match on id, name, feature, file, or tags
  --base-url=<url>           Target server base URL (default: http://localhost:3001)
  --json=<path>              Write structured JSON report to <path>
  --no-server                Fail if <base-url>/api/health is unreachable instead of spawning Next.js
  --prod                     Use "next start" if .next/BUILD_ID exists (default: "next dev")
  --report-only              Exit 0 even if product test assertions fail (still reports & screenshots)
  --strict                   Exit 1 on any test failure (default)
  -h, --help                 Show this help message
`);
}

function sanitizeId(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]+/g, '_');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

  const allTests = await discoverSuites(SUITES_DIR);
  const selectedTests = filterTests(allTests, {
    tier: opts.tier,
    includeSmoke: opts.includeSmoke,
    filter: opts.filter,
  });

  if (selectedTests.length === 0) {
    console.warn(
      `[e2e] No tests matched (tier=${opts.tier}, filter=${opts.filter || '*'}). Discovered ${allTests.length} total test(s).`
    );
  }

  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  let server = null;
  let browser = null;
  const results = [];

  if (selectedTests.length > 0) {
    try {
      console.log(`[e2e] Ensuring server at ${opts.baseUrl}...`);
      server = await ensureServer({
        baseUrl: opts.baseUrl,
        noServer: opts.noServer,
        prod: opts.prod,
        cwd: PROJECT_ROOT,
      });
      console.log(
        `[e2e] Server ready (${server.owned ? `spawned ${server.mode}, pid=${server.pid}` : 'attached external'}) at ${server.baseUrl}`
      );

      browser = await launchBrowser({ baseUrl: server.baseUrl });
      console.log(
        `[e2e] Headless Chrome CDP connected. Running ${selectedTests.length} test(s) (tier=${opts.tier})...\n`
      );

      for (const test of selectedTests) {
        const t0 = Date.now();
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        let status = 'PASS';
        let error = null;
        let screenshotPath = null;

        try {
          await test.run({
            page,
            browser,
            baseUrl: server.baseUrl,
            auth,
            checks,
            artifactsDir: ARTIFACTS_DIR,
            test,
          });
        } catch (err) {
          status = 'FAIL';
          error = {
            message: err?.message || String(err),
            stack: err?.stack || '',
          };
          const shotFile = path.join(ARTIFACTS_DIR, `${sanitizeId(test.id)}.png`);
          try {
            screenshotPath = await page.screenshot(shotFile);
          } catch {
            screenshotPath = null;
          }
        }

        const diagnostics = {
          consoleErrors: [...page.consoleErrors],
          pageErrors: [...page.pageErrors],
          http5xx: [...page.http5xx],
          networkFailed: [...page.networkFailed],
        };

        await page.close().catch(() => {});

        const durationMs = Date.now() - t0;
        const record = {
          id: test.id,
          tier: test.tier,
          feature: test.feature,
          name: test.name,
          file: test.file,
          tags: test.tags,
          status,
          durationMs,
          ...(screenshotPath ? { screenshot: path.relative(PROJECT_ROOT, screenshotPath) } : {}),
          ...(error ? { error } : {}),
          diagnostics,
        };
        results.push(record);

        const badge = status === 'PASS' ? 'PASS' : 'FAIL';
        console.log(`  [${badge}] ${test.id} (${test.tier}) — ${test.name} [${durationMs}ms]`);
        if (error) {
          console.log(`         Error: ${error.message.split('\n')[0]}`);
          if (screenshotPath) {
            console.log(`         Screenshot: ${path.relative(PROJECT_ROOT, screenshotPath)}`);
          }
        }
      }
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
      if (server) {
        await server.close().catch(() => {});
      }
    }
  }

  const finishedAt = new Date().toISOString();
  const durationMs = Date.now() - startMs;

  const byTier = {};
  for (const r of results) {
    if (!byTier[r.tier]) {
      byTier[r.tier] = { total: 0, passed: 0, failed: 0 };
    }
    byTier[r.tier].total++;
    if (r.status === 'PASS') byTier[r.tier].passed++;
    else byTier[r.tier].failed++;
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  const summary = {
    total: results.length,
    passed,
    failed,
    byTier,
    baseUrl: opts.baseUrl,
    mode: opts.reportOnly ? 'report-only' : 'strict',
  };

  const report = {
    summary,
    startedAt,
    finishedAt,
    durationMs,
    results,
  };

  if (opts.json) {
    const outPath = path.isAbsolute(opts.json) ? opts.json : path.resolve(PROJECT_ROOT, opts.json);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(`\n[e2e] JSON report written to ${path.relative(PROJECT_ROOT, outPath)}`);
  }

  console.log(`\n[e2e] Summary: ${passed}/${results.length} passed, ${failed} failed (${durationMs}ms)`);
  for (const [tierKey, counts] of Object.entries(byTier)) {
    console.log(`      Tier ${tierKey}: ${counts.passed}/${counts.total} passed`);
  }

  if (!opts.reportOnly && (failed > 0 || results.length === 0)) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(`[e2e] Fatal runner error: ${err?.stack || err?.message || String(err)}`);
  process.exit(1);
});
