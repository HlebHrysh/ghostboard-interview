'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Download, ShieldCheck } from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import { useLocale } from '@/contexts/LocaleContext';

interface Props {
  t: HomeTranslations;
}

export const FooterSmartCta = React.memo(function FooterSmartCta({ t }: Props) {
  const { locale } = useLocale();
  const cleanBadge = t.footerCta.badge.replace(/^[●•]\s*/, '');
  const cleanPrimaryCta = t.footerCta.primaryButton.replace(/\s*→\s*$/, '');

  return (
    <section className="relative py-20 sm:py-28 px-4 sm:px-6 overflow-x-clip border-t border-white/[0.06]">
      <div className="gb-iridescent-card-static max-w-4xl mx-auto text-center rounded-3xl relative overflow-hidden p-[1px]">
        <span aria-hidden="true" className="gb-beam-gpu-layer">
          <span className="gb-beam-gpu-spinner" />
        </span>
        <div className="gb-beam-gpu-inner rounded-[calc(1.5rem-1px)] p-8 sm:p-14 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-[radial-gradient(ellipse_65%_100%_at_50%_100%,rgba(48,128,255,0.14),rgba(141,84,255,0.08)_45%,transparent_75%)]"
        />

        <div className="relative z-10">
          <div className="gb-apple-pill px-3.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-6 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{cleanBadge}</span>
          </div>

          <h2 className="font-display text-3xl sm:text-5xl md:text-[3.25rem] font-extrabold tracking-[-0.035em] leading-[1.06] gb-display-heading max-w-3xl mx-auto">
            {t.footerCta.title}
          </h2>

          <p className="mt-5 text-sm sm:text-base text-zinc-300 max-w-2xl mx-auto leading-relaxed">
            {t.footerCta.subtitle}
          </p>

          <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link
              href="/interview"
              onClick={() =>
                trackFunnelEvent('footer_cta_launch_clicked', {
                  locale,
                  target: '/interview',
                })
              }
              className="gb-apple-primary w-full sm:w-auto px-7 py-3.5 rounded-2xl text-sm gap-2"
            >
              <span>{cleanPrimaryCta}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href="/download"
              onClick={() =>
                trackFunnelEvent('footer_cta_download_clicked', {
                  locale,
                  target: '/download',
                })
              }
              className="gb-apple-pill w-full sm:w-auto px-7 py-3.5 rounded-2xl font-semibold text-sm gap-2"
            >
              <Download className="w-4 h-4 text-sky-400" />
              <span>{t.footerCta.secondaryButton}</span>
            </Link>
          </div>

          <div className="mt-6 text-xs text-zinc-400 flex items-center justify-center gap-2 font-mono">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>{t.footerCta.guaranteeNote}</span>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
});
export default FooterSmartCta;
