'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, Headphones, Mic, MicOff, MessagesSquare, Pin, Sparkles, Zap } from 'lucide-react';
import { evaluateSpeechIntent } from '@/lib/speechIntentGate';
import type { InterviewQAItem } from '@/types/interview';
import { highlightTech } from './richText';
import { EYEBROW, PANE, SPRING } from './primitives';

export interface DialogueItem {
  id: string;
  speaker: 'interviewer' | 'candidate';
  text: string;
  timestamp: number;
  qaId?: string;
  statusText?: string;
}

export interface QaLookup {
  bySourceMsgId: Map<string, { qa: InterviewQAItem; number: number }>;
  byQaId: Map<string, { qa: InterviewQAItem; number: number }>;
  items: InterviewQAItem[];
}

interface DialogueRailProps {
  messages: DialogueItem[];
  qaLookup: QaLookup;
  activeQAId: string | null;
  liveTranscript: string;
  candidateLiveTranscript: string;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
  getCandidateLiveTranscript?: () => string;
  isCapturing: boolean;
  audioMode?: 'interviewer_only' | 'both_split' | 'mic_only';
  vuRef: React.RefObject<HTMLDivElement | null>;
  onSelectQA: (qaId: string) => void;
  onAskAI: (text: string, msgId: string) => void;
}

const NOOP_SUBSCRIBE = () => () => {};
const MATCH_PUNCT_RE = /[^\p{L}\p{N}\s]/gu;
const MATCH_WS_RE = /\s+/g;

const normalizeForMatch = (s: string) =>
  s
    .toLowerCase()
    .replace(MATCH_PUNCT_RE, ' ')
    .replace(MATCH_WS_RE, ' ')
    .trim();

function hasHighQuestionOverlap(a: string, b: string): boolean {
  const na = normalizeForMatch(a);
  const nb = normalizeForMatch(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (Math.min(na.length, nb.length) < 12) return false;
  if (na.includes(nb) || nb.includes(na)) return true;
  const wa = new Set(na.split(' '));
  const wb = new Set(nb.split(' '));
  let hit = 0;
  wa.forEach((w) => {
    if (wb.has(w)) hit += 1;
  });
  return hit / Math.max(1, Math.min(wa.size, wb.size)) >= 0.7;
}

const time = (ts: number) =>
  new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const Bubble = React.memo(function Bubble({
  item,
  qa,
  qaNumber,
  isActive,
  isHistorical,
  onDetachFeed,
  onSelectQA,
  onAskAI,
}: {
  item: DialogueItem;
  qa: InterviewQAItem | null;
  qaNumber: number | null;
  isActive: boolean;
  isHistorical: boolean;
  onDetachFeed: () => void;
  onSelectQA: (qaId: string) => void;
  onAskAI: (text: string, msgId: string) => void;
}) {
  const isInterviewer = item.speaker === 'interviewer';
  const activate = () => {
    if (!isInterviewer) return;
    if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
      return;
    }
    if (isHistorical) {
      onDetachFeed();
    }
    if (qa) onSelectQA(qa.id);
    else onAskAI(item.text, item.id);
  };

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING}
      className={`group flex flex-col ${isInterviewer ? 'items-start' : 'items-end'}`}
    >
      <div className={`mb-1 flex items-center gap-2 px-1 text-[11px] ${isInterviewer ? '' : 'flex-row-reverse'}`}>
        <span className={`font-semibold ${isInterviewer ? 'text-sky-300' : 'text-emerald-300'}`}>
          {isInterviewer ? "Інтерв'юер" : 'Ви'}
        </span>
        {!isInterviewer && (
          <span className="rounded-full border border-emerald-400/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
            не в ШІ
          </span>
        )}
        <span className="font-mono tabular-nums text-zinc-500">{time(item.timestamp)}</span>
        {item.statusText && <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-zinc-300">{item.statusText}</span>}
      </div>

      <div
        role={isInterviewer ? 'button' : undefined}
        tabIndex={isInterviewer ? 0 : undefined}
        onClick={isInterviewer ? activate : undefined}
        onKeyDown={
          isInterviewer
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  activate();
                }
              }
            : undefined
        }
        className={`max-w-[94%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed transition-colors select-text ${
          isInterviewer
            ? `cursor-pointer rounded-tl-md border focus-visible:outline-2 focus-visible:outline-sky-400/80 ${
                isActive
                  ? 'border-sky-400/45 bg-sky-400/[0.09] text-white shadow-[0_0_28px_-10px_rgba(56,189,248,0.5)]'
                  : 'border-white/[0.07] bg-white/[0.035] text-zinc-100 hover:border-white/20 hover:bg-white/[0.06]'
              }`
            : 'cursor-default rounded-tr-md border border-emerald-400/15 bg-emerald-500/[0.05] text-emerald-50/90'
        }`}
      >
        <p className="whitespace-pre-wrap">{highlightTech(item.text)}</p>

        {isInterviewer && (
          <div className="mt-2 flex items-center gap-2">
            {qa && qaNumber !== null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-400/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-200">
                <Zap className="h-3 w-3" />
                Відповідь Q{qaNumber}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-zinc-100 transition-colors group-hover:border-sky-400/40 group-hover:bg-sky-400/10 group-hover:text-sky-100">
                <Sparkles className="h-3 w-3 text-sky-300" />
                Відповісти ШІ
              </span>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
});

const DialogueMessagesList = React.memo(function DialogueMessagesList({
  messages,
  resolvedEntries,
  activeQAId,
  detachFeed,
  onSelectQA,
  onAskAI,
}: {
  messages: DialogueItem[];
  resolvedEntries: Array<{ qa: InterviewQAItem; number: number } | null>;
  activeQAId: string | null;
  detachFeed: () => void;
  onSelectQA: (qaId: string) => void;
  onAskAI: (text: string, msgId: string) => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {messages.map((item, idx) => {
        const entry = resolvedEntries[idx] ?? null;
        return (
          <Bubble
            key={item.id}
            item={item}
            qa={entry?.qa ?? null}
            qaNumber={entry?.number ?? null}
            isActive={Boolean(entry && entry.qa.id === activeQAId)}
            isHistorical={idx < messages.length - 1}
            onDetachFeed={detachFeed}
            onSelectQA={onSelectQA}
            onAskAI={onAskAI}
          />
        );
      })}
    </AnimatePresence>
  );
});

const DialogueEmptyState = React.memo(function DialogueEmptyState({
  isCapturing,
  fallbackLive,
  fallbackCandLive,
  subscribeLiveTranscripts,
  getLiveTranscript,
  getCandidateLiveTranscript,
}: {
  isCapturing: boolean;
  fallbackLive: string;
  fallbackCandLive: string;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
  getCandidateLiveTranscript?: () => string;
}) {
  const live = useSyncExternalStore(
    subscribeLiveTranscripts ?? NOOP_SUBSCRIBE,
    getLiveTranscript ?? (() => fallbackLive),
    () => fallbackLive
  );
  const cand = useSyncExternalStore(
    subscribeLiveTranscripts ?? NOOP_SUBSCRIBE,
    getCandidateLiveTranscript ?? (() => fallbackCandLive),
    () => fallbackCandLive
  );
  if (live || cand) return null;
  return (
    <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-3 px-4 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03]">
        <MessagesSquare className="h-5 w-5 text-zinc-400" />
      </span>
      <p className="text-sm font-medium text-zinc-200">
        {isCapturing ? "Чекаю на репліку інтерв'юера…" : 'Тут з’явиться розмова'}
      </p>
      <p className="max-w-[220px] text-xs leading-relaxed text-zinc-500">
        Кожне питання автоматично отримає готову відповідь у суфлері справа.
      </p>
    </div>
  );
});

const DialogueLiveBubbles = React.memo(function DialogueLiveBubbles({
  fallbackLive,
  fallbackCandLive,
  subscribeLiveTranscripts,
  getLiveTranscript,
  getCandidateLiveTranscript,
  feedRef,
  isFollowingFeedRef,
  isProgrammaticScrollRef,
}: {
  fallbackLive: string;
  fallbackCandLive: string;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
  getCandidateLiveTranscript?: () => string;
  feedRef: React.RefObject<HTMLDivElement | null>;
  isFollowingFeedRef: React.MutableRefObject<boolean>;
  isProgrammaticScrollRef: React.MutableRefObject<boolean>;
}) {
  const liveTranscript = useSyncExternalStore(
    subscribeLiveTranscripts ?? NOOP_SUBSCRIBE,
    getLiveTranscript ?? (() => fallbackLive),
    () => fallbackLive
  );
  const candidateLiveTranscript = useSyncExternalStore(
    subscribeLiveTranscripts ?? NOOP_SUBSCRIBE,
    getCandidateLiveTranscript ?? (() => fallbackCandLive),
    () => fallbackCandLive
  );

  useEffect(() => {
    if (!isFollowingFeedRef.current || (!liveTranscript && !candidateLiveTranscript)) return;
    const id = requestAnimationFrame(() => {
      const el = feedRef.current;
      if (!el) return;
      isProgrammaticScrollRef.current = true;
      el.scrollTop = el.scrollHeight;
      requestAnimationFrame(() => {
        isProgrammaticScrollRef.current = false;
      });
    });
    return () => cancelAnimationFrame(id);
  }, [liveTranscript, candidateLiveTranscript, feedRef, isFollowingFeedRef, isProgrammaticScrollRef]);

  const intent = useMemo(
    () => (liveTranscript ? evaluateSpeechIntent(liveTranscript) : null),
    [liveTranscript]
  );

  return (
    <>
      {liveTranscript && (
        <div className="flex flex-col items-start">
          <div className="mb-1 flex items-center gap-2 px-1 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-rose-200">
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-red-500" />
              Інтерв&apos;юер говорить…
            </span>
            {intent?.decision === 'WAIT_FOR_COMPLETION' && (
              <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-amber-200">Слухаю розповідь</span>
            )}
            {intent?.decision === 'TRIGGER_NOW' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-rose-200">
                <Zap className="h-3 w-3" /> Це питання
              </span>
            )}
            {intent?.decision === 'IGNORE_NOISE' && (
              <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-zinc-400">Шум</span>
            )}
          </div>
          <div className="max-w-[94%] rounded-2xl rounded-tl-md border border-dashed border-white/15 bg-white/[0.02] px-3.5 py-2.5 text-[13.5px] italic leading-relaxed text-zinc-300">
            {highlightTech(liveTranscript)}
            <span className="ml-1.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-sky-400 align-middle" />
          </div>
        </div>
      )}

      {candidateLiveTranscript && (
        <div className="flex flex-col items-end">
          <div className="mb-1 flex items-center gap-1.5 px-1 text-[11px] font-semibold text-emerald-300">
            <span>Ви говорите…</span>
            <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9.5px] font-mono text-emerald-300/90">
              не в ШІ
            </span>
          </div>
          <div className="max-w-[94%] rounded-2xl rounded-tr-md border border-dashed border-emerald-400/20 bg-emerald-500/[0.04] px-3.5 py-2.5 text-[13.5px] italic text-emerald-100/80">
            {candidateLiveTranscript}
            <span className="ml-1.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-emerald-400 align-middle" />
          </div>
        </div>
      )}
    </>
  );
});

export const DialogueRail: React.FC<DialogueRailProps> = React.memo(({
  messages,
  qaLookup,
  activeQAId,
  liveTranscript,
  candidateLiveTranscript,
  subscribeLiveTranscripts,
  getLiveTranscript,
  getCandidateLiveTranscript,
  isCapturing,
  audioMode = 'interviewer_only',
  vuRef,
  onSelectQA,
  onAskAI,
}) => {
  const feedRef = useRef<HTMLDivElement | null>(null);
  const isFollowingFeedRef = useRef(true);
  const isProgrammaticScrollRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);
  const prevMsgCountRef = useRef(messages.length);
  const [feedDetached, setFeedDetached] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const detachFeed = useCallback(() => {
    if (isFollowingFeedRef.current) {
      isFollowingFeedRef.current = false;
      setFeedDetached(true);
    }
  }, []);

  const onScroll = useCallback(() => {
    if (isProgrammaticScrollRef.current) return;
    const el = feedRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distFromBottom <= 16) {
      if (!isFollowingFeedRef.current || unreadCount > 0) {
        isFollowingFeedRef.current = true;
        setFeedDetached(false);
        setUnreadCount(0);
      }
    } else {
      detachFeed();
    }
  }, [detachFeed, unreadCount]);

  const toBottom = useCallback((smooth = true) => {
    const el = feedRef.current;
    if (!el) return;
    isFollowingFeedRef.current = true;
    setFeedDetached(false);
    setUnreadCount(0);
    isProgrammaticScrollRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    requestAnimationFrame(() => {
      isProgrammaticScrollRef.current = false;
    });
  }, []);

  useEffect(() => {
    const prevCount = prevMsgCountRef.current;
    const nextCount = messages.length;
    prevMsgCountRef.current = nextCount;

    if (nextCount < prevCount) {
      isFollowingFeedRef.current = true;
      setFeedDetached(false);
      setUnreadCount(0);
    }

    if (!isFollowingFeedRef.current) {
      if (nextCount > prevCount) {
        setUnreadCount((c) => c + (nextCount - prevCount));
      }
      return;
    }

    const id = requestAnimationFrame(() => {
      const el = feedRef.current;
      if (!el) return;
      isProgrammaticScrollRef.current = true;
      el.scrollTop = el.scrollHeight;
      requestAnimationFrame(() => {
        isProgrammaticScrollRef.current = false;
      });
    });
    return () => cancelAnimationFrame(id);
  }, [messages.length]);

  const resolvedEntries = useMemo(
    () =>
      messages.map((item) => {
        if (item.speaker !== 'interviewer') return null;
        let entry =
          qaLookup.bySourceMsgId.get(item.id) ??
          (item.qaId ? qaLookup.byQaId.get(item.qaId) : undefined) ??
          null;
        if (!entry) {
          const idxQa = qaLookup.items.findIndex(
            (q) =>
              Math.abs((q.timestamp || 0) - item.timestamp) <= 45_000 &&
              hasHighQuestionOverlap(q.question, item.text)
          );
          if (idxQa !== -1) {
            entry = { qa: qaLookup.items[idxQa], number: qaLookup.items.length - idxQa };
          }
        }
        return entry;
      }),
    [messages, qaLookup]
  );

  const candidateVoiceActive = audioMode === 'both_split';

  return (
    <section className={`${PANE} h-full`} aria-label="Живий діалог">
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <MessagesSquare className="h-4 w-4 shrink-0 text-sky-400" />
          <h2 className={`${EYEBROW} text-zinc-100`}>Діалог</h2>
          {messages.length > 0 && (
            <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-zinc-300">
              {messages.length}
            </span>
          )}
          {feedDetached && (
            <button
              type="button"
              onClick={() => toBottom(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/15 px-2 py-0.5 text-[10px] font-mono text-sky-200 hover:bg-sky-400/25"
            >
              <Pin className="h-2.5 w-2.5" />
              Пауза
            </button>
          )}
        </div>
        <div ref={vuRef} className="flex items-center gap-3 text-zinc-400">
          <span className="flex items-center gap-1.5" title="Рівень інтерв'юера">
            <Headphones className="h-3.5 w-3.5 text-sky-400" />
            <span className="h-1.5 w-10 overflow-hidden rounded-full bg-white/10">
              <span
                className="block h-full w-full origin-left bg-gradient-to-r from-sky-400 to-violet-400 transition-transform duration-75"
                style={{ transform: 'scaleX(var(--vu-int, 0))' }}
              />
            </span>
          </span>
          <span
            className={`flex items-center gap-1.5 transition-opacity ${candidateVoiceActive ? 'opacity-100' : 'opacity-40'}`}
            title={candidateVoiceActive ? 'Ваш мікрофон активний (лише в чат)' : 'Ваш мікрофон вимкнено'}
          >
            {candidateVoiceActive ? <Mic className="h-3.5 w-3.5 text-emerald-300" /> : <MicOff className="h-3.5 w-3.5 text-zinc-500" />}
            <span className="h-1.5 w-10 overflow-hidden rounded-full bg-white/10">
              <span
                className="block h-full w-full origin-left bg-emerald-400 transition-transform duration-75"
                style={{ transform: candidateVoiceActive ? 'scaleX(var(--vu-cand, 0))' : 'scaleX(0)' }}
              />
            </span>
          </span>
        </div>
      </header>

      <div
        ref={feedRef}
        onScroll={onScroll}
        onWheel={(e) => {
          if (e.deltaY < 0) detachFeed();
        }}
        onTouchStart={(e) => {
          touchStartYRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          const startY = touchStartYRef.current;
          const curY = e.touches[0]?.clientY;
          if (startY !== null && curY !== undefined && curY - startY > 8) {
            detachFeed();
          }
        }}
        className="gb-hud-scroll-region gb-scroll-fade custom-scrollbar relative flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-12"
      >
        {messages.length === 0 && (
          <DialogueEmptyState
            isCapturing={isCapturing}
            fallbackLive={liveTranscript}
            fallbackCandLive={candidateLiveTranscript}
            subscribeLiveTranscripts={subscribeLiveTranscripts}
            getLiveTranscript={getLiveTranscript}
            getCandidateLiveTranscript={getCandidateLiveTranscript}
          />
        )}

        <DialogueMessagesList
          messages={messages}
          resolvedEntries={resolvedEntries}
          activeQAId={activeQAId}
          detachFeed={detachFeed}
          onSelectQA={onSelectQA}
          onAskAI={onAskAI}
        />

        <DialogueLiveBubbles
          fallbackLive={liveTranscript}
          fallbackCandLive={candidateLiveTranscript}
          subscribeLiveTranscripts={subscribeLiveTranscripts}
          getLiveTranscript={getLiveTranscript}
          getCandidateLiveTranscript={getCandidateLiveTranscript}
          feedRef={feedRef}
          isFollowingFeedRef={isFollowingFeedRef}
          isProgrammaticScrollRef={isProgrammaticScrollRef}
        />
      </div>

      <AnimatePresence>
        {feedDetached && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            transition={SPRING}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => toBottom(true)}
            className="gb-apple-pill absolute bottom-4 left-1/2 z-20 -translate-x-1/2 gap-1.5 rounded-full border border-emerald-400/35 bg-[#0f1318]/95 px-3.5 py-1.5 text-xs font-semibold text-emerald-100 shadow-[0_12px_30px_rgba(0,0,0,0.85)] backdrop-blur-md cursor-pointer"
          >
            <ArrowDown className="h-3.5 w-3.5 text-emerald-400" />
            <span>{unreadCount > 0 ? `Нові репліки (+${unreadCount})` : 'До останніх'}</span>
          </motion.button>
        )}
      </AnimatePresence>
    </section>
  );
});

DialogueRail.displayName = 'DialogueRail';
