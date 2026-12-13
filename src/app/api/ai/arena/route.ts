import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { callGeminiWithFallback, FLASH_MODELS } from '@/lib/geminiApi';
import { checkRateLimit, validateOrigin } from '@/lib/rateLimit';
import {
  consumeUserTrialQuestion,
  getSessionUser,
  makeSessionPublic,
  saveInterviewSession,
} from '@/lib/serverDb';
import { extractSessionToken, resolveEffectivePlan } from '@/lib/devGuard';
import { can, FREE_TRIAL_QUESTIONS } from '@/lib/plans';
import { getSessionSecret } from '@/lib/server/session';
import { getOrCreateGlobalBoundedCache } from '@/lib/boundedCache';
import { logger } from '@/lib/logger';
import { generateArenaEvaluationFallback, normalizeEvaluationResult } from './evaluationHelper';

const log = logger.child({ component: 'arenaAi' });

interface ArenaLedgerRound {
  score: number;
  scores: {
    technicalAccuracy: number;
    architecturalVision: number;
    communication: number;
    stressResilience: number;
    thinkingSpeed: number;
  };
}

const arenaLedger = getOrCreateGlobalBoundedCache<string, ArenaLedgerRound[]>(
  '__ghostboardArenaLedger',
  {
    maxEntries: 2000,
    ttlMs: 4 * 60 * 60 * 1000,
  }
);

function clampScore(n: unknown, fallback = 75): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.max(10, Math.min(100, Math.round(n)));
}

function canonicalScoresPayload(scores: ArenaLedgerRound['scores'], score: number): string {
  return `${score}:${scores.technicalAccuracy}:${scores.architecturalVision}:${scores.communication}:${scores.stressResilience}:${scores.thinkingSpeed}`;
}

function signArenaRoundEvaluation(
  userId: string,
  score: number,
  scores: ArenaLedgerRound['scores']
): string {
  const secret = getSessionSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`arena_eval:${userId}:${canonicalScoresPayload(scores, score)}`)
    .digest('hex');
}

function verifyArenaRoundEvaluation(userId: string, round: unknown): ArenaLedgerRound | null {
  if (!round || typeof round !== 'object') return null;
  const r = round as {
    score?: unknown;
    scores?: Record<string, unknown>;
    evalSignature?: unknown;
  };
  if (typeof r.evalSignature !== 'string' || !/^[a-f0-9]{64}$/i.test(r.evalSignature)) {
    return null;
  }
  if (!r.scores || typeof r.scores !== 'object') return null;
  const scores = {
    technicalAccuracy: clampScore(r.scores.technicalAccuracy, -1),
    architecturalVision: clampScore(r.scores.architecturalVision, -1),
    communication: clampScore(r.scores.communication, -1),
    stressResilience: clampScore(r.scores.stressResilience, -1),
    thinkingSpeed: clampScore(r.scores.thinkingSpeed, -1),
  };
  if (Object.values(scores).some((v) => v < 10 || v > 100)) return null;
  const score = clampScore(r.score, -1);
  if (score < 10 || score > 100) return null;

  const expectedSig = signArenaRoundEvaluation(userId, score, scores);
  try {
    const a = Buffer.from(r.evalSignature, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { score, scores };
    }
  } catch {
    return null;
  }
  return null;
}

const TRACK_PROFILES: Record<string, { title: string; skills: string }> = {
  frontend: {
    title: 'Frontend Core',
    skills: 'React 19, Next.js App Router, TypeScript, Performance & Web Vitals, CSS Grid / Tailwind, State Management',
  },
  backend: {
    title: 'Backend Engineering',
    skills: 'Node.js / Go, PostgreSQL transactions & locking, Redis caching & invalidation, API security (JWT, rate-limiting, CORS)',
  },
  system_design: {
    title: 'System Design & Architecture',
    skills: 'Microservices architecture, database sharding & replication, message queues (Kafka, RabbitMQ), high availability, horizontal scaling',
  },
  fullstack: {
    title: 'Fullstack Systems',
    skills: 'Next.js App Router, React 19, Node.js / Python, Prisma / Postgres, REST & GraphQL, Auth & Security, Cloud Deployment',
  },
  devops: {
    title: 'DevOps & Cloud Platform',
    skills: 'Kubernetes, Docker, Terraform, CI/CD pipelines, AWS/GCP, Prometheus/Grafana observability, zero-downtime deployments',
  },
  mobile: {
    title: 'Mobile Architecture',
    skills: 'React Native / Flutter / Swift, state synchronization, offline storage, memory management, bridge optimization, App Store releases',
  },
};

const LANG_DIRECTIVES: Record<string, string> = {
  ua: 'Ukrainian (Українською мовою). Всі запитання, складності, теми, контекстні підказки, вердикти та пояснення формулюй українською мовою. Загальноприйняті технічні терміни, назви бібліотек та коду залишай англійською.',
  uk: 'Ukrainian (Українською мовою). Всі запитання, складності, теми, контекстні підказки, вердикти та пояснення формулюй українською мовою. Загальноприйняті технічні терміни, назви бібліотек та коду залишай англійською.',
  en: 'English. All questions, difficulties, topics, context hints, verdicts, strengths, missing concepts, and ideal answers must be strictly in clear, natural Technical English at B2/C1 level.',
  pl: 'Polish (Język polski). Wszystkie pytania, poziom trudności, tematy, wskazówki kontekstowe, werdykty i idealne odpowiedzi muszą być w języku polskim.',
  de: 'German (Deutsch). Alle Fragen, Schwierigkeiten, Themen, Kontexthinweise, Urteile und Musterantworten müssen auf Deutsch sein.',
  fr: 'French (Français). Toutes les questions, difficultés, sujets, indices de contexte, verdicts et réponses modèles doivent être en français.',
  es: 'Spanish (Español). Todas las preguntas, niveles de dificultad, temas, pistas de contexto, veredictos y respuestas modelo deben ser en español.',
  pt: 'Portuguese (Português). Todas as perguntas, níveis de dificuldade, tópicos, dicas de contexto, veredictos e respostas ideais devem ser em português.',
  it: 'Italian (Italiano). Tutte le domande, i livelli di difficoltà, gli argomenti, i suggerimenti di contesto, i verdetti e le risposte modello devono essere in italiano.',
  cs: 'Czech (Čeština). Všechny otázky, obtížnosti, témata, nápovědy ke kontextu, verdikty a vzorové odpovědi musí být v češtině.',
  nl: 'Dutch (Nederlands). Alle vragen, moeilijkheidsgraden, onderwerpen, contexthints, oordelen en modelantwoorden moeten in het Nederlands zijn.',
};

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const token = extractSessionToken(req);

    const [rateLimit, user, body] = await Promise.all([
      checkRateLimit(req, 20, 60000, 'arena_session'),
      token ? getSessionUser(token) : Promise.resolve(null),
      req.json().catch(() => ({})),
    ]);

    if (!rateLimit.allowed) {
      return NextResponse.json({ error: 'Забагато запитів. Будь ласка, зачекайте хвилину.' }, { status: 429 });
    }

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized: Authentication required to enter Ghostboard Arena.', code: 'AUTH_REQUIRED' },
        { status: 401 }
      );
    }
    if (user.isBanned) {
      return NextResponse.json(
        { error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' },
        { status: 403 }
      );
    }

    const effectivePlan = resolveEffectivePlan(user);
    const hasMockAccess = can(effectivePlan, 'mock_interview');
    if (!hasMockAccess && effectivePlan !== 'free') {
      return NextResponse.json(
        { error: 'Pro or Lifetime plan required for Ghostboard Arena.', code: 'TIER_REQUIRED' },
        { status: 403 }
      );
    }
    const trialQuestionsUsed = Number(user.trialQuestionsUsed || 0);
    if (!hasMockAccess && trialQuestionsUsed >= FREE_TRIAL_QUESTIONS) {
      return NextResponse.json(
        {
          error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Please upgrade to Pro or Lifetime Plan.`,
          code: 'TRIAL_LIMIT_REACHED',
        },
        { status: 403 }
      );
    }

    const { action, language = 'uk' } = body;
    const targetDirective = LANG_DIRECTIVES[language] || LANG_DIRECTIVES['en'];

    // ── 0. GENERATE ARENA FROM JOB VACANCY TEXT ──────────────────────────────
    if (action === 'GENERATE_FROM_VACANCY') {
      const { vacancyText = '', candidateName = 'Developer', level = 'Senior' } = body;
      if (!vacancyText.trim()) {
        return NextResponse.json({ error: 'Текст вакансії порожній.' }, { status: 400 });
      }

      if (!hasMockAccess) {
        const trial = await consumeUserTrialQuestion(user.id, FREE_TRIAL_QUESTIONS);
        if (!trial.allowed) {
          return NextResponse.json(
            {
              error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions).`,
              code: 'TRIAL_LIMIT_REACHED',
            },
            { status: 403 }
          );
        }
      }
      arenaLedger.set(user.id, []);

      const prompt = `You are an elite Principal Technical Recruiter & FAANG Staff Engineer designing a targeted technical interview arena for this job vacancy.

JOB VACANCY TEXT:
"""
${vacancyText.slice(0, 3500)}
"""

Candidate: ${candidateName}
Target Seniority Level: ${level}

LANGUAGE DIRECTIVE (CRITICAL - FOLLOW STRICTLY):
${targetDirective}

TASK:
1. Extract key vacancy profile:
   - roleTitle: concise standard job title (e.g. "Senior Go Highload Engineer", "Lead Frontend Architect", "Staff AI Platform Engineer")
   - seniority: detected or target level ("Junior" | "Middle" | "Senior" | "Staff / Lead")
   - techStack: 4-7 key technologies / tools extracted from the vacancy text
   - domain: company domain / industry (e.g. "Fintech & Payments", "B2B SaaS High-Load", "E-commerce & Streaming")
   - focusAreas: 3 key engineering challenges or focus areas for this role
   - interviewerTitle: persona title for the interviewer (e.g. "Principal Platform Architect", "VP of Engineering")
   - summary: 1-2 sentence compelling summary in the target language explaining why this arena is calibrated for this job.

2. Generate exactly 6 questions strictly tailored to this vacancy:
   - Questions 1-5: Sharp, practical blitz questions testing the exact technologies, pitfalls, performance bottlenecks, and edge cases mentioned in the vacancy.
   - Question 6: A realistic production-scale Architecture / System Design case study directly based on the business domain and scale of this vacancy.

Return ONLY a valid JSON object matching this schema:
{
  "vacancyProfile": {
    "roleTitle": "Senior Go Highload Engineer",
    "seniority": "Senior",
    "techStack": ["Go", "PostgreSQL", "Kafka", "Redis", "gRPC"],
    "domain": "Fintech & Highload Payments",
    "focusAreas": ["Idempotency & Race Conditions", "Sub-10ms Latency", "Database Partitioning"],
    "interviewerTitle": "Lead Core Architect",
    "summary": "Арена сфокусована на високопродуктивному бекенді..."
  },
  "questions": [
    {
      "id": "q1",
      "index": 1,
      "topic": "Concise topic in target language",
      "difficulty": "Medium or Hard in target language",
      "question": "Full question text in target language",
      "isArchitectureCase": false,
      "contextHint": "Engineering hint in target language"
    },
    ...
    {
      "id": "q6",
      "index": 6,
      "topic": "Architecture Case in target language",
      "difficulty": "Staff / Architecture in target language",
      "question": "Full complex architectural case in target language",
      "isArchitectureCase": true,
      "contextHint": "Design guidance in target language"
    }
  ]
}`;

      const res = await callGeminiWithFallback({
        models: FLASH_MODELS,
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.5 },
        timeoutMs: 3500,
        signal: req.signal,
      });

      if (res.ok && res.text) {
        let jsonStr = res.text.trim();
        if (jsonStr.startsWith('```json')) jsonStr = jsonStr.replace(/^```json\s*/, '');
        if (jsonStr.endsWith('```')) jsonStr = jsonStr.replace(/\s*```$/, '');
        return NextResponse.json(JSON.parse(jsonStr));
      }
      throw new Error('Не вдалося сгенерувати арену по вакансії через Gemini.');
    }

    // ── 1. START ARENA: Generate 5 blitz questions + 1 architectural case ────
    if (action === 'START_ARENA') {
      if (!hasMockAccess) {
        const trial = await consumeUserTrialQuestion(user.id, FREE_TRIAL_QUESTIONS);
        if (!trial.allowed) {
          return NextResponse.json(
            {
              error: `Free trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Upgrade to Pro for unlimited Mock Arena.`,
              code: 'TRIAL_LIMIT_REACHED',
            },
            { status: 403 }
          );
        }
      }
      arenaLedger.set(user.id, []);
      const { track = 'frontend', level = 'Senior', candidateName = 'Developer' } = body;
      const profile = TRACK_PROFILES[track] || TRACK_PROFILES.frontend;

      const prompt = `You are a demanding Staff Engineer at a top FAANG company conducting a technical assessment in "Ghostboard Arena".
Track: ${profile.title} (${profile.skills})
Candidate Seniority Level: ${level}
Candidate: ${candidateName}

LANGUAGE DIRECTIVE (CRITICAL - FOLLOW STRICTLY):
${targetDirective}

Generate exactly 6 questions:
- Questions 1-5: sharp, practical blitz questions with deep engineering substance (no trivial questions like "what is a class").
- Question 6: comprehensive practical System Design / Architecture trade-off case study at production scale.

Return ONLY a valid JSON object matching this schema:
{
  "questions": [
    {
      "id": "q1",
      "index": 1,
      "topic": "Concise topic in the target language",
      "difficulty": "Medium / Hard in the target language",
      "question": "Full question text in the target language",
      "isArchitectureCase": false,
      "contextHint": "Short hint on what key engineering points to touch upon in target language"
    },
    ...
    {
      "id": "q6",
      "index": 6,
      "topic": "Architecture Case in target language",
      "difficulty": "Staff / Architecture in target language",
      "question": "Full complex architectural case in target language",
      "isArchitectureCase": true,
      "contextHint": "Design guidance regarding high availability and load in target language"
    }
  ]
}`;

      const res = await callGeminiWithFallback({
        models: FLASH_MODELS,
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.6 },
        timeoutMs: 3500,
        signal: req.signal,
      });

      if (res.ok && res.text) {
        let jsonStr = res.text.trim();
        if (jsonStr.startsWith('```json')) jsonStr = jsonStr.replace(/^```json\s*/, '');
        if (jsonStr.endsWith('```')) jsonStr = jsonStr.replace(/\s*```$/, '');
        return NextResponse.json(JSON.parse(jsonStr));
      }
      throw new Error('Не вдалося згенерувати запитання арени через Gemini.');
    }

    // ── 2. EVALUATE ANSWER: Senior Rubric & Trap Simulator ──────────────────
    if (action === 'EVALUATE_ANSWER') {
      if (!hasMockAccess) {
        const trial = await consumeUserTrialQuestion(user.id, FREE_TRIAL_QUESTIONS);
        if (!trial.allowed) {
          return NextResponse.json(
            {
              error: `Free trial limit reached (${FREE_TRIAL_QUESTIONS} questions). Upgrade to Pro for unlimited Mock Arena.`,
              code: 'TRIAL_LIMIT_REACHED',
            },
            { status: 403 }
          );
        }
      }
      const {
        question,
        candidateAnswer,
        answerTimeSec = 30,
        track = 'frontend',
        level = 'Senior',
        isArchitectureCase = false,
        vacancyProfile = null,
      } = body;

      const profile = TRACK_PROFILES[track] || TRACK_PROFILES.frontend;
      const targetRoleTitle = vacancyProfile?.roleTitle || profile.title;
      const targetSkills = vacancyProfile?.techStack?.join(', ') || profile.skills;

      // Base speed calculation
      let calculatedSpeed = 85;
      if (answerTimeSec < 20) calculatedSpeed = 95;
      else if (answerTimeSec < 45) calculatedSpeed = 90;
      else if (answerTimeSec < 75) calculatedSpeed = 82;
      else if (answerTimeSec < 120) calculatedSpeed = 74;
      else calculatedSpeed = 62;

      const fallbackParams = {
        question,
        candidateAnswer,
        track,
        level,
        isArchitectureCase,
        language,
        calculatedSpeed,
      };

      const prompt = `You are an elite Principal/Staff Architect at a top FAANG company evaluating a candidate's answer for role: "${targetRoleTitle}" (${vacancyProfile?.seniority || level}).
Required Skills & Tech: ${targetSkills}
${vacancyProfile?.domain ? `Business Domain: ${vacancyProfile.domain}` : ''}

Question asked: "${question}"
Candidate Answer: "${candidateAnswer || '(Candidate was silent or provided an empty response)'}"
Answer duration: ${answerTimeSec} seconds
Is architectural case: ${isArchitectureCase ? 'YES' : 'NO'}

LANGUAGE DIRECTIVE (CRITICAL - YOU MUST FOLLOW THIS STRICTLY):
${targetDirective}
(Write all verdicts, feedback, whatWorked, weakSpots, seniorBenchmark, and trapDrill strictly in the target language).

Objectively evaluate the answer across 5 dimensions (score 10 to 100):
1. technicalAccuracy (Technical accuracy, absence of falsehoods)
2. architecturalVision (Grasp of scale, trade-offs, design patterns)
3. communication (Clarity, structural thought, zero fluff)
4. stressResilience (Confidence, problem solving demeanor)
5. thinkingSpeed (Evaluate pace: proposed base score ${calculatedSpeed})

Senior Rubric Requirements:
- whatWorked: 2-3 concrete bullet points highlighting effective structure, metrics, and depth.
- weakSpots: 2-3 targeted points on omissions, missing numbers, or unaddressed failure modes.
- seniorBenchmark:
  * hook: First sentence spoken aloud with instant punch and technical authority.
  * pillars: 3 bold anchor pillars candidate should use in real interview.
  * productionExample: Concrete production code snippet or architectural configuration pattern.
- trapDrill:
  * trapQuestion: Toughest follow-up trap question on this exact topic testing race conditions, split-brain, or scale limits.
  * interviewerAngle: What specific weakness the interviewer is probing for.
  * idealDefense: How a Staff engineer deflects or answers the trap under pressure.

Return ONLY valid JSON matching this schema:
{
  "score": 88,
  "verdict": "Verdict in target language",
  "scores": {
    "technicalAccuracy": 90,
    "architecturalVision": 85,
    "communication": 88,
    "stressResilience": 90,
    "thinkingSpeed": ${calculatedSpeed}
  },
  "strengths": ["Strengths in target language"],
  "missingKeyConcepts": ["Weak spots in target language"],
  "whatWorked": ["Structure and technical depth in target language"],
  "weakSpots": ["Gaps or omissions in target language"],
  "seniorBenchmark": {
    "hook": "First sentence aloud in target language",
    "pillars": ["Pillar 1", "Pillar 2", "Pillar 3"],
    "productionExample": "Code or architectural snippet"
  },
  "trapDrill": {
    "trapQuestion": "Tough follow-up trap question in target language",
    "interviewerAngle": "Interviewer angle in target language",
    "idealDefense": "Staff engineer defense in target language"
  },
  "staffEngineerAnswer": "Benchmark Staff Engineer concise answer with zero fluff in target language."
}`;

      let evalResult = generateArenaEvaluationFallback(fallbackParams);
      try {
        const res = await callGeminiWithFallback({
          models: FLASH_MODELS,
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
          timeoutMs: 3800,
          signal: req.signal,
        });

        if (res.ok && res.text) {
          let jsonStr = res.text.trim();
          if (jsonStr.startsWith('```json')) jsonStr = jsonStr.replace(/^```json\s*/, '');
          if (jsonStr.endsWith('```')) jsonStr = jsonStr.replace(/\s*```$/, '');
          const parsed = JSON.parse(jsonStr);
          evalResult = normalizeEvaluationResult(parsed, fallbackParams);
        }
      } catch (err: unknown) {
        log.warn('AI evaluation failed, returning senior rubric fallback', undefined, err);
      }

      const clampedScores = {
        technicalAccuracy: clampScore(evalResult.scores.technicalAccuracy),
        architecturalVision: clampScore(evalResult.scores.architecturalVision),
        communication: clampScore(evalResult.scores.communication),
        stressResilience: clampScore(evalResult.scores.stressResilience),
        thinkingSpeed: clampScore(evalResult.scores.thinkingSpeed),
      };
      const serverOverall = Math.round(
        (clampedScores.technicalAccuracy +
          clampedScores.architecturalVision +
          clampedScores.communication +
          clampedScores.stressResilience +
          clampedScores.thinkingSpeed) / 5
      );
      const finalizedEval = {
        ...evalResult,
        score: serverOverall,
        scores: clampedScores,
        evalSignature: signArenaRoundEvaluation(user.id, serverOverall, clampedScores),
      };
      const existingLedger = arenaLedger.get(user.id) || [];
      existingLedger.push({ score: serverOverall, scores: clampedScores });
      arenaLedger.set(user.id, existingLedger.slice(-12));

      return NextResponse.json(finalizedEval);
    }

    // ── 2.5 TRAP DRILL EVALUATE: Instant Pressure Defense Check ─────────────
    if (action === 'TRAP_DRILL_EVALUATE') {
      if (!hasMockAccess) {
        const trial = await consumeUserTrialQuestion(user.id, FREE_TRIAL_QUESTIONS);
        if (!trial.allowed) {
          return NextResponse.json(
            { error: `Trial limit reached (${FREE_TRIAL_QUESTIONS} questions).`, code: 'TRIAL_LIMIT_REACHED' },
            { status: 403 }
          );
        }
      }
      const {
        trapQuestion,
        candidateDefense = '',
        topic = 'Architecture',
        idealDefense = '',
      } = body;

      const hasDefense = candidateDefense.trim().length > 25;

      const prompt = `You are evaluating a candidate's defense to a high-pressure follow-up trap question in a Staff technical interview.
Trap Question: "${trapQuestion}"
Candidate Defense: "${candidateDefense || '(Candidate hesitated)'}"
Ideal Reference Defense: "${idealDefense}"
Topic: ${topic}

LANGUAGE DIRECTIVE:
${targetDirective}

Return ONLY valid JSON:
{
  "passed": ${hasDefense},
  "score": ${hasDefense ? 88 : 55},
  "verdict": "Verdict in target language",
  "feedback": "2-3 sentences of feedback in target language analyzing if they defended against the trap",
  "recommendedCounter": "Concise Staff counter-argument in target language"
}`;

      try {
        const res = await callGeminiWithFallback({
          models: FLASH_MODELS,
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
          timeoutMs: 4500,
          signal: req.signal,
        });

        if (res.ok && res.text) {
          let jsonStr = res.text.trim();
          if (jsonStr.startsWith('```json')) jsonStr = jsonStr.replace(/^```json\s*/, '');
          if (jsonStr.endsWith('```')) jsonStr = jsonStr.replace(/\s*```$/, '');
          return NextResponse.json(JSON.parse(jsonStr));
        }
      } catch (trapErr) {
        log.warn('Trap drill AI evaluation failed', undefined, trapErr);
      }

      return NextResponse.json(
        {
          error: 'Trap evaluation service temporarily unavailable. Please retry.',
          retryable: true,
        },
        { status: 503 }
      );
    }

    // ── 3. FINALIZE ARENA: Build full 3D Hologram Scorecard & generate slug ──
    if (action === 'FINALIZE_ARENA') {
      const {
        track = 'frontend',
        level = 'Senior',
        candidateName = 'Developer',
        roundEvaluations = [],
        durationSec = 240,
        vacancyProfile = null,
      } = body;

      const profile = TRACK_PROFILES[track] || TRACK_PROFILES.frontend;
      const resolvedRole = vacancyProfile?.roleTitle || profile.title;
      const resolvedLevel = vacancyProfile?.seniority || level;

      // Compute averages strictly from server-verified or server-recomputed round scores
      // (never trust raw client-supplied roundEvaluations to mint "Verified 100/100" badges).
      const rawRounds = Array.isArray(roundEvaluations) ? roundEvaluations : [];
      const verifiedClientRounds = rawRounds
        .map((r: unknown) => verifyArenaRoundEvaluation(user.id, r))
        .filter((r): r is ArenaLedgerRound => r !== null);
      const serverLedgerRounds = arenaLedger.get(user.id) || [];

      let authoritativeRounds: ArenaLedgerRound[] = [];
      let isServerVerified = false;

      if (rawRounds.length > 0 && verifiedClientRounds.length === rawRounds.length) {
        authoritativeRounds = verifiedClientRounds;
        isServerVerified = true;
      } else if (serverLedgerRounds.length > 0) {
        authoritativeRounds = serverLedgerRounds;
        isServerVerified = true;
      } else if (rawRounds.length > 0) {
        authoritativeRounds = rawRounds.map((r: unknown) => {
          const obj = (r && typeof r === 'object' ? r : {}) as {
            question?: unknown;
            candidateAnswer?: unknown;
          };
          const recomputed = generateArenaEvaluationFallback({
            question: typeof obj.question === 'string' ? obj.question : undefined,
            candidateAnswer: typeof obj.candidateAnswer === 'string' ? obj.candidateAnswer : '',
            track,
            level,
            language,
            calculatedSpeed: 75,
          });
          return {
            score: recomputed.score,
            scores: recomputed.scores,
          };
        });
        isServerVerified = false;
      } else {
        const baseline = generateArenaEvaluationFallback({
          track,
          level,
          language,
          calculatedSpeed: 75,
        });
        authoritativeRounds = [{ score: baseline.score, scores: baseline.scores }];
        isServerVerified = false;
      }

      arenaLedger.delete(user.id);

      let avgAcc = 0;
      let avgArch = 0;
      let avgComm = 0;
      let avgStress = 0;
      let avgSpeed = 0;
      let totalOverall = 0;

      authoritativeRounds.forEach((r) => {
        avgAcc += r.scores.technicalAccuracy;
        avgArch += r.scores.architecturalVision;
        avgComm += r.scores.communication;
        avgStress += r.scores.stressResilience;
        avgSpeed += r.scores.thinkingSpeed;
        totalOverall += r.score;
      });

      const n = authoritativeRounds.length;
      avgAcc = Math.round(avgAcc / n);
      avgArch = Math.round(avgArch / n);
      avgComm = Math.round(avgComm / n);
      avgStress = Math.round(avgStress / n);
      avgSpeed = Math.round(avgSpeed / n);
      totalOverall = Math.round(totalOverall / n);

      const badgePrefix = isServerVerified ? 'Verified' : 'Unverified';
      const badge = resolvedRole.toLowerCase().startsWith(resolvedLevel.toLowerCase())
        ? `${badgePrefix} ${resolvedRole}`
        : `${badgePrefix} ${resolvedLevel} ${resolvedRole}`;

      // Clean slug: e.g. "alex-senior-frontend-94a2"
      const cleanName = candidateName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'dev';
      const cleanTrack = resolvedRole.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'track';
      const randomSuffix = crypto.randomBytes(3).toString('hex');
      const slug = `${cleanName}-${resolvedLevel.toLowerCase().slice(0, 4)}-${cleanTrack}-${totalOverall}-${randomSuffix}`;

      // Calculate percentile: e.g. 90 score -> Top 5%, 95 -> Top 2%
      const percentile = Math.min(99, Math.max(70, totalOverall + 4));

      // Synthesize brief Staff summary feedback
      const promptSummary = `Formulate 2-3 sentences of Staff Engineer feedback for candidate ${candidateName} (${badge}) who scored ${totalOverall}/100 in Ghostboard Arena. Focus on their readiness for this specific role and engineering challenges: ${vacancyProfile?.focusAreas?.join(', ') || profile.skills}.
LANGUAGE DIRECTIVE (CRITICAL):
${targetDirective}`;

      let summaryFeedback = language === 'en'
        ? `The candidate demonstrated a strong command of the ${resolvedRole} stack and system design principles. Recommended for ${resolvedLevel} level responsibilities.`
        : `Кандидат продемонстрував глибоке розуміння технологічного стеку ${resolvedRole} та системного проектування. Рекомендовано для позиції ${resolvedLevel}.`;

      try {
        const sumRes = await callGeminiWithFallback({
          models: FLASH_MODELS,
          contents: [{ parts: [{ text: promptSummary }] }],
          generationConfig: { temperature: 0.4 },
          timeoutMs: 3500,
          signal: req.signal,
        });
        if (sumRes.ok && sumRes.text) {
          summaryFeedback = sumRes.text.trim();
        }
      } catch {}

      const dateLocaleMap: Record<string, string> = {
        ua: 'uk-UA',
        uk: 'uk-UA',
        en: 'en-US',
        pl: 'pl-PL',
        de: 'de-DE',
        fr: 'fr-FR',
        es: 'es-ES',
        pt: 'pt-BR',
        it: 'it-IT',
        cs: 'cs-CZ',
        nl: 'nl-NL',
      };
      const dateLocale = dateLocaleMap[language] || 'en-US';

      const scorecardData = {
        slug,
        candidateName,
        trackName: profile.title,
        level,
        verifiedBadge: badge,
        overallScore: totalOverall,
        percentile,
        scores: {
          technicalAccuracy: avgAcc,
          architecturalVision: avgArch,
          thinkingSpeed: avgSpeed,
          communication: avgComm,
          stressResilience: avgStress,
        },
        dateStr: new Date().toLocaleDateString(dateLocale, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
        durationSec,
        totalQuestions: authoritativeRounds.length || 6,
        summaryFeedback,
        serverVerified: isServerVerified,
      };

      // Persist to serverDb / memPublicScorecards under authenticated user.id
      const savedSession = await saveInterviewSession(user.id, {
        title: `${badge} • ${totalOverall}/100`,
        durationSec,
        items: authoritativeRounds,
      });

      try {
        await makeSessionPublic(savedSession.id, slug, user.id);
      } catch {}

      const historyEntry = {
        ...savedSession,
        userId: user.id,
        isPublic: true,
        publicSlug: slug,
        scorecardData,
      };

      // Cache directly in global memory map for immediate zero-lag public resolution
      if (typeof globalThis !== 'undefined') {
        const g = globalThis as unknown as { memPublicScorecards?: Map<string, unknown> };
        if (!g.memPublicScorecards) g.memPublicScorecards = new Map();
        g.memPublicScorecards.set(slug, historyEntry);
      }

      return NextResponse.json({
        success: true,
        slug,
        scorecard: scorecardData,
      });
    }

    return NextResponse.json({ error: 'Невідома дія (action).' }, { status: 400 });
  } catch (err: unknown) {
    log.error('Arena API error', undefined, err);
    return NextResponse.json({ error: 'Внутрішня помилка сервера' }, { status: 500 });
  }
}
