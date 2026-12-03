import React from 'react';
import Link from 'next/link';
import { getPublicScorecard } from '@/lib/serverDb';
import { HologramScorecard3D } from '@/components/arena/HologramScorecard3D';
import { UnifiedNavbar } from '@/components/ui/UnifiedNavbar';
import { UnifiedFooter } from '@/components/ui/UnifiedFooter';
import { ArrowLeft, Sparkles, CheckCircle2, Clock, HelpCircle, ShieldCheck, ChevronRight } from 'lucide-react';
import { CodeBlock } from '@/components/ui/CodeBlock';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { PostInterviewCheatSheetClient } from './PostInterviewCheatSheetClient';
import { buildScorecardFromSession, type ScorecardItem } from './scorecardUtils';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function ScorecardPage({ params }: PageProps) {
  const { slug } = await params;
  const session = await getPublicScorecard(slug);

  if (!session || !session.isPublic) {
    return (
      <div className="min-h-screen gb-page-canvas text-[#F7EFF1] flex flex-col justify-between selection:bg-red-500/30 selection:text-white">
        <UnifiedNavbar />
        <SubpageStripesContainer pattern="telemetry" className="flex-1 flex flex-col justify-center">
          <main className="max-w-md mx-auto w-full flex flex-col items-center justify-center p-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-400 mb-4 shadow-xl">
              <ShieldCheck className="w-8 h-8 text-zinc-400" />
            </div>
            <h1 className="text-2xl font-bold font-mono tracking-tight gb-crimson-display mb-2">
              Скоркард не знайдено або закрито
            </h1>
            <p className="text-sm text-zinc-400 max-w-md mb-6 font-sans">
              Цей результат інтерв&apos;ю є приватним або термін дії публічного посилання завершився.
            </p>
            <Link
              href="/interview"
              className="py-2.5 px-5 rounded-xl bg-white hover:bg-zinc-200 text-black font-mono text-xs font-bold transition-all shadow-[0_0_20px_rgba(255,255,255,0.25)] inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Перейти до Ghostboard</span>
            </Link>
          </main>
        </SubpageStripesContainer>
        <UnifiedFooter />
      </div>
    );
  }

  const { scorecardData, rawItems, hasStoredEvaluation } = buildScorecardFromSession(slug, session);
  const questionsCount = scorecardData.totalQuestions;
  const minutes = Math.floor((session.durationSec || 0) / 60);
  const seconds = (session.durationSec || 0) % 60;

  return (
    <div className="min-h-screen gb-page-canvas text-[#F7EFF1] flex flex-col justify-between selection:bg-red-500/30 selection:text-white">
      <UnifiedNavbar />

      <SubpageStripesContainer pattern="telemetry" className="flex-1 flex flex-col justify-between">
        <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-24 pb-16">
          {/* Top Breadcrumb & Badges */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <Link
              href="/interview"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Повернутися до інтерв&apos;ю</span>
            </Link>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/20 text-white text-[11px] font-mono">
                <CheckCircle2 className="w-3 h-3 text-white" />
                {hasStoredEvaluation ? 'Збережена AI-оцінка сесії' : 'Збережена стенограма сесії'}
              </span>
            </div>
          </div>

          {/* 3D Hologram Scorecard Showcase */}
          <div className="mb-12">
            <HologramScorecard3D data={scorecardData} showShareActions={true} />
          </div>

          {/* Session Meta Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-10">
            <div className="surface-specular p-4 rounded-2xl">
              <div className="text-[11px] font-mono text-zinc-400 uppercase mb-1">Тривалість</div>
              <div className="text-xl font-bold font-mono text-white flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-zinc-400" />
                <span>{minutes}хв {seconds}с</span>
              </div>
            </div>
            <div className="surface-specular p-4 rounded-2xl">
              <div className="text-[11px] font-mono text-zinc-400 uppercase mb-1">Питань розкрито</div>
              <div className="text-xl font-bold font-mono text-white flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4 text-zinc-400" />
                <span>{questionsCount}</span>
              </div>
            </div>
            <div className="surface-specular p-4 rounded-2xl">
              <div className="text-[11px] font-mono text-zinc-400 uppercase mb-1">Оцінка сесії</div>
              <div className="text-xl font-bold font-mono text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-white" />
                <span>{hasStoredEvaluation ? `${scorecardData.overallScore}/100` : 'Не оцінено'}</span>
              </div>
            </div>
            <div className="surface-specular p-4 rounded-2xl">
              <div className="text-[11px] font-mono text-zinc-400 uppercase mb-1">Трек / Рівень</div>
              <div className="text-sm sm:text-base font-bold font-mono text-white truncate">
                {scorecardData.trackName} · {scorecardData.level}
              </div>
            </div>
          </div>

          {/* Post-Interview Remediation AI Cheat-Sheet */}
          <PostInterviewCheatSheetClient
            slug={slug}
            items={rawItems}
            overallScore={scorecardData.overallScore}
          />

          {/* Detailed Question & Answer Breakdown */}
          {rawItems.length > 0 && (
            <div className="space-y-4 mb-12">
              <h2 className="text-base font-bold font-mono gb-crimson-display flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-white" />
                <span>Аналіз відповідей сесії ({rawItems.length})</span>
              </h2>

              <div className="space-y-3">
                {rawItems.map((item: ScorecardItem, idx: number) => (
                  <div
                    key={item.id || idx}
                    className="surface-specular p-5 rounded-3xl transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-white/10 text-white font-mono text-xs flex items-center justify-center font-bold border border-white/15">
                          #{idx + 1}
                        </span>
                        <h3 className="font-semibold text-sm sm:text-base text-zinc-100">
                          {item.question}
                        </h3>
                      </div>
                      {item.tag && (
                        <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-300 border border-white/10 whitespace-nowrap">
                          {item.tag}
                        </span>
                      )}
                    </div>

                    {item.quickAnswer && (
                      <div className="text-xs sm:text-sm text-zinc-300 leading-relaxed pl-8 border-l-2 border-white/30">
                        {item.quickAnswer}
                      </div>
                    )}

                    {Array.isArray(item.hints) && item.hints.length > 0 && (
                      <div className="pl-8 flex flex-wrap gap-1.5 pt-1">
                        {item.hints.map((hint: string, hIdx: number) => (
                          <span
                            key={hIdx}
                            className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/[0.03] border border-white/5 text-zinc-400"
                          >
                            • {hint}
                          </span>
                        ))}
                      </div>
                    )}

                    {item.codeSnippet && (
                      <div className="pl-8 pt-2">
                        <CodeBlock code={item.codeSnippet} language="typescript" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Call to action for visitors viewing the scorecard */}
          <div className="spatial-glass-window p-6 sm:p-8 rounded-3xl bg-white/[0.04] border border-white/[0.15] text-center space-y-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.15),0_25px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
            <h3 className="text-lg sm:text-xl font-bold text-white font-mono">
              Готуєтеся до технічного інтерв&apos;ю?
            </h3>
            <p className="text-xs sm:text-sm text-zinc-300 max-w-lg mx-auto">
              Отримайте власний інтерактивний AI-суфлер у реальному часі, розбір системного дизайну та невидимий десктопний HUD.
            </p>
            <div className="pt-2">
              <Link
                href="/interview"
                className="py-3 px-6 rounded-xl bg-white hover:bg-zinc-200 text-black font-mono text-xs font-bold transition-all shadow-[0_0_20px_rgba(255,255,255,0.25)] inline-flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <Sparkles className="w-4 h-4 fill-black" />
                <span>Спробувати Ghostboard Copilot</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </main>
      </SubpageStripesContainer>

      <UnifiedFooter />
    </div>
  );
}
