import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ArenaViewUpgraded } from './ArenaViewUpgraded';
import { PaywallCard } from '@/components/ui/PaywallCard';
import { getSessionUser } from '@/lib/serverDb';
import { resolveEffectivePlan } from '@/lib/devGuard';
import { can } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export default async function MockInterviewPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('ghostboard_session')?.value?.trim();
  const user = token ? await getSessionUser(token) : null;

  if (!user) {
    redirect('/auth/login?from=/mock-interview');
  }

  const effectivePlan = resolveEffectivePlan(user);
  if (!can(effectivePlan, 'mock_interview')) {
    return (
      <PaywallCard
        title="AI Mock-Интервью доступно на Pro"
        description="Реалистичная симуляция технического собеседования с голосовым AI-интервьюером, разбором ответов и 3D Scorecard доступна только на тарифах Pro и Lifetime."
        badge="PRO ARENA LOCKED"
        isAuthenticated={true}
      />
    );
  }

  return <ArenaViewUpgraded />;
}
