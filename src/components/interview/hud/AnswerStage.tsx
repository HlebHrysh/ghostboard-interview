'use client';

import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Code2,
  ExternalLink,
  Lightbulb,
  MessageCircle,
  Pin,
  Scale,
  ScrollText,
  Snowflake,
  Zap,
} from 'lucide-react';
import { cleanStreamText, stripRawMarkdownAsterisks } from '@shared/answerParser';
import type { InterviewQAItem } from '@/types/interview';
import { AnswerContent, type AnswerContentProps } from './AnswerContent';
import { highlightTech } from './richText';
import { EYEBROW, Kbd, PANE, SPRING, type RefineKey } from './primitives';

/** 15s "read lock" bar — gives the speaker a pacing reference for the fresh answer. */
const ReadLockBar = React.memo(function ReadLockBar({ activeKey }: { activeKey: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = 'scaleX(1)';
    const id = requestAnimationFrame(() => {
      void el.offsetWidth;
      el.style.transition = 'transform 15000ms linear';
      el.style.transform = 'scaleX(0)';
    });
    return () => cancelAnimationFrame(id);
  }, [activeKey]);
  return (
    <div className="h-0.5 overflow-hidden bg-white/[0.04]">
      <div
        ref={ref}
        className="h-full w-full origin-left bg-gradient-to-r from-sky-400 via-violet-400 to-emerald-400"
        style={{ transform: 'scaleX(1)' }}
      />
    </div>
  );
});

const Skeleton = () => (
  <div className="mx-auto max-w-4xl animate-pulse space-y-4">
    <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-6">
      <div className="h-3 w-24 rounded bg-white/[0.08]" />
      <div className="h-6 w-11/12 rounded bg-white/[0.09]" />
      <div className="h-6 w-9/12 rounded bg-white/[0.07]" />
    </div>
    <div className="space-y-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6">
      <div className="h-12 rounded-xl bg-white/[0.05]" />
      <div className="h-12 rounded-xl bg-white/[0.04]" />
      <div className="h-12 rounded-xl bg-white/[0.03]" />
    </div>
  </div>
);

const NOOP_SUBSCRIBE = () => () => {};

const ListeningLiveTranscript = React.memo(function ListeningLiveTranscript({
  fallbackLiveTranscript,
  subscribeLiveTranscripts,
  getLiveTranscript,
}: {
  fallbackLiveTranscript: string;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
}) {
  const live = useSyncExternalStore(
    subscribeLiveTranscripts ?? NOOP_SUBSCRIBE,
    getLiveTranscript ?? (() => fallbackLiveTranscript),
    () => fallbackLiveTranscript
  );
  const text = live || fallbackLiveTranscript;
  if (!text) return null;
  return (
    <p className="max-w-xl rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-4 py-3 text-sm italic text-zinc-300">
      {highlightTech(text)}
    </p>
  );
});

const FocusTickerBanner = React.memo(function FocusTickerBanner({
  fallbackTicker,
  subscribeLiveTranscripts,
  getLiveTranscript,
}: {
  fallbackTicker: string;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
}) {
  const live = useSyncExternalStore(
    subscribeLiveTranscripts ?? NOOP_SUBSCRIBE,
    getLiveTranscript ?? (() => ''),
    () => ''
  );
  const text = live || fallbackTicker;
  return (
    <div className="flex items-center gap-2 border-b border-white/[0.07] bg-white/[0.03] px-4 py-2 text-xs">
      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" />
      <span className="shrink-0 font-mono font-bold uppercase text-sky-300">Ефір:</span>
      <p className="truncate italic text-zinc-100">{text || 'Очікування мовлення співрозмовника…'}</p>
    </div>
  );
});

const ListeningState: React.FC<{
  liveTranscript: string;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
  needsTabAudio: boolean;
  onRepickTab: () => void;
  listeningLabel: string;
}> = React.memo(function ListeningState({
  liveTranscript,
  subscribeLiveTranscripts,
  getLiveTranscript,
  needsTabAudio,
  onRepickTab,
  listeningLabel,
}) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <div className="relative flex h-32 w-32 items-center justify-center">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="absolute inset-0 rounded-full border border-red-400/40"
            initial={{ scale: 0.4, opacity: 0.8 }}
            animate={{ scale: 1.25, opacity: 0 }}
            transition={{ duration: 3, repeat: Infinity, delay: i * 1, ease: 'easeOut' }}
          />
        ))}
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 ring-1 ring-red-400/50">
          <span className="h-3.5 w-3.5 rounded-full bg-red-500 shadow-[0_0_16px_rgba(239,68,68,0.9)]" />
        </span>
      </div>
      <div className="space-y-1.5">
        <h3 className="font-display text-xl font-semibold text-white">Слухаю інтерв’ю…</h3>
        <p className="max-w-sm text-sm text-zinc-400">{listeningLabel}</p>
      </div>
      <ListeningLiveTranscript
        fallbackLiveTranscript={liveTranscript}
        subscribeLiveTranscripts={subscribeLiveTranscripts}
        getLiveTranscript={getLiveTranscript}
      />
      {needsTabAudio && (
        <button
          type="button"
          onClick={onRepickTab}
          className="gb-apple-pill gap-2 rounded-xl border-amber-400/40 px-4 py-2 text-xs font-semibold text-amber-100"
        >
          <AlertTriangle className="h-4 w-4 text-amber-300" />
          Увімкніть «Поділитися звуком вкладки»
        </button>
      )}
      <p className="flex items-center gap-2 text-xs text-zinc-500">
        <Kbd>/</Kbd> запитати вручну <span className="text-zinc-700">·</span> <Kbd>Ctrl K</Kbd> команди
      </p>
    </div>
  );
});

const REFINE: { key: RefineKey; label: string; hotkey: string; tint: string; Icon: React.ElementType; title: string }[] = [
  { key: 'shorter', label: 'Коротше', hotkey: '1', tint: 'text-amber-300', Icon: Zap, title: 'Стиснути до 3 тез' },
  { key: 'simpler', label: 'Простіше', hotkey: '2', tint: 'text-sky-300', Icon: Lightbulb, title: 'Простішими словами' },
  { key: 'code', label: 'З кодом', hotkey: '3', tint: 'text-violet-300', Icon: Code2, title: 'Додати код та складність' },
  { key: 're_angle', label: 'Інший кут', hotkey: '4', tint: 'text-emerald-300', Icon: Scale, title: 'Альтернативний підхід і компроміси' },
];

export interface AnswerStageProps {
  qas: InterviewQAItem[]; // newest first
  activeQA: InterviewQAItem | null;
  activeIndex: number;
  isCapturing: boolean;
  isGenerating: boolean;
  isFrozen: boolean;
  isViewingHistory?: boolean;
  pendingNewCount: number;
  fontSize: number;
  prompterRef: React.RefObject<HTMLDivElement | null>;
  content: Omit<AnswerContentProps, 'qa'> | null;
  isSpeculativeHit: boolean;
  patchSlot?: string;
  bridge: { active: boolean; phrase: string };
  pip: { supported: boolean; open: boolean; toggle: () => void };
  focusTicker: string | null;
  liveTranscript: string;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
  needsTabAudio: boolean;
  frozenBanner: string;
  listeningLabel: string;
  onRepickTab: () => void;
  onSelect: (id: string) => void;
  onUnfreeze: () => void;
  onReturnToLive?: () => void;
  onRefine: (key: RefineKey) => void;
  onBridge: () => void;
  launchpad: React.ReactNode;
}

export const AnswerStage: React.FC<AnswerStageProps> = React.memo(({
  qas,
  activeQA,
  activeIndex,
  isCapturing,
  isGenerating,
  isFrozen,
  isViewingHistory = false,
  pendingNewCount,
  fontSize,
  prompterRef,
  content,
  isSpeculativeHit,
  patchSlot,
  bridge,
  pip,
  focusTicker,
  liveTranscript,
  subscribeLiveTranscripts,
  getLiveTranscript,
  needsTabAudio,
  frozenBanner,
  listeningLabel,
  onRepickTab,
  onSelect,
  onUnfreeze,
  onReturnToLive,
  onRefine,
  onBridge,
  launchpad,
}) => {
  const total = qas.length;
  const activeNumber = total - activeIndex;
  const chronological = useMemo(() => [...qas].reverse(), [qas]);
  const tabTitles = useMemo(
    () => chronological.map((q) => stripRawMarkdownAsterisks(cleanStreamText(q.question))),
    [chronological]
  );
  const isViewingOld = Boolean(activeQA && qas[0] && activeQA.id !== qas[0].id);
  const refineDisabled = !activeQA || isGenerating;
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeQA?.id, total]);

  const state: 'answer' | 'loading' | 'listening' | 'launchpad' = activeQA
    ? 'answer'
    : isGenerating
    ? 'loading'
    : isCapturing
    ? 'listening'
    : 'launchpad';

  return (
    <section className={`${PANE} h-full`} aria-label="AI-суфлер">
      {/* ── Header ── */}
      <header className="border-b border-white/[0.07]">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <ScrollText className="h-4 w-4 shrink-0 text-sky-400" />
            <h2 className={`${EYEBROW} shrink-0 text-white`}>Суфлер</h2>
            {isGenerating && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[11px] font-medium text-sky-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" />
                генерую…
              </span>
            )}
            {activeQA && !isGenerating && isSpeculativeHit && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-200">
                <Zap className="h-3 w-3" /> 0ms
              </span>
            )}
            {activeQA?.meta && (
              <span className="hidden min-w-0 items-center gap-1.5 truncate rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-zinc-300 xl:inline-flex">
                <span className="font-semibold text-white">{activeQA.meta.domain}</span>
                <span className="text-zinc-600">•</span>
                <span>{activeQA.meta.level}</span>
                <span className="text-zinc-600">•</span>
                <span className="font-mono uppercase">{activeQA.meta.language}</span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isViewingOld && (
              <button
                type="button"
                onClick={() => onSelect(qas[0].id)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1 text-xs font-semibold text-rose-100 transition-colors hover:bg-red-500/20"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
                До поточної
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
            {total > 1 && (
              <div className="flex items-center gap-0.5 rounded-xl border border-white/[0.08] bg-black/30 p-0.5">
                <button
                  type="button"
                  aria-label="Попередня відповідь"
                  disabled={activeIndex >= total - 1}
                  onClick={() => qas[activeIndex + 1] && onSelect(qas[activeIndex + 1].id)}
                  className="rounded-lg p-1.5 text-zinc-300 transition-colors hover:bg-white/10 disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-1 font-mono text-xs tabular-nums text-zinc-300">
                  {activeNumber}/{total}
                </span>
                <button
                  type="button"
                  aria-label="Наступна відповідь"
                  disabled={activeIndex <= 0}
                  onClick={() => qas[activeIndex - 1] && onSelect(qas[activeIndex - 1].id)}
                  className="rounded-lg p-1.5 text-zinc-300 transition-colors hover:bg-white/10 disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
            {pip.supported && (
              <button
                type="button"
                onClick={pip.toggle}
                title="Вікно поверх усіх вікон (Picture-in-Picture)"
                className={`gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium ${pip.open ? 'gb-apple-primary' : 'gb-apple-pill'}`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden md:inline">PiP</span>
              </button>
            )}
          </div>
        </div>

        {/* Question navigator */}
        {total > 0 && (
          <div ref={navRef} className="scrollbar-none flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5" role="tablist" aria-label="Питання сесії">
            {chronological.map((q, i) => {
              const n = i + 1;
              const isActive = q.id === activeQA?.id;
              const isLive = i === chronological.length - 1;
              return (
                <button
                  key={q.id}
                  role="tab"
                  aria-selected={isActive}
                  data-active={isActive}
                  type="button"
                  onClick={() => onSelect(q.id)}
                  title={tabTitles[i]}
                  className={`relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                    isActive
                      ? 'border-sky-400/50 bg-sky-400/15 text-sky-100'
                      : 'border-white/[0.07] bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:text-zinc-100'
                  }`}
                >
                  Q{n}
                  {isLive && q.isStreaming && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />}
                  {isLive && !q.isStreaming && <span className="h-1 w-1 rounded-full bg-emerald-400" />}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {activeQA && <ReadLockBar activeKey={activeQA.id} />}

      {isFrozen && (
        <button
          type="button"
          onClick={onUnfreeze}
          className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-sky-400/25 bg-sky-950/40 px-4 py-2 text-left text-xs text-sky-100 transition-colors hover:bg-sky-950/60"
        >
          <span className="flex items-center gap-2 font-semibold">
            <Snowflake className="h-3.5 w-3.5 animate-pulse text-sky-300" />
            {frozenBanner}
          </span>
          <span className="flex items-center gap-2">
            {pendingNewCount > 0 && (
              <span className="rounded-full bg-sky-300 px-2 py-0.5 font-bold tabular-nums text-zinc-950">+{pendingNewCount} у черзі</span>
            )}
            <span className="text-sky-300">Розморозити · Space</span>
          </span>
        </button>
      )}

      <AnimatePresence>
        {!isFrozen && (isViewingHistory || isViewingOld) && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={SPRING}
            onClick={() => (onReturnToLive ? onReturnToLive() : qas[0] && onSelect(qas[0].id))}
            className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-emerald-400/25 bg-emerald-950/35 px-4 py-2 text-left text-xs text-emerald-100 transition-colors hover:bg-emerald-950/55"
          >
            <span className="flex items-center gap-2 font-semibold">
              <Pin className="h-3.5 w-3.5 text-emerald-300" />
              Перегляд Q{activeNumber} з {total} · Авто-стрибки заблоковано
            </span>
            <span className="flex items-center gap-2">
              {pendingNewCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400 px-2 py-0.5 font-bold tabular-nums text-zinc-950">
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-950 animate-pulse" />
                  +{pendingNewCount} нових
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
                До ефіру <ArrowRight className="h-3 w-3" />
              </span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {focusTicker !== null && (
        <FocusTickerBanner
          fallbackTicker={focusTicker}
          subscribeLiveTranscripts={subscribeLiveTranscripts}
          getLiveTranscript={getLiveTranscript}
        />
      )}

      {/* ── Body ── */}
      <div
        ref={prompterRef}
        className="gb-hud-scroll-region gb-scroll-fade custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4 sm:p-6"
        style={{ ['--hud-font' as string]: `${fontSize}px` }}
      >
        <AnimatePresence>
          {bridge.active && bridge.phrase && (
            <motion.div
              key="bridge"
              initial={{ opacity: 0, y: -8, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={SPRING}
              className="mx-auto mb-4 max-w-4xl overflow-hidden"
            >
              <div className="flex items-start gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/[0.07] p-4">
                <MessageCircle className="mt-1 h-4 w-4 shrink-0 text-amber-300" />
                <div className="space-y-1.5">
                  <span className={`${EYEBROW} block text-amber-200`}>Виграти час · скажіть це</span>
                  <p className="border-l-2 border-amber-400 pl-3 text-[calc(var(--hud-font,18px)*1.1)] font-medium leading-[1.55] text-white">
                    {bridge.phrase}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait" initial={false}>
          {state === 'answer' && activeQA && content ? (
            <motion.div
              key={activeQA.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={SPRING}
            >
              <div className="mx-auto mb-4 flex max-w-4xl items-start gap-3 2xl:max-w-none">
                <span className="mt-0.5 shrink-0 rounded-lg bg-sky-400/15 px-2 py-1 font-mono text-xs font-bold text-sky-200">Q{activeNumber}</span>
                <p className="min-w-0 flex-1 text-sm leading-relaxed text-zinc-300">
                  {stripRawMarkdownAsterisks(cleanStreamText(activeQA.question))}
                  {activeQA.isContinuationMerged && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 align-middle text-[11px] font-semibold text-rose-200">
                      <Zap className="h-3 w-3" /> уточнено
                    </span>
                  )}
                </p>
              </div>
              <AnswerContent qa={activeQA} patchSlot={patchSlot} {...content} />
            </motion.div>
          ) : state === 'loading' ? (
            <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <Skeleton />
            </motion.div>
          ) : state === 'listening' ? (
            <motion.div key="listening" className="h-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <ListeningState
                liveTranscript={liveTranscript}
                subscribeLiveTranscripts={subscribeLiveTranscripts}
                getLiveTranscript={getLiveTranscript}
                needsTabAudio={needsTabAudio}
                onRepickTab={onRepickTab}
                listeningLabel={listeningLabel}
              />
            </motion.div>
          ) : (
            <motion.div key="launchpad" className="h-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {launchpad}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Contextual refine bar: lives right under the answer it modifies ── */}
      {state !== 'launchpad' && (
        <div className="scrollbar-none flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.07] bg-black/25 px-3 py-2.5">
          <span className={`${EYEBROW} mr-1 hidden shrink-0 text-zinc-500 md:block`}>Уточнити</span>
          {REFINE.map(({ key, label, hotkey, tint, Icon, title }) => (
            <button
              key={key}
              type="button"
              disabled={refineDisabled}
              onClick={() => onRefine(key)}
              title={`${title} [${hotkey}]`}
              className="gb-apple-pill shrink-0 gap-1.5 rounded-xl px-3 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Icon className={`h-3.5 w-3.5 ${tint}`} />
              <span>{label}</span>
              <Kbd className="hidden sm:inline-block">{hotkey}</Kbd>
            </button>
          ))}
          <span className="mx-1 h-5 w-px shrink-0 bg-white/10" />
          <button
            type="button"
            onClick={onBridge}
            title="Фраза, щоб виграти час [5]"
            className="gb-apple-pill shrink-0 gap-1.5 rounded-xl border-amber-400/25 px-3 py-2 text-xs font-medium"
          >
            <MessageCircle className="h-3.5 w-3.5 text-amber-300" />
            <span>Виграти час</span>
            <Kbd className="hidden sm:inline-block">5</Kbd>
          </button>
        </div>
      )}
    </section>
  );
});

AnswerStage.displayName = 'AnswerStage';
