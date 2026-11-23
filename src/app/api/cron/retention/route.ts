import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/serverDb';
import { sendRetentionEmail } from '@/lib/mail';

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// This is required for Next.js to not cache this cron endpoint
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const noStoreHeaders = { 'Cache-Control': 'no-store' };
  try {
    // 1. Verify Authorization — CRON_SECRET is mandatory
    const authHeader = req.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      console.error('[Cron] CRON_SECRET env var is not set — cron endpoint locked down');
      return NextResponse.json({ error: 'Cron not configured' }, { status: 503, headers: noStoreHeaders });
    }
    if (!authHeader || !timingSafeEqualStrings(authHeader, `Bearer ${cronSecret}`)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStoreHeaders });
    }


    // 2. Find users who haven't trained in exactly 3 days
    // We look for users whose latest session is between 72 and 96 hours ago
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    const fourDaysAgo = new Date();
    fourDaysAgo.setDate(fourDaysAgo.getDate() - 4);

    // Query bounded to active non-banned users with a cap of 500 per run
    const usersToEmail = await prisma.user.findMany({
      where: {
        isBanned: false,
        history: {
          some: {
            // They have a history entry in the 3-4 days window...
            timestamp: {
              gte: fourDaysAgo.getTime(),
              lt: threeDaysAgo.getTime(),
            }
          },
          none: {
            // ...but NO history entries more recent than 3 days ago
            timestamp: {
              gte: threeDaysAgo.getTime(),
            }
          }
        }
      },
      take: 500,
      select: {
        id: true,
        email: true,
        name: true,
      }
    });

    // 3. Send emails
    let sentCount = 0;
    for (const user of usersToEmail) {
      if (user.email) {
        const result = await sendRetentionEmail(user.email, user.name || 'Кандидат');
        if (result.success) {
          sentCount++;
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: `Processed retention cron job. Sent ${sentCount} emails out of ${usersToEmail.length} candidates.`,
      },
      { headers: noStoreHeaders }
    );
  } catch (error: unknown) {
    console.error('Retention Cron Error:', error);
    return NextResponse.json(
      { error: (error as { message?: string })?.message || 'Internal error' },
      { status: 500, headers: noStoreHeaders }
    );
  }
}
