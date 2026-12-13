'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SpatialSquircleBadge } from '@/components/ui/SpatialSquircleBadge';
import {
  ShieldCheck,
  Smartphone,
  Monitor,
  Laptop,
  Sparkles,
  Volume2,
  Eye,
  Lock,
  CheckCircle2,
  Terminal,
  HelpCircle,
  Radio,
  ChevronDown,
} from 'lucide-react';
import { UnifiedNavbar } from '@/components/ui/UnifiedNavbar';
import { UnifiedFooter } from '@/components/ui/UnifiedFooter';
import { SpotlightCard } from '@/components/ui/SpotlightCard';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { useLocale } from '@/contexts/LocaleContext';
import type { SupportedLocale } from '@/lib/geoLang';
import type { GuideI18n } from '@/lib/guideI18n';
import type { SystemPagesDictionary } from '@/lib/systemPagesI18n';
import { hydrateI18n, type SerializedI18n } from '@/lib/hydrateI18n';
import { ReadingSpine } from '@/components/singularity/ReadingSpine';
import { PreFlightDiagnosticWidget } from './PreFlightDiagnosticWidget';

type MainSection = 'audio' | 'stealth' | 'psychology';
type AudioOsTab = 'browser' | 'windows' | 'macos' | 'linux';
type GuideSectionsCopy = SystemPagesDictionary['guideSections'];

export interface GuideClientProps {
  initialLocale: SupportedLocale;
  initialSerializedGuide: SerializedI18n<GuideI18n>;
  initialSerializedSections: SerializedI18n<GuideSectionsCopy>;
}

export function GuideClient({
  initialLocale,
  initialSerializedGuide,
  initialSerializedSections,
}: GuideClientProps) {
  const { locale } = useLocale();
  const initialGuide = useMemo(
    () => hydrateI18n<GuideI18n>(initialSerializedGuide),
    [initialSerializedGuide]
  );
  const initialSections = useMemo(
    () => hydrateI18n<GuideSectionsCopy>(initialSerializedSections),
    [initialSerializedSections]
  );

  const [g, setG] = useState<GuideI18n>(initialGuide);
  const [gs, setGs] = useState<GuideSectionsCopy>(initialSections);

  useEffect(() => {
    if (locale === initialLocale) {
      setG(initialGuide);
      setGs(initialSections);
      return;
    }
    let cancelled = false;
    Promise.all([import('@/lib/guideI18n'), import('@/lib/systemPagesI18n')])
      .then(([guideMod, sysMod]) => {
        if (cancelled) return;
        setG(guideMod.getGuideTranslations(locale));
        setGs(sysMod.getSystemPagesI18n(locale).guideSections);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, initialGuide, initialSections]);

  const [mainSection, setMainSection] = useState<MainSection>('audio');
  const [audioOs, setAudioOs] = useState<AudioOsTab>('browser');
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  const toggleCheck = (idx: number) => {
    setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const checklistCount = Object.values(checkedItems).filter(Boolean).length;
  const totalItems = Math.min(g.checklistItems.length, 5);

  return (
    <div className="min-h-screen bg-[#050507] text-[#FAFAFA] selection:bg-sky-500/25 selection:text-white font-sans">
      <ReadingSpine />
      <UnifiedNavbar />

      <SubpageStripesContainer pattern="blueprint" className="flex-1 py-10 sm:py-16 px-4 sm:px-6">
        <main className="max-w-5xl mx-auto space-y-10">
          {/* Header Hero */}
          <div className="text-center max-w-3xl mx-auto">
            <SpatialSquircleBadge
              src="/videos/book.mp4"
              accent="cyan"
              size="hero"
              centered
              className="mb-6"
            />

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/[0.08] border border-sky-400/25 text-sky-200 font-mono text-xs font-bold tracking-[0.18em] uppercase mb-3">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>{g.heroBadge}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold font-display gb-display-heading tracking-[-0.03em] leading-tight">
              {g.heroTitlePrefix} {g.heroTitleHighlight} {g.heroTitleSuffix}
            </h1>

            <p className="text-xs sm:text-sm text-zinc-400 mt-3 leading-relaxed font-sans max-w-xl mx-auto">
              {g.heroDesc}
            </p>
          </div>

          {/* Interactive 4-Panel Pre-Call Diagnostic Suite */}
          <PreFlightDiagnosticWidget locale={locale} initialCopy={gs.diagnosticWidget} />

          {/* Pre-Flight Readiness Checklist */}
          <section className="gb-deferred-section surface-specular p-6 sm:p-8 space-y-5 rounded-3xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-mono text-zinc-400 font-bold uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{gs.preFlightBadge}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                  {gs.readinessTitle}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-mono font-bold border transition-colors ${
                    checklistCount === totalItems
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 shadow-[0_0_15px_rgba(0,210,148,0.2)]'
                      : 'bg-white/10 border-white/20 text-zinc-300'
                  }`}
                >
                  {gs.readyCounter(checklistCount, totalItems)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 font-mono text-xs">
              {g.checklistItems.slice(0, 5).map((item) => {
                const isChecked = !!checkedItems[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleCheck(item.id)}
                    aria-pressed={isChecked}
                    className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer flex items-start gap-3 select-none ${
                      isChecked
                        ? 'bg-emerald-500/10 border-emerald-400/35 text-white shadow-sm'
                        : 'bg-white/[0.02] border-white/10 text-zinc-300 hover:border-sky-400/30'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-lg border mt-0.5 flex items-center justify-center shrink-0 transition-colors ${
                        isChecked
                          ? 'bg-emerald-500 border-emerald-400 text-[#050507] font-black'
                          : 'border-white/20 bg-white/5'
                      }`}
                    >
                      {isChecked && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </div>
                    <div>
                      <div className={`font-bold text-xs ${isChecked ? 'text-white' : 'text-zinc-200'}`}>
                        {item.title}
                      </div>
                      <div className="text-[11px] text-zinc-400 font-sans mt-0.5 leading-relaxed">
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Interactive Tabs: Audio, Stealth, Delivery */}
          <div className="gb-deferred-section space-y-6">
            <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl spatial-glass-window border border-white/[0.12] max-w-2xl mx-auto font-mono text-xs">
              {[
                { id: 'audio' as const, label: g.tabAudio, Icon: Volume2 },
                { id: 'stealth' as const, label: g.tabStealth, Icon: ShieldCheck },
                { id: 'psychology' as const, label: g.tabPsychology, Icon: Eye },
              ].map(({ id, label, Icon }) => {
                const active = mainSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMainSection(id)}
                    className={`relative py-2.5 px-3 rounded-xl transition-colors cursor-pointer font-bold flex items-center justify-center gap-1.5 z-10 ${
                      active ? 'gb-pill-active text-[#050507] shadow-md' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {mainSection === 'audio' && (
              <div className="surface-specular p-6 sm:p-8 space-y-6 rounded-3xl">
                <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                  <SpatialSquircleBadge
                    src="/videos/headphones.mp4"
                    accent="cyan"
                    size="md"
                    className="shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-2 text-xs font-mono text-sky-200 font-bold uppercase tracking-wider">
                      <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                      <span>{gs.audioStreamBadge}</span>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                      {gs.audioSetupTitle}
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-400">{gs.audioSetupDesc}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-white/[0.03] border border-white/10 font-mono text-xs">
                  {[
                    { id: 'browser' as const, label: gs.osTabs.browser, Icon: Radio },
                    { id: 'windows' as const, label: gs.osTabs.windows, Icon: Laptop },
                    { id: 'macos' as const, label: gs.osTabs.macos, Icon: Monitor },
                    { id: 'linux' as const, label: gs.osTabs.linux, Icon: Terminal },
                  ].map(({ id, label, Icon }) => {
                    const active = audioOs === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setAudioOs(id)}
                        className={`relative py-2 px-3.5 rounded-xl transition-colors cursor-pointer font-semibold flex items-center gap-1.5 z-10 ${
                          active ? 'gb-pill-active text-[#050507] shadow' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-3 font-sans text-xs">
                  {audioOs === 'browser' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 font-mono font-bold text-white text-xs">
                        <Radio className="w-4 h-4 text-sky-400" />
                        <span>{gs.browserTitle}</span>
                      </div>
                      <ol className="list-decimal pl-5 space-y-1.5 text-zinc-300 leading-relaxed">
                        <li>
                          {gs.browserStep1BeforeBold}
                          <strong>{gs.browserStep1Bold}</strong>
                          {gs.browserStep1AfterBold}
                        </li>
                        <li>
                          {gs.browserStep2BeforeBold1}
                          <strong>{gs.browserStep2Bold1}</strong>
                          {gs.browserStep2BetweenBold}
                          <strong>{gs.browserStep2Bold2}</strong>
                          {gs.browserStep2AfterBold2}
                        </li>
                        <li>{gs.browserStep3}</li>
                      </ol>
                    </div>
                  )}

                  {audioOs === 'windows' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 font-mono font-bold text-white text-xs">
                        <Laptop className="w-4 h-4 text-sky-400" />
                        <span>{gs.winTitle}</span>
                      </div>
                      <ol className="list-decimal pl-5 space-y-1.5 text-zinc-300 leading-relaxed">
                        <li>
                          {gs.winStep1BeforeCode}
                          <code className="font-mono text-white bg-white/10 px-1 py-0.5 rounded">
                            Ghostboard.exe
                          </code>
                          {gs.winStep1AfterCode}
                        </li>
                        <li>{gs.winStep2}</li>
                        <li>{gs.winStep3}</li>
                      </ol>
                    </div>
                  )}

                  {audioOs === 'macos' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 font-mono font-bold text-white text-xs">
                        <Monitor className="w-4 h-4 text-sky-400" />
                        <span>{gs.macTitle}</span>
                      </div>
                      <ol className="list-decimal pl-5 space-y-1.5 text-zinc-300 leading-relaxed">
                        <li>
                          {gs.macStep1BeforeCode}
                          <code className="font-mono text-white bg-white/10 px-1 py-0.5 rounded">
                            Ghostboard.dmg
                          </code>
                          {gs.macStep1AfterCode}
                        </li>
                        <li>{gs.macStep2}</li>
                        <li>{gs.macStep3}</li>
                      </ol>
                    </div>
                  )}

                  {audioOs === 'linux' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 font-mono font-bold text-white text-xs">
                        <Terminal className="w-4 h-4 text-sky-400" />
                        <span>{gs.linuxTitle}</span>
                      </div>
                      <ol className="list-decimal pl-5 space-y-1.5 text-zinc-300 leading-relaxed">
                        <li>
                          {gs.linuxStep1BeforeCode}
                          <code className="font-mono text-white bg-white/10 px-1 py-0.5 rounded">
                            ./Ghostboard.AppImage
                          </code>
                          {gs.linuxStep1AfterCode}
                        </li>
                        <li>{gs.linuxStep2}</li>
                      </ol>
                    </div>
                  )}
                </div>

                <details className="group/trouble bento-card p-4 sm:p-5 rounded-2xl border border-white/10 bg-black/50">
                  <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-mono text-zinc-300 hover:text-white transition-colors">
                    <span className="flex items-center gap-2 font-bold">
                      <HelpCircle className="w-4 h-4 text-sky-400" />
                      <span>{gs.troubleTitle}</span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open/trouble:rotate-180" />
                  </summary>
                  <div className="mt-4 pt-3 border-t border-white/[0.08] space-y-2 text-xs text-zinc-400 font-sans leading-relaxed">
                    {gs.troubleItems.map((item, idx) => (
                      <p key={idx}>
                        • <strong>{item.label}</strong> {item.text}
                      </p>
                    ))}
                  </div>
                </details>
              </div>
            )}

            {mainSection === 'stealth' && (
              <div className="surface-specular p-6 sm:p-8 space-y-6 rounded-3xl">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-200 font-bold uppercase tracking-wider">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{gs.stealthBadge}</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                    {gs.stealthTitle}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400">{gs.stealthDesc}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
                    <div className="w-8 h-8 rounded-xl bg-sky-500/12 border border-sky-400/30 flex items-center justify-center text-sky-200 font-mono font-bold text-xs">
                      01
                    </div>
                    <h4 className="text-sm font-bold text-white font-mono">{gs.rule1Title}</h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      {gs.rule1Desc}
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/12 border border-emerald-400/30 flex items-center justify-center text-emerald-200 font-mono font-bold text-xs">
                      02
                    </div>
                    <h4 className="text-sm font-bold text-white font-mono flex items-center justify-between">
                      <span>{gs.rule2Title}</span>
                      <kbd className="kbd-obsidian text-sky-200 text-xs">Space</kbd>
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      {gs.rule2BeforeCode}
                      <code className="font-mono text-white">Space</code>
                      {gs.rule2AfterCode}
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
                    <div className="w-8 h-8 rounded-xl bg-violet-500/12 border border-violet-400/30 flex items-center justify-center text-violet-200 font-mono font-bold text-xs">
                      03
                    </div>
                    <h4 className="text-sm font-bold text-white font-mono flex items-center justify-between">
                      <span>{gs.rule3Title}</span>
                      <kbd className="kbd-obsidian text-sky-200 text-xs">Ctrl+Alt+T</kbd>
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      {gs.rule3Desc}
                    </p>
                  </div>
                </div>

                <details className="group/stealth-tech bento-card p-4 sm:p-5 rounded-2xl border border-white/10 bg-black/50">
                  <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-mono text-zinc-400 hover:text-white transition-colors">
                    <span className="flex items-center gap-2 font-bold">
                      <Lock className="w-4 h-4 text-sky-400" />
                      <span>{gs.underHoodTitle}</span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open/stealth-tech:rotate-180" />
                  </summary>
                  <div className="mt-4 pt-3 border-t border-white/[0.08] space-y-2 text-xs text-zinc-400 font-mono leading-relaxed">
                    <p>
                      • <strong>Windows:</strong> {gs.underHoodWinBeforeCode}
                      <code className="text-zinc-200">
                        SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)
                      </code>
                      {gs.underHoodWinAfterCode}
                    </p>
                    <p>
                      • <strong>macOS:</strong> {gs.underHoodMacBeforeCode}
                      <code className="text-zinc-200">NSWindow.sharingType = .none</code>
                      {gs.underHoodMacAfterCode}
                    </p>
                  </div>
                </details>
              </div>
            )}

            {mainSection === 'psychology' && (
              <div className="surface-specular p-6 sm:p-8 space-y-6 rounded-3xl">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-xs font-mono text-violet-200 font-bold uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                    <span>{g.psychologyBadge}</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                    {gs.psychTitle}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400">{gs.psychDesc}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
                    <div className="w-8 h-8 rounded-xl bg-sky-500/12 border border-sky-400/30 flex items-center justify-center text-sky-200 font-mono font-bold text-xs">
                      01
                    </div>
                    <h4 className="text-sm font-bold text-white font-mono">{gs.advice1Title}</h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      {gs.advice1Desc}
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/12 border border-emerald-400/30 flex items-center justify-center text-emerald-200 font-mono font-bold text-xs">
                      02
                    </div>
                    <h4 className="text-sm font-bold text-white font-mono">{gs.advice2Title}</h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      {gs.advice2Desc}
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
                    <div className="w-8 h-8 rounded-xl bg-violet-500/12 border border-violet-400/30 flex items-center justify-center text-violet-200 font-mono font-bold text-xs">
                      03
                    </div>
                    <h4 className="text-sm font-bold text-white font-mono">{gs.advice3Title}</h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      {gs.advice3Desc}
                    </p>
                  </div>
                </div>

                {g.bridgeFeatureTitle && (
                  <div className="p-5 rounded-2xl bg-violet-500/[0.07] border border-violet-400/30 space-y-2">
                    <div className="flex items-center gap-2 font-mono text-xs font-bold text-violet-200 uppercase">
                      <Sparkles className="w-4 h-4 text-violet-400" />
                      <span>{g.bridgeFeatureTitle}</span>
                      <span className="px-2 py-0.5 rounded bg-violet-500/20 text-violet-200 text-xs font-mono border border-violet-400/30 ml-auto">
                        [B] KEY
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                      {g.bridgeFeatureDesc}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom CTA */}
          <SpotlightCard
            enableTilt={true}
            glowColor="rgba(56, 189, 248, 0.22)"
            className="gb-deferred-section surface-specular p-6 sm:p-8 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-6"
          >
            <div className="space-y-1.5 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2 text-xs font-mono text-sky-200 font-bold">
                <Volume2 className="w-4 h-4 text-sky-400" />
                <span>{g.ctaBadge}</span>
              </div>
              <h3 className="text-lg sm:text-xl font-bold gb-display-heading">{g.ctaTitle}</h3>
              <p className="text-xs text-zinc-400 font-sans max-w-md">{g.ctaDesc}</p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/interview?modal=soundcheck"
                className="py-3 px-5 rounded-xl bg-white hover:bg-zinc-200 text-black font-mono text-xs font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shadow-[0_0_20px_rgba(255,255,255,0.15)] active:scale-95 flex items-center gap-2"
              >
                <Volume2 className="w-4 h-4 fill-black" />
                <span>{g.ctaSoundcheckBtn}</span>
              </Link>

              <Link
                href="/interview?modal=companion"
                className="py-3 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-200 hover:text-white border border-white/20 font-mono text-xs font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap flex items-center gap-2"
              >
                <Smartphone className="w-4 h-4 text-zinc-300" />
                <span>{g.ctaPairPhoneBtn}</span>
              </Link>
            </div>
          </SpotlightCard>
        </main>
      </SubpageStripesContainer>

      <UnifiedFooter />
    </div>
  );
}
export default GuideClient;
