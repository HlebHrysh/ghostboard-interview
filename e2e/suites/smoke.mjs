import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export const tests = [
  {
    id: 'SMOKE-01',
    tier: 'smoke',
    feature: 'Infrastructure',
    name: 'GET /api/health and GET /api/demo-videos return valid 200 JSON contracts',
    tags: ['smoke', 'api', 'health', 'demo-videos'],
    async run({ baseUrl }) {
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200, `Expected /api/health HTTP 200, got ${healthRes.status}`);
      const health = await healthRes.json();
      assert.equal(typeof health.ok, 'boolean', 'health.ok must be boolean');
      assert.equal(health.ready, true, 'health.ready must be true');
      assert.ok(health.services && typeof health.services === 'object', 'health.services object missing');
      assert.ok('geminiAi' in health.services, 'health.services.geminiAi missing');
      assert.ok('deepgramStt' in health.services, 'health.services.deepgramStt missing');
      assert.ok('storage' in health.services, 'health.services.storage missing');

      const videosRes = await fetch(`${baseUrl}/api/demo-videos`);
      assert.equal(videosRes.status, 200, `Expected /api/demo-videos HTTP 200, got ${videosRes.status}`);
      const videos = await videosRes.json();
      assert.ok(videos.desktop && typeof videos.desktop === 'object', 'videos.desktop missing');
      assert.ok(videos.web && typeof videos.web === 'object', 'videos.web missing');
      assert.ok('src' in videos.desktop && 'poster' in videos.desktop, 'videos.desktop shape invalid');
      assert.ok('src' in videos.web && 'poster' in videos.web, 'videos.web shape invalid');
    },
  },

  {
    id: 'SMOKE-02',
    tier: 'smoke',
    feature: 'Landing & Shell',
    name: 'Desktop (1440x900) "/" renders cleanly with deep-black canvas, RGB accents, zero overflow, and screenshot',
    tags: ['smoke', 'desktop', 'visual', 'landing'],
    async run({ page, baseUrl, checks, artifactsDir }) {
      await page.setViewport(1440, 900);
      const nav = await page.goto(`${baseUrl}/`, { waitUntil: 'load' });
      assert.equal(nav.status, 200, `Expected "/" HTTP 200, got ${nav.status}`);

      await page.waitFor('main');
      await checks.assertCleanRuntime(page);
      await checks.assertDeepBlackCanvas(page, { theme: 'dark', maxLuminance: 0.045 });
      await checks.assertIridescentRgbAccents(page, { minAccentMatches: 1 });
      await checks.assertNoHorizontalOverflow(page, 1);

      const shotPath = path.join(artifactsDir, 'smoke-desktop-home.png');
      const written = await page.screenshot(shotPath);
      const stat = fs.statSync(written);
      assert.ok(stat.size > 1024, `Screenshot ${written} unexpectedly small (${stat.size} bytes)`);
    },
  },

  {
    id: 'SMOKE-03',
    tier: 'smoke',
    feature: 'Responsive Layout',
    name: 'Mobile (390x844 and 320x568) "/" maintains zero horizontal overflow and zero landmark overlaps',
    tags: ['smoke', 'mobile', 'responsive'],
    async run({ page, baseUrl, checks }) {
      await page.setViewport(390, 844, { isMobile: true, hasTouch: true });
      const nav = await page.goto(`${baseUrl}/`, { waitUntil: 'load' });
      assert.equal(nav.status, 200, `Expected "/" HTTP 200 on mobile, got ${nav.status}`);
      await page.waitFor('main');

      await checks.assertCleanRuntime(page);
      await checks.assertNoHorizontalOverflow(page, 1);
      await checks.assertNoOverlapsAndInViewport(page, ['header', 'main h1']);

      await page.setViewport(320, 568, { isMobile: true, hasTouch: true });
      await new Promise((r) => setTimeout(r, 150));
      await checks.assertNoHorizontalOverflow(page, 1);
      await checks.assertNoOverlapsAndInViewport(page, ['header', 'main h1']);
    },
  },

  {
    id: 'SMOKE-04',
    tier: 'smoke',
    feature: 'Interactive Controls & Motion',
    name: 'ThemeToggle, LangDropdown, FAQ accordion respond to real clicks and reduced-motion disables decorative CSS animations',
    tags: ['smoke', 'interaction', 'theme', 'i18n', 'reduced-motion'],
    async run({ page, baseUrl, checks }) {
      await page.setViewport(1440, 900);
      await page.goto(`${baseUrl}/`, { waitUntil: 'load' });
      await page.waitFor('header');

      const initialTheme = await page.eval(() => document.documentElement.dataset.theme || 'dark');
      const themeToggleSel = 'header button[aria-label*="theme" i]';

      await checks.assertInteractiveControlCursorAndResponse(
        page,
        themeToggleSel,
        async (p) => {
          const next = await p.eval(() => document.documentElement.dataset.theme || 'dark');
          return next !== initialTheme ? next : false;
        }
      );

      // Verify light canvas & cinema-stage protection if flipped to light
      const afterToggleTheme = await page.eval(() => document.documentElement.dataset.theme || 'dark');
      if (afterToggleTheme === 'light') {
        await checks.assertDeepBlackCanvas(page, { theme: 'light' });
      }

      // Restore original theme
      await checks.assertInteractiveControlCursorAndResponse(
        page,
        themeToggleSel,
        async (p) => {
          const restored = await p.eval(() => document.documentElement.dataset.theme || 'dark');
          return restored === initialTheme ? restored : false;
        }
      );

      // LangDropdown open + Escape close
      const langBtnSel =
        'header button[aria-label*="language" i], header button[aria-label*="Мова" i], header button[aria-haspopup="dialog"]';
      await checks.assertInteractiveControlCursorAndResponse(
        page,
        langBtnSel,
        async (p) => {
          return p.eval((s) => document.querySelector(s)?.getAttribute('aria-expanded') === 'true', langBtnSel);
        }
      );
      await page.pressKey('Escape');
      await page.waitFor(
        (s) => document.querySelector(s)?.getAttribute('aria-expanded') !== 'true',
        { timeoutMs: 3000, args: [langBtnSel] }
      );

      // FAQ accordion click delta (q1 starts open by default, q2 starts closed)
      const faqTriggerSel = '#faq-trigger-q2';
      const prevExpanded = await page.eval(
        (s) => document.querySelector(s)?.getAttribute('aria-expanded') === 'true',
        faqTriggerSel
      );
      await checks.assertInteractiveControlCursorAndResponse(
        page,
        faqTriggerSel,
        async (p) => {
          return p.eval(
            (s, wasOpen) => {
              const btn = document.querySelector(s);
              const panel = document.querySelector('#faq-panel-q2');
              const isOpenNow = btn?.getAttribute('aria-expanded') === 'true';
              return isOpenNow !== wasOpen && panel?.getAttribute('data-open') === String(isOpenNow);
            },
            faqTriggerSel,
            prevExpanded
          );
        }
      );

      // Reduced motion emulation
      await checks.assertReducedMotionAndPerfGuards(page, '/');
      await checks.assertCleanRuntime(page);
    },
  },

  {
    id: 'SMOKE-05',
    tier: 'smoke',
    feature: 'Auth & Proxy Guard',
    name: 'Unauthenticated /profile redirects to /auth/login?from=/profile; CDP-injected session cookie loads /profile with 200',
    tags: ['smoke', 'auth', 'proxy'],
    async run({ page, baseUrl, auth, checks }) {
      await page.setViewport(1440, 900);

      // 1. Unauthenticated access must redirect via src/proxy.ts
      const unauthNav = await page.goto(`${baseUrl}/profile`, { waitUntil: 'load' });
      const parsedUnauth = new URL(unauthNav.url);
      assert.equal(
        parsedUnauth.pathname,
        '/auth/login',
        `Expected unauthenticated /profile to redirect to /auth/login, got ${unauthNav.url}`
      );
      assert.equal(
        parsedUnauth.searchParams.get('from'),
        '/profile',
        `Expected redirect query ?from=/profile, got ${unauthNav.url}`
      );

      // 2. Authenticated access via real HTTP bootstrap + CDP Network.setCookie
      const userSession = await auth.getFreeUserSession(baseUrl);
      page.clearDiagnostics();
      await page.setCookies(userSession.cdpCookie);

      const authNav = await page.goto(`${baseUrl}/profile`, { waitUntil: 'networkidle' });
      const parsedAuth = new URL(authNav.url);
      assert.equal(
        parsedAuth.pathname,
        '/profile',
        `Expected authenticated session to stay on /profile, got ${authNav.url}`
      );
      assert.equal(authNav.status, 200, `Expected authenticated /profile HTTP 200, got ${authNav.status}`);

      await page.waitFor(() => (document.body?.innerText || '').trim().length > 40, { timeoutMs: 10000 });
      await checks.assertCleanRuntime(page);
    },
  },
];
