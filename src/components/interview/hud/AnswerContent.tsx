'use client';

import React, { useMemo } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Layers,
  Lightbulb,
  Lock,
  RotateCcw,
  ShieldQuestion,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  cleanStreamText,
  extractCode,
  highlightCode,
  parseBlocks,
  stripRawMarkdownAsterisks,
  TOKEN_CLASS,
} from '@shared/answerParser';
import type { InterviewQAItem } from '@/types/interview';
import { formatPillarAnchor, renderBilingualPhrase, renderInlineTokens } from './richText';
import { EYEBROW } from './primitives';

export interface AnswerContentProps {
  qa: InterviewQAItem;
  mainAnswer: string;
  hints: string[];
  deepDive: string;
  patchSlot?: 'deep_dive' | 'hook_and_pillars' | string;
  isBilingual: boolean;
  isCodeExpanded: boolean;
  onToggleCode: () => void;
  copiedId: string | null;
  translationLabel: string;
  onCopy: (text: string, id: string) => void;
  onTogglePillar: (qaId: string, index: number) => void;
  onExplainLine: (qaId: string, lineIdx: number, lineText: string) => void;
  onRetry: (question: string) => void;
}

const Cursor = ({ tone = 'bg-sky-400' }: { tone?: string }) => (
  <span className={`ml-1 inline-block h-[1em] w-1.5 translate-y-[2px] animate-pulse rounded-sm align-baseline ${tone}`} />
);

const StateBadge = ({ patchSlot, own }: { patchSlot?: string; own: 'hook_and_pillars' | 'deep_dive' }) => {
  if (!patchSlot) return null;
  if (patchSlot === own) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-zinc-100">
        <Sparkles className="h-2.5 w-2.5" /> Оновлюю…
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
      <Lock className="h-2.5 w-2.5" /> Зафіксовано
    </span>
  );
};

const CopyButton = ({ active, onClick, title }: { active: boolean; onClick: () => void; title: string }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={title}
    className="gb-apple-pill rounded-lg p-1.5 text-zinc-300"
  >
    {active ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
  </button>
);

const CodeLineRow = React.memo(function CodeLineRow({
  qaId,
  idx,
  lineText,
  explanation,
  onExplainLine,
}: {
  qaId: string;
  idx: number;
  lineText: string;
  explanation?: string;
  onExplainLine: (qaId: string, lineIdx: number, lineText: string) => void;
}) {
  const tokens = useMemo(() => highlightCode(lineText), [lineText]);
  return (
    <div className="group">
      <div
        onClick={() => onExplainLine(qaId, idx, lineText)}
        title="Пояснити рядок"
        className="flex cursor-pointer items-start gap-3 rounded px-1.5 py-0.5 transition-colors hover:bg-white/[0.06]"
      >
        <span className="w-6 shrink-0 select-none text-right text-xs tabular-nums text-zinc-600 group-hover:text-sky-300">
          {idx + 1}
        </span>
        <span className="flex-1 whitespace-pre">
          {tokens.length > 0
            ? tokens.map((t, j) => (
                <span key={j} className={TOKEN_CLASS[t.kind]}>
                  {t.value}
                </span>
              ))
            : ' '}
        </span>
      </div>
      {explanation && (
        <div className="my-1.5 ml-9 mr-2 rounded-xl border border-sky-400/25 bg-sky-400/[0.07] p-2.5 font-sans text-xs leading-relaxed text-zinc-100">
          <span className="mr-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-sky-300">
            <Zap className="h-3 w-3" /> Пояснення
          </span>
          {explanation}
        </div>
      )}
    </div>
  );
});

const CodeBlockCard = React.memo(function CodeBlockCard({
  qaId,
  blockIdx,
  lang,
  code,
  lineExplanations,
  copied,
  onCopy,
  onExplainLine,
}: {
  qaId: string;
  blockIdx: number;
  lang: string;
  code: string;
  lineExplanations?: Record<number, string>;
  copied: boolean;
  onCopy: (text: string, id: string) => void;
  onExplainLine: (qaId: string, lineIdx: number, lineText: string) => void;
}) {
  const lines = useMemo(() => code.split('\n'), [code]);
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#07080a]">
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.03] px-3 py-1.5">
        <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
          {lang || 'code'} · клік на рядок — пояснення
        </span>
        <button
          type="button"
          onClick={() => onCopy(code, `code-${blockIdx}`)}
          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.12]"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Скопійовано' : 'Копіювати'}
        </button>
      </div>
      <pre className="custom-scrollbar max-h-[420px] overflow-auto p-3 font-mono text-[13px] leading-relaxed text-zinc-100">
        <code>
          {lines.map((lineText, idx) => (
            <CodeLineRow
              key={idx}
              qaId={qaId}
              idx={idx}
              lineText={lineText}
              explanation={lineExplanations?.[idx]}
              onExplainLine={onExplainLine}
            />
          ))}
        </code>
      </pre>
    </div>
  );
});

export const AnswerContent: React.FC<AnswerContentProps> = React.memo(({
  qa,
  mainAnswer,
  hints,
  deepDive,
  patchSlot,
  isBilingual,
  isCodeExpanded,
  onToggleCode,
  copiedId,
  translationLabel,
  onCopy,
  onTogglePillar,
  onExplainLine,
  onRetry,
}) => {
  const doneCount = qa.completedPillarIndices?.length ?? 0;
  const showDeep = Boolean(deepDive || patchSlot === 'deep_dive');
  const deepBlocks = useMemo(() => (deepDive ? parseBlocks(deepDive) : []), [deepDive]);
  const copyPayload = useMemo(() => (deepDive && extractCode(deepDive)) || deepDive, [deepDive]);
  const hasTrap = Boolean(qa.followUpTrap && (qa.followUpTrap.question || qa.followUpTrap.answer));
  const isError =
    qa.codeSnippet?.includes('Повторити запит') ||
    qa.codeSnippet?.includes('Повторить запрос') ||
    qa.startHook?.includes('ШІ тимчасово') ||
    qa.startHook?.includes('AI connection timed out');

  const hook = mainAnswer && (
    <section className="gb-iridescent-card gb-iridescent-beam relative rounded-2xl p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`${EYEBROW} flex items-center gap-1.5 text-sky-300`}>
            <Zap className="h-3.5 w-3.5" /> Скажіть вголос
          </span>
          <StateBadge patchSlot={patchSlot} own="hook_and_pillars" />
        </div>
        <CopyButton active={copiedId === 'main'} onClick={() => onCopy(mainAnswer, 'main')} title="Копіювати" />
      </div>
      <p className="border-l-[3px] border-sky-400/80 pl-4 font-sans text-[calc(var(--hud-font,18px)*1.2)] font-medium leading-[1.5] text-white">
        {renderBilingualPhrase(mainAnswer, isBilingual)}
        {qa.isStreaming && hints.length === 0 && <Cursor />}
      </p>
    </section>
  );

  const pillars = hints.length > 0 && (
    <section className="gb-iridescent-card rounded-2xl p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className={`${EYEBROW} flex items-center gap-1.5 text-violet-200`}>
            <Layers className="h-3.5 w-3.5 text-violet-400" /> Ключові тези
          </span>
          <StateBadge patchSlot={patchSlot} own="hook_and_pillars" />
        </div>
        <div className="flex items-center gap-2" title="Відмічайте тези, коли проговорили їх">
          <span className="font-mono text-[11px] tabular-nums text-zinc-400">
            {doneCount}/{hints.length}
          </span>
          <span className="h-1 w-16 overflow-hidden rounded-full bg-white/10">
            <span
              className="block h-full origin-left rounded-full bg-emerald-400 transition-transform duration-300"
              style={{ transform: `scaleX(${hints.length ? doneCount / hints.length : 0})` }}
            />
          </span>
        </div>
      </div>
      <ol className="space-y-2">
        {hints.map((hint, i) => {
          const done = qa.completedPillarIndices?.includes(i);
          const current = !done && qa.activePillarIndex === i;
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => onTogglePillar(qa.id, i)}
                aria-pressed={Boolean(done)}
                className={`flex w-full cursor-pointer select-none items-start gap-3 rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-sky-400/80 ${
                  done
                    ? 'border-white/[0.05] bg-white/[0.015] text-zinc-500'
                    : current
                    ? 'border-sky-400/45 bg-sky-400/[0.07] shadow-[0_0_30px_-10px_rgba(56,189,248,0.4)]'
                    : 'border-white/[0.08] bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.055]'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                    done
                      ? 'bg-emerald-500 text-zinc-950'
                      : current
                      ? 'border border-sky-400/50 bg-sky-500/20 text-sky-100'
                      : 'border border-white/12 bg-white/[0.07] text-zinc-300'
                  }`}
                >
                  {done ? <Check className="h-3 w-3 stroke-[3]" /> : i + 1}
                </span>
                <span className={`min-w-0 flex-1 text-[length:var(--hud-font,16px)] leading-[1.55] text-zinc-100 ${done ? 'line-through opacity-60' : ''}`}>
                  {formatPillarAnchor(hint, isBilingual)}
                  {qa.isStreaming && i === hints.length - 1 && !deepDive && <Cursor />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );

  const deep = showDeep && (
    <section className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleCode}
          aria-expanded={isCodeExpanded}
          className={`${EYEBROW} flex cursor-pointer items-center gap-2 text-emerald-200 hover:text-white`}
        >
          <Code2 className="h-3.5 w-3.5 text-emerald-400" />
          Глибше · Код
          {isCodeExpanded ? <ChevronUp className="h-3.5 w-3.5 text-zinc-500" /> : <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />}
        </button>
        <div className="flex items-center gap-2">
          <StateBadge patchSlot={patchSlot} own="deep_dive" />
          {copyPayload && <CopyButton active={copiedId === 'code'} onClick={() => onCopy(copyPayload, 'code')} title="Копіювати код" />}
        </div>
      </div>

      {(isCodeExpanded || patchSlot === 'deep_dive') && (
        <div className="mt-3 space-y-3">
          {deepBlocks.length > 0 ? (
            deepBlocks.map((block, bIdx) => {
              if (block.type === 'code') {
                return (
                  <CodeBlockCard
                    key={bIdx}
                    qaId={qa.id}
                    blockIdx={bIdx}
                    lang={block.lang}
                    code={block.code}
                    lineExplanations={qa.lineExplanations}
                    copied={copiedId === `code-${bIdx}`}
                    onCopy={onCopy}
                    onExplainLine={onExplainLine}
                  />
                );
              }
              if (block.type === 'li') {
                return (
                  <div key={bIdx} className="flex items-start gap-2.5 font-sans text-[length:var(--hud-font,16px)] leading-[1.58] text-zinc-200">
                    <span className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/80" />
                    <p className="min-w-0 flex-1">{renderInlineTokens(block.tokens, isBilingual)}</p>
                  </div>
                );
              }
              if (block.type === 'h') {
                return (
                  <h4 key={bIdx} className="pt-1 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-100">
                    {renderInlineTokens(block.tokens, isBilingual)}
                  </h4>
                );
              }
              return (
                <p key={bIdx} className="font-sans text-[length:var(--hud-font,16px)] leading-[1.58] text-zinc-200">
                  {renderInlineTokens(block.tokens, isBilingual)}
                </p>
              );
            })
          ) : (
            <div className="animate-pulse space-y-2 py-1">
              <div className="h-3.5 w-3/4 rounded bg-white/[0.08]" />
              <div className="h-3.5 w-5/6 rounded bg-white/[0.06]" />
              <div className="h-3.5 w-2/3 rounded bg-white/[0.05]" />
            </div>
          )}
          {qa.isStreaming && <Cursor tone="bg-emerald-400" />}
        </div>
      )}
    </section>
  );

  const extras = (
    <>
      {isError && (
        <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-400/[0.06] p-4 sm:flex-row sm:items-center">
          <span className="flex items-center gap-2 text-xs text-amber-100">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
            Запит до ШІ затримався. Повторіть генерацію в один клік.
          </span>
          <button
            type="button"
            onClick={() => onRetry(qa.question)}
            className="gb-apple-primary shrink-0 gap-2 rounded-xl px-4 py-2 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Повторити
          </button>
        </div>
      )}

      {hasTrap && qa.followUpTrap && (
        <section className="space-y-2.5 rounded-2xl border border-violet-400/25 bg-violet-400/[0.05] p-4 sm:p-5">
          <span className={`${EYEBROW} flex items-center gap-2 text-violet-200`}>
            <ShieldQuestion className="h-3.5 w-3.5 text-violet-300" /> Пастка · можливе уточнення
          </span>
          {qa.followUpTrap.question && (
            <p className="text-[length:var(--hud-font,16px)] font-medium leading-[1.5] text-white">
              <strong className="mr-1.5 font-mono text-xs text-zinc-400">Q</strong>
              {stripRawMarkdownAsterisks(cleanStreamText(qa.followUpTrap.question))}
            </p>
          )}
          {qa.followUpTrap.answer && (
            <p className="rounded-xl border border-white/[0.08] bg-black/25 p-3.5 text-[length:var(--hud-font,16px)] leading-[1.5] text-zinc-200">
              <strong className="mr-1.5 font-mono text-xs text-zinc-400">A</strong>
              {stripRawMarkdownAsterisks(cleanStreamText(qa.followUpTrap.answer))}
            </p>
          )}
        </section>
      )}

      {qa.deliveryTip && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 text-xs text-zinc-200">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span className="leading-relaxed">
            <strong className="font-semibold text-white">Порада з подачі: </strong>
            {stripRawMarkdownAsterisks(cleanStreamText(qa.deliveryTip))}
          </span>
        </div>
      )}

      {qa.nativeTranslation && (
        <div className="space-y-1 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
          <span className="block text-[11px] font-mono font-semibold uppercase tracking-wider text-zinc-400">{translationLabel}</span>
          <p className="text-xs italic leading-relaxed text-zinc-300">{cleanStreamText(qa.nativeTranslation)}</p>
        </div>
      )}
    </>
  );

  const hasRight = Boolean(showDeep || isError || hasTrap || qa.deliveryTip || qa.nativeTranslation);

  return (
    <div
      className={`grid gap-4 ${
        hasRight ? '2xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] 2xl:items-start' : 'mx-auto max-w-4xl'
      }`}
    >
      <div className="min-w-0 space-y-4">
        {hook}
        {pillars}
      </div>
      {hasRight && (
        <div className="min-w-0 space-y-4">
          {deep}
          {extras}
        </div>
      )}
    </div>
  );
});

AnswerContent.displayName = 'AnswerContent';
