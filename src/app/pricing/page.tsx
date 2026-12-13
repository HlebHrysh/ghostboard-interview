import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { PricingClient } from '@/components/ui/PricingClient';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getPricingTranslations } from '@/lib/pricingI18n';
import { BILLING_PLANS, FREE_TIER_QUOTAS } from '@/lib/billing/plans';

export const metadata: Metadata = {
  title: 'Pricing & Plans',
  description:
    'Transparent pricing for Ghostboard Stealth AI Interview Teleprompter: Free Trial, 7-Day Interview Sprint, Pro Monthly/Annual, and Lifetime Pass with 7-day refund guarantee.',
  alternates: {
    canonical: '/pricing',
  },
};

export default async function PricingPage() {
  const { locale } = await resolveServerLocale();
  const initialTranslations = getPricingTranslations(locale);

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <PricingClient
        initialPlans={BILLING_PLANS}
        initialFreeQuotas={FREE_TIER_QUOTAS}
        initialLocale={locale}
        initialTranslations={initialTranslations}
      />
    </Suspense>
  );
}
