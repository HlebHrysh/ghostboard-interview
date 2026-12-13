'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Check, ChevronRight, FileText, Headphones, Play, Sparkles, Waves } from 'lucide-react';
import { EYEBROW, Kbd, SPRING } from './primitives';

interface LaunchpadProps {
  hasResume: boolean;
  role: string;
  audioSource: 'tab' | 'mic';
  onProfile: () => void;
  onSound: () => void;
  onStart: () => void;
  onDemoQuestion: () => void;
  onDemoMonologue: () => void;
}

const HOTKEYS: [string, string][] = [
  ['Ctrl M', 'Старт / Стоп'],
  ['Space', 'Заморозити'],
  ['1 – 4', 'Уточнити відповідь'],
  ['5', 'Виграти час'],
  ['/', 'Запитати вручну'],
  ['Tab', 'Режим фокусу'],
  ['Ctrl K', 'Всі команди'],
  ['Alt H', 'Panic Shield'],
];

export const Launchpad: React.FC<LaunchpadProps> = React.memo(({
  hasResume,
  role,
  audioSource,
  onProfile,
  onSound,
  onStart,
  onDemoQuestion,
  onDemoMonologue,
}) => {
  const steps = [
    {
      title: 'Резюме',
      desc: hasResume ? `${role || 'Профіль'} · підключено` : 'ШІ говоритиме від вашого імені',
      done: hasResume,
      icon: <FileText className="h-4 w-4" />,
      action: onProfile,
      cta: hasResume ? 'Змінити' : 'Додати',
    },
    {
      title: 'Звук',
      desc: audioSource === 'tab' ? "Лише вкладка інтерв'юера (мікрофон можна увімкнути)" : 'Мікрофон кімнати (динаміки)',
      done: false,
      icon: <Headphones className="h-4 w-4" />,
      action: onSound,
      cta: 'Перевірити',
    },
  ];

  return (
    <div className="relative mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center gap-8 px-2 py-10 text-center">
      {/* ambient orb */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[14%] -z-0 h-72 w-72 -translate-x-1/2">
        <motion.div
          className="h-full w-full rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.22),rgba(141,84,255,0.12)_45%,transparent_70%)] blur-2xl"
          animate={{ scale: [1, 1.12, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>

      <div className="relative z-10 space-y-3">
        <span className="gb-apple-pill gap-1.5 rounded-full px-3 py-1 text-[11px] font-mono font-semibold text-emerald-200">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(0,210,148,0.9)]" />
          ГОТОВО ДО СТАРТУ
        </span>
        <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Натисніть Старт —<br className="hidden sm:block" />
          <span className="gb-display-heading"> відповіді з’являться самі</span>
        </h1>
        <p className="mx-auto max-w-md text-sm leading-relaxed text-zinc-400">
          Ghostboard слухає інтерв’ю, розпізнає питання і за ~1 секунду показує, що казати: фразу, тези і код.
        </p>
      </div>

      <motion.button
        type="button"
        onClick={onStart}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        transition={SPRING}
        className="gb-apple-primary gb-iridescent-beam relative z-10 gap-3 rounded-2xl px-8 py-4 text-base"
      >
        <Play className="h-5 w-5 fill-current" />
        Почати сесію
        <Kbd className="!border-black/20 !bg-black/10 !text-black">Ctrl M</Kbd>
      </motion.button>

      <div className="relative z-10 grid w-full gap-2.5 sm:grid-cols-2">
        {steps.map((s) => (
          <button
            key={s.title}
            type="button"
            onClick={s.action}
            className="gb-apple-pill !justify-start gap-3 rounded-2xl px-4 py-3 text-left"
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                s.done ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300' : 'border-white/10 bg-white/[0.06] text-zinc-200'
              }`}
            >
              {s.done ? <Check className="h-4 w-4 stroke-[2.5]" /> : s.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-white">{s.title}</span>
              <span className="block truncate text-xs text-zinc-400">{s.desc}</span>
            </span>
            <span className="inline-flex items-center gap-0.5 text-xs font-medium text-sky-300">
              {s.cta}
              <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </button>
        ))}
      </div>

      <div className="relative z-10 flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={onDemoQuestion} className="gb-apple-pill gap-1.5 rounded-full px-3.5 py-1.5 text-xs">
          <Sparkles className="h-3.5 w-3.5 text-sky-300" /> Спробувати на прикладі
        </button>
        <button
          type="button"
          onClick={onDemoMonologue}
          title="Перевірити, як класифікатор буферизує довгу розповідь співрозмовника"
          className="gb-apple-pill gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
        >
          <Waves className="h-3.5 w-3.5 text-violet-300" /> Тест монологу
        </button>
      </div>

      <div className="relative z-10 w-full border-t border-white/[0.07] pt-5">
        <p className={`${EYEBROW} mb-3 text-zinc-500`}>Гарячі клавіші</p>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs text-zinc-400 sm:grid-cols-4">
          {HOTKEYS.map(([k, label]) => (
            <span key={k} className="flex items-center justify-center gap-2 sm:justify-start">
              <Kbd>{k}</Kbd>
              <span className="truncate">{label}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
});

Launchpad.displayName = 'Launchpad';
