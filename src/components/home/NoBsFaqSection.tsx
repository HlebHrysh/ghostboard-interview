'use client';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import { useLocale } from '@/contexts/LocaleContext';

interface Props {
  t: HomeTranslations;
}

export function NoBsFaqSection({ t }: Props) {
  const { locale } = useLocale();
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({ q1: true });

  const faqItems = [
    { id: 'q1', q: t.faq.q1, a: t.faq.a1 },
    { id: 'q2', q: t.faq.q2, a: t.faq.a2 },
    { id: 'q3', q: t.faq.q3, a: t.faq.a3 },
    { id: 'q4', q: t.faq.q4, a: t.faq.a4 },
  ];

  const handleToggle = (id: string, isNowOpen: boolean) => {
    setOpenMap((prev) => {
      if (Boolean(prev[id]) === isNowOpen) return prev;
      return { ...prev, [id]: isNowOpen };
    });
    if (isNowOpen) {
      trackFunnelEvent('faq_fear_expanded', {
        locale,
        questionId: id,
      });
    }
  };

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-14">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-xs font-mono text-amber-400 mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span>{t.faq.badge.replace(/^[●•]\s*/, '')}</span>
          </div>
          <h2
            id="faq-heading"
            className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white"
          >
            {t.faq.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.faq.subtitle}
          </p>
        </div>

        {/* Non-Exclusive Native <details> Accordion */}
        <div className="space-y-4">
          {faqItems.map((item) => {
            const isOpen = Boolean(openMap[item.id]);
            return (
              <details
                key={item.id}
                open={isOpen}
                onToggle={(e) => handleToggle(item.id, e.currentTarget.open)}
                className={`gb-faq-details bento-card rounded-3xl border transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)] ${
                  isOpen
                    ? 'bg-white/[0.05] border-white/25 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16),0_18px_40px_rgba(0,0,0,0.45)]'
                    : 'bg-white/[0.02] border-white/[0.09] hover:border-white/[0.16]'
                }`}
              >
                <summary className="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 cursor-pointer select-none">
                  <span className="text-base sm:text-lg font-semibold text-white tracking-tight">
                    {item.q}
                  </span>
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 bg-white/[0.05] border border-white/[0.08]"
                  >
                    <ChevronDown className="gb-faq-chevron w-4 h-4 text-zinc-300" />
                  </span>
                </summary>

                <div className="px-5 sm:px-6 pb-6 text-xs sm:text-sm text-zinc-300 leading-relaxed border-t border-white/[0.06] pt-4">
                  {item.a}
                </div>
              </details>
            );
          })}
        </div>
      </div>
    </section>
  );
}
