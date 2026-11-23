import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import DualStreamCopilot from '@/components/interview/DualStreamCopilot';
import { PaywallCard } from '@/components/ui/PaywallCard';
import { getSessionUser } from '@/lib/serverDb';
import { resolveEffectivePlan } from '@/lib/devGuard';
import { FREE_TRIAL_QUESTIONS } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Interview Copilot | Ghostboard',
  description: 'Dual-stream live dialogue and AI teleprompter.',
};

export default async function InterviewPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('ghostboard_session')?.value?.trim();
  const user = token ? await getSessionUser(token) : null;

  if (!user) {
    redirect('/auth/login?from=/interview');
  }

  const effectivePlan = resolveEffectivePlan(user);
  const trialUsed = user.trialQuestionsUsed ?? 0;

  if (effectivePlan === 'free' && trialUsed >= FREE_TRIAL_QUESTIONS) {
    return (
      <PaywallCard
        title="Бесплатный лимит сессий исчерпан"
        description="Вы использовали все бесплатные вопросы AI-телесуфлера. Перейдите на Pro или Lifetime для безлимитных интервью, Panic Shield и OCR-анализа экрана."
        badge="TRIAL LIMIT REACHED"
        isAuthenticated={true}
        usedCount={trialUsed}
        limitCount={FREE_TRIAL_QUESTIONS}
      />
    );
  }

  return <DualStreamCopilot />;
}
