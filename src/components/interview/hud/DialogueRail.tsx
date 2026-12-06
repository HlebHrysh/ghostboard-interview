'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, Headphones, Mic, MessagesSquare, Sparkles, Zap } from 'lucide-react';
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
  isCapturing: boolean;
  vuRef: React.RefObject<HTMLDivElement | null>;
  onSelectQA: (qaId: string) => void;
  onAskAI: (text: string, msgId: string) => void;
}

const time = (ts: number) =>
  new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const Bubble = React.memo(function Bubble({
  item,
  qa,
  qaNumber,
  isActive,
  onSelectQA,
  onAskAI,
}: {
  item: DialogueItem;
  qa: InterviewQAItem | null;
  qaNumber: number | null;
  isActive: boolean;
  onSelectQA: (qaId: string) => void;
  onAskAI: (text: string, msgId: string) => void;
}) {
  const isInterviewer = item.speaker === 'interviewer';
  const activate = () => {
    if (!isInterviewer) return;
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
        <span className={`font-semibold ${isInterviewer ? 'text-sky-300' : 'text-zinc-400'}`}>
          {isInterviewer ? "Інтерв'юер" : 'Ви'}
        </span>
        <span className="font-mono tabular-nums text-zinc-500">{time(item.timestamp)}</span>
        {item.statusText && <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-zinc-300">{item.statusText}</span>}
      </div>

      <div
        role={isInterviewer ? 'button' : undefined}
        tabIndex={isInterviewer ? 0 : undefined}
        onClick={activate}
        onKeyDown={(e) => {
          if (isInterviewer && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            activate();
          }
        }}
        className={`max-w-[94%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed transition-colors ${
          isInterviewer
            ? `cursor-pointer rounded-tl-md border focus-visible:outline-2 focus-visible:outline-sky-400/80 ${
                isActive
                  ? 'border-sky-400/45 bg-sky-400/[0.09] text-white shadow-[0_0_28px_-10px_rgba(56,189,248,0.5)]'
                  : 'border-white/[0.07] bg-white/[0.035] text-zinc-100 hover:border-white/20 hover:bg-white/[0.06]'
              }`
            : 'rounded-tr-md border border-white/[0.05] bg-white/[0.02] text-zinc-300'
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

export const DialogueRail: React.FC<DialogueRailProps> = ({
  messages,
  qaLookup,
  activeQAId,
  liveTranscript,
  candidateLiveTranscript,
  isCapturing,
  vuRef,
  onSelectQA,
  onAskAI,
}) => {
  const feedRef = useRef<HTMLDivElement | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);

  const onScroll = useCallback(() => {
    const el = feedRef.current;
    if (!el) return;
    setScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight >= 60);
  }, []);

  const toBottom = useCallback(() => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setScrolledUp(false);
  }, []);

  useEffect(() => {
    if (scrolledUp) return;
    const id = requestAnimationFrame(() => {
      if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
    });
    return () => cancelAnimationFrame(id);
  }, [messages.length, liveTranscript, candidateLiveTranscript, scrolledUp]);

  const intent = liveTranscript ? evaluateSpeechIntent(liveTranscript) : null;
  const isEmpty = messages.length === 0 && !liveTranscript && !candidateLiveTranscript;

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
          <span className="flex items-center gap-1.5" title="Ваш мікрофон">
            <Mic className="h-3.5 w-3.5" />
            <span className="h-1.5 w-10 overflow-hidden rounded-full bg-white/10">
              <span
                className="block h-full w-full origin-left bg-zinc-300 transition-transform duration-75"
                style={{ transform: 'scaleX(var(--vu-cand, 0))' }}
              />
            </span>
          </span>
        </div>
      </header>

      <div ref={feedRef} onScroll={onScroll} className="gb-hud-scroll-region custom-scrollbar relative flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {isEmpty && (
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
        )}

        <AnimatePresence initial={false}>
          {messages.map((item) => {
            const isInterviewer = item.speaker === 'interviewer';
            let entry: { qa: InterviewQAItem; number: number } | null = null;
            if (isInterviewer) {
              entry =
                qaLookup.bySourceMsgId.get(item.id) ??
                (item.qaId ? qaLookup.byQaId.get(item.qaId) : undefined) ??
                null;
              if (!entry) {
                const idx = qaLookup.items.findIndex(
                  (q) => q.question.includes(item.text) || item.text.includes(q.question)
                );
                if (idx !== -1) entry = { qa: qaLookup.items[idx], number: qaLookup.items.length - idx };
              }
            }
            return (
              <Bubble
                key={item.id}
                item={item}
                qa={entry?.qa ?? null}
                qaNumber={entry?.number ?? null}
                isActive={Boolean(entry && entry.qa.id === activeQAId)}
                onSelectQA={onSelectQA}
                onAskAI={onAskAI}
              />
            );
          })}
        </AnimatePresence>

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
            <div className="mb-1 px-1 text-[11px] font-semibold text-zinc-400">Ви говорите…</div>
            <div className="max-w-[94%] rounded-2xl rounded-tr-md border border-dashed border-white/10 bg-white/[0.015] px-3.5 py-2.5 text-[13.5px] italic text-zinc-400">
              {candidateLiveTranscript}
              <span className="ml-1.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-red-400 align-middle" />
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {scrolledUp && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={SPRING}
            onClick={toBottom}
            className="gb-apple-pill absolute bottom-4 left-1/2 z-20 -translate-x-1/2 gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
          >
            <ArrowDown className="h-3.5 w-3.5 text-sky-300" />
            Нові репліки
          </motion.button>
        )}
      </AnimatePresence>
    </section>
  );
};
