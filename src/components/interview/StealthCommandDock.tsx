'use client';

import React from 'react';
import { motion } from 'framer-motion';
import {
  Play,
  Square,
  Zap,
  Code2,
  Lightbulb,
  Scale,
  MessageCircle,
  Snowflake,
  CornerDownLeft,
} from 'lucide-react';
import { useLocale } from '@/contexts/LocaleContext';
import { getHudTranslations } from '@/lib/hudI18n';

export interface StealthCommandDockProps {
  isCapturing: boolean;
  isFrozen?: boolean;
  pendingNewCount?: number;
  triggerMode?: 'auto' | 'enter';
  audioSource?: 'tab' | 'mic';
  onAnswerNow?: () => void;
  onStartCapture: (source?: 'tab' | 'mic') => void;
  onStopCapture: () => void;
  onToggleFreeze?: () => void;
  onTriggerBridge?: () => void;
  sessionDuration?: number;
  onRefineQA?: (modifier: 'shorter' | 'simpler' | 'code' | 'under_the_hood' | 're_angle') => void;
  isRefining?: boolean;
  hasActiveQA?: boolean;
}

const SPRING = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

export const StealthCommandDock: React.FC<StealthCommandDockProps> = ({
  isCapturing,
  isFrozen = false,
  pendingNewCount = 0,
  triggerMode = 'auto',
  audioSource = 'tab',
  onAnswerNow,
  onStartCapture,
  onStopCapture,
  onToggleFreeze,
  onTriggerBridge,
  sessionDuration = 0,
  onRefineQA,
  isRefining = false,
  hasActiveQA = false,
}) => {
  const { locale } = useLocale();
  const hud = getHudTranslations(locale).dock;
  const isUa = locale === 'ua';

  const fmtTime = (secs: number) =>
    `${Math.floor(secs / 60).toString().padStart(2, '0')}:${(secs % 60).toString().padStart(2, '0')}`;

  const modifierButtons: {
    key: 'shorter' | 'simpler' | 'code' | 're_angle';
    label: string;
    hotkey: string;
    tooltip: string;
    Icon: React.ComponentType<{ className?: string }>;
    tint: string;
  }[] = [
    {
      key: 'shorter',
      label: isUa ? 'Коротше' : 'Shorter',
      hotkey: '1',
      tooltip: isUa
        ? 'Стиснути до 3 тез [1] (активно після першої відповіді)'
        : 'Shorten answer [1] (available once an answer is active)',
      Icon: Zap,
      tint: 'text-amber-300',
    },
    {
      key: 'simpler',
      label: isUa ? 'Простіше' : 'Simpler',
      hotkey: '2',
      tooltip: isUa
        ? 'Простішою мовою [2] (активно після першої відповіді)'
        : 'Simpler phrasing [2] (available once an answer is active)',
      Icon: Lightbulb,
      tint: 'text-sky-300',
    },
    {
      key: 'code',
      label: isUa ? 'Код' : 'Code',
      hotkey: '3',
      tooltip: isUa
        ? 'Додати чистий код + O(n) [3] (активно після першої відповіді)'
        : 'Code example [3] (available once an answer is active)',
      Icon: Code2,
      tint: 'text-violet-300',
    },
    {
      key: 're_angle',
      label: isUa ? 'Інший підхід' : 'Re-angle',
      hotkey: '4',
      tooltip: isUa
        ? 'Альтернативний підхід та компроміси [4] (активно після першої відповіді)'
        : 'Trade-offs / alternative [4] (available once an answer is active)',
      Icon: Scale,
      tint: 'text-emerald-300',
    },
  ];

  const modifiersDisabled = !hasActiveQA || isRefining;

  return (
    <div className="fixed bottom-[calc(0.65rem+env(safe-area-inset-bottom,0px))] inset-x-0 z-40 flex justify-center px-2 sm:px-4 pointer-events-none pb-safe select-none">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className={`pointer-events-auto gb-apple-dock ${
          isCapturing ? 'gb-iridescent-beam' : ''
        } px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-2xl flex flex-nowrap sm:flex-wrap items-center justify-start sm:justify-center gap-1 sm:gap-2 w-fit max-w-[calc(100vw-16px)] overflow-x-auto scrollbar-none`}
      >
        {/* 1. Primary Capture Control: Apple Tactile Start / Recording Stop */}
        {!isCapturing ? (
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING}
            type="button"
            onClick={() => onStartCapture(audioSource)}
            className="gb-apple-primary gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-sans font-semibold shrink-0 whitespace-nowrap"
            title={hud.startSession}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="sm:hidden">{isUa ? 'Старт' : 'Start'}</span>
            <span className="hidden sm:inline">{hud.startSession}</span>
          </motion.button>
        ) : (
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING}
            type="button"
            onClick={onStopCapture}
            className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-red-600/90 hover:bg-red-500 border border-red-400/50 text-white font-sans text-xs font-semibold shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.28),0_0_24px_rgba(239,68,68,0.38)] cursor-pointer shrink-0 transition-colors"
            title={hud.stopSession}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
            <Square className="w-3 h-3 fill-white" />
            <span>Stop</span>
            {sessionDuration > 0 && (
              <span className="text-xs font-mono text-rose-100 tabular-nums border-l border-white/25 pl-2">
                {fmtTime(sessionDuration)}
              </span>
            )}
          </motion.button>
        )}

        {/* Manual Answer Trigger in Enter mode */}
        {isCapturing && triggerMode === 'enter' && onAnswerNow && (
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING}
            type="button"
            onClick={onAnswerNow}
            className="gb-apple-pill px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border-sky-400/40 bg-sky-500/15 text-sky-100 text-xs font-sans font-semibold gap-1.5 shrink-0"
            title={hud.answerNow}
          >
            <span>{isUa ? 'Відповісти' : 'Answer'}</span>
            <CornerDownLeft className="w-3.5 h-3.5 text-sky-300" />
          </motion.button>
        )}

        {/* 2. Freeze Teleprompter (Space) */}
        {onToggleFreeze && (
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING}
            type="button"
            onClick={onToggleFreeze}
            className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-sans font-medium flex items-center gap-1.5 shrink-0 ${
              isFrozen
                ? 'gb-apple-primary shadow-[0_0_22px_rgba(56,189,248,0.32)]'
                : 'gb-apple-pill text-zinc-100'
            }`}
            title={isUa ? 'Заморозити / розморозити суфлер [Space]' : 'Freeze / Unfreeze prompter [Space]'}
          >
            <Snowflake className={`w-3.5 h-3.5 ${isFrozen ? 'text-sky-600' : 'text-sky-300'}`} />
            <span className="hidden sm:inline">{isFrozen ? 'Frozen' : 'Freeze'}</span>
            <kbd className={`gb-kbd hidden sm:inline-block ${isFrozen ? '!bg-black/10 !text-black !border-black/20' : ''}`}>
              Space
            </kbd>
            {pendingNewCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-sky-400 text-zinc-950 font-bold text-[11px] tabular-nums leading-none">
                +{pendingNewCount}
              </span>
            )}
          </motion.button>
        )}

        {/* 3. Unified 1-5 Modifiers (High-Contrast Disabled State + Tactile Spring) */}
        <div className="flex items-center gap-1 sm:gap-1.5 pl-1 sm:pl-2 border-l border-white/[0.12] flex-nowrap sm:flex-wrap justify-center shrink-0">
          {modifierButtons.map((mod) => {
            const Icon = mod.Icon;
            return (
              <motion.button
                key={mod.key}
                whileHover={modifiersDisabled ? undefined : { scale: 1.02 }}
                whileTap={modifiersDisabled ? undefined : { scale: 0.96 }}
                transition={SPRING}
                type="button"
                disabled={modifiersDisabled}
                onClick={() => onRefineQA?.(mod.key)}
                title={mod.tooltip}
                className="gb-apple-pill px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-sans font-medium gap-1.5 shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Icon className={`w-3.5 h-3.5 ${mod.tint}`} />
                <span className="hidden md:inline text-zinc-100">{mod.label}</span>
                <kbd className="gb-kbd hidden sm:inline-block">{mod.hotkey}</kbd>
              </motion.button>
            );
          })}

          {onTriggerBridge && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING}
              type="button"
              onClick={onTriggerBridge}
              title={isUa ? 'Миттєва фраза для виграшу часу [5]' : 'Bridge phrase to stall smoothly [5]'}
              className="gb-apple-pill px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-sans font-medium gap-1.5 shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden md:inline text-zinc-100">{isUa ? 'Тягнути час' : 'Bridge'}</span>
              <kbd className="gb-kbd hidden sm:inline-block">5</kbd>
            </motion.button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
