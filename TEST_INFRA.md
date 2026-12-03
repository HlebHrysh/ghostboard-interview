# Ghostboard Browser E2E Test Infrastructure Specification (`e2e/`)

**Document Version:** 2.0.0  
**Date:** 2026-11-30  
**Target Runtime:** Linux / Node.js `v26+` (native ESM, `WebSocket`, `fetch`) + Headless Google Chrome (`--headless=new` via CDP)  
**Integrity Mode:** Opaque-Box Requirement-Driven E2E Testing  
**Authoritative Specifications:** `.agents/teamwork/ORIGINAL_REQUEST.md`, `PROJECT.md`, `.agents/teamwork/sub_orch_e2e_gen4/SCOPE.md`

> *Note:* This specification supersedes the legacy Desktop `vitest` mock specification (`v1.0.0` for `tests/e2e/`) and defines the live browser CDP E2E test harness under `e2e/` for the Ghostboard Next.js web application (`http://localhost:3001`).

---

## 1. Test Philosophy (Opaque-Box, Requirement-Driven)

1. **Zero Internal Coupling:** Tests in `e2e/suites/` are derived exclusively from `.agents/teamwork/ORIGINAL_REQUEST.md` (Requirements `R1`–`R3` and Acceptance Criteria) and `PROJECT.md` (Features `F1`–`F16` and Interface Contracts). Assertions inspect **observable browser behavior**: computed CSS properties (`backgroundColor`, `color`, `opacity`, `cursor`, `animationName`), sRGB relative luminance & WCAG 2.1 contrast ratios, bounding boxes & viewport containment, ARIA landmarks/roles/attributes, HTTP status codes, network/console cleanliness, and live DOM/state deltas triggered by real CDP mouse and keyboard events.
2. **Zero External Automation Dependencies:** `e2e/` uses only Node.js built-in modules (`node:child_process`, `node:fs`, `node:os`, `node:path`, `node:crypto`, `node:url`, `node:assert/strict`) plus Node 26 global `WebSocket` and `fetch`. Root `package.json` and `tsconfig.json` are never modified.
3. **Strict Isolation:** Every test runs inside its own ephemeral Chrome `BrowserContext` (`Target.createBrowserContext` + `Target.createTarget`) so cookies, `localStorage`, console logs, and network diagnostics never leak across tests.
4. **Copy Language Respect (R1):** Because Ghostboard intentionally uses multi-locale UI on marketing/auth/cabinet routes, Ukrainian-dominant copy on `/companion/[sessionId]` and `/scorecard/[slug]`, and EN or EN/UA copy on `/admin/*` and `/developer`, assertions validate copy preservation *per route category* rather than enforcing a single global language.

---

## 2. Feature Inventory & Tier Coverage Mapping (N = 16)

All 16 product features from `PROJECT.md § Feature Inventory` are mapped to the 4-tier E2E suite:

| # | Feature (from `PROJECT.md`) | Tier 1 (`>= 5`) | Tier 2 (`>= 5`) | Tier 3 (`>= 16` total) | Tier 4 (`>= 8` total) | Suite Milestone |
|---|-----------------------------|:---------------:|:---------------:|:----------------------:|:---------------------:|-----------------|
| **F1** | Deep-Black + Iridescent CSS Token System | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F2** | Global Shell, Canvases & Error Pages | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F3** | Shared Navigation, Footer & UI Primitives | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F4** | Landing Hero, Bento, Setup, FAQ, Pricing & Footer CTA | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F5** | Landing Showcase Overhaul (Replace Photos 1 & 2) | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F6** | Landing Overview Video Slot & Player | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F7** | Landing Answer-Check Simulator Preservation & Polish | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F8** | Copilot Live HUD & Photo 3 Overhaul | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F9** | Apple-Grade Bottom Control Dock & CommandPalette Wiring | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F10** | Interview Modals, Soundcheck & Onboarding Wizard | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F11** | Mobile Companion Teleprompter | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F12** | Auth, Pricing & Checkout Simulator Routes | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F13** | Download, Guide & Legal Pages | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F14** | Profile Cabinet, Settings, Scorecard & Mock Arena | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F15** | Admin Portal (`/admin/*`) & Functional Fixes | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |
| **F16** | Developer Workbench & Floating Dev/QA Docks | `>= 5` | `>= 5` | Cross-feature | Scenarios | E2E-2 (T1/T2), E2E-3 (T3/T4) |

---

## 3. Complete Route Matrix (31 `page.tsx` + `error.tsx` + `not-found.tsx`)

All routes under `src/app/` and their expected `src/proxy.ts` / Server Component / copy-language / env-gating behaviors:

| # | URL Path | Source File | Auth / Guard (`src/proxy.ts` & page) | Copy Language | Notes / Redirects / Setup |
|---|---|---|---|---|---|
| 1 | `/` | `src/app/page.tsx` | Public | Multi-locale (`useLocale`) | Re-exports `/landing`; `InteractiveHudSimulator` calls `POST /api/ai/dual-stream?demo=1` (requires session in `NODE_ENV=production`) |
| 2 | `/landing` | `src/app/landing/page.tsx` | Public | Multi-locale (`useLocale`) | `?debug=1` / `?preview=1` reveals dev demo-video dropzone when `src === null` |
| 3 | `/auth/login` | `src/app/auth/login/page.tsx` | Public | Multi-locale (`useLocale`) | Supports `?from=/path`, `?email=`, `?error=`, `?client=desktop` |
| 4 | `/auth/signup` | `src/app/auth/signup/page.tsx` | Public | Multi-locale (`useLocale`) | Supports `?from=/path`, `?email=`, `?error=` |
| 5 | `/pricing` | `src/app/pricing/page.tsx` | Public | Multi-locale (`useLocale`) | Calls `GET /api/billing/status`; accepts `?error=simulator_disabled` |
| 6 | `/checkout/simulator` | `src/app/checkout/simulator/page.tsx` | **Env-gated** | Multi-locale (`useLocale`) | `proxy.ts` redirects to `/pricing?error=simulator_disabled` unless `ENABLE_PROD_SIMULATOR=true` or `NEXT_PUBLIC_QA_MODE=true` (dev) |
| 7 | `/download` | `src/app/download/page.tsx` | Public (mounts `POST /api/companion/pair`) | Multi-locale (`useLocale`) | Unauthenticated mount receives expected `401` on `/api/companion/pair` and falls back to `/companion/live` QR; authenticated generates real token |
| 8 | `/guide` | `src/app/guide/page.tsx` | Public | Multi-locale (`useLocale`) | Interactive tabs (`audio`/`stealth`/`psychology`), OS tabs, `PreFlightDiagnosticWidget` |
| 9 | `/privacy` | `src/app/privacy/page.tsx` | Public | Multi-locale (`useLocale`) | Legal page (`LocaleContext`) |
| 10 | `/terms` | `src/app/terms/page.tsx` | Public | Multi-locale (`useLocale`) | Legal page (`LocaleContext`) |
| 11 | `/interview` | `src/app/interview/page.tsx` | **Protected** (`ghostboard_session`) | Mixed HUD (`useLocale` + HUD labels) | Unauth -> `/auth/login?from=/interview`; `free` with `trialQuestionsUsed >= 5` -> `<PaywallCard>`; supports `?modal=soundcheck\|profile\|companion`; `localStorage.ghostboard_audio_setup_done="true"` skips wizard |
| 12 | `/interview/dual-stream` | `src/app/interview/dual-stream/page.tsx` | **Protected** (`ghostboard_session`) | Redirect | Unauth -> `/auth/login?from=/interview/dual-stream`; Auth -> `redirect('/interview')` |
| 13 | `/companion` | `src/app/companion/page.tsx` | Public redirect | Redirect | Redirects to `/interview?modal=companion` (which then requires `ghostboard_session`) |
| 14 | `/companion/[sessionId]` | `src/app/companion/[sessionId]/page.tsx` | Public route / **Bearer token API** | **UA-dominant** | Invalid `sessionId` logs `401` on sync APIs and stays in `STANDBY`; real paired token from `POST /api/companion/pair` + synced Q&A renders full teleprompter + `HUD SYNC` |
| 15 | `/profile` | `src/app/profile/page.tsx` | **Protected** (`ghostboard_session`) | Multi-locale (`useLocale`) | Unauth -> `/auth/login?from=/profile`; supports `?tab=specialization\|cheat_sheet\|sessions\|security_billing` |
| 16 | `/cabinet` | `src/app/cabinet/page.tsx` | **Protected** (`ghostboard_session`) | Redirect | Unauth -> `/auth/login?from=/cabinet`; Auth -> `redirect('/profile')` |
| 17 | `/dashboard` | `src/app/dashboard/page.tsx` | **Protected** (`ghostboard_session`) | Redirect | Unauth -> `/auth/login?from=/dashboard`; Auth -> `redirect('/profile')` |
| 18 | `/settings` | `src/app/settings/page.tsx` | **Protected** (`ghostboard_session`) | Multi-locale (`useLocale`) | Unauth -> `/auth/login?from=/settings`; requires valid DB/memory session for `/api/sessions/me` & `/api/profile/context` |
| 19 | `/mock-interview` | `src/app/mock-interview/page.tsx` | **Protected + Plan-gated** | Multi-locale (`useLocale`) | `free` plan -> `<PaywallCard badge="PRO ARENA LOCKED" />`; `pro`/`lifetime` or `developer`/`admin` role -> `<ArenaViewUpgraded />` |
| 20 | `/sandbox` | `src/app/sandbox/page.tsx` | **Protected + Env/Role-gated** | Redirect | Redirects to `/` in prod unless simulator allowed; otherwise requires `ghostboard_session` + dev/admin -> `redirect('/mock-interview')` |
| 21 | `/scorecard` | `src/app/scorecard/page.tsx` | Public redirect | Redirect | Redirects to `/scorecard/<id>` if `localStorage.ghostboard_last_history_id` is set, else `/mock-interview` |
| 22 | `/scorecard/[slug]` | `src/app/scorecard/[slug]/page.tsx` | Public | **UA-dominant** (`HologramScorecard3D` uses `useLocale`) | Unknown slug renders `"Скоркард не знайдено або закрито"` (200); real slug from `POST /api/sessions/history` + `POST /api/sessions/share` renders full scorecard |
| 23 | `/developer` | `src/app/developer/page.tsx` | **Protected + RBAC** (`developer`\|`admin`) | EN | Non-dev user redirects to `/`; unauth -> `/auth/login?from=/developer` |
| 24 | `/admin/login` | `src/app/admin/login/page.tsx` | Public (admin gate exempt) | EN/UA mixed | Submits `POST /api/admin/auth`; supports `?from=/admin/...` |
| 25 | `/admin` | `src/app/admin/page.tsx` | **Admin-protected** (`ghostboard_admin_session`) | EN | Unauth -> `/admin/login?from=/admin`; renders `AdminDashboard` |
| 26 | `/admin/dashboard` | `src/app/admin/dashboard/page.tsx` | **Admin-protected** | Redirect | Unauth -> `/admin/login?from=/admin/dashboard`; Admin -> `redirect('/admin')` |
| 27 | `/admin/users` | `src/app/admin/users/page.tsx` | **Admin-protected** | EN | Unauth -> `/admin/login?from=/admin/users`; fetches `/api/admin/users` |
| 28 | `/admin/sessions` | `src/app/admin/sessions/page.tsx` | **Admin-protected** | EN/UA mixed | Unauth -> `/admin/login?from=/admin/sessions`; fetches `/api/admin/sessions` |
| 29 | `/admin/revenue` | `src/app/admin/revenue/page.tsx` | **Admin-protected** | EN | Unauth -> `/admin/login?from=/admin/revenue`; fetches `/api/admin/revenue` |
| 30 | `/admin/desktop` | `src/app/admin/desktop/page.tsx` | **Admin-protected** | EN/UA mixed | Unauth -> `/admin/login?from=/admin/desktop`; polls `/api/admin/desktop` every 5s when Auto-Refresh is enabled (close tab promptly to preserve 30/min limit) |
| 31 | `/admin/system` | `src/app/admin/system/page.tsx` | **Admin-protected** | EN/UA mixed | Unauth -> `/admin/login?from=/admin/system`; fetches `/api/admin/system` |
| E1 | *(App Error Boundary)* | `src/app/error.tsx` | Client render boundary | Multi-locale (`useLocale`) | Mounts on uncaught render throw; supports `reset()`, back, home link, copy error details |
| E2 | `/nonexistent-e2e-404` | `src/app/not-found.tsx` | Public (`404` status) | Multi-locale (`useLocale`) | Renders custom 404 screen; pressing `Enter` navigates to `/interview` |

---

## 4. Test Architecture (`e2e/`)

```text
e2e/
├── run.mjs                  # CLI entry point, lifecycle orchestrator, report & screenshot emitter
├── .artifacts/              # Failure PNGs (<sanitized-test-id>.png) and JSON reports
├── lib/
│   ├── cdp.mjs              # Pure Node 26 headless Chrome launcher & multiplexed CDP WebSocket client
│   ├── server.mjs           # /api/health prober, stale .next/dev/lock cleaner, Next.js process-group manager
│   ├── auth.mjs             # Opaque-box HTTP session bootstrap (Admin, Free, Dev+Pro, Companion, Scorecard)
│   ├── checks.mjs           # 9 opaque-box visual/layout/contrast/interaction/motion/runtime assertions
│   └── suites.mjs           # Deterministic discovery of e2e/suites/*.mjs + tier/filter resolution
└── suites/
    ├── smoke.mjs            # Tier 'smoke': harness & live browser self-test (SMOKE-01..SMOKE-05)
    ├── tier1-*.mjs          # E2E-2: Tier 1 feature coverage (>= 80 tests, >= 5 per F1..F16)
    ├── tier2-*.mjs          # E2E-2: Tier 2 boundary & corner cases (>= 80 tests, >= 5 per F1..F16)
    ├── tier3-*.mjs          # E2E-3: Tier 3 cross-feature combinations (>= 16 tests)
    └── tier4-*.mjs          # E2E-3: Tier 4 real-world E2E scenarios (>= 8 tests)
```

### Suite Contract (`e2e/suites/*.mjs`)

Every suite file exports `export const tests = [...]`, where each entry conforms to:

```js
{
  id: 'T1-F01-01',              // Unique string ID across all suites
  tier: '1',                    // 'smoke' | '1' | '2' | '3' | '4' (or number 1..4)
  feature: 'F1',                // Feature tag (e.g. 'F1'..'F16', 'Cross-Feature', 'Scenario')
  name: 'Human-readable description',
  tags: ['desktop', 'dark'],    // Searchable tags for --filter
  async run(ctx) {
    // ctx = { page, browser, baseUrl, auth, checks, artifactsDir, test }
  },
}
```

### `e2e/lib/cdp.mjs` Capabilities
- Launches `/usr/bin/google-chrome-stable` (override via `E2E_CHROME_BIN`) with `--headless=new --remote-debugging-port=0 --disable-gpu --no-first-run --no-default-browser-check --disable-background-networking --disable-renderer-backgrounding --mute-audio --user-data-dir=<ephemeral mkdtempSync>` (supports `E2E_CHROME_NO_SANDBOX=1` and auto-retries with `--no-sandbox` if container launch fails).
- Multiplexes CDP commands (`send(method, params, sessionId)`) and events over Node 26 built-in `WebSocket`.
- Isolates each test in its own `Target.createBrowserContext` + `Target.createTarget` + `Target.attachToTarget({ flatten: true })`, disposing both on `page.close()`.
- Automatically records per-page `consoleErrors`, `pageErrors`, `http5xx`, `httpErrors`, and `networkFailed`.
- Provides `goto`, `reload`, `setViewport`, `emulateReducedMotion`, `setCookies`, `clearCookies`, `eval`, `waitFor`, `click` (real `Input.dispatchMouseEvent`), `type` (`Input.insertText`), `pressKey` (`Input.dispatchKeyEvent`), `getComputedStyle`, `getBoundingBox`, `screenshot`, and `interceptRequests` (via `Fetch.enable`).
- Registers `exit`, `SIGINT`, and `SIGTERM` cleanup hooks to kill Chrome and delete temporary `user-data-dir` folders.

### `e2e/lib/server.mjs` Lifecycle
- Probes `${baseUrl}/api/health` with a `6000ms` per-request timeout (exceeding `/api/health`'s `2500ms` DB timeout + cold Turbopack route compilation). If `200` and `{ ready: true }`, attaches as `{ owned: false }` and never kills the external server.
- If the port is listening/warming (`503`, compile timeout, or transient socket reset), waits in a bounded warmup loop (`<= 15s` from `ensureServer` start) before failing, breaking early if the port closes (`ECONNREFUSED`).
- If `--no-server` is passed, fails fast immediately on connection refusal (`ECONNREFUSED`/`ENOTFOUND`), and throws after the bounded `<= 15s` warmup window if a listening server never reports `ready: true`.
- If `--no-server` is not passed and an external server remains listening/non-ready on the target port after warmup (even without `.next/dev/lock`), throws instead of spawning a conflicting second server.
- Cleans stale `.next/dev/lock` if its recorded PID is dead (`ESRCH`); if alive, waits up to `20s` for the existing server to become healthy.
- Defaults to `npx next dev -p <port>` (uses `npx next start -p <port>` only when `--prod` is passed AND `.next/BUILD_ID` exists, because `NODE_ENV=production` fails fast without `SESSION_SECRET` and blocks unauthenticated `?demo=1`).
- Spawns in a detached process group and kills only `-child.pid` on `close()`.

### `e2e/lib/checks.mjs` Opaque-Box Assertion Primitives
1. `assertCleanRuntime(page, { allowStatuses, allowConsolePatterns, allowNetworkFailedPatterns, ignoreBenignEventSourceClose, failOnAssetErrors })`
2. `assertDeepBlackCanvas(page, { maxLuminance: 0.045, minLightLuminance: 0.75, theme: 'auto' })`
3. `assertIridescentRgbAccents(page, { minAccentMatches: 1, maxSaturatedBlockRatio: 0.25, minMultiHueGradients: 0, minGradientHues: 2 })`
4. `assertLegibleContrast(page, { minNormalRatio: 4.5, minLargeRatio: 3.0 })` (handles `background-clip: text` gradient headings and Tailwind v4 color spaces)
5. `assertNoHorizontalOverflow(page, tolerancePx = 1)`
6. `assertNoOverlapsAndInViewport(page, selectors)`
7. `assertDisabledButtonLegibility(page, containerSelector = 'body', { minOpacity: 0.45, minContrast: 2.5 })`
8. `assertInteractiveControlCursorAndResponse(page, selector, verifyFn, opts)`
9. `assertReducedMotionAndPerfGuards(page, route, opts)`

---

## 5. CLI Reference & Exit Code Semantics

```bash
# Run smoke verification (Tier 'smoke') and write JSON report
node e2e/run.mjs --tier=smoke --json=e2e/.artifacts/smoke-report.json

# Run full Tier 1-4 gate (strict mode: exits 0 ONLY if 100% of tests pass)
node e2e/run.mjs --tier=all --json=e2e/.artifacts/e2e-report.json

# Run selected tiers or filtered subset against an already running server
node e2e/run.mjs --tier=1,2 --filter=F7 --no-server

# Diagnostic report-only mode while M1-M5 are still in flight (exits 0 even on assertion failures)
node e2e/run.mjs --tier=all --report-only --json=e2e/.artifacts/e2e-progress.json
```

| Flag | Default | Description |
|---|---|---|
| `--tier=<list>` | `all` | `smoke`, `1`, `2`, `3`, `4`, `all` (Tiers 1–4), or comma-separated (e.g. `1,2`) |
| `--include-smoke` | `false` | Also run `smoke` tests when `--tier=all` |
| `--filter=<pat>` | `""` | Case-insensitive substring or `/regex/` matched against `id`, `name`, `feature`, `file`, `tags` |
| `--base-url=<url>` | `http://localhost:3001` | Target origin (always use `localhost`, never `127.0.0.1`, for cookie/Origin parity) |
| `--json=<path>` | none | Writes structured JSON `{ summary, startedAt, finishedAt, durationMs, results }` |
| `--no-server` | `false` | Require pre-running healthy server instead of spawning Next.js |
| `--prod` | `false` | Start `next start` if `.next/BUILD_ID` exists |
| `--report-only` | `false` | Exit `0` even when product assertions fail (for pre-completion triage) |
| `--strict` | `true` | Exit `1` if any test fails or `0` tests match (default; required for Milestone M6 gate) |

**Failure Artifacts:** On any test failure, `e2e/run.mjs` captures `e2e/.artifacts/<sanitized-test-id>.png` and embeds `consoleErrors`, `pageErrors`, `http5xx`, `networkFailed`, and `error.stack` into the JSON report.

---

## 6. Auth Bootstrap & Rate-Limit Guidelines

`e2e/lib/auth.mjs` bootstraps sessions purely over HTTP against `http://localhost:3001` and caches them per runner invocation so rate limits are respected:

| Helper | Underlying API(s) | Rate Limit Constraint | Caching / Mitigation |
|---|---|---|---|
| `getAdminSession(baseUrl)` | `POST /api/admin/auth` (`ADMIN_PASSWORD` from env/`.env.local`/`.env`, never logged) | `5 req / 60s` (`admin_auth`) | Cached once per runner invocation; all `/api/admin/*` limited to `30 req / 60s` (close `/admin/desktop` tabs immediately) |
| `getFreeUserSession(baseUrl)` | `POST /api/auth/register` | `5 req / 60s` (`auth_register`) | Cached once per runner invocation; use `registerUser()` sparingly for dedicated quota/register tests |
| `createDevProSession(baseUrl)` | `registerUser()` + `POST /api/admin/users/:id/action` (`grant_pro`) + `PATCH /api/admin/users/:id/role` (`developer`) | `5/min` register + `30/min` admin | Cached once per runner invocation; unlocks `/interview`, `/mock-interview`, `/developer` |
| `createPairedCompanionToken(cookie, baseUrl)` | `POST /api/companion/pair` + `POST /api/ai/interview-sync` | `30/min` (`companion_pair`) | Generates valid `/companion/<token>` with seeded Q&A |
| `createSharedScorecardSlug(cookie, baseUrl)` | `POST /api/sessions/history` + `POST /api/sessions/share` | `15/min` (`session_share`) | Generates valid `/scorecard/<slug>` |

**`?demo=1` Answer-Check Rate Limit (`12 req / 3600s` & `5 req / 60s` backed by Upstash Redis):**
- Run **1–2 genuine live** `POST /api/ai/dual-stream?demo=1` SSE checks in Tier 1/Tier 4 to verify real server-side streaming end-to-end.
- For repeated stress, modifier, error-path, or boundary tests (Tier 2/Tier 3) hitting `/api/ai/dual-stream?demo=1`, use `page.interceptRequests(...)` (CDP `Fetch.enable`) to serve deterministic SSE streams (`telemetry`, `meta`, `chunk`, `complete`, `data: [DONE]`) or simulated `429`/`500` errors without exhausting the Upstash hourly quota.

---

## 7. Real-World Application Scenarios (Tier 4 Plan — `>= 8` Scenarios)

1. **S1 — New Visitor Landing Discovery & Answer-Check Journey:** Visit `/` at desktop & mobile, inspect Resend deep-black + iridescent aesthetic, switch `Desktop App` / `Web Workspace` & `Interactive Walkthrough` / `Overview Video` modes, submit a live `?demo=1` question in `InteractiveHudSimulator`, inspect X-Ray split curtain, toggle Light/Dark theme and language (`en` <-> `ua`).
2. **S2 — Signup -> Profile Setup -> Interview Launch & Trial Quota Boundary:** Register/bootstrap a Free user, complete profile specialization in `/profile`, launch `/interview`, dismiss/complete onboarding, run manual prompt + modifier dock interactions, and verify paywall gating when trial quota is exhausted.
3. **S3 — Pro/Developer Live Copilot HUD Full Session:** With `devProUser`, enter `/interview`, verify `[data-copilot-hud="true"]`, open `CommandPalette` (`Ctrl/Cmd+K`), focus manual input (`/`), run Soundcheck modal, trigger Answer -> Refine (`[1]`–`[4]`) -> Freeze (`Space`) -> Panic Shield (`Alt+H` & restore) -> Focus (`Tab`).
4. **S4 — Multi-Device Companion Pairing & Teleprompter Sync:** Pair via `POST /api/companion/pair`, open `/companion/<token>` on mobile viewport (`390x844`), verify UA teleprompter cards, `HUD SYNC`, OLED black toggle, and Mirror mode without 401 errors.
5. **S5 — Mock Interview Arena -> Shared Public Scorecard:** With `devProUser`, navigate `/mock-interview` (verify Arena unlocks vs `free` user Paywall), create/share session, navigate `/scorecard/<slug>` (and invalid slug fallback) and verify UA scorecard metrics.
6. **S6 — Pricing, Env-Gated Checkout Simulator & Utility Routes:** Traverse `/pricing`, verify `/checkout/simulator` env guard behavior, inspect `/download` (unauth fallback vs auth QR), `/guide` interactive tabs & diagnostics, `/privacy`, `/terms`, and `/nonexistent-e2e-404`.
7. **S7 — Admin Command Vault End-to-End Operations:** Unauthenticated `/admin/*` redirects to `/admin/login`; sign in as admin, inspect `/admin` metrics + search/filter dropdowns, `/admin/users`, `/admin/sessions`, `/admin/revenue`, `/admin/desktop` (custom dialog vs native confirm), `/admin/system`, and verify redirect `/admin/dashboard` -> `/admin`.
8. **S8 — Developer Workbench, Floating Docks & Reduced-Motion Accessibility Audit:** With `devProUser`, inspect `/developer` and `DeveloperDock` across `/` and `/interview` at both `1440x900` and `390x844` ensuring zero overlap with `StealthCommandDock`, and verify `prefers-reduced-motion: reduce` across key routes.

---

## 8. Coverage Thresholds

| Tier | Description | Minimum Required Cases |
|---|---|---|
| **Tier 1** | Feature Coverage (`>= 5` per feature `F1`–`F16`) | **>= 80** |
| **Tier 2** | Boundary & Corner Cases (`>= 5` per feature `F1`–`F16`) | **>= 80** |
| **Tier 3** | Cross-Feature Combinations | **>= 16** |
| **Tier 4** | Real-World Application Scenarios | **>= 8** |
| **Total (Tiers 1–4)** | Full Opaque-Box Gate (`node e2e/run.mjs --tier=all`) | **>= 184** |
