import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { validateOrigin } from '@/lib/rateLimit';
import { requireAdmin } from '@/lib/adminGuard';
import { logger } from '@/lib/logger';

const log = logger.child({ component: 'stripeConfig' });
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, max-age=0' };

async function updateEnvFile(keyName: string, value: string): Promise<void> {
  process.env[keyName] = value;
  try {
    const envPath = path.join(process.cwd(), '.env.local');
    let currentContent = '';
    try {
      currentContent = await fs.promises.readFile(envPath, 'utf8');
    } catch (readErr) {
      if ((readErr as NodeJS.ErrnoException)?.code !== 'ENOENT') throw readErr;
    }
    const lines = currentContent.split('\n').filter((l) => l.trim().length > 0);
    let updated = false;
    const newLines = lines.map((line) => {
      if (line.startsWith(`${keyName}=`) || line.startsWith(`${keyName} =`)) {
        updated = true;
        return `${keyName}=${value}`;
      }
      return line;
    });
    if (!updated) {
      newLines.push(`${keyName}=${value}`);
    }
    await fs.promises.writeFile(envPath, newLines.join('\n') + '\n', 'utf8');
  } catch (err: unknown) {
    log.warn('Could not persist setting to .env.local; running in-memory', { keyName }, err);
  }
}

export async function GET(req: NextRequest) {
  // Auth guard: only admin can view Stripe configuration details
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const secretKey = process.env.STRIPE_SECRET_KEY?.trim() || '';
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || '';
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';

  const isConfigured = Boolean(secretKey && secretKey.startsWith('sk_'));
  const isLive = Boolean(secretKey.startsWith('sk_live_'));
  const isTest = Boolean(secretKey.startsWith('sk_test_'));

  const mask = (key: string) => {
    if (!key || key.length < 8) return null;
    return `${key.slice(0, 7)}...${key.slice(-4)}`;
  };

  return NextResponse.json(
    {
      isConfigured,
      mode: isLive ? 'live' : isTest ? 'test' : 'sandbox',
      maskedSecretKey: mask(secretKey),
      maskedPublishableKey: mask(publishableKey),
      maskedWebhookSecret: mask(webhookSecret),
      readyForPayments: isConfigured,
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  try {
    // P1-7: Disable runtime config file modification in production
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { error: 'Оновлення конфігурації через API заборонено у production середовищі' },
        { status: 403 }
      );
    }

    const authError = await requireAdmin(req);
    if (authError) return authError;

    if (!validateOrigin(req)) {
      return NextResponse.json({ error: 'Origin mismatch' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { secretKey, publishableKey, webhookSecret } = body;

    if (secretKey && typeof secretKey === 'string') {
      const cleanSecret = secretKey.trim().replace(/^["']|["']$/g, '').replace(/[\r\n\t]/g, '');
      if (!cleanSecret.startsWith('sk_')) {
        return NextResponse.json(
          { error: 'Некоректний Stripe Secret Key. Повинен починатися з sk_test_ або sk_live_' },
          { status: 400 }
        );
      }
      await updateEnvFile('STRIPE_SECRET_KEY', cleanSecret);
    }

    if (publishableKey && typeof publishableKey === 'string') {
      const cleanPub = publishableKey.trim().replace(/^["']|["']$/g, '').replace(/[\r\n\t]/g, '');
      if (!cleanPub.startsWith('pk_')) {
        return NextResponse.json(
          { error: 'Некоректний Stripe Publishable Key. Повинен починатися з pk_test_ або pk_live_' },
          { status: 400 }
        );
      }
      await updateEnvFile('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', cleanPub);
    }

    if (webhookSecret && typeof webhookSecret === 'string') {
      const cleanWh = webhookSecret.trim().replace(/^["']|["']$/g, '').replace(/[\r\n\t]/g, '');
      if (!cleanWh.startsWith('whsec_')) {
        return NextResponse.json(
          { error: 'Некоректний Stripe Webhook Secret. Повинен починатися з whsec_' },
          { status: 400 }
        );
      }
      await updateEnvFile('STRIPE_WEBHOOK_SECRET', cleanWh);
    }

    return NextResponse.json({
      success: true,
      message: 'Налаштування Stripe успішно оновлено в .env.local',
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as { message?: string })?.message || 'Помилка збереження конфігурації' }, { status: 500 });
  }
}
