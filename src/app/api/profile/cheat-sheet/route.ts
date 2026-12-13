import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, getUserInterviewSessions } from '@/lib/serverDb';
import { checkKeyRateLimit, checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import { callGeminiWithFallback, FLASH_MODELS, getCleanGeminiKey } from '@/lib/geminiApi';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { getOperationalRedis } from '@/lib/boundedCache';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'profileCheatSheet' });
const freePreviewUsedMem = new Set<string>();

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const MAX_CHEAT_SHEET_CACHE = 500;

export const dynamic = 'force-dynamic';

export interface TrickyQuestionItem {
  id: string;
  question: string;
  category: string;
  whyTheyAsk: string;
  leadHook: string;
  keyPillars: string[];
  codeSnippet?: string;
  pitfall: string;
}

export interface SystemDesignTopic {
  title: string;
  pattern: string;
  tradeoffs: string;
  bestPractices: string[];
}

export interface BattleCheatSheetData {
  generatedAt: number;
  source?: 'ai' | 'fallback';
  modelUsed?: string;
  fallbackReason?: string;
  role: string;
  level: string;
  techStack: string[];
  readinessScore: number;
  elevatorPitch: {
    hook: string;
    body: string;
    metricsHighlighted: string[];
    conclusion: string;
  };
  trickyQuestions: TrickyQuestionItem[];
  battleCards?: Array<{
    id: string;
    title: string;
    domain: string;
    domainBadge: string;
    hook: string;
    pillars: string[];
    trap: {
      question: string;
      counterAnswer: string;
    };
    codeSnippet?: string;
  }>;
  systemDesign: SystemDesignTopic[];
  redFlags: Array<{ mistake: string; fix: string }>;
  reverseQuestions: string[];
}

const cheatSheetCache = new Map<string, BattleCheatSheetData>();

function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        const parsed = JSON.parse(cleaned.slice(first, last + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function asStringArray(value: unknown, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, maxLen)
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);
}

function normalizeAiCheatSheet(
  parsed: Record<string, unknown>,
  defaults: {
    role: string;
    level: string;
    techStack: string[];
    readinessScore: number;
    isUa: boolean;
    modelUsed?: string;
  }
): BattleCheatSheetData | null {
  const rawQuestions = Array.isArray(parsed.trickyQuestions) ? parsed.trickyQuestions : [];
  const trickyQuestions: TrickyQuestionItem[] = rawQuestions
    .slice(0, 10)
    .map((item, idx): TrickyQuestionItem | null => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const question = String(obj.question || '').trim();
      const leadHook = String(obj.leadHook || obj.hook || '').trim();
      if (!question || !leadHook) return null;
      const pillars = asStringArray(obj.keyPillars || obj.pillars, 4);
      return {
        id: String(obj.id || `q_ai_${idx + 1}`),
        category: String(obj.category || 'Architecture').trim(),
        question,
        whyTheyAsk: String(obj.whyTheyAsk || 'Tests practical production reasoning.').trim(),
        leadHook,
        keyPillars: pillars.length > 0 ? pillars : [leadHook],
        codeSnippet: typeof obj.codeSnippet === 'string' && obj.codeSnippet.trim() ? obj.codeSnippet.trim() : undefined,
        pitfall: String(obj.pitfall || 'Giving abstract textbook definitions without trade-offs.').trim(),
      };
    })
    .filter((q): q is TrickyQuestionItem => q !== null);

  if (trickyQuestions.length === 0) {
    return null;
  }

  const rawPitch = (parsed.elevatorPitch && typeof parsed.elevatorPitch === 'object'
    ? parsed.elevatorPitch
    : {}) as Record<string, unknown>;
  const pitchHook = String(rawPitch.hook || '').trim();
  const pitchBody = String(rawPitch.body || '').trim();
  if (!pitchHook || !pitchBody) {
    return null;
  }

  const metricsHighlighted = asStringArray(rawPitch.metricsHighlighted, 5);
  const rawSystemDesign = Array.isArray(parsed.systemDesign) ? parsed.systemDesign : [];
  const systemDesign: SystemDesignTopic[] = rawSystemDesign
    .slice(0, 5)
    .map((item) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const title = String(obj.title || '').trim();
      const pattern = String(obj.pattern || '').trim();
      const tradeoffs = String(obj.tradeoffs || '').trim();
      if (!title || !pattern) return null;
      return {
        title,
        pattern,
        tradeoffs: tradeoffs || pattern,
        bestPractices: asStringArray(obj.bestPractices, 5),
      };
    })
    .filter((s): s is SystemDesignTopic => s !== null);

  const rawRedFlags = Array.isArray(parsed.redFlags) ? parsed.redFlags : [];
  const redFlags = rawRedFlags
    .slice(0, 8)
    .map((item) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const mistake = String(obj.mistake || '').trim();
      const fix = String(obj.fix || '').trim();
      if (!mistake || !fix) return null;
      return { mistake, fix };
    })
    .filter((r): r is { mistake: string; fix: string } => r !== null);

  const reverseQuestions = asStringArray(parsed.reverseQuestions, 6);
  const rawReadiness = Number(parsed.readinessScore);
  const readinessScore =
    Number.isFinite(rawReadiness) && rawReadiness > 0 && rawReadiness <= 100
      ? Math.round(rawReadiness)
      : defaults.readinessScore;

  return {
    generatedAt: Date.now(),
    source: 'ai',
    modelUsed: defaults.modelUsed,
    role: defaults.role,
    level: defaults.level,
    techStack: defaults.techStack,
    readinessScore,
    elevatorPitch: {
      hook: pitchHook,
      body: pitchBody,
      metricsHighlighted: metricsHighlighted.length > 0 ? metricsHighlighted : [pitchBody],
      conclusion: String(rawPitch.conclusion || '').trim() || pitchHook,
    },
    trickyQuestions,
    battleCards: trickyQuestions.slice(0, 6).map((q) => ({
      id: q.id,
      title: q.question,
      domain: q.category,
      domainBadge: q.category,
      hook: q.leadHook,
      pillars: [
        q.keyPillars[0] || q.leadHook,
        q.keyPillars[1] || q.whyTheyAsk,
        q.keyPillars[2] || q.pitfall,
      ],
      trap: {
        question: defaults.isUa
          ? '«Які крайні випадки або trade-offs виникають під навантаженням?»'
          : '«What edge cases or trade-offs emerge under peak load?»',
        counterAnswer: q.pitfall,
      },
      codeSnippet: q.codeSnippet,
    })),
    systemDesign,
    redFlags,
    reverseQuestions,
  };
}

function buildDynamicOfflineFallback(params: {
  role: string;
  level: string;
  techStack: string[];
  resumeContext: string;
  recentTopics: string[];
  isUa: boolean;
}): BattleCheatSheetData {
  const { role, level, techStack, resumeContext, recentTopics, isUa } = params;
  const primaryTech = techStack[0] || 'System Architecture';
  const secondaryTech = techStack[1] || primaryTech;
  const stackSummary = techStack.slice(0, 5).join(', ');

  const questions: TrickyQuestionItem[] = techStack.slice(0, 6).map((tech, idx) => ({
    id: `q_stack_${idx}_${tech.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    category: `${tech} Internals`,
    question: isUa
      ? `Як у ${tech} вирішуються вузькі місця продуктивності, конкурентність та типові продакшен-збої на рівні ${level}?`
      : `How do you diagnose performance bottlenecks, concurrency hazards, and failure modes in ${tech} at the ${level} level?`,
    whyTheyAsk: isUa
      ? `Перевірка реального практичного досвіду кандидата зі стеком ${tech} для ролі ${role}.`
      : `Validates hands-on production depth with ${tech} for the ${role} role.`,
    leadHook: isUa
      ? `Для ${tech} критично ізолювати стан, контролювати алокації пам'яті/пули з'єднань та вимірювати p95/p99 затримку перед оптимізацією.`
      : `With ${tech}, start by bounding resource pools, eliminating shared mutable state bottlenecks, and profiling p95/p99 latency.`,
    keyPillars: [
      isUa ? `Профілювання та метрики p95/p99 у ${tech}` : `${tech} profiling & p95/p99 bottleneck isolation`,
      isUa ? `Таймаути, ідемпотентність та graceful degradation` : `Bounded timeouts, idempotency & graceful degradation`,
      isUa ? `Спостережуваність: структуровані логи та трейсинг` : `Observability via structured traces & saturation alerts`,
    ],
    pitfall: isUa
      ? `Оптимізувати наосліп без вимірювань або плутати симптоми з кореневою причиною у ${tech}.`
      : `Applying premature optimizations without profiling ${tech} bottlenecks under load.`,
  }));

  const extraCount = Math.max(0, 10 - questions.length);
  const crossCuttingTopics = [
    ...(recentTopics.length > 0 ? recentTopics : []),
    'Distributed Idempotency & Retries',
    'Database Locking & Indexing Trade-offs',
    'Circuit Breakers & Backpressure',
    'Security & Token Lifecycle',
    'Zero-Downtime Rollouts & Rollbacks',
    'Observability & Incident Postmortems',
    'Memory Leaks & Async Scheduling',
    'Multi-Tier Caching & Invalidations',
    'Data Consistency Under Partitions',
    'Testing Pyramid & Contract Verification',
  ];

  for (let i = 0; i < extraCount; i++) {
    const topic = crossCuttingTopics[i] || `Architecture Trade-off #${i + 1}`;
    questions.push({
      id: `q_topic_${i + 1}`,
      category: 'Architecture & Reliability',
      question: isUa
        ? `Як застосувати принципи "${topic}" у сервісах на ${primaryTech} та ${secondaryTech}?`
        : `How would you architect "${topic}" in a production ${primaryTech}/${secondaryTech} service?`,
      whyTheyAsk: isUa
        ? `Оцінюють системне мислення для ${role} (${level}).`
        : `Evaluates system design judgment expected for ${role} (${level}).`,
      leadHook: isUa
        ? `Спочатку фіксуємо інваріанти даних і бюджет затримки, а потім обираємо протокол узгодженості та механізм відкату.`
        : `Anchor on strict data invariants and latency budgets before selecting consistency guarantees and fallback paths.`,
      keyPillars: [
        isUa ? `Межі відмов та деградація функціоналу` : `Failure domains & explicit blast-radius isolation`,
        isUa ? `Інтеграція зі стеком ${stackSummary}` : `Direct integration across ${stackSummary}`,
        isUa ? `Тестування під навантаженням і контроль регресій` : `Load verification & automated regression checks`,
      ],
      pitfall: isUa
        ? `Давати загальну відповідь без прив'язки до реальних обмежень пам'яті, мережі чи бази даних.`
        : `Proposing an idealized design while ignoring network partitions, locks, or tail latency.`,
    });
  }

  const cvSnippet = resumeContext
    ? resumeContext.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' ').slice(0, 200)
    : '';

  return {
    generatedAt: Date.now(),
    source: 'fallback',
    role,
    level,
    techStack,
    readinessScore: Math.min(85 + (techStack.length >= 4 ? 7 : 2) + (cvSnippet ? 5 : 0), 97),
    elevatorPitch: {
      hook: isUa
        ? `Я — ${role} (${level}), фокусуюся на надійній архітектурі та практичних рішеннях на ${stackSummary}.`
        : `I am a ${role} (${level}) focused on resilient production systems built with ${stackSummary}.`,
      body: cvSnippet
        ? isUa
          ? `У моєму досвіді: ${cvSnippet}. Ключові технології в щоденній роботі: ${stackSummary}.`
          : `Grounded in my background: ${cvSnippet}. Core production stack: ${stackSummary}.`
        : isUa
          ? `У практиці я працював із ${stackSummary}, відповідаючи за стабільність, оптимізацію затримок і чисту архітектуру.`
          : `Across recent projects I built and operated services using ${stackSummary}, owning reliability and latency.`,
      metricsHighlighted: [
        isUa ? `Основний стек: ${stackSummary}` : `Core technical stack: ${stackSummary}`,
        isUa ? `Фокус на p95/p99 latency та передбачуваності релізів` : `Production focus on p95/p99 latency and safe rollouts`,
        isUa ? `Чітка аргументація компромісів на рівні ${level}` : `Trade-off driven design calibrated to ${level} expectations`,
      ],
      conclusion: isUa
        ? `У вашій команді зможу швидко включитися в роботу над ${primaryTech}-сервісами та посилити надійність ключових потоків.`
        : `I can step directly into your ${primaryTech} workloads and harden reliability from week one.`,
    },
    trickyQuestions: questions.slice(0, 10),
    battleCards: questions.slice(0, 6).map((q) => ({
      id: q.id,
      title: q.question,
      domain: q.category,
      domainBadge: q.category,
      hook: q.leadHook,
      pillars: [
        q.keyPillars[0] || q.leadHook,
        q.keyPillars[1] || q.whyTheyAsk,
        q.keyPillars[2] || q.pitfall,
      ],
      trap: {
        question: isUa
          ? '«Який головний trade-off цього рішення?»'
          : '«What is the primary operational trade-off of this choice?»',
        counterAnswer: q.pitfall,
      },
    })),
    systemDesign: [
      {
        title: isUa ? `${primaryTech} Event Pipeline` : `${primaryTech} Event & State Pipeline`,
        pattern: 'Transactional Outbox + Idempotent Consumers',
        tradeoffs: isUa
          ? 'Надійна доставка без розподілених 2PC транзакцій.'
          : 'Guarantees delivery consistency without distributed 2PC coordination overhead.',
        bestPractices: [
          isUa ? 'Збереження події в межах локальної ACID-транзакції' : 'Persist domain state and outbox event atomically',
          isUa ? 'Дедуплікація на стороні споживача за event_id' : 'Deduplicate consumer writes using idempotency keys',
        ],
      },
      {
        title: isUa ? 'Багаторівневе кешування та захист від збоїв' : 'Bounded Caching & Backpressure',
        pattern: 'Short-TTL Cache + Singleflight + Circuit Breaker',
        tradeoffs: isUa
          ? 'Зменшує навантаження на БД ціною контрольованого вікна stale-даних.'
          : 'Absorbs burst load on storage at the cost of bounded staleness.',
        bestPractices: [
          isUa ? 'Додавати jitter до TTL проти cache stampede' : 'Apply TTL jitter to prevent synchronized expiration',
          isUa ? 'Обмежувати одночасні запити через singleflight' : 'Coalesce concurrent misses via in-flight deduplication',
        ],
      },
      {
        title: isUa ? 'Спостережуваність та безпечні релізи' : 'Observability & Progressive Rollouts',
        pattern: 'OpenTelemetry + Canary Health Gates',
        tradeoffs: isUa
          ? 'Раннє виявлення регресій до повного викочування.'
          : 'Catches error spikes and latency regressions before full rollout.',
        bestPractices: [
          isUa ? 'Відстеження RED-метрик (Rate, Errors, Duration)' : 'Track RED metrics per critical endpoint',
          isUa ? 'Автоматичний rollback при порушенні SLO' : 'Enforce automated rollback gates on p99 degradation',
        ],
      },
    ],
    redFlags: [
      {
        mistake: isUa ? 'Починати кодити або малювати схему без уточнення вимог' : 'Designing or coding before clarifying scale and constraints',
        fix: isUa ? 'Задайте 2-3 уточнюючі питання про обсяг даних, SLA та крайні випадки' : 'Spend 60 seconds clarifying throughput, bounds, and failure tolerances',
      },
      {
        mistake: isUa ? 'Мовчати під час розв’язання задачі' : 'Thinking silently during live debugging or design',
        fix: isUa ? 'Коментуйте хід думок і чому відкидаєте альтернативи' : 'Narrate hypotheses and explain why weaker alternatives are rejected',
      },
      {
        mistake: isUa ? 'Називати технологію без пояснення компромісів' : 'Dropping buzzwords without discussing trade-offs',
        fix: isUa ? 'Додавайте ціну рішення: latency, памʼять, складність операцій' : 'Pair every architectural choice with its operational and latency cost',
      },
      {
        mistake: isUa ? 'Ігнорувати обробку помилок та таймаути' : 'Ignoring timeouts, retries, and partial failures',
        fix: isUa ? 'Проговорюйте fallback-сценарій, таймаути та ідемпотентність' : 'Explicitly state timeout budgets, retry jitter, and idempotency guarantees',
      },
      {
        mistake: isUa ? 'Вигадувати факти замість чесного обмеження' : 'Guessing unfamiliar APIs or bluffing experience',
        fix: isUa ? 'Чесно окресліть межі досвіду та виведіть рішення з базових принципів' : 'State the gap clearly and reason transparently from first principles',
      },
    ],
    reverseQuestions: [
      isUa
        ? `Який головний технічний виклик у роботі з ${primaryTech} очікує інженера у перші 90 днів?`
        : `What is the hardest engineering problem around ${primaryTech} awaiting this role in the first 90 days?`,
      isUa ? 'Як влаштований шлях змін від PR до продакшену та відкату?' : 'How does a change safely travel from PR to production and rollback?',
      isUa ? 'Які DORA/SLO-метрики команда вважає найважливішими?' : 'Which engineering metrics and SLOs matter most for this team?',
      isUa ? 'Як приймаються архітектурні рішення (RFC, tech design reviews)?' : 'How does the team evaluate and align on architectural decisions?',
      isUa ? 'Який технічний борг зараз найбільше гальмує швидкість команди?' : 'What technical debt currently creates the most friction for the team?',
    ],
  };
}

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(req, 60, 60000, 'cheat_sheet_read');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token = extractSessionToken(req);

    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json({ error: 'Authentication required', code: 'AUTH_REQUIRED' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    const cacheKey = user.id;

    const cached = cheatSheetCache.get(cacheKey);
    if (cached) {
      return NextResponse.json({ success: true, cheatSheet: cached }, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ success: true, cheatSheet: null }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: (err as { message?: string })?.message || 'Failed to fetch cheat sheet' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const rateLimit = await checkRateLimit(req, 10, 60000, 'cheat_sheet_gen');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const token = extractSessionToken(req);
    const user = token ? await getSessionUser(token) : null;
    if (!user) {
      return NextResponse.json({ error: 'Authentication required', code: 'AUTH_REQUIRED' }, { status: 401, headers: NO_STORE_HEADERS });
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const userRate = await checkKeyRateLimit(user.id, 5, 60000, 'cheat_sheet_user');
    if (!userRate.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(userRate.retryAfterSec) } }
      );
    }

    const effectivePlan = resolveEffectivePlan(user);
    const isPro = effectivePlan === 'pro' || effectivePlan === 'lifetime' || effectivePlan === 'emergency';
    if (!isPro) {
      const redis = getOperationalRedis();
      const freeKey = `ghostboard:free:cheatsheet:${user.id}`;
      let alreadyUsed = freePreviewUsedMem.has(user.id) || cheatSheetCache.has(user.id);
      if (!alreadyUsed && redis) {
        try {
          alreadyUsed = Boolean(await redis.get(freeKey));
        } catch {}
      }
      if (alreadyUsed) {
        return NextResponse.json(
          {
            success: false,
            error: 'Free cheat-sheet preview limit reached. Upgrade to Pro or Lifetime for unlimited cheat sheets.',
            code: 'PRO_REQUIRED',
          },
          { status: 402, headers: NO_STORE_HEADERS }
        );
      }
      freePreviewUsedMem.add(user.id);
      if (redis) {
        await redis.set(freeKey, '1', { ex: 30 * 86400 }).catch(() => {});
      }
    }

    const body = await req.json().catch(() => ({}));
    const storedProfile =
      user?.candidateProfile && typeof user.candidateProfile === 'object' && !Array.isArray(user.candidateProfile)
        ? (user.candidateProfile as Record<string, unknown>)
        : null;

    const role = String(
      body.role || storedProfile?.role || user?.role || 'Senior Software Engineer'
    )
      .trim()
      .slice(0, 120);
    const level = String(body.level || storedProfile?.level || 'senior')
      .trim()
      .toLowerCase()
      .slice(0, 40);

    const rawBodyStack = asStringArray(body.techStack, 30).map((t) => t.slice(0, 60));
    const rawStoredStack = asStringArray(storedProfile?.techStack, 30).map((t) => t.slice(0, 60));
    const techStack =
      rawBodyStack.length > 0
        ? rawBodyStack
        : rawStoredStack.length > 0
          ? rawStoredStack
          : ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'Redis'];

    const resumeContext = String(
      body.resumeContext || storedProfile?.cvContext || storedProfile?.customContext || user?.resumeContext || ''
    )
      .trim()
      .slice(0, 8000);
    const jobDescription = String(body.jobDescription || storedProfile?.jobDescription || '')
      .trim()
      .slice(0, 2000);
    const isUa = body.locale === 'ua' || !body.locale;

    // Include recent interview session topics so regeneration adapts to user's actual interview history
    const recentSessions = user ? await getUserInterviewSessions(user.id, { take: 5 }).catch(() => []) : [];
    const recentTopics: string[] = [];
    for (const s of recentSessions.slice(0, 5)) {
      if (Array.isArray(s.items)) {
        for (const it of s.items.slice(0, 4)) {
          const q = (it as { question?: unknown })?.question;
          if (typeof q === 'string' && q.trim()) {
            recentTopics.push(q.trim().slice(0, 160));
          }
        }
      }
    }

    const baseReadiness = Math.min(85 + (techStack.length >= 4 ? 7 : 3) + (resumeContext ? 5 : 0), 97);
    const apiKey = getCleanGeminiKey();

    let cheatSheetData: BattleCheatSheetData | null = null;

    if (apiKey) {
      const targetLang = isUa ? 'Ukrainian' : 'English';
      const prompt = [
        `You are an expert Staff Engineering Interview Coach preparing a tailored pre-interview Battle Cheat-Sheet.`,
        `Respond STRICTLY with a valid JSON object (no markdown fences) in ${targetLang}.`,
        `Candidate Role: ${role}`,
        `Seniority Level: ${level}`,
        `Tech Stack: ${techStack.join(', ')}`,
        resumeContext ? `Candidate CV / Experience Context:\n${resumeContext}` : '',
        jobDescription ? `Target Job Description:\n${jobDescription}` : '',
        recentTopics.length > 0
          ? `Recent Interview Questions from User History:\n- ${recentTopics.slice(0, 8).join('\n- ')}`
          : '',
        `Required JSON shape:`,
        `{`,
        `  "readinessScore": number (85-98),`,
        `  "elevatorPitch": { "hook": string (mention exact role), "body": string (reference user's stack and CV experience), "metricsHighlighted": [string, string, string], "conclusion": string },`,
        `  "trickyQuestions": [10 objects tailored specifically to the candidate's tech stack (${techStack.join(', ')}), CV, and history: { "id": string, "category": string, "question": string, "whyTheyAsk": string, "leadHook": string, "keyPillars": [string, string, string], "codeSnippet": optional string, "pitfall": string }],`,
        `  "systemDesign": [3 objects: { "title": string, "pattern": string, "tradeoffs": string, "bestPractices": [string, string, string] }],`,
        `  "redFlags": [5 objects: { "mistake": string, "fix": string }],`,
        `  "reverseQuestions": [5 tailored questions the candidate should ask the interviewer]`,
        `}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const geminiRes = await callGeminiWithFallback({
        apiKey,
        models: FLASH_MODELS,
        prompt,
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
        },
        timeoutMs: 12_000,
      });

      if (!geminiRes.ok || !geminiRes.text) {
        if (process.env.NODE_ENV === 'production') {
          return NextResponse.json(
            {
              success: false,
              error: geminiRes.error || 'AI cheat-sheet generation failed. Please retry.',
            },
            { status: 502, headers: NO_STORE_HEADERS }
          );
        }
        cheatSheetData = {
          ...buildDynamicOfflineFallback({
            role,
            level,
            techStack,
            resumeContext,
            recentTopics,
            isUa,
          }),
          fallbackReason: geminiRes.error || 'AI provider unavailable',
        };
      } else {
        const parsedJson = extractJsonObject(geminiRes.text);
        const normalized = parsedJson
          ? normalizeAiCheatSheet(parsedJson, {
              role,
              level,
              techStack,
              readinessScore: baseReadiness,
              isUa,
              modelUsed: geminiRes.modelUsed,
            })
          : null;

        if (!normalized) {
          if (process.env.NODE_ENV === 'production') {
            return NextResponse.json(
              {
                success: false,
                error: 'AI returned an invalid cheat-sheet format. Please retry.',
              },
              { status: 502, headers: NO_STORE_HEADERS }
            );
          }
          cheatSheetData = {
            ...buildDynamicOfflineFallback({
              role,
              level,
              techStack,
              resumeContext,
              recentTopics,
              isUa,
            }),
            fallbackReason: 'Invalid AI JSON payload',
          };
        } else {
          cheatSheetData = normalized;
        }
      }
    } else {
      if (process.env.NODE_ENV === 'production') {
        return NextResponse.json(
          {
            success: false,
            error: 'AI cheat-sheet generator is not configured (missing GEMINI_API_KEY).',
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }
      cheatSheetData = buildDynamicOfflineFallback({
        role,
        level,
        techStack,
        resumeContext,
        recentTopics,
        isUa,
      });
    }

    const cacheKey = user.id;
    if (cheatSheetCache.size >= MAX_CHEAT_SHEET_CACHE) {
      const oldestKey = cheatSheetCache.keys().next().value;
      if (oldestKey) cheatSheetCache.delete(oldestKey);
    }
    cheatSheetCache.set(cacheKey, cheatSheetData);

    return NextResponse.json(
      {
        success: true,
        cheatSheet: cheatSheetData,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    log.error('Cheat-sheet API error', undefined, err);
    return NextResponse.json(
      { success: false, error: 'Failed to generate cheat-sheet' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
