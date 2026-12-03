# Project: Ghostboard Frontend Redesign (Resend Void + Iridescent RGB + Apple Tactile Controls)

## Architecture
Ghostboard is a Next.js 16.3.4 (App Router, `src/proxy.ts`), React 19.2.8, Tailwind CSS v4 (`@tailwindcss/postcss`, configured in `src/app/globals.css`), Framer Motion 13.4, Lucide React 1.41, and Sonner 2.0.8 web application running on `http://localhost:3001`.

The redesign establishes a single cohesive visual and interaction architecture across all 30 `page.tsx` routes + `error.tsx` + `not-found.tsx`:
1. **Resend-Inspired Deep-Black + Iridescent Prism Design System (`M1`)**:
   - True void black canvas (`#000000` / `#050507`), dark obsidian surfaces (`#09090b`, `#141517`, `#191b1e`), icy crystalline hairlines (`rgba(176, 199, 217, 0.14)` / `rgba(215, 239, 248, 0.28)`), and controlled multi-stop iridescent RGB prism highlights (`#ff5959`, `#ffb347`, `#00d294`, `#3080ff`, `#8d54ff`, `#f6339a` at restrained fill opacity and crisp 1px masked border beams).
   - Preserves `html[data-theme="light"]` coherence, `prefers-reduced-motion`, `prefers-reduced-transparency`, and `isCopilotPerformanceRoute` CPU/frame-rate guards.
2. **Apple-Grade Tactile Controls (`M1`, `M2`, `M3`, `M4`, `M5`)**:
   - Specular top 1px rim (`inset 0 1px 0.5px rgba(255,255,255,0.22)`), weighted bottom inner shadow, frosted liquid-glass surfaces (`backdrop-blur-2xl saturate-150`), tuned spring press physics (`stiffness: 350, damping: 28, mass: 0.6`), legible disabled states (never washed-out `opacity-35`), `cursor-pointer` on every interactive control, and zero dead/stubbed handlers.
3. **Landing Page Showcase Overhaul & Answer-Check Preservation (`M2`)**:
   - Eliminates Photo 1 (`TokenBucketLimiter` Redis/Lua TypeScript code snippet) and Photo 2 (12 fat red `gb-wave-bar` capsule pills).
   - Replaces them with 6 intuitive, interactive walkthrough scenes explaining Ghostboard in 2 seconds + a clean 16:9 `Overview Video` player/slot integrated with `/api/demo-videos`.
   - Preserves 100% of `InteractiveHudSimulator` answer-checking (`POST /api/ai/dual-stream?demo=1`, `startSmoothPacer`, `@shared/answerParser`, `SpeechRecognition`, `queuedQueries` freeze queue, hotkeys, X-Ray `--split` curtain).
4. **Live Copilot HUD, Dock, Companion, Subpages & Admin (`M3`, `M4`, `M5`)**:
   - Fixes Photo 3 HUD & dock issues (replaces stark white Step 3 block, upgrades dock & modifier legibility, wires `CommandPalette`, fixes `PiP` font rendering, fixes mobile dock overlap, fixes `SoundCheckModal.tsx:594` broken class, fixes `CandidateProfileModal` mobile tab overflow, wires `AdminHeader` `onRefresh` + `/admin/desktop` title, replaces native `confirm()` in `/admin/desktop`, fixes `AdminDashboard` dropdown clipping).
   - Strictly preserves each page's existing UI copy language (R1).

---

## Feature Inventory
Every feature discovered in the Step 0 Survey (Explorers 1, 2, 3) is assigned to a milestone below. Zero unassigned features.

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Deep-Black + Iridescent CSS Token System | Unify `src/app/globals.css` onto `#000000`/`#050507`/`#141517`/`#191b1e`, icy hairlines, iridescent prism accents, Apple tactile CSS primitives, remove global crimson `h1/h2/h3` override, preserve `data-theme="light"` & reduced-motion/perf guards | M1 | Explorer 1, 2 |
| 2 | Global Shell, Canvases & Error Pages | Redesign `layout.tsx`, `BlackHoleCanvas`, `SubpageStripesContainer`, `MonochromeStripesCanvas`, `singularity/CommandPalette`, `FloatingThemeToggle`, `error.tsx`, `not-found.tsx` | M1 | Explorer 1, 2 |
| 3 | Shared Navigation, Footer & UI Primitives | Upgrade `UnifiedNavbar`, `ResendMegaMenu`, `LangDropdown`, `ThemeToggle`, `UnifiedFooter`, `LuminousBorderCard`, `SpotlightCard`, `SpatialSquircleBadge`, `PaywallCard` with Apple tactile controls & iridescent dark surfaces | M1 | Explorer 1, 2, 3 |
| 4 | Landing Hero, Bento, Setup, FAQ, Pricing & Footer CTA | Redesign `LandingHero`, `GhostDetective3D` aura themes, `EngineeringBentoGrid` (removing duplicated `gb-wave-bar` red pills on lines 410–418), `SetupStepsSection`, `NoBsFaqSection`, `TransparentPricingSection`, `FooterSmartCta`, `landing/page.tsx` skeletons | M2 | Explorer 1, 2 |
| 5 | Landing Showcase Overhaul (Replace Photos 1 & 2) | Replace `TokenBucketLimiter` code snippet (Photo 1) & 12 fat red pill equalizer bars (Photo 2) in `ProductVideoShowcase.tsx` with 6 intuitive interactive scenes (Desktop & Web tracks) | M2 | Explorer 1, 2 |
| 6 | Landing Overview Video Slot & Player | Add clean `Interactive Walkthrough` / `Overview Video` mode switcher and 16:9 Apple-styled video player/poster slot wired to `/api/demo-videos` & `src/lib/demoVideos.ts` | M2 | Explorer 1, 2 |
| 7 | Landing Answer-Check Simulator Preservation & Polish | Upgrade `InteractiveHudSimulator.tsx` surfaces & Apple-grade tactile controls while preserving 100% of `/api/ai/dual-stream?demo=1` SSE, `startSmoothPacer`, `@shared/answerParser`, `SpeechRecognition`, `queuedQueries`, hotkeys, and X-Ray `--split` curtain | M2 | Explorer 1, 2 |
| 8 | Copilot Live HUD & Photo 3 Overhaul | Redesign `DualStreamCopilot.tsx`: deep-black iridescent panes, replace stark `#F8FAFC` Step 3 block, fix `PiP` font (`P1P`), fix `Enter ↵` `type="submit"`, fix Options popover mobile width, fix mobile dock clearance, resolve `/interview` UA/EN copy split while preserving intended HUD language | M3 | Explorer 1, 3 |
| 9 | Apple-Grade Bottom Control Dock & CommandPalette Wiring | Redesign `StealthCommandDock.tsx` (Apple liquid-glass dock, crisp legible disabled modifiers `1–4`, spring press, clean prop contract) and wire `CommandPalette.tsx` (`Ctrl/Cmd+K` opens palette, `/` focuses manual input) | M3 | Explorer 1, 3 |
| 10 | Interview Modals, Soundcheck & Onboarding Wizard | Fix `SoundCheckModal.tsx:594` missing `bg-gradient-to-r`, fix `CandidateProfileModal` 4-tab mobile overflow, add `cursor-pointer` & mobile grid fix in `AudioSetupWizard`, upgrade `StealthHistoryDrawer`, `DocumentPiPPrompter`, `CompanionQRModal`, `TrialLimitModal`, `FluidAudioWaveform` | M3 | Explorer 2, 3 |
| 11 | Mobile Companion Teleprompter | Upgrade `/companion/[sessionId]` controls to Apple-grade tactile spring controls while preserving OLED `#000000` mode, Mirror mode, and existing Ukrainian copy | M3 | Explorer 1, 2, 3 |
| 12 | Auth, Pricing & Checkout Simulator Routes | Redesign `/auth/login`, `/auth/signup`, `/pricing`, `/checkout/simulator` (remove off-palette `amber-*`, `#0D0D12`, pinkish-white pills, crimson-only accents) with Apple tactile forms/dialogs | M4 | Explorer 1, 2 |
| 13 | Download, Guide & Legal Pages | Redesign `/download`, `SmartDownloadButton`, `/guide`, `PreFlightDiagnosticWidget`, `/privacy`, `/terms` (preserve 10-locale copy & interactive diagnostics/QR pairing) | M4 | Explorer 1, 2 |
| 14 | Profile Cabinet, Settings, Scorecard & Mock Arena | Redesign `/profile`, `src/components/cabinet/*`, `SubscriptionStatusCard`, `CVBattleCards`, `/settings`, `/scorecard`, `/scorecard/[slug]` (preserve UA copy), `/mock-interview`, `ArenaViewUpgraded`, `SeniorRubricTrapView`, `src/components/arena/*` | M4 | Explorer 1, 2, 3 |
| 15 | Admin Portal (`/admin/*`) & Functional Fixes | Redesign `/admin`, `/admin/login`, `/admin/users`, `/admin/sessions`, `/admin/revenue`, `/admin/desktop`, `/admin/system`, `AdminSidebar`, `AdminHeader`, `AdminDashboard`; wire `AdminHeader` `onRefresh` + `/admin/desktop` title; replace native `confirm()` in `admin/desktop`; fix `AdminDashboard` menu clipping & click-outside; add `cursor-pointer`; preserve existing EN and EN/UA copy | M5 | Explorer 1, 3 |
| 16 | Developer Workbench & Floating Dev/QA Docks | Redesign `/developer` and ensure `DeveloperDock` / `QaTestDock` avoid overlapping `StealthCommandDock` on `/interview` across laptop & mobile viewports | M5 | Explorer 1, 3 |
| 17 | Opaque-Box E2E Test Suite (Tiers 1–4) | Independent requirement-driven browser E2E suite verifying all 30 routes (desktop + mobile), palette/contrast, landing showcase & video slot, answer-check flow, and every interactive HUD/dock/admin control (`TEST_READY.md`) | E2E Track | Project Pattern |
| 18 | Final Milestone: E2E Pass (Tiers 1–4) + Adversarial Hardening (Tier 5) | Pass 100% of E2E Tiers 1–4 + `tsc`/`lint`/`build`/`vitest run`, then run Tier 5 white-box adversarial coverage hardening loop | M6 | Project Pattern |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Design System, App Shell & Apple Primitives | `globals.css`, `layout.tsx`, background canvases, navbar/footer, shared UI primitives, `error.tsx`, `not-found.tsx` | none | DONE (`sub_orch_m1_gen4` Gate PASS; 25+ M1 files, `SMOKE-01..05` 5/5 PASS) |
| M2 | Landing Page, Showcase Overhaul & Answer-Check | `src/components/home/*`, `src/app/landing/page.tsx`, `src/app/page.tsx`, `src/lib/demoVideos.ts` | M1 | IN_PROGRESS (ba2bb87c-ec8b-4997-af02-7da21978b137) |
| M3 | Copilot Live HUD, Control Dock, Modals & Companion | `src/components/interview/*`, `CandidateProfileModal.tsx`, `AudioSetupWizard.tsx`, `src/app/interview/page.tsx`, `src/app/companion/[sessionId]/page.tsx` | M1 | IN_PROGRESS (c0786419-329e-4d45-a22fbfeadbe2) |
| M4 | Subpages: Auth, Pricing, Utility, Profile, Settings, Scorecard, Arena | `/auth/*`, `/pricing`, `/checkout/simulator`, `/download`, `/guide`, `/privacy`, `/terms`, `/profile`, `cabinet/*`, `/settings`, `/scorecard/*`, `/mock-interview`, `arena/*` | M1 | IN_PROGRESS (1697a19d-e543-4ff8-9988-08ea59e5e077) |
| M5 | Admin Portal & Developer/QA Docks | `/admin/*`, `src/components/admin/*`, `/developer`, `DeveloperDock`, `QaTestDock` | M1 | IN_PROGRESS (22dd537f-c00a-4bf7-84d8-92f407b259f5) |
| E2E | E2E Testing Track (Opaque-Box Browser Suite) | Requirement-driven browser E2E test harness + Tiers 1–4 tests + `TEST_INFRA.md` + `TEST_READY.md` | none (runs in parallel) | IN_PROGRESS (sub_orch_e2e_gen4) |
| M6 | Final Milestone: E2E Verification & Tier 5 Hardening | Phase 1: Tiers 1–4 E2E pass + `tsc`/`lint`/`build`/`test`; Phase 2: Tier 5 adversarial hardening | M2, M3, M4, M5, E2E | PLANNED |

---

## Interface Contracts

### 1. Design Token & CSS Contract (`M1` -> `M2..M5` via `src/app/globals.css`)
- **Canvas & Surfaces**:
  - `--gb-void: #000000` (primary page void)
  - `--gb-canvas: #050507` (subtle radial backdrop)
  - `--gb-surface-1: #09090b` / `rgba(20, 21, 23, 0.88)` (cards, panes)
  - `--gb-surface-2: #141517` / `#191b1e` (raised nested surfaces, inputs)
  - `--gb-glass-dock: rgba(12, 13, 17, 0.82)` (`backdrop-filter: blur(24px) saturate(180%)`)
- **Hairline Borders**:
  - `--gb-border-subtle: rgba(176, 199, 217, 0.14)`
  - `--gb-border-highlight: rgba(215, 239, 248, 0.28)`
- **Iridescent / RGB Accents**:
  - Controlled multi-stop prism gradient (`#ff5959` -> `#ffb347` -> `#00d294` -> `#3080ff` -> `#8d54ff` -> `#f6339a`) used ONLY for thin 1px border beams, subtle ambient halos (`0.06–0.14` alpha), and active indicator accents — never garish saturated blocks.
  - Semantic status tokens: `--gb-status-live: #00d294`, `--gb-status-record: #fb2c36`, `--gb-status-info: #38bdf8`, `--gb-status-warn: #f99c00`.
- **Apple-Grade Tactile CSS Classes** (exported in `globals.css`):
  - `.gb-apple-pill`: Tactile pill button with `inset 0 1px 0.5px rgba(255,255,255,0.22)`, `inset 0 -1px 1px rgba(0,0,0,0.55)`, crisp border, `cursor-pointer`, smooth `active:scale-[0.97]`, and legible disabled contrast (`opacity: 0.52`, high-contrast icon/label).
  - `.gb-apple-primary`: High-contrast obsidian/platinum primary button with Resend halo shadow + top specular highlight + subtle iridescent hover rim.
  - `.gb-apple-dock`: Floating liquid-glass dock container with top rim light and deep ambient shadow.
  - `.gb-iridescent-card`: Deep obsidian card (`#09090b`/`#141517`) with subtle top specular hairline and optional 1px masked iridescent rim on hover/active.
  - `.gb-iridescent-beam`: 1px masked `conic-gradient` / `linear-gradient` prism border accent (respects `prefers-reduced-motion`).
- **Light Theme & Perf Invariants**:
  - Keep `html[data-theme="light"]` readable and coherent across marketing/subpages.
  - Remove global `h1, h2, h3` crimson gradient wash (`globals.css:1616`), replacing it with crisp platinum-silver specular display typography (`.gb-display-heading`).
  - Preserve `[data-copilot-hud]` / `isCopilotPerformanceRoute` performance optimizations (avoid heavy continuous blur/paint loops during live audio capture).

### 2. Landing Showcase & Video Slot Contract (`M2`)
- `src/lib/demoVideos.ts` & `GET /api/demo-videos` remain backward-compatible (`desktop` & `web` tracks with chapter timestamps `00:00`, `00:25`, `00:50` / `00:00`, `00:20`, `00:45`).
- `ProductVideoShowcase.tsx` MUST expose:
  - Track switcher (`Desktop App` / `Web Workspace`)
  - View mode switcher (`Interactive Walkthrough` / `Overview Video`)
  - 6 intuitive walkthrough scenes (zero TypeScript/Redis code snippets, zero `gb-wave-bar` fat red pill bars)
  - 16:9 Overview Video player/slot (`aspect-video`) that plays `/videos/demos/*.mp4` when present or shows a clean Apple-grade Overview Video poster slot when `src === null` (with dev-only local dropzone behind `?debug=1`/`?preview=1`).

### 3. Answer-Check Contract (`M2` — `InteractiveHudSimulator.tsx`)
- Must keep `POST /api/ai/dual-stream?demo=1` SSE streaming (`telemetry`, `meta`, `chunk`, `complete`, `error`, `[DONE]`), `startSmoothPacer`, `@shared/answerParser`, `SpeechRecognition`, `queuedQueries` freeze queue, hotkeys (`Ctrl+K`, `/`, `Ctrl+M`, `Space`, `1`–`5`, `Esc`), and `--split` X-Ray curtain 100% functional.

### 4. HUD, Dock & Admin Functional Contracts (`M3`, `M5`)
- `DualStreamCopilot.tsx` <-> `CommandPalette.tsx`: `Ctrl/Cmd+K` opens `CommandPalette` (and `/` focuses manual input; clicking `Ctrl/⌘ K команди` chip also opens `CommandPalette`).
- `StealthCommandDock.tsx`: Clean props interface (no dead ignored props) + tactile Apple controls + legible disabled states + mobile bottom clearance (`pb-32 sm:pb-28` on `<main>`).
- `LayoutContent.tsx` <-> `AdminHeader.tsx`: Wire `onRefresh` event/callback or clean refresh action + add `/admin/desktop` to `ROUTE_TITLES`.
- `admin/desktop/page.tsx`: Replace native `confirm()` with accessible in-app modal/dialog.

---

## Code Layout (Exclusive Write Ownership Per Milestone)

- **M1 owns**:
  - `src/app/globals.css`, `src/app/layout.tsx`, `src/app/error.tsx`, `src/app/not-found.tsx`
  - `src/components/singularity/BlackHoleCanvas.tsx`, `src/components/singularity/CommandPalette.tsx`
  - `src/components/ui/**` (all shared UI components under `src/components/ui/`)
- **M2 owns**:
  - `src/app/page.tsx`, `src/app/landing/page.tsx`
  - `src/components/home/**` (`LandingHero.tsx`, `ProductVideoShowcase.tsx`, `InteractiveHudSimulator.tsx`, `EngineeringBentoGrid.tsx`, `SetupStepsSection.tsx`, `NoBsFaqSection.tsx`, `TransparentPricingSection.tsx`, `FooterSmartCta.tsx`, `GhostDetective3D.tsx`, etc.)
  - `src/lib/demoVideos.ts`
- **M3 owns**:
  - `src/app/interview/page.tsx`, `src/app/companion/[sessionId]/page.tsx`
  - `src/components/interview/**` (`DualStreamCopilot.tsx`, `StealthCommandDock.tsx`, `CommandPalette.tsx`, `SoundCheckModal.tsx`, `StealthHistoryDrawer.tsx`, `DocumentPiPPrompter.tsx`, `CompanionQRModal.tsx`, `TrialLimitModal.tsx`, `FluidAudioWaveform.tsx`)
  - `src/components/CandidateProfileModal.tsx`, `src/components/onboarding/AudioSetupWizard.tsx`
- **M4 owns**:
  - `src/app/auth/**`, `src/app/pricing/page.tsx`, `src/app/checkout/simulator/page.tsx`, `src/app/download/page.tsx`, `src/app/guide/**`, `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, `src/app/profile/page.tsx`, `src/app/settings/page.tsx`, `src/app/scorecard/**`, `src/app/mock-interview/**`
  - `src/components/download/**`, `src/components/cabinet/**`, `src/components/arena/**`, `src/components/SubscriptionStatusCard.tsx`, `src/components/CVBattleCards.tsx`
- **M5 owns**:
  - `src/app/admin/**`, `src/app/developer/page.tsx`
  - `src/components/admin/**`, `src/components/dev/DeveloperDock.tsx`, `src/components/qa/QaTestDock.tsx`
- **E2E Track owns**:
  - `TEST_INFRA.md`, `TEST_READY.md`, and new E2E test suite files under `e2e/` (or `tests/e2e-redesign/`) — must NOT modify application `src/` files.
