'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ArrowRight, ShieldCheck } from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import { useLocale } from '@/contexts/LocaleContext';

interface Props {
  t: HomeTranslations;
}

export const NoBsFaqSection = React.memo(function NoBsFaqSection({ t }: Props) {
  const { locale } = useLocale();
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({ q1: true });

  const faqItems = useMemo(
    () => [
      { id: 'q1', q: t.faq.q1, a: t.faq.a1 },
      { id: 'q2', q: t.faq.q2, a: t.faq.a2 },
      { id: 'q3', q: t.faq.q3, a: t.faq.a3 },
      { id: 'q4', q: t.faq.q4, a: t.faq.a4 },
    ],
    [t.faq.q1, t.faq.a1, t.faq.q2, t.faq.a2, t.faq.q3, t.faq.a3, t.faq.q4, t.faq.a4]
  );

  const handleToggle = useCallback((id: string) => {
    setOpenMap((prev) => {
      const nextOpen = !prev[id];
      if (nextOpen) {
        trackFunnelEvent('faq_fear_expanded', {
          locale,
          questionId: id,
        });
      }
      return { ...prev, [id]: nextOpen };
    });
  }, [locale]);

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        <div className="lg:col-span-5 lg:sticky lg:top-28">
          <div className="gb-apple-pill px-3 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
            <span>{t.faq.badge.replace(/^[●•]\s*/, '')}</span>
          </div>

          <h2
            id="faq-heading"
            className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-[-0.035em] leading-[1.06] gb-display-heading"
          >
            {t.faq.title}
          </h2>

          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.faq.subtitle}
          </p>

          <div className="border-t border-white/[0.08] pt-5 mt-6 space-y-2.5">
            <p className="text-xs font-mono text-zinc-400">
              {isUa
                ? 'Залишилися технічні запитання?'
                : isPl
                  ? 'Masz jeszcze pytania techniczne?'
                  : 'Still have technical questions?'}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono">
              <Link
                href="/guide"
                className="inline-flex items-center gap-1.5 text-sky-300 hover:text-white transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {isUa
                    ? 'Прочитати Security & Architecture Guide'
                    : isPl
                      ? 'Przeczytaj Security & Architecture Guide'
                      : 'Read Security & Architecture Guide'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/privacy"
                className="text-zinc-300 hover:text-white transition-colors underline underline-offset-4 decoration-white/20 cursor-pointer"
              >
                {isUa
                  ? 'Політика конфіденційності'
                  : isPl
                    ? 'Polityka prywatności'
                    : 'Privacy & Data Policy'}
              </Link>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 border-y border-white/10 divide-y divide-white/10">
          {faqItems.map((item) => {
            const isOpen = Boolean(openMap[item.id]);
            const panelId = `faq-panel-${item.id}`;
            const triggerId = `faq-trigger-${item.id}`;
            return (
              <div key={item.id} className="py-1">
                <h3>
                  <button
                    id={triggerId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => handleToggle(item.id)}
                    className="w-full py-5 text-left flex items-center justify-between gap-4 cursor-pointer select-none group focus-visible:outline-2 focus-visible:outline-sky-400 rounded-lg"
                  >
                    <span className="text-base sm:text-lg font-semibold text-[#FAFAFA] group-hover:text-white tracking-tight leading-snug">
                      {item.q}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`gb-apple-pill w-7 h-7 rounded-full shrink-0 ${
                        isOpen ? 'gb-iridescent-beam text-white' : 'text-zinc-400 group-hover:text-zinc-200'
                      }`}
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>
                </h3>

                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  className="gb-accordion-panel"
                  data-open={isOpen ? 'true' : 'false'}
                >
                  <div className="gb-accordion-inner">
                    <p className="pb-5 text-sm text-zinc-400 leading-relaxed pr-8">
                      {item.a}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
});
export default NoBsFaqSection;
