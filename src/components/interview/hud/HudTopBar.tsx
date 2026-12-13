'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Camera,
  Command,
  EyeOff,
  GitMerge,
  Headphones,
  History,
  Maximize2,
  Mic,
  PanelLeftOpen,
  QrCode,
  Snowflake,
  SlidersHorizontal,
  User,
  Zap,
} from 'lucide-react';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { Kbd, SPRING, fmtTime } from './primitives';

export interface HudSettingsProps {
  level: string;
  role: string;
  aiLanguageMode: string;
  onChangeLanguage: (mode: string) => void;
  hudOpacity: number;
  onChangeOpacity: (v: number) => void;
  fontSize: number;
  onChangeFontSize: (v: number) => void;
  isAnalyzingScreenshot: boolean;
  onScreenshot: () => void;
  onOpenProfile: () => void;
  onOpenSound: () => void;
  onOpenHistory: () => void;
  onOpenCompanion: () => void;
  onPanic: () => void;
}

export interface HudTopBarProps {
  isCapturing: boolean;
  isFrozen: boolean;
  pendingNewCount: number;
  sessionDuration: number;
  subscribeSessionDuration?: (listener: () => void) => () => void;
  getSessionDuration?: () => number;
  audioSource: 'tab' | 'mic';
  onChangeSource: (s: 'tab' | 'mic') => void;
  audioMode: 'interviewer_only' | 'both_split' | 'mic_only';
  onToggleCandidateMic: () => void;
  triggerMode: 'auto' | 'enter';
  onToggleTrigger: () => void;
  isFocus: boolean;
  onToggleFocus: () => void;
  onOpenPalette: () => void;
  role: string;
  onOpenProfile: () => void;
  onExit: () => void;
  vuRef: React.RefObject<HTMLDivElement | null>;
  ttftMs?: number;
  settings: HudSettingsProps;
}

const LANGS = [
  { id: 'auto', label: 'Авто' },
  { id: 'bilingual_uk', label: 'EN + UA' },
  { id: 'uk', label: 'Українська' },
  { id: 'en', label: 'English' },
];

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string; title: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="relative inline-flex items-center rounded-xl border border-white/[0.08] bg-black/40 p-0.5"
    >
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.id)}
            className="relative inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-sky-400/80"
          >
            {active && (
              <motion.span
                layoutId={`seg-${label}`}
                transition={SPRING}
                className="absolute inset-0 rounded-[10px] bg-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
              />
            )}
            <span className={`relative flex items-center gap-1.5 ${active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'}`}>
              {o.icon}
              <span className="hidden lg:inline">{o.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SettingsPopover({
  s,
  audioSource,
  onChangeSource,
  onClose,
}: {
  s: HudSettingsProps;
  audioSource: 'tab' | 'mic';
  onChangeSource: (src: 'tab' | 'mic') => void;
  onClose: () => void;
}) {
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const actions = [
    { label: 'Профіль', icon: <User className="h-4 w-4 text-sky-300" />, fn: s.onOpenProfile },
    { label: 'Перевірка звуку', icon: <Headphones className="h-4 w-4 text-emerald-300" />, fn: s.onOpenSound },
    { label: 'Історія', icon: <History className="h-4 w-4 text-violet-300" />, fn: s.onOpenHistory },
    { label: 'Companion', icon: <QrCode className="h-4 w-4 text-amber-300" />, fn: s.onOpenCompanion },
  ];
  return (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.98 }}
      transition={SPRING}
      className="absolute right-0 top-[calc(100%+10px)] z-50 w-[min(calc(100vw-1.5rem),360px)] origin-top-right space-y-4 rounded-2xl border border-white/[0.1] bg-[#0b0c10]/95 p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
    >
      <div className="flex items-center justify-between">
        <span className="font-display text-sm font-semibold text-white">Налаштування HUD</span>
        <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
          {s.level.toUpperCase()}
        </span>
      </div>

      <div className="space-y-2">
        <span className="text-xs text-zinc-400">Аудіо джерело співрозмовника</span>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-black/40 p-0.5">
          <button
            type="button"
            onClick={() => onChangeSource('tab')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              audioSource === 'tab' ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            Вкладка (Meet/Zoom)
          </button>
          <button
            type="button"
            onClick={() => onChangeSource('mic')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              audioSource === 'mic' ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            Кімната (Динаміки)
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-xs text-zinc-400">Мова відповідей</span>
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/[0.08] bg-black/40 p-0.5">
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => s.onChangeLanguage(l.id)}
              className={`rounded-[10px] px-1 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                s.aiLanguageMode === l.id ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-zinc-400">Розмір тексту суфлера</span>
          <span className="font-mono tabular-nums text-zinc-200">{s.fontSize}px</span>
        </div>
        <input
          type="range"
          min={14}
          max={32}
          step={2}
          value={s.fontSize}
          aria-label="Розмір тексту"
          onChange={(e) => s.onChangeFontSize(Number(e.target.value))}
          className="w-full cursor-pointer accent-sky-400"
        />
        <p
          className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 font-medium leading-snug text-white"
          style={{ fontSize: `${Math.min(s.fontSize, 22)}px` }}
        >
          Так виглядатиме ваша відповідь
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-zinc-400">Прозорість HUD</span>
          <span className="font-mono tabular-nums text-zinc-200">{s.hudOpacity}%</span>
        </div>
        <input
          type="range"
          min={50}
          max={100}
          step={5}
          value={s.hudOpacity}
          aria-label="Прозорість HUD"
          onChange={(e) => s.onChangeOpacity(Number(e.target.value))}
          className="w-full cursor-pointer accent-sky-400"
        />
      </div>

      <div className="grid grid-cols-2 gap-1.5 border-t border-white/[0.08] pt-3">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={run(a.fn)}
            className="gb-apple-pill gap-2 rounded-xl px-2.5 py-2 text-xs"
          >
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={run(s.onScreenshot)}
          disabled={s.isAnalyzingScreenshot}
          className="gb-apple-pill gap-2 rounded-xl px-2.5 py-2 text-xs"
        >
          <Camera className="h-4 w-4 text-zinc-200" />
          <span>{s.isAnalyzingScreenshot ? 'Аналізую…' : 'Скріншот'}</span>
          <Kbd className="ml-auto">F9</Kbd>
        </button>
        <button
          type="button"
          onClick={run(s.onPanic)}
          title="Миттєвий Standby-екран"
          className="gb-apple-pill gap-2 rounded-xl border-red-500/30 px-2.5 py-2 text-xs text-rose-200"
        >
          <EyeOff className="h-4 w-4 text-red-400" />
          <span>Panic</span>
          <Kbd className="ml-auto">Alt+H</Kbd>
        </button>
      </div>
    </motion.div>
  );
}

const NOOP_SUBSCRIBE = () => () => {};

const HudSessionTimer = React.memo(function HudSessionTimer({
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
  return <span className="font-mono text-xs tabular-nums text-zinc-200">{fmtTime(duration)}</span>;
});

export const HudTopBar: React.FC<HudTopBarProps> = React.memo(({
  isCapturing,
  isFrozen,
  pendingNewCount,
  sessionDuration,
  subscribeSessionDuration,
  getSessionDuration,
  audioSource,
  onChangeSource,
  audioMode,
  onToggleCandidateMic,
  triggerMode,
  onToggleTrigger,
  isFocus,
  onToggleFocus,
  onOpenPalette,
  role,
  onOpenProfile,
  onExit,
  vuRef,
  ttftMs,
  settings,
}) => {
  const isCandidateVoiceOn = audioMode === 'both_split';
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const status = isFrozen
    ? { text: 'Заморожено', tone: 'text-sky-200', dot: 'bg-sky-400', ping: false }
    : isCapturing
    ? { text: 'Слухаю', tone: 'text-rose-100', dot: 'bg-red-500', ping: true }
    : { text: 'Готовий', tone: 'text-emerald-100', dot: 'bg-emerald-400', ping: false };

  return (
    <header className="relative z-40 flex h-14 shrink-0 items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#0a0b0e]/80 px-2 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] sm:px-3">
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
        <Link
          href="/"
          onClick={onExit}
          title="На головну Ghostboard"
          className="flex shrink-0 items-center gap-2 rounded-xl px-1.5 py-1 transition-colors hover:bg-white/[0.07]"
        >
          <GhostDetectiveLogo size="mini" />
          <span className="hidden font-display text-sm font-bold tracking-tight text-white md:inline">Ghostboard</span>
        </Link>

        <span className="hidden h-5 w-px bg-white/10 sm:block" />

        {/* Live session capsule */}
        <div
          className={`flex items-center gap-2.5 rounded-full border px-3 py-1.5 transition-colors ${
            isCapturing && !isFrozen
              ? 'border-red-500/30 bg-red-500/[0.08]'
              : isFrozen
              ? 'border-sky-400/30 bg-sky-400/[0.08]'
              : 'border-white/[0.08] bg-white/[0.03]'
          }`}
          aria-live="polite"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {status.ping && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-70 ${status.dot}`} />}
            <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${status.dot}`} />
          </span>
          <span className={`text-xs font-semibold ${status.tone}`}>
            {isFrozen && <Snowflake className="mr-1 inline h-3 w-3 -translate-y-px" />}
            {status.text}
          </span>
          {isFrozen && pendingNewCount > 0 && (
            <span className="rounded-full bg-sky-400 px-1.5 text-[11px] font-bold tabular-nums text-zinc-950">+{pendingNewCount}</span>
          )}
          {isCapturing && (
            <HudSessionTimer
              fallbackDuration={sessionDuration}
              subscribeSessionDuration={subscribeSessionDuration}
              getSessionDuration={getSessionDuration}
            />
          )}
          <div ref={vuRef} className="hidden h-4 items-end gap-0.5 sm:flex" title="Рівень аудіо" aria-hidden>
            <span className="h-full w-[3px] origin-bottom rounded-full bg-sky-400 transition-transform duration-75" style={{ transform: 'scaleY(var(--vu-1, 0.2))' }} />
            <span className="h-full w-[3px] origin-bottom rounded-full bg-violet-400 transition-transform duration-75" style={{ transform: 'scaleY(var(--vu-2, 0.35))' }} />
            <span className="h-full w-[3px] origin-bottom rounded-full bg-emerald-400 transition-transform duration-75" style={{ transform: 'scaleY(var(--vu-3, 0.25))' }} />
            <span className="h-full w-[3px] origin-bottom rounded-full bg-white transition-transform duration-75" style={{ transform: 'scaleY(var(--vu-4, 0.15))' }} />
          </div>
          {typeof ttftMs === 'number' && ttftMs > 0 && (
            <span className="hidden items-center gap-1 border-l border-white/10 pl-2.5 font-mono text-xs font-semibold text-sky-300 xl:inline-flex" title="Час до першого токена">
              <Zap className="h-3 w-3" />
              {ttftMs}ms
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <div
          className="hidden items-center gap-1.5 rounded-xl border border-white/[0.08] bg-black/40 px-2.5 py-1.5 text-xs text-zinc-200 xl:inline-flex"
          title={audioSource === 'tab' ? "AI чує лише співрозмовника із вкладки" : "Акустичний мікрофон (динаміки)"}
        >
          {audioSource === 'tab' ? (
            <Headphones className="h-3.5 w-3.5 text-sky-400" />
          ) : (
            <Mic className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span className="font-medium">
            {audioSource === 'tab' ? "Тільки інтерв'юер" : 'Кімната (Mic)'}
          </span>
        </div>

        {audioSource === 'tab' && (
          <button
            type="button"
            role="switch"
            aria-checked={isCandidateVoiceOn}
            onClick={onToggleCandidateMic}
            title={
              isCandidateVoiceOn
                ? 'Ваш мікрофон увімкнено: показує ваш текст «Ви» у діалозі, НІКОЛИ не надсилає в ШІ'
                : 'Увімкнути ваш голос у чаті («Ви») — лише для показу, не надсилається в ШІ'
            }
            className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400/80 ${
              isCandidateVoiceOn
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100 shadow-[inset_0_1px_0_rgba(167,243,208,0.18)]'
                : 'border-white/[0.08] bg-black/40 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
            }`}
          >
            <GitMerge className={`h-3.5 w-3.5 ${isCandidateVoiceOn ? 'text-emerald-300' : 'text-zinc-500'}`} />
            <span className="hidden md:inline">+ Мій голос</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                isCandidateVoiceOn ? 'bg-emerald-400' : 'bg-white/15'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full bg-zinc-950 shadow-sm transition-transform duration-150 ${
                  isCandidateVoiceOn ? 'translate-x-2.5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        )}
        <div className="hidden md:block">
          <Segmented
            label="trigger"
            value={triggerMode}
            onChange={(v) => {
              if (v !== triggerMode) onToggleTrigger();
            }}
            options={[
              { id: 'auto', label: 'Авто', title: 'ШІ відповідає сам, щойно чує питання [M]', icon: <Zap className="h-3.5 w-3.5" /> },
              { id: 'enter', label: 'Enter', title: 'Відповідь за натисканням Enter [M]' },
            ]}
          />
        </div>

        <button
          type="button"
          onClick={onOpenProfile}
          title="Змінити профіль кандидата"
          className="gb-apple-pill hidden max-w-[170px] gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium xl:inline-flex"
        >
          <User className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span className="truncate">{role || 'Full-Stack'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPalette}
          title="Палітра команд"
          className="gb-apple-pill gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium"
        >
          <Command className="h-3.5 w-3.5 text-zinc-300" />
          <span className="hidden lg:inline text-zinc-200">Команди</span>
          <Kbd className="hidden lg:inline-block">Ctrl K</Kbd>
        </button>

        <button
          type="button"
          onClick={onToggleFocus}
          title="Режим фокусу: сховати діалог (Tab)"
          aria-pressed={isFocus}
          className={`hidden gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium sm:inline-flex ${isFocus ? 'gb-apple-primary' : 'gb-apple-pill'}`}
        >
          {isFocus ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5 text-zinc-300" />}
          <span className="hidden lg:inline">Фокус</span>
          <Kbd className={`hidden lg:inline-block ${isFocus ? '!border-black/20 !bg-black/10 !text-black' : ''}`}>Tab</Kbd>
        </button>

        <div className="relative" ref={wrapRef}>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label="Налаштування"
            title="Налаштування"
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium ${open ? 'gb-apple-primary' : 'gb-apple-pill'}`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
          <AnimatePresence>
            {open && (
              <SettingsPopover
                s={settings}
                audioSource={audioSource}
                onChangeSource={onChangeSource}
                onClose={() => setOpen(false)}
              />
            )}
          </AnimatePresence>
        </div>

        <Link
          href="/"
          onClick={onExit}
          title="Вийти на головну"
          aria-label="Вийти на головну"
          className="gb-apple-pill hidden rounded-xl p-2 sm:inline-flex"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-zinc-300" />
        </Link>
      </div>
    </header>
  );
});

HudTopBar.displayName = 'HudTopBar';
