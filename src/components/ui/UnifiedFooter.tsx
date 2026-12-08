'use client';

import React from 'react';
import Link from 'next/link';
import { GhostDetectiveLogo } from './GhostDetectiveLogo';
import { ShieldCheck, Terminal, Mail } from 'lucide-react';
import { useLocale } from '@/contexts/LocaleContext';
import { getModalsTranslations } from '@/lib/modalsI18n';

export const UnifiedFooter: React.FC = () => {
  const { locale, t } = useLocale();
  const m = getModalsTranslations(locale);
  const f = m.footer;

  const extra =
    locale === 'ua'
      ? {
          download: 'Завантажити додаток',
          profile: 'Профіль і резюме',
          refunds: 'Повернення коштів',
          support: 'Підтримка (support@ghostboard.ai)',
          telegram: 'Telegram-підтримка',
        }
      : locale === 'pl'
        ? {
            download: 'Pobierz aplikację',
            profile: 'Profil i CV',
            refunds: 'Polityka zwrotów',
            support: 'Wsparcie (support@ghostboard.ai)',
            telegram: 'Wsparcie Telegram',
          }
        : {
            download: 'Download App',
            profile: 'Profile & CV',
            refunds: 'Refund Policy',
            support: 'Support (support@ghostboard.ai)',
            telegram: 'Telegram Support',
          };

  return (
    <footer className="relative w-full bg-[#000000] border-t border-[var(--gb-border-subtle)] text-zinc-400 py-14 px-4 sm:px-8 select-none">
      {/* Subtle Top Iridescent Hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px gb-prism-hairline opacity-75"
      />
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 pb-12 border-b border-[var(--gb-border-subtle)]">
          {/* Brand Column */}
          <div className="md:col-span-2 space-y-4">
            <Link href="/" className="flex items-center gap-3 w-fit group cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/85">
              <GhostDetectiveLogo size="md" />
              <div>
                <span className="font-display font-extrabold text-base tracking-[0.22em] gb-display-heading">
                  GHOSTBOARD
                </span>
                <span className="block text-[11px] font-mono text-zinc-400 uppercase tracking-widest mt-0.5">
                  {f.tagline}
                </span>
              </div>
            </Link>
            <p className="text-sm text-zinc-300 max-w-md font-sans leading-relaxed">
              {f.desc}
            </p>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-[var(--gb-border-subtle)] text-zinc-200 text-xs font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00d294] shrink-0" aria-hidden="true" />
              <span>{f.ramBadge}</span>
            </div>
          </div>

          {/* Nav links */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-mono font-bold text-white uppercase tracking-wider">
              {f.ecoTitle}
            </h4>
            <ul className="space-y-1 text-xs font-mono">
              <li>
                <Link href="/#features" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {f.featLink}
                </Link>
              </li>
              <li>
                <Link href="/download" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {extra.download}
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {f.pricingLink}
                </Link>
              </li>
              <li>
                <Link href="/guide" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {f.guideLink}
                </Link>
              </li>
              <li>
                <Link href="/mock-interview" className="inline-flex items-center gap-1.5 py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  <span>{t.nav.arena}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-100 border border-[var(--gb-border-highlight)] font-semibold">SCORECARD</span>
                </Link>
              </li>
              <li>
                <Link href="/profile" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {extra.profile}
                </Link>
              </li>
              <li>
                <Link href="/interview?modal=soundcheck" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {m.soundcheck.title}
                </Link>
              </li>
              <li>
                <Link href="/interview" className="inline-flex items-center gap-1 py-1.5 min-h-[36px] sm:min-h-[30px] text-white hover:text-sky-300 hover:underline font-bold cursor-pointer">
                  <span>{f.copilotLink}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal & Security */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-mono font-bold text-white uppercase tracking-wider">
              {f.legalTitle}
            </h4>
            <ul className="space-y-1 text-xs font-mono">
              <li>
                <Link href="/terms" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {f.termsLink}
                </Link>
              </li>
              <li>
                <Link href="/terms#refunds" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {extra.refunds}
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {f.privacyLink}
                </Link>
              </li>
              <li>
                <Link href="/settings" className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer">
                  {f.settingsLink}
                </Link>
              </li>
              <li>
                <a
                  href="mailto:support@ghostboard.ai"
                  className="inline-flex items-center gap-1.5 py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Mail className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />
                  <span>{extra.support}</span>
                </a>
              </li>
              <li>
                <a
                  href="https://t.me/ghostboard_support"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center py-1.5 min-h-[36px] sm:min-h-[30px] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  {extra.telegram} ↗
                </a>
              </li>
              <li className="pt-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 font-mono">
                  <Terminal className="w-3 h-3 text-sky-400" aria-hidden="true" />
                  <span>Native PipeWire / CoreAudio</span>
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-zinc-400">
          <div>
            © {new Date().getFullYear()} Ghostboard Studio. {f.rights}
          </div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00d294]" aria-hidden="true" />
              <span className="text-zinc-300">Deepgram Nova-3 &amp; Gemini 3.8 Flash</span>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};
