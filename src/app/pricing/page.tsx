import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { PricingClient } from '@/components/ui/PricingClient';
import { BILLING_PLANS, FREE_TIER_QUOTAS } from '@/lib/billing/plans';

export const metadata: Metadata = {
  title: 'Pricing & Plans',
  description:
    'Transparent pricing for Ghostboard Stealth AI Interview Teleprompter: Free Trial, 7-Day Interview Sprint, Pro Monthly/Annual, and Lifetime Pass with 7-day refund guarantee.',
  alternates: {
    canonical: '/pricing',
  },
};

export default function PricingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <PricingClient initialPlans={BILLING_PLANS} initialFreeQuotas={FREE_TIER_QUOTAS} />
    </Suspense>
  );
}
