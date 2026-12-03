import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoundedCache } from '../boundedCache';
import { getGuideTranslations, GUIDE_I18N } from '../guideI18n';
import { getTranslations, TRANSLATIONS } from '../i18n';
import {
  getSystemPagesI18n,
  resolvePaywallCopy,
  resolveUiLocaleKey,
} from '../systemPagesI18n';

const ROOT = path.resolve(__dirname, '../../..');
const CYRILLIC_RE = /[\u0400-\u04FF]/;

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      collectStrings(v, out);
    }
  }
  return out;
}

describe('Sprint 4 — Stream A: BoundedCache, Redis Backing & i18n Cleanup', () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.doUnmock('@upstash/redis');
    vi.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  describe('1. BoundedCache (LRU + TTL + Hooks)', () => {
    it('evicts least-recently-used entries when maxEntries is exceeded and promotes on get()', () => {
      const cache = new BoundedCache<string, number>({ maxEntries: 3 });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      // Promote 'a' to MRU via get(), while peek('b') should NOT promote 'b'
      expect(cache.get('a')).toBe(1);
      expect(cache.peek('b')).toBe(2);

      // Adding 'd' must evict 'b' (now LRU)
      cache.set('d', 4);
      expect(cache.size).toBe(3);
      expect(cache.has('b')).toBe(false);
      expect(cache.get('a')).toBe(1);
      expect(cache.get('c')).toBe(3);
      expect(cache.get('d')).toBe(4);
    });

    it('expires entries after ttlMs and distinguishes silent vs hooked mutations', () => {
      vi.useFakeTimers();
      vi.setSystemTime(10_000);

      const sets: string[] = [];
      const deletes: string[] = [];
      const cache = new BoundedCache<string, string>({
        maxEntries: 5,
        ttlMs: 1_000,
        onSet: (k) => sets.push(k),
        onDelete: (k) => deletes.push(k),
      });

      cache.set('hooked', 'v1');
      cache.setSilent('silent', 'v2');
      expect(sets).toEqual(['hooked']);
      expect(cache.size).toBe(2);

      expect(cache.deleteSilent('silent')).toBe(true);
      expect(deletes).toEqual([]);

      // Advance past TTL: passive expiry removes entry without invoking onDelete
      vi.advanceTimersByTime(1_001);
      expect(cache.get('hooked')).toBeUndefined();
      expect(cache.size).toBe(0);
      expect(deletes).toEqual([]);

      cache.set('manual', 'v3');
      expect(cache.delete('manual')).toBe(true);
      expect(deletes).toEqual(['manual']);
    });
  });

  describe('2. Cross-Instance Upstash Redis Backing & Memory Fallback', () => {
    function createMockRedisModule() {
      const kv = new Map<string, unknown>();
      const hashes = new Map<string, Map<string, string>>();
      const setCalls: Array<{ key: string; opts?: Record<string, unknown> }> = [];

      class MockRedis {
        async get(key: string) {
          return kv.get(key) ?? null;
        }
        async set(key: string, val: unknown, opts?: Record<string, unknown>) {
          setCalls.push({ key, opts });
          kv.set(key, val);
          return 'OK';
        }
        async del(...keys: string[]) {
          let count = 0;
          for (const k of keys) {
            if (kv.delete(k)) count += 1;
          }
          return count;
        }
        async hset(key: string, fields: Record<string, string>) {
          let h = hashes.get(key);
          if (!h) {
            h = new Map<string, string>();
            hashes.set(key, h);
          }
          for (const [f, v] of Object.entries(fields)) {
            h.set(f, v);
          }
          return Object.keys(fields).length;
        }
        async hgetall(key: string) {
          const h = hashes.get(key);
          if (!h || h.size === 0) return null;
          return Object.fromEntries(h.entries());
        }
        async hdel(key: string, ...fields: string[]) {
          const h = hashes.get(key);
          if (!h) return 0;
          let count = 0;
          for (const f of fields) {
            if (h.delete(f)) count += 1;
          }
          return count;
        }
        async expire() {
          return 1;
        }
      }

      return { kv, hashes, setCalls, MockRedis };
    }

    it('backs desktopFleetStore across instances via Redis hash and falls back cleanly in dev', async () => {
      const { hashes, MockRedis } = createMockRedisModule();
      vi.doMock('@upstash/redis', () => ({ Redis: MockRedis }));
      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://fleet-test.upstash.io');
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'fleet-token');
      vi.stubEnv('VITEST', '');

      const g = globalThis as Record<string, unknown>;
      delete g.__desktopNodes;

      vi.resetModules();
      const fleet1 = await import('../desktopFleetStore');
      await fleet1.registerOrUpdateDesktopNodeAsync({
        nodeId: 'replica-node-1',
        userId: 'u-fleet-1',
        userEmail: 'fleet@ghostboard.ai',
        platform: 'darwin',
        state: 'stealth',
        audioLatencyMs: 18,
      });

      expect(hashes.get('ghostboard:desktop:fleet')?.has('replica-node-1')).toBe(true);

      // Simulate a fresh Cloud Run replica with empty process memory
      delete g.__desktopNodes;
      vi.resetModules();
      const fleet2 = await import('../desktopFleetStore');
      expect(fleet2.getDesktopNode('replica-node-1')).toBeUndefined();

      await fleet2.hydrateDesktopFleetFromRedis(true);
      const hydrated = fleet2.getDesktopNode('replica-node-1');
      expect(hydrated?.userEmail).toBe('fleet@ghostboard.ai');
      expect(hydrated?.state).toBe('stealth');

      const removed = await fleet2.removeDesktopNodeAsync('replica-node-1');
      expect(removed).toBe(true);
      expect(hashes.get('ghostboard:desktop:fleet')?.has('replica-node-1')).toBe(false);

      delete g.__desktopNodes;
    });

    it('backs devOverridesStore across instances via Redis and falls back cleanly without Redis', async () => {
      const { kv, setCalls, MockRedis } = createMockRedisModule();
      vi.doMock('@upstash/redis', () => ({ Redis: MockRedis }));
      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://dev-test.upstash.io');
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'dev-token');
      vi.stubEnv('VITEST', '');

      const g = globalThis as Record<string, unknown>;
      delete g.__ghostboardDevOverrides;

      vi.resetModules();
      const store1 = await import('../devOverridesStore');
      await store1.setDevPlanOverrideAsync('dev-u1', 'free');
      await store1.setDevForcedModelAsync('dev-u1', 'groq');

      expect(kv.has('ghostboard:dev:overrides:dev-u1')).toBe(true);
      expect(
        setCalls.some(
          (c) => c.key === 'ghostboard:dev:overrides:dev-u1' && c.opts?.ex === 86_400
        )
      ).toBe(true);

      // Fresh replica with empty L1 cache hydrates from Redis
      delete g.__ghostboardDevOverrides;
      vi.resetModules();
      const store2 = await import('../devOverridesStore');
      expect(store2.getDevPlanOverride('dev-u1')).toBeNull();

      await store2.hydrateDevOverridesFromRedis('dev-u1', true);
      expect(store2.getDevPlanOverride('dev-u1')).toBe('free');
      expect(store2.getDevForcedModel('dev-u1')).toBe('groq');

      await store2.clearDevOverridesAsync('dev-u1');
      expect(kv.has('ghostboard:dev:overrides:dev-u1')).toBe(false);
      delete g.__ghostboardDevOverrides;
    });

    it('backs memPublicScorecards across instances via Redis in serverDb', async () => {
      const { kv, setCalls, MockRedis } = createMockRedisModule();
      vi.doMock('@upstash/redis', () => ({ Redis: MockRedis }));
      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://score-test.upstash.io');
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'score-token');
      vi.stubEnv('VITEST', '');
      vi.stubEnv('DATABASE_URL', '');

      const g = globalThis as Record<string, unknown>;
      delete g.memPublicScorecards;
      delete g.memHistory;
      delete g.memHistoryById;

      vi.resetModules();
      const db1 = await import('../serverDb');
      const saved = await db1.saveInterviewSession('u-score-1', {
        title: 'Backend Staff • 94/100',
        durationSec: 420,
        items: [{ question: 'Explain MVCC', quickAnswer: 'Tuple visibility' }],
      });
      const ok = await db1.makeSessionPublic(saved.id, 'staff-mvcc-slug', 'u-score-1');
      expect(ok).toBe(true);
      expect(kv.has('ghostboard:scorecard:public:staff-mvcc-slug')).toBe(true);
      expect(
        setCalls.some(
          (c) =>
            c.key === 'ghostboard:scorecard:public:staff-mvcc-slug' &&
            c.opts?.ex === 30 * 86_400
        )
      ).toBe(true);

      // Fresh Cloud Run instance without local memory entry reads from Redis
      delete g.memPublicScorecards;
      delete g.memHistory;
      delete g.memHistoryById;
      vi.resetModules();
      const db2 = await import('../serverDb');
      const resolved = await db2.getPublicScorecard('staff-mvcc-slug');
      expect(resolved).not.toBeNull();
      expect(resolved?.publicSlug).toBe('staff-mvcc-slug');
      expect(resolved?.isPublic).toBe(true);

      delete g.memPublicScorecards;
      delete g.memHistory;
      delete g.memHistoryById;
    });
  });

  describe('3. RU / UA / EN Localization Cleanup', () => {
    it('resolves locale keys cleanly and leaves zero Cyrillic in English UI dictionaries', () => {
      expect(resolveUiLocaleKey('en')).toBe('en');
      expect(resolveUiLocaleKey('de')).toBe('en');
      expect(resolveUiLocaleKey('uk')).toBe('ua');
      expect(resolveUiLocaleKey('ua')).toBe('ua');
      expect(resolveUiLocaleKey('ru')).toBe('ru');

      const enDict = getSystemPagesI18n('en');
      const enStrings = [
        ...collectStrings(enDict),
        enDict.paywallCard.usedCountLabel(3, 5),
        enDict.smartDownloadButton.downloadForOs('macOS'),
        enDict.downloadPage.checksumCopiedToast('macOS'),
        enDict.guideSections.readyCounter(2, 5),
      ];
      for (const s of enStrings) {
        expect(s).not.toMatch(CYRILLIC_RE);
      }

      // Ukrainian & Russian dictionaries must contain valid localized text
      expect(getSystemPagesI18n('uk')).toEqual(getSystemPagesI18n('ua'));
      expect(getSystemPagesI18n('uk').errorPage.title).toMatch(CYRILLIC_RE);
      expect(getSystemPagesI18n('ru').errorPage.title).toMatch(CYRILLIC_RE);
      expect(getSystemPagesI18n('uk').guideSections.diagnosticWidget.aiConnected).toBe('Підключено');
      expect(getSystemPagesI18n('en').guideSections.diagnosticWidget.aiConnected).toBe('Connected');
      expect(getSystemPagesI18n('ru').guideSections.diagnosticWidget.aiConnected).toBe('Подключено');

      // getTranslations handles 'uk' -> ua
      expect(getTranslations('uk')).toBe(TRANSLATIONS.ua);
    });

    it('overrides legacy hardcoded Russian PaywallCard props when locale is en/uk while preserving custom text', () => {
      const trialEn = resolvePaywallCopy('en', {
        title: 'Бесплатный лимит сессий исчерпан',
        description:
          'Вы использовали все бесплатные вопросы AI-телесуфлера. Перейдите на Pro или Lifetime для безлимитных интервью, Panic Shield и OCR-анализа экрана.',
        badge: 'TRIAL LIMIT REACHED',
      });
      expect(trialEn.title).not.toMatch(CYRILLIC_RE);
      expect(trialEn.description).not.toMatch(CYRILLIC_RE);
      expect(trialEn.badge).toBe('TRIAL LIMIT REACHED');

      const arenaUk = resolvePaywallCopy('uk', {
        title: 'AI Mock-Интервью доступно на Pro',
        description:
          'Реалистичная симуляция технического собеседования с голосовым AI-интервьюером, разбором ответов и 3D Scorecard доступна только на тарифах Pro и Lifetime.',
        badge: 'PRO ARENA LOCKED',
      });
      expect(arenaUk.title).toContain('Інтервʼю');
      expect(arenaUk.badge).toBe('PRO ARENA ЗАБЛОКОВАНА');

      const customEn = resolvePaywallCopy('en', {
        title: 'Custom Enterprise Gate',
        description: 'Contact workspace admin.',
        badge: 'CUSTOM',
      });
      expect(customEn).toEqual({
        title: 'Custom Enterprise Gate',
        description: 'Contact workspace admin.',
        badge: 'CUSTOM',
      });
    });

    it('supports en/uk/ua/ru in getGuideTranslations and removes stale hud.html references', () => {
      expect(JSON.stringify(GUIDE_I18N)).not.toContain('hud.html');
      expect(getGuideTranslations('uk').heroTitleHighlight).toBe(GUIDE_I18N.ua.heroTitleHighlight);
      expect(getGuideTranslations('ru').heroTitleHighlight).toBe('невидимость');
      expect(getGuideTranslations('en').heroTitleHighlight).toBe('Zero Detection');
      expect(getGuideTranslations('ru').phoneStreamSteps.join(' ')).not.toContain('hud.html');
    });

    it('leaves zero hardcoded Cyrillic literals in localized system page/component source files', () => {
      const cleanFiles = [
        'src/app/error.tsx',
        'src/app/not-found.tsx',
        'src/components/ui/PaywallCard.tsx',
        'src/components/download/SmartDownloadButton.tsx',
        'src/app/guide/page.tsx',
        'src/app/guide/PreFlightDiagnosticWidget.tsx',
      ];
      for (const rel of cleanFiles) {
        const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        expect(content, `${rel} must not contain hardcoded Cyrillic`).not.toMatch(CYRILLIC_RE);
      }

      const downloadSrc = fs.readFileSync(path.join(ROOT, 'src/app/download/page.tsx'), 'utf8');
      const componentBody = downloadSrc.slice(downloadSrc.indexOf('export default function DownloadPage'));
      expect(componentBody).not.toMatch(CYRILLIC_RE);
    });
  });
});
