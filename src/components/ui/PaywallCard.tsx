'use client';

import React from 'react';
import Link from 'next/link';
import { Lock, Sparkles, ArrowRight, ArrowLeft, ShieldCheck } from 'lucide-react';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { useLocale } from '@/contexts/LocaleContext';
import {
  getSystemPagesI18n,
  resolvePaywallCopy,
  type PaywallVariant,
} from '@/lib/systemPagesI18n';

interface PaywallCardProps {
  variant?: PaywallVariant;
  featureKey?: 'copilot' | 'arena';
  title?: string;
  description?: string;
  badge?: string;
  isAuthenticated?: boolean;
  fullPage?: boolean;
  usedCount?: number;
  limitCount?: number;
}

export const PaywallCard: React.FC<PaywallCardProps> = ({
  variant,
  featureKey,
  title,
  description,
  badge,
  isAuthenticated = true,
  fullPage = true,
  usedCount,
  limitCount,
}) => {
  const { locale } = useLocale();
  const labels = getSystemPagesI18n(locale).paywallCard;
  const effectiveVariant: PaywallVariant | undefined =
    variant ?? (featureKey === 'arena' ? 'arena' : featureKey === 'copilot' ? 'trial' : undefined);
  const resolved = resolvePaywallCopy(locale, {
    variant: effectiveVariant,
    title,
    description,
    badge,
  });

  const card = (
    <div
      className="gb-iridescent-card gb-iridescent-beam w-full max-w-lg mx-auto rounded-3xl p-7 sm:p-9 text-center relative overflow-hidden bg-[#09090b]/92 border-[rgba(176,199,217,0.18)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-88 h-88 rounded-full bg-[radial-gradient(circle,rgba(48,128,255,0.14)_0%,rgba(141,84,255,0.10)_38%,rgba(0,210,148,0.06)_58%,transparent_74%)]"
      />

      <div className="relative z-10 flex flex-col items-center">
        <div className="w-12 h-12 rounded-2xl border border-[rgba(176,199,217,0.2)] bg-white/[0.05] flex items-center justify-center mb-5 shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.16)]">
          <Lock className="w-5 h-5 text-zinc-100" aria-hidden="true" />
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[rgba(176,199,217,0.2)] bg-white/[0.05] text-[11px] font-mono tracking-widest uppercase text-zinc-100 mb-4">
          <Sparkles className="w-3 h-3 text-sky-400" aria-hidden="true" />
          <span>{resolved.badge}</span>
        </span>

        <h1 className="text-xl sm:text-2xl font-bold tracking-tight gb-display-heading">
          {resolved.title}
        </h1>

        <p className="mt-2.5 text-sm text-zinc-400 leading-relaxed max-w-md">
          {resolved.description}
        </p>

        {typeof usedCount === 'number' && typeof limitCount === 'number' && (
          <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[rgba(176,199,217,0.18)] bg-white/[0.04] text-xs font-mono text-zinc-200 tabular-nums">
            <ShieldCheck className="w-3.5 h-3.5 text-[#00d294]" aria-hidden="true" />
            <span>
              {labels.usedCountLabel(Math.min(usedCount, limitCount), limitCount)}
            </span>
          </div>
        )}

        <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3 w-full">
          <Link
            href={isAuthenticated ? '/pricing' : '/auth/login?from=/pricing'}
            className="gb-apple-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer"
          >
            <span>{isAuthenticated ? labels.viewPricing : labels.signIn}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>

          <Link
            href="/profile"
            className="gb-apple-pill w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl text-sm font-medium cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{labels.toCabinet}</span>
          </Link>
        </div>
      </div>
    </div>
  );

  if (!fullPage) {
    return card;
  }

  return (
    <SubpageStripesContainer pattern="fracture" className="min-h-[100dvh] flex flex-col justify-between py-10 px-4 sm:px-6 bg-[#000000]">
      <div className="max-w-4xl mx-auto w-full flex items-center justify-between border-b border-[rgba(176,199,217,0.14)] pb-4">
        <Link href="/" className="inline-flex items-center gap-2.5 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/85">
          <GhostDetectiveLogo size="mini" />
          <span className="font-mono text-xs font-bold tracking-widest text-zinc-200 uppercase">
            GHOSTBOARD
          </span>
        </Link>
        <Link href="/pricing" className="text-xs font-mono text-zinc-300 hover:text-white transition-colors py-1.5 cursor-pointer">
          {labels.pricingNav}
        </Link>
      </div>

      <main className="my-auto py-12">{card}</main>

      <footer className="max-w-4xl mx-auto w-full text-center text-[11px] font-mono text-zinc-400 border-t border-[rgba(176,199,217,0.14)] pt-4">
        {labels.footer}
      </footer>
    </SubpageStripesContainer>
  );
};
