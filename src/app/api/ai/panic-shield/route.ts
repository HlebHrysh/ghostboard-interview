import { getSessionUser } from '@/lib/serverDb';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { callGeminiWithFallback, FLASH_MODELS } from '@/lib/geminiApi';
import { validateOrigin, checkRateLimit } from '@/lib/rateLimit';
import { detectQuestionLanguage } from '@/lib/techSpeechNormalizer';
import { resolveEffectivePlan } from '@/lib/devGuard';
import { can } from '@/lib/plans';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'panicShield' });

const PanicPayloadSchema = z.object({
  question: z.string().trim().min(1, 'Question cannot be empty').max(3000),
  candidateProfile: z.any().optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403 });
    }

    const token =
      req.cookies.get('ghostboard_session')?.value ||
      req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const user = token ? await getSessionUser(token) : null;

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.isBanned) {
      return NextResponse.json({ error: 'Account suspended', code: 'ACCOUNT_SUSPENDED' }, { status: 403 });
    }

    // Paywall for Anti-Panic Shield
    const effectivePlan = resolveEffectivePlan(user);
    if (!can(effectivePlan, 'panic_shield')) {
      return NextResponse.json(
        {
          error: 'Anti-Panic Shield is a PRO feature. Upgrade to Pro or Lifetime to unlock.',
          code: 'TIER_REQUIRED',
        },
        { status: 403 }
      );
    }

    const rateLimit = await checkRateLimit(req, 15, 60000, 'panic_shield_ai');
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Ліміт щита перевищено. Зачекайте ${rateLimit.retryAfterSec} сек.` },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
      );
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = PanicPayloadSchema.safeParse(rawBody);

    if (!parseResult.success) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const { question, candidateProfile } = parseResult.data;

    const targetLang = detectQuestionLanguage(question, 'auto');
    const isEn = targetLang === 'en';
    const isRu = targetLang === 'ru';

    const candidateRole = candidateProfile?.role || (isRu ? 'разработчик' : isEn ? 'developer' : 'розробник');

    const languageDirective = isEn
      ? `OUTPUT LANGUAGE: ENGLISH. Create a natural, simple spoken transition phrase to buy a few seconds to think. For example: "Let's break this down into the main principle first and then look at the key trade-offs..."`
      : isRu
      ? `OUTPUT LANGUAGE: RUSSIAN. Сгенерируй естественную живую фразу-переход, чтобы спокойно выиграть пару секунд. Например: "Здесь важно сразу разделить базовый принцип работы и ключевые нюансы..."`
      : `OUTPUT LANGUAGE: UKRAINIAN. Згенеруй природну живу фразу-перехід, щоб спокійно виграти пару секунд. Наприклад: "Тут важливо одразу розділити головний принцип роботи і ключові нюанси..."`;

    const systemPrompt = `Ти — розумний телесуфлер для співбесід (Anti-Panic Shield).
Кандидат (${candidateRole}) мовчить уже 4 секунди після цього питання і починає панікувати.
Питання: "${question}"

ТВОЄ ЗАВДАННЯ:
Згенеруй ОДНУ рятівну фразу-перехід (максимум 10-15 слів).
Вона має звучати природно, як початок спокійної відповіді своїми словами, яка дасть кандидату ще 10 секунд на те, щоб зібратися з думками і прочитати основні підказки, які зараз генеруються.
Фраза не повинна містити прямої відповіді, лише спокійний вступ до неї (filler transition).
СУВОРО ЗАБОРОНЕНО: кліше типу "Добре запитання", а також вигадані фрази "у моєму проєкті..." / "з мого досвіду ми...". Почни одразу з діла.

${languageDirective}

Поверни тільки згенеровану фразу, без лапок, без форматування.`;

    const userPrompt = isEn
      ? `The candidate has been silent for 4 seconds after the question: "${question}". Generate ONE brief natural transition sentence (10-15 words) to buy thinking time.`
      : isRu
      ? `Кандидат молчит уже 4 секунды после вопроса: "${question}". Сгенерируй ОДНУ короткую естественную фразу-переход (10-15 слов), чтобы выиграть время.`
      : `Кандидат мовчить уже 4 секунди після питання: "${question}". Згенеруй ОДНУ коротку природну фразу-перехід (10-15 слів), щоб виграти час.`;

    const result = await callGeminiWithFallback({
      models: FLASH_MODELS,
      systemInstruction: systemPrompt,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      signal: req.signal,
      generationConfig: {
        temperature: 0.8, // a bit higher for natural variance
        maxOutputTokens: 60,
      },
    });

    if (result.ok && result.text) {
      return NextResponse.json({
        success: true,
        phrase: result.text.trim().replace(/^["']|["']$/g, ''),
      });
    }

    throw new Error('Fallback failed');
  } catch (err: unknown) {
    log.error('Panic Shield Error', undefined, err);
    return NextResponse.json({ success: false, error: 'Внутрішня помилка сервера' }, { status: 500 });
  }
}
