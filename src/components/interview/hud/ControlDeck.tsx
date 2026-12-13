'use client';

import React, { useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import { CornerDownLeft, Play, Send, Snowflake, Square } from 'lucide-react';
import { Kbd, SPRING, fmtTime } from './primitives';

const NOOP_SUBSCRIBE = () => () => {};

const DeckSessionTimer = React.memo(function DeckSessionTimer({
  fallbackDuration,
  subscribeSessionDuration,
  getSessionDuration,
}: {
  fallbackDuration: number;
  subscribeSessionDuration?: (listener: () => void) => () => void;
  getSessionDuration?: () => number;
}) {
  const duration = useSyncExternalStore(
    subscribeSessionDuration ?? NOOP_SUBSCRIBE,
    getSessionDuration ?? (() => fallbackDuration),
    () => fallbackDuration
  );
  return (
    <span className="border-l border-white/30 pl-2 font-mono text-xs tabular-nums text-rose-100">
      {fmtTime(duration)}
    </span>
  );
});

const EnterTriggerButton = React.memo(function EnterTriggerButton({
  fallbackHasLiveTranscript,
  subscribeLiveTranscripts,
  getLiveTranscript,
  onAnswerNow,
}: {
  fallbackHasLiveTranscript: boolean;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
  onAnswerNow: () => void;
}) {
  const liveText = useSyncExternalStore(
    subscribeLiveTranscripts ?? NOOP_SUBSCRIBE,
    getLiveTranscript ?? (() => (fallbackHasLiveTranscript ? '1' : '')),
    () => (fallbackHasLiveTranscript ? '1' : '')
  );
  const disabled = !(liveText || fallbackHasLiveTranscript);
  return (
    <motion.button
      type="button"
      onClick={onAnswerNow}
      disabled={disabled}
      whileTap={{ scale: 0.96 }}
      transition={SPRING}
      className="shrink-0 gap-2 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3.5 py-2.5 text-sm font-semibold text-sky-100 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center"
      title="Відповісти на поточну репліку [Enter]"
    >
      <span className="hidden sm:inline">Відповісти</span>
      <CornerDownLeft className="h-4 w-4" />
    </motion.button>
  );
});

interface ControlDeckProps {
  isCapturing: boolean;
  sessionDuration: number;
  subscribeSessionDuration?: (listener: () => void) => () => void;
  getSessionDuration?: () => number;
  isFrozen: boolean;
  pendingNewCount: number;
  triggerMode: 'auto' | 'enter';
  hasLiveTranscript: boolean;
  subscribeLiveTranscripts?: (listener: () => void) => () => void;
  getLiveTranscript?: () => string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onStart: () => void;
  onStop: () => void;
  onToggleFreeze: () => void;
  onAnswerNow: () => void;
  onAsk: (text: string) => void;
}

export const ControlDeck: React.FC<ControlDeckProps> = React.memo(({
  isCapturing,
  sessionDuration,
  subscribeSessionDuration,
  getSessionDuration,
  isFrozen,
  pendingNewCount,
  triggerMode,
  hasLiveTranscript,
  subscribeLiveTranscripts,
  getLiveTranscript,
  inputRef,
  onStart,
  onStop,
  onToggleFreeze,
  onAnswerNow,
  onAsk,
}) => {
  const submit = () => {
    const el = inputRef.current;
    const value = el?.value.trim();
    if (el && value) {
      onAsk(value);
      el.value = '';
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING}
      className={`relative flex shrink-0 items-center gap-2 rounded-2xl border bg-[#0a0b0e]/85 p-2 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] ${
        isCapturing ? 'border-red-500/25' : 'border-white/[0.08]'
      }`}
    >
      {isCapturing ? (
        <motion.button
          type="button"
          onClick={onStop}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.96 }}
          transition={SPRING}
          title="Зупинити та зберегти сесію (Ctrl+M)"
          className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-red-400/50 bg-red-600/90 px-3.5 py-2.5 text-sm font-semibold text-white shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.28),0_0_24px_rgba(239,68,68,0.35)] transition-colors hover:bg-red-500"
        >
          <Square className="h-3.5 w-3.5 fill-white" />
          <span className="hidden sm:inline">Стоп</span>
          <DeckSessionTimer
            fallbackDuration={sessionDuration}
            subscribeSessionDuration={subscribeSessionDuration}
            getSessionDuration={getSessionDuration}
          />
        </motion.button>
      ) : (
        <motion.button
          type="button"
          onClick={onStart}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.96 }}
          transition={SPRING}
          title="Почати сесію (Ctrl+M)"
          className="gb-apple-primary shrink-0 gap-2 rounded-xl px-4 py-2.5 text-sm"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Старт</span>
        </motion.button>
      )}

      <form
        className="relative min-w-0 flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          autoComplete="off"
          aria-label="Запитати ШІ вручну"
          placeholder="Запитайте ШІ вручну або вставте питання…"
          className="h-11 w-full rounded-xl border border-white/[0.1] bg-white/[0.04] pl-3.5 pr-24 text-sm text-white placeholder-zinc-500 transition-colors focus:border-sky-400/55 focus:bg-white/[0.07] focus:outline-none"
        />
        <span className="pointer-events-none absolute right-12 top-1/2 hidden -translate-y-1/2 sm:block">
          <Kbd>/</Kbd>
        </span>
        <button
          type="submit"
          aria-label="Надіслати питання"
          className="gb-apple-pill absolute right-1.5 top-1/2 h-8 w-8 -translate-y-1/2 rounded-lg"
        >
          <Send className="h-3.5 w-3.5 text-sky-300" />
        </button>
      </form>

      {isCapturing && triggerMode === 'enter' && (
        <EnterTriggerButton
          fallbackHasLiveTranscript={hasLiveTranscript}
          subscribeLiveTranscripts={subscribeLiveTranscripts}
          getLiveTranscript={getLiveTranscript}
          onAnswerNow={onAnswerNow}
        />
      )}

      <motion.button
        type="button"
        onClick={onToggleFreeze}
        whileTap={{ scale: 0.96 }}
        transition={SPRING}
        aria-pressed={isFrozen}
        title="Заморозити / розморозити суфлер [Space]"
        className={`shrink-0 gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium ${isFrozen ? 'gb-apple-primary' : 'gb-apple-pill'}`}
      >
        <Snowflake className={`h-4 w-4 ${isFrozen ? 'text-sky-600' : 'text-sky-300'}`} />
        <span className="hidden md:inline">{isFrozen ? 'Заморожено' : 'Заморозити'}</span>
        <Kbd className={`hidden lg:inline-block ${isFrozen ? '!border-black/20 !bg-black/10 !text-black' : ''}`}>Space</Kbd>
        {pendingNewCount > 0 && (
          <span className="rounded-full bg-sky-400 px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums text-zinc-950">
            +{pendingNewCount}
          </span>
        )}
      </motion.button>
    </motion.div>
  );
});

ControlDeck.displayName = 'ControlDeck';
