'use client';

import React, { useMemo, useState } from 'react';
import {
  Download,
  Sliders,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Layers,
  Code2,
  Globe,
} from 'lucide-react';
import Link from 'next/link';
import type { HomeTranslations } from '@/lib/homeI18n';
import { useLocale } from '@/contexts/LocaleContext';

interface Props {
  t: HomeTranslations;
}

export const SetupStepsSection = React.memo(function SetupStepsSection({ t }: Props) {
  const { locale } = useLocale();
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';
  const [activeStep, setActiveStep] = useState(0);

  const steps = useMemo(
    () => [
      { ...t.setup.step1, icon: Download },
      { ...t.setup.step2, icon: Sliders },
      { ...t.setup.step3, icon: Sparkles },
    ],
    [t.setup.step1, t.setup.step2, t.setup.step3]
  );

  const proofScenarios = useMemo(
    () => [
      {
        icon: Layers,
        accent: 'text-sky-400',
        tag: 'System Design',
        title: isUa
          ? 'Архітектурні компроміси та масштабування'
          : isPl
            ? 'Architektura i skalowanie systemów'
            : 'System Design & Trade-Offs',
        desc: isUa
          ? 'Швидке нагадування про кешування, партиціонування БД, консистентність та SLA без втрати нитки діалогу.'
          : isPl
            ? 'Natychmiastowe podpowiedzi o cache, sharding, spójności i SLA bez wybijania z rytmu rozmowy.'
            : 'Structured reminders for caching, sharding, consistency models, and SLAs without breaking conversation flow.',
      },
      {
        icon: Code2,
        accent: 'text-violet-400',
        tag: 'Live Coding',
        title: isUa
          ? 'Складність Big-O та крайові випадки'
          : isPl
            ? 'Analiza Big-O i przypadki brzegowe'
            : 'Live Coding & Edge Cases',
        desc: isUa
          ? 'Захоплення умови через Alt+Shift+G, перевірка інваріантів, складності часу/пам’яті та тестових кейсів.'
          : isPl
            ? 'Analiza zadania przez Alt+Shift+G, kontrola niezmienników, złożoności czasowej i przypadków brzegowych.'
            : 'Capture coding prompts via Alt+Shift+G for instant time/space complexity notes and boundary condition checks.',
      },
      {
        icon: Globe,
        accent: 'text-emerald-400',
        tag: 'Cross-Border Calls',
        title: isUa
          ? 'Англійські співбесіди та дейлі-стендапи'
          : isPl
            ? 'Rozmowy po angielsku i daily standups'
            : 'Bilingual Standups & Interviews',
        desc: isUa
          ? 'Точне формулювання технічних тез природною англійською рівня B2/C1 без тривалих пауз на переклад.'
          : isPl
            ? 'Płynne sformułowania techniczne na poziomie B2/C1 bez niezręcznych przerw na szukanie słów.'
            : 'Articulate complex engineering trade-offs in fluent technical English without freezing over phrasing.',
      },
    ],
    [isUa, isPl]
  );

  return (
    <section
      id="setup"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
          <div className="gb-apple-pill px-3.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span>{t.setup.badge.replace(/^[●•]\s*/, '')}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.setup.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.setup.subtitle}
          </p>
        </div>

        <div className="relative">
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              const isSelected = activeStep === idx;
              const isReached = idx <= activeStep;

              return (
                <button
                  key={step.number}
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  aria-pressed={isSelected}
                  className="group text-left flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 rounded-3xl"
                >
                  <div className="flex items-center gap-3 mb-4 px-1 w-full">
                    <div
                      className={`w-14 h-14 rounded-2xl border flex items-center justify-center transition-all shrink-0 ${
                        isSelected
                          ? 'gb-iridescent-beam bg-white/[0.08] border-white/25 text-white shadow-[0_0_24px_rgba(48,128,255,0.22)]'
                          : isReached
                          ? 'bg-[#09090b] border-sky-400/35 text-sky-200'
                          : 'bg-[#09090b] border-white/[0.1] text-zinc-400 group-hover:border-white/[0.2] group-hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex flex-col shrink-0">
                      <span
                        className={`font-mono text-xs font-bold tracking-wider ${
                          isReached ? 'text-sky-300' : 'text-zinc-400'
                        }`}
                      >
                        STEP {step.number}
                      </span>
                      <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                        {step.tag}
                      </span>
                    </div>
                    {idx < steps.length - 1 && (
                      <div
                        aria-hidden="true"
                        className="hidden md:block flex-1 h-px bg-white/[0.1] overflow-hidden ml-2"
                      >
                        <div
                          style={{ transform: `scaleX(${activeStep > idx ? 1 : 0})` }}
                          className="h-full w-full origin-left bg-gradient-to-r from-sky-400 via-violet-400 to-emerald-400 transition-transform duration-300 ease-out"
                        />
                      </div>
                    )}
                  </div>

                  <div
                    data-active={isSelected ? 'true' : 'false'}
                    className={`gb-iridescent-card flex-1 w-full rounded-3xl p-6 flex flex-col justify-between transition-all ${
                      isSelected ? 'gb-iridescent-beam' : ''
                    }`}
                  >
                    <div>
                      <h3 className="font-display text-lg sm:text-xl font-bold gb-display-heading tracking-tight mb-2.5">
                        {step.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed mb-5">
                        {step.desc}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-200">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-emerald-400' : 'text-zinc-400'
                          }`}
                        />
                        <span>{step.pill}</span>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Real Engineering Scenarios Proof Strip */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-4">
          {proofScenarios.map((sc) => {
            const ScIcon = sc.icon;
            return (
              <div
                key={sc.tag}
                className="gb-iridescent-card rounded-2xl p-5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                  <span className="inline-flex items-center gap-1.5 text-zinc-200 font-semibold">
                    <ScIcon className={`w-3.5 h-3.5 ${sc.accent}`} />
                    <span>{sc.tag}</span>
                  </span>
                  <span className="text-emerald-300/90">Ready</span>
                </div>
                <h4 className="font-display text-sm sm:text-base font-bold text-[#FAFAFA]">
                  {sc.title}
                </h4>
                <p className="text-xs text-zinc-400 leading-relaxed">{sc.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3.5">
          <Link
            href="/guide"
            className="gb-apple-pill text-xs sm:text-sm font-mono gap-1.5 px-4 py-2.5 rounded-xl"
          >
            <span>
              {isUa
                ? 'Відкрити повний гайд налаштування'
                : isPl
                  ? 'Otwórz pełny przewodnik konfiguracji'
                  : 'Open full pre-flight guide'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/interview"
            className="gb-apple-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm"
          >
            {isUa ? 'Запустити Копайлот' : isPl ? 'Uruchom Copilot' : 'Launch Copilot'}
          </Link>
        </div>
      </div>
    </section>
  );
});
export default SetupStepsSection;
