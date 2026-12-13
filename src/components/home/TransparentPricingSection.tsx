'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Check, ShieldCheck, ArrowRight, Zap, Clock } from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import { useLocale } from '@/contexts/LocaleContext';
import {
  BILLING_PLANS,
  FREE_TIER_QUOTAS,
  formatMoney,
  type BillingPlanDefinition,
} from '@/lib/billing/plans';

interface Props {
  t: HomeTranslations;
}

const SPRING_PHYSICS = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

export const TransparentPricingSection = React.memo(function TransparentPricingSection({ t }: Props) {
  const { locale } = useLocale();
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'annual'>('monthly');

  const handlePlanClick = (planName: string, targetUrl: string) => {
    trackFunnelEvent('pricing_plan_selected', {
      locale,
      plan: planName,
      interval: billingInterval,
      target: targetUrl,
    });
  };

  const plansMap: Record<string, BillingPlanDefinition | undefined> = BILLING_PLANS;
  const sprintPlan = plansMap.sprint_7d;

  const plans = useMemo(() => {
    const proMonthly = plansMap.pro_monthly;
    const proAnnual = plansMap.pro_annual;
    const lifetimePlan = plansMap.lifetime;

    const freePrice = formatMoney(0, 'USD');
    const proPrice =
      billingInterval === 'annual' && proAnnual
        ? formatMoney(proAnnual.monthlyEquivalentMinor.USD, 'USD')
        : proMonthly
          ? formatMoney(proMonthly.amountsMinor.USD, 'USD')
          : formatMoney(0, 'USD');
    const proAnnualTotal = proAnnual ? formatMoney(proAnnual.amountsMinor.USD, 'USD') : proPrice;
    const proDiscount = proAnnual?.discountPercent ?? 20;
    const lifetimePrice = lifetimePlan ? formatMoney(lifetimePlan.amountsMinor.USD, 'USD') : '$79';
    const annualEquivPrice = proAnnual
      ? formatMoney(proAnnual.monthlyEquivalentMinor.USD, 'USD')
      : proPrice;

    const proCta = isUa
      ? `Оформити Pro (${proPrice}/міс)`
      : isPl
        ? `Wybierz Pro (${proPrice}/mies.)`
        : billingInterval === 'annual'
          ? `Upgrade to Pro (${proPrice}/mo)`
          : t.pricing.offerPack.cta.replace(/\s*→\s*$/, '');

    return [
      {
        id: 'sandbox',
        data: {
          ...t.pricing.sandbox,
          price: freePrice,
          features: [
            isUa
              ? `${FREE_TIER_QUOTAS.aiAnswers} безкоштовних AI-відповідей у live-сесії`
              : isPl
                ? `${FREE_TIER_QUOTAS.aiAnswers} darmowych odpowiedzi AI na żywo`
                : `${FREE_TIER_QUOTAS.aiAnswers} free trial AI answers in live copilot`,
            ...t.pricing.sandbox.features.slice(1, 4),
          ],
        },
        ctaText: t.pricing.sandbox.cta.replace(/\s*→\s*$/, ''),
        popular: false,
        url: '/interview',
        subNote: null as string | null,
      },
      {
        id: 'pro',
        data: {
          ...t.pricing.offerPack,
          price: proPrice,
        },
        ctaText: proCta,
        popular: true,
        url:
          billingInterval === 'annual'
            ? '/pricing?plan=pro_annual&interval=annual'
            : '/pricing?plan=pro_monthly&interval=monthly',
        subNote:
          billingInterval === 'annual'
            ? isUa
              ? `Оплата ${proAnnualTotal}/рік (-${proDiscount}%)`
              : isPl
                ? `Rozliczenie ${proAnnualTotal}/rok (-${proDiscount}%)`
                : `Billed ${proAnnualTotal}/yr (-${proDiscount}%)`
            : isUa
              ? `${annualEquivPrice}/міс при річній оплаті (-${proDiscount}%)`
              : isPl
                ? `${annualEquivPrice}/mies. przy płatności rocznej (-${proDiscount}%)`
                : `${annualEquivPrice}/mo billed annually (-${proDiscount}%)`,
      },
      {
        id: 'unlimited',
        data: {
          ...t.pricing.unlimited,
          price: lifetimePrice,
        },
        ctaText: t.pricing.unlimited.cta.replace(/\s*→\s*$/, ''),
        popular: false,
        url: '/pricing?plan=lifetime',
        subNote: isUa
          ? 'Одноразовий платіж · назавжди'
          : isPl
            ? 'Jednorazowa płatność · na zawsze'
            : 'Single payment · lifetime Pro access',
      },
    ];
  }, [billingInterval, isPl, isUa, plansMap, t.pricing]);

  return (
    <section
      id="pricing"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <div className="gb-apple-pill px-3.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{t.pricing.badge.replace(/^[●•]\s*/, '')}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.pricing.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.pricing.subtitle}
          </p>

          <div className="mt-6 gb-apple-dock inline-flex items-center gap-1 p-1 rounded-full">
            <button
              type="button"
              onClick={() => setBillingInterval('monthly')}
              className={`relative px-4 py-1.5 rounded-full text-xs font-mono transition-colors cursor-pointer z-10 ${
                billingInterval === 'monthly'
                  ? 'text-[#050507] font-bold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {billingInterval === 'monthly' && (
                <motion.span
                  layoutId="pricing-interval-pill"
                  transition={SPRING_PHYSICS}
                  className="absolute inset-0 rounded-full bg-white -z-10"
                />
              )}
              {t.pricing.billingMonthly}
            </button>
            <button
              type="button"
              onClick={() => setBillingInterval('annual')}
              className={`relative px-4 py-1.5 rounded-full text-xs font-mono transition-colors cursor-pointer z-10 inline-flex items-center gap-1.5 ${
                billingInterval === 'annual'
                  ? 'text-[#050507] font-bold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {billingInterval === 'annual' && (
                <motion.span
                  layoutId="pricing-interval-pill"
                  transition={SPRING_PHYSICS}
                  className="absolute inset-0 rounded-full bg-white -z-10"
                />
              )}
              <span>{t.pricing.billingAnnual}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {plans.map((p) => {
            const cardFeatures = p.data.features.slice(0, 4);

            return (
              <div
                key={p.id}
                data-active={p.popular ? 'true' : 'false'}
                className={`gb-iridescent-card rounded-3xl p-7 sm:p-8 flex flex-col justify-between relative ${
                  p.popular ? 'gb-iridescent-beam' : ''
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <span className="gb-apple-pill text-[11px] font-mono uppercase tracking-wider text-zinc-200 font-semibold px-3 py-1 rounded-full">
                      {p.data.badge}
                    </span>
                    {p.popular && p.data.popularTag ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-400/35 text-sky-200 font-mono text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">
                        <Zap className="w-3 h-3 fill-current" />
                        <span>{p.data.popularTag}</span>
                      </span>
                    ) : null}
                  </div>

                  <h3 className="font-display text-xl sm:text-2xl font-bold gb-display-heading tracking-tight mb-1">
                    {p.data.name}
                  </h3>

                  <div className="my-4 pb-4 border-b border-white/[0.08]">
                    <div className="flex items-baseline gap-2">
                      <span className="font-display tabular-nums text-4xl font-extrabold gb-display-heading tracking-tight">
                        {p.data.price}
                      </span>
                      <span className="text-xs font-mono text-zinc-400">{p.data.period}</span>
                    </div>
                    {p.subNote && (
                      <div className="mt-1.5 text-[11px] font-mono text-sky-300">
                        {p.subNote}
                      </div>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed mb-5">
                    {p.data.desc}
                  </p>

                  <div className="space-y-2 mb-6">
                    {cardFeatures.map((item) => (
                      <div
                        key={item}
                        className="flex items-start gap-2.5 text-xs text-zinc-200 font-mono bg-[#050507] border border-white/[0.08] rounded-xl px-3 py-2"
                      >
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            p.popular ? 'text-emerald-400' : 'text-zinc-400'
                          }`}
                        />
                        <span className="leading-snug">{item}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <Link
                  href={p.url}
                  onClick={() => handlePlanClick(p.id, p.url)}
                  className={`w-full py-3.5 px-4 rounded-2xl text-center text-xs sm:text-sm gap-2 ${
                    p.popular ? 'gb-apple-primary' : 'gb-apple-pill font-semibold'
                  }`}
                >
                  <span>{p.ctaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            );
          })}
        </div>

        {/* Dynamic 7-Day Interview Sprint Banner when enabled on backend */}
        {sprintPlan && (
          <div className="mt-6 gb-iridescent-card rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4 border border-sky-400/25">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-sky-300" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#FAFAFA] font-mono">
                  {isUa ? sprintPlan.nameUa : sprintPlan.name} ·{' '}
                  <span className="text-sky-300">
                    {formatMoney(sprintPlan.amountsMinor.USD, 'USD')}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  {isUa ? sprintPlan.descriptionUa : sprintPlan.description}
                </p>
              </div>
            </div>
            <Link
              href="/pricing?plan=sprint_7d"
              onClick={() => handlePlanClick('sprint_7d', '/pricing?plan=sprint_7d')}
              className="gb-apple-pill px-4 py-2 rounded-xl text-xs font-mono font-semibold gap-1.5 shrink-0"
            >
              <span>{isUa ? 'Обрати 7-Day Sprint' : isPl ? 'Wybierz 7-Day Sprint' : 'Get 7-Day Sprint'}</span>
              <ArrowRight className="w-3.5 h-3.5 text-sky-400" />
            </Link>
          </div>
        )}

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/pricing"
            className="gb-apple-pill px-6 py-3 rounded-2xl text-xs sm:text-sm font-semibold gap-2"
          >
            <span>
              {isUa
                ? 'Переглянути детальне порівняння всіх тарифів та матрицю фіч'
                : isPl
                  ? 'Zobacz pełne porównanie planów i macierz funkcji'
                  : 'View full plan comparison & feature matrix'}
            </span>
            <ArrowRight className="w-4 h-4 text-sky-400" />
          </Link>
        </div>

        <div className="mt-8 text-center text-xs text-zinc-400 flex items-center justify-center gap-2 font-mono">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>{t.pricing.guarantee}</span>
        </div>
      </div>
    </section>
  );
});
export default TransparentPricingSection;
