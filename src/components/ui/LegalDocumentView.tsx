'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText, Mail, Send, Shield } from 'lucide-react';
import { UnifiedNavbar } from '@/components/ui/UnifiedNavbar';
import { UnifiedFooter } from '@/components/ui/UnifiedFooter';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { useLocale } from '@/contexts/LocaleContext';
import { getLegalTranslations } from '@/lib/legalI18n';
import { ReadingSpine } from '@/components/singularity/ReadingSpine';

function SectionHeading({
  id,
  children,
}: {
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <h2
      id={id}
      className="text-base font-black mb-3 mt-8 font-mono flex items-center gap-2.5 scroll-mt-24"
    >
      <span className="w-1.5 h-4 rounded-full bg-gradient-to-b from-sky-400 via-violet-400 to-emerald-400 shadow-[0_0_8px_rgba(56,189,248,0.5)] flex-shrink-0" />
      <span className="gb-display-heading">{children}</span>
    </h2>
  );
}

function Paragraph({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-zinc-300 leading-relaxed font-sans mb-3">{children}</p>;
}

export function LegalDocumentView({ kind }: { kind: 'privacy' | 'terms' }) {
  const { locale, t } = useLocale();
  const legalData = getLegalTranslations(locale);

  if (kind === 'privacy') {
    const legal = legalData.privacy;
    return (
      <div className="gb-page-canvas min-h-screen bg-[#050507] text-[#FAFAFA] flex flex-col justify-between selection:bg-sky-500/25 selection:text-white">
        <ReadingSpine />
        <UnifiedNavbar />

        <SubpageStripesContainer pattern="spine" className="flex-1 py-12 px-4 sm:px-6">
          <main className="max-w-3xl mx-auto w-full">
            <div className="surface-specular rounded-3xl p-6 sm:p-10">
              <div className="flex items-center justify-between pb-6 mb-6 border-b border-white/[0.08] gap-3">
                <div className="flex items-center gap-3">
                  <Link
                    href="/"
                    className="p-2 rounded-xl bg-white/[0.04] border border-white/10 text-zinc-400 hover:text-white hover:border-sky-400/35 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </Link>
                  <div>
                    <div className="flex items-center gap-2">
                      <GhostDetectiveLogo size="mini" />
                      <h1 className="text-base font-black gb-display-heading font-mono tracking-wider uppercase flex items-center gap-2">
                        <Shield className="w-4 h-4 text-sky-400" />
                        {legal.title}
                      </h1>
                    </div>
                    <p className="text-xs text-zinc-500 font-mono mt-0.5">{legal.updated}</p>
                  </div>
                </div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-sky-200 bg-sky-500/10 px-2.5 py-1 rounded-full border border-sky-400/25 hidden sm:inline-block">
                  {legal.badge}
                </span>
              </div>

              <Paragraph>{legal.intro}</Paragraph>

              <SectionHeading>{legal.sec1Title}</SectionHeading>
              <Paragraph>{legal.sec1Text}</Paragraph>

              <SectionHeading>{legal.sec2Title}</SectionHeading>
              <Paragraph>{legal.sec2Text}</Paragraph>
              <ul className="text-sm text-zinc-300 space-y-1.5 mb-4 pl-4 font-sans">
                {legal.sec2Items.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>

              <SectionHeading>{legal.sec3Title}</SectionHeading>
              <Paragraph>{legal.sec3Text}</Paragraph>

              <SectionHeading>{legal.sec4Title}</SectionHeading>
              <Paragraph>{legal.sec4Text}</Paragraph>

              <SectionHeading>{legal.sec5Title}</SectionHeading>
              <Paragraph>{legal.sec5Text}</Paragraph>

              {legal.operatorTitle && legal.operatorText && (
                <>
                  <SectionHeading>{legal.operatorTitle}</SectionHeading>
                  <Paragraph>{legal.operatorText}</Paragraph>
                </>
              )}

              <div className="mt-8 p-4 rounded-2xl bg-[#09090b] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                <a
                  href="mailto:support@ghostboard.ai"
                  className="inline-flex items-center gap-2 text-sky-300 hover:text-white transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>support@ghostboard.ai</span>
                </a>
                <a
                  href="https://t.me/ghostboard_support"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-emerald-300 hover:text-white transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>@ghostboard_support</span>
                </a>
              </div>

              <div className="mt-10 pt-6 border-t border-white/[0.08] flex items-center justify-between text-xs font-mono">
                <Link href="/terms" className="text-zinc-400 hover:text-white transition-colors">
                  {t.footer.terms} →
                </Link>
                <Link href="/interview" className="text-zinc-200 hover:text-white hover:underline font-bold">
                  {t.nav.launchCopilot} →
                </Link>
              </div>
            </div>
          </main>
        </SubpageStripesContainer>

        <UnifiedFooter />
      </div>
    );
  }

  const legal = legalData.terms;
  return (
    <div className="gb-page-canvas min-h-screen bg-[#050507] text-[#FAFAFA] flex flex-col justify-between selection:bg-sky-500/25 selection:text-white">
      <ReadingSpine />
      <UnifiedNavbar />

      <SubpageStripesContainer pattern="spine" className="flex-1 py-12 px-4 sm:px-6">
        <main className="max-w-3xl mx-auto w-full">
          <div className="surface-specular rounded-3xl p-6 sm:p-10">
            <div className="flex items-center justify-between pb-6 mb-6 border-b border-white/[0.08] gap-3">
              <div className="flex items-center gap-3">
                <Link
                  href="/"
                  className="p-2 rounded-xl bg-white/[0.04] border border-white/10 text-zinc-400 hover:text-white hover:border-sky-400/35 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Link>
                <div>
                  <div className="flex items-center gap-2">
                    <GhostDetectiveLogo size="mini" />
                    <h1 className="text-base font-black gb-display-heading font-mono tracking-wider uppercase flex items-center gap-2">
                      <FileText className="w-4 h-4 text-sky-400" />
                      {legal.title}
                    </h1>
                  </div>
                  <p className="text-xs text-zinc-500 font-mono mt-0.5">{legal.updated}</p>
                </div>
              </div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-sky-200 bg-sky-500/10 px-2.5 py-1 rounded-full border border-sky-400/25 hidden sm:inline-block">
                {legal.badge}
              </span>
            </div>

            <Paragraph>{legal.intro}</Paragraph>

            <SectionHeading>{legal.sec1Title}</SectionHeading>
            <Paragraph>{legal.sec1Text}</Paragraph>

            <SectionHeading>{legal.sec2Title}</SectionHeading>
            <Paragraph>{legal.sec2Text}</Paragraph>

            <SectionHeading>{legal.sec3Title}</SectionHeading>
            <Paragraph>{legal.sec3Text}</Paragraph>

            <SectionHeading>{legal.sec4Title}</SectionHeading>
            <Paragraph>{legal.sec4Text}</Paragraph>

            {legal.refundTitle && legal.refundText && (
              <>
                <SectionHeading id="refunds">{legal.refundTitle}</SectionHeading>
                <Paragraph>{legal.refundText}</Paragraph>
              </>
            )}

            {legal.operatorTitle && legal.operatorText && (
              <>
                <SectionHeading>{legal.operatorTitle}</SectionHeading>
                <Paragraph>{legal.operatorText}</Paragraph>
              </>
            )}

            <div className="mt-8 p-4 rounded-2xl bg-[#09090b] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
              <a
                href="mailto:support@ghostboard.ai"
                className="inline-flex items-center gap-2 text-sky-300 hover:text-white transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>support@ghostboard.ai</span>
              </a>
              <a
                href="https://t.me/ghostboard_support"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-emerald-300 hover:text-white transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>@ghostboard_support</span>
              </a>
            </div>

            <div className="mt-10 pt-6 border-t border-white/[0.08] flex items-center justify-between text-xs font-mono">
              <Link href="/privacy" className="text-zinc-400 hover:text-white transition-colors">
                {t.footer.privacy} →
              </Link>
              <Link href="/interview" className="text-zinc-200 hover:text-white hover:underline font-bold">
                {t.nav.launchCopilot} →
              </Link>
            </div>
          </div>
        </main>
      </SubpageStripesContainer>

      <UnifiedFooter />
    </div>
  );
}
export default LegalDocumentView;
