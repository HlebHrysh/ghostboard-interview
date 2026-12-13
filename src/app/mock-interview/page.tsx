import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ArenaViewUpgraded } from './ArenaViewUpgraded';
import { PaywallCard } from '@/components/ui/PaywallCard';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getArenaTranslations, getArenaUiTranslations } from '@/lib/arenaI18n';
import { serializeI18n } from '@/lib/hydrateI18n';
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
        variant="arena"
        isAuthenticated={true}
      />
    );
  }

  const { locale } = await resolveServerLocale();
  const initialArena = serializeI18n(getArenaTranslations(locale));
  const initialArenaUi = serializeI18n(getArenaUiTranslations(locale));

  return (
    <ArenaViewUpgraded
      initialLocale={locale}
      initialArena={initialArena}
      initialArenaUi={initialArenaUi}
    />
  );
}
