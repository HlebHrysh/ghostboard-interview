'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Zap,
  Code2,
  Copy,
  Check,
  Pause,
  Play,
  Send,
  Mic,
  MicOff,
  AlertTriangle,
  Layers,
  Eye,
  Monitor,
  ShieldCheck,
  RefreshCw,
  Settings2,
  Camera,
  Scale,
  Lightbulb,
  MessageCircle,
  Webcam,
  SlidersHorizontal,
  GripVertical,
  ChevronDown,
} from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import { useLocale } from '@/contexts/LocaleContext';
import {
  parseStructuredGhostboardOutput,
  extractFencedCodeBlocks,
  MetaTagInfo,
} from '@/lib/aiPromptCore';
import {
  cleanStreamText,
  holdUnclosedTagBuffer,
  stripRawMarkdownAsterisks,
  splitBilingualSegments,
  extractCode,
  parseBlocks,
  highlightCode,
  TOKEN_CLASS,
} from '@shared/answerParser';

interface Props {
  t: HomeTranslations;
}

type DirectorModifier = 'normal' | 'shorter' | 'simpler' | 'code' | 're_angle';
type ViewMode = 'candidate' | 'split' | 'recruiter';
type LanguageOption = 'auto' | 'bilingual' | 'uk' | 'en';
type FontScale = 'sm' | 'md' | 'lg';

const SPRING_PHYSICS = {
  type: 'spring' as const,
  stiffness: 350,
  damping: 28,
  mass: 0.6,
};

class StreamPayloadError extends Error {}

interface SimUiCopy {
  quickChips: ReadonlyArray<{ label: string; query: string }>;
  modifiers: Array<{
    id: DirectorModifier;
    keyHint: string;
    label: string;
    title: string;
    Icon: React.ComponentType<{ className?: string }>;
  }>;
  bridgePhrases: Record<LanguageOption, string>;
  seed: {
    question: string;
    activeQuestionShort: string;
    hook: string;
    pillars: string[];
    deepDive: string;
    metaRaw: string;
    metaLang: string;
  };
  phase1Label: string;
  phase2Label: string;
  phase3Label: string;
  copiedCheck: string;
  copyLabel: string;
  candidateToggleLabel: string;
  splitToggleLabel: string;
  recruiterToggleLabel: string;
  statusListening: string;
  statusStreaming: string;
  statusPaused: string;
  statusReady: string;
  queueTitle: string;
  queueSuffix: string;
  optionsLabel: string;
  responseLangLabel: string;
  bilingualBtn: string;
  fontSizeLabel: string;
  opacityLabel: string;
  screenshotDoneMsg: string;
  screenshotBtn: string;
  resumeBtn: string;
  pauseBtn: string;
  closeLabel: string;
  quickTestLabel: string;
  copiedHook: string;
  copyHook: string;
  bridgeBannerTitle: string;
  dismissLabel: string;
  errorTitlePrefix: string;
  retryBtn: string;
  emptyTitle: string;
  emptySub: string;
  buyTimeLabel: string;
  buyTimeTitle: string;
  toolsToggleLabel: string;
  hotkeySpace: string;
  hotkeyMic: string;
  hotkeyFocus: string;
  inputPlaceholder: string;
  micStopTitle: string;
  micStartTitle: string;
  askBtn: string;
  firstTokenPrefix: string;
  firstTokenSuffix: string;
  desktopAutoSub: string;
  downloadDesktopBtn: string;
  xrayScrubberLabel: string;
  xrayCandidateSide: string;
  xrayRecruiterSide: string;
  errConnect: string;
  errEmptyBody: string;
  errAiGen: string;
  errGeneric: string;
  errSpeechUnsupported: string;
  errMicDenied: string;
}

const SIM_UI: Record<'ua' | 'en', SimUiCopy> = {
  ua: {
    quickChips: [
      { label: 'Postgres B-Tree', query: 'Як влаштовані B-Tree індекси в PostgreSQL?' },
      { label: 'Rate Limiter', query: 'Проектування розподіленого Rate Limiter' },
      { label: 'Docker vs VM', query: 'Docker vs VM: ключові відмінності' },
      { label: 'JS Event Loop', query: 'Event Loop у JS та черга мікротасків' },
    ],
    modifiers: [
      { id: 'shorter', keyHint: '1', label: 'Коротше', title: 'Клавіша 1 — Стиснути до 3 коротких тез', Icon: Zap },
      { id: 'simpler', keyHint: '2', label: 'Простіше', title: 'Клавіша 2 — Пояснити без складного жаргону', Icon: Lightbulb },
      { id: 'code', keyHint: '3', label: 'Код', title: 'Клавіша 3 — Чистий робочий код + складність', Icon: Code2 },
      { id: 're_angle', keyHint: '4', label: 'Інший підхід', title: 'Клавіша 4 — Альтернативна архітектура', Icon: Scale },
    ],
    bridgePhrases: {
      uk: '«Гарне питання — якщо подивитися на це з погляду продакшн-навантаження та компромісів, ключова механіка тут така…»',
      en: '"Great question — from a production architecture and trade-offs perspective, let me break this down into two layers…"',
      bilingual: '"Great question — looking at production trade-offs (з погляду продакшн-компромісів), I would break this into two layers…"',
      auto: '«Гарне питання — якщо розкласти це на архітектурні рівні та компроміси в продакшені, суть така…»',
    },
    seed: {
      question: 'Як влаштовані B-Tree індекси в PostgreSQL і коли вони стають неефективними?',
      activeQuestionShort: 'Як влаштовані B-Tree індекси в PostgreSQL?',
      hook: 'Індекси в Postgres — це окремі збалансовані B-Tree структури, що вказують на TID сторінок Heap за O(log N).',
      pillars: [
        '**B-Tree Механіка**: Швидкий бінарний пошук діапазонів значень без повного сканування таблиці.',
        '**HOT Updates**: Heap-Only Tuples дозволяють уникнути оновлення індексу при зміні неіндексованих полів.',
        '**Write Overhead**: Кожен INSERT/UPDATE оновлює сторінки індексу та створює Table Bloat.',
      ],
      deepDive: '```sql\nCREATE INDEX CONCURRENTLY idx_users_org ON users (org_id)\nWHERE deleted_at IS NULL;\n```',
      metaRaw: 'Databases • PostgreSQL • Senior',
      metaLang: 'UK',
    },
    phase1Label: 'Фаза 1 · Hook (Кажи одразу)',
    phase2Label: 'Фаза 2 · Ключові тези (Pillars)',
    phase3Label: 'Фаза 3 · Код / Deep Dive',
    copiedCheck: 'Скопійовано ✓',
    copyLabel: 'Копіювати',
    candidateToggleLabel: 'Кандидат (HUD)',
    splitToggleLabel: 'X-Ray Розріз',
    recruiterToggleLabel: 'Рекрутер (Zoom)',
    statusListening: 'Слухаю',
    statusStreaming: 'Стрімінг',
    statusPaused: 'Пауза',
    statusReady: 'Готово',
    queueTitle: 'Натисніть або Space щоб розморозити та обробити чергу',
    queueSuffix: 'в черзі',
    optionsLabel: 'Опції',
    responseLangLabel: 'Мова відповіді',
    bilingualBtn: 'Білінгв',
    fontSizeLabel: 'Розмір шрифту',
    opacityLabel: 'Прозорість HUD',
    screenshotDoneMsg: 'Екран проаналізовано • контекст оновлено',
    screenshotBtn: 'Скріншот',
    resumeBtn: 'Далі',
    pauseBtn: 'Пауза',
    closeLabel: 'Закрити',
    quickTestLabel: 'Тест в 1 клік:',
    copiedHook: 'Скопійовано',
    copyHook: 'Копіювати хук',
    bridgeBannerTitle: 'Пауза-місток (читайте одразу, поки формулюєте думку)',
    dismissLabel: 'Прибрати',
    errorTitlePrefix: 'Помилка генерації',
    retryBtn: 'Спробувати знову',
    emptyTitle: 'Готовий генерувати відповіді',
    emptySub: 'Задайте запитання нижче або оберіть чип зверху.',
    buyTimeLabel: 'Тягнути час',
    buyTimeTitle: 'Клавіша 5 — Миттєва пауза-місток',
    toolsToggleLabel: 'Модифікатори та хоткеї',
    hotkeySpace: 'Space Пауза',
    hotkeyMic: 'Ctrl+M Мікрофон',
    hotkeyFocus: 'Ctrl+K Ввід',
    inputPlaceholder: 'Запитати ШІ або перевірити своє питання... (Ctrl+K або /)',
    micStopTitle: 'Зупинити запис (Ctrl+M)',
    micStartTitle: 'Запитати голосом (Ctrl+M)',
    askBtn: 'Запитати',
    firstTokenPrefix: 'Перший токен за',
    firstTokenSuffix: '• Відповідь надруковано наживо.',
    desktopAutoSub: 'У десктопній версії Ghostboard це працює автоматично поверх Zoom/Meet.',
    downloadDesktopBtn: 'Завантажити Desktop',
    xrayScrubberLabel: 'Розділювач X-Ray: монітор кандидата проти трансляції рекрутера',
    xrayCandidateSide: 'Монітор кандидата · HUD активний',
    xrayRecruiterSide: 'Трансляція Zoom · Чистий IDE',
    errConnect: "Помилка з'єднання з ШІ-сервісом",
    errEmptyBody: 'Отримано порожнє тіло відповіді від сервера.',
    errAiGen: 'Помилка генерації відповіді ШІ.',
    errGeneric: 'Не вдалося отримати відповідь від ШІ. Спробуйте ще раз.',
    errSpeechUnsupported: 'Розпізнавання голосу не підтримується цим браузером. Використовуйте Chrome, Edge або текстовий ввід.',
    errMicDenied: 'Доступ до мікрофона заблоковано в браузері. Дозвольте доступ для запитань голосом.',
  },
  en: {
    quickChips: [
      { label: 'Postgres B-Tree', query: 'How do PostgreSQL B-Tree indexes work?' },
      { label: 'Rate Limiter', query: 'Design a distributed Rate Limiter' },
      { label: 'Docker vs VM', query: 'Docker vs VM architecture differences' },
      { label: 'JS Event Loop', query: 'JS Event Loop and microtask queue mechanics' },
    ],
    modifiers: [
      { id: 'shorter', keyHint: '1', label: 'Shorter', title: 'Key 1 — Compress to 3 concise bullets', Icon: Zap },
      { id: 'simpler', keyHint: '2', label: 'Simpler', title: 'Key 2 — Explain clearly without jargon', Icon: Lightbulb },
      { id: 'code', keyHint: '3', label: 'Code', title: 'Key 3 — Clean runnable code + complexity', Icon: Code2 },
      { id: 're_angle', keyHint: '4', label: 'Re-angle', title: 'Key 4 — Alternative architecture trade-offs', Icon: Scale },
    ],
    bridgePhrases: {
      uk: '«Гарне питання — якщо подивитися на це з погляду продакшн-навантаження та компромісів, ключова механіка тут така…»',
      en: '"Great question — from a production architecture and trade-offs perspective, let me break this down into two layers…"',
      bilingual: '"Great question — looking at production trade-offs, I would break this into two layers…"',
      auto: '"Great question — looking at production scale and trade-offs, the core mechanic works like this…"',
    },
    seed: {
      question: 'How do PostgreSQL B-Tree indexes work internally and when do they degrade?',
      activeQuestionShort: 'How do PostgreSQL B-Tree indexes work?',
      hook: 'PostgreSQL B-Tree indexes are balanced self-sorting trees pointing directly to heap page TIDs in O(log N) lookups.',
      pillars: [
        '**B-Tree Mechanics**: Fast binary range and equality scans without sequential full-table reads.',
        '**HOT Updates**: Heap-Only Tuples skip index rewrites when updated columns are not indexed.',
        '**Write Overhead**: Every INSERT or non-HOT UPDATE writes index pages and introduces Table Bloat.',
      ],
      deepDive: '```sql\nCREATE INDEX CONCURRENTLY idx_users_org ON users (org_id)\nWHERE deleted_at IS NULL;\n```',
      metaRaw: 'Databases • PostgreSQL • Senior',
      metaLang: 'EN',
    },
    phase1Label: 'Phase 1 · Instant Hook',
    phase2Label: 'Phase 2 · Key Pillars',
    phase3Label: 'Phase 3 · Code / Deep Dive',
    copiedCheck: 'Copied ✓',
    copyLabel: 'Copy',
    candidateToggleLabel: 'Candidate View',
    splitToggleLabel: 'X-Ray Split',
    recruiterToggleLabel: 'Recruiter View',
    statusListening: 'Listening',
    statusStreaming: 'Streaming',
    statusPaused: 'Paused',
    statusReady: 'Ready',
    queueTitle: 'Click or press Space to unfreeze and process queue',
    queueSuffix: 'queued',
    optionsLabel: 'Options',
    responseLangLabel: 'Response Language',
    bilingualBtn: 'Bilingual',
    fontSizeLabel: 'Font Size',
    opacityLabel: 'HUD Opacity',
    screenshotDoneMsg: 'Screen analyzed • context updated',
    screenshotBtn: 'Screenshot',
    resumeBtn: 'Resume',
    pauseBtn: 'Pause',
    closeLabel: 'Close',
    quickTestLabel: '1-Click Interview Prompts:',
    copiedHook: 'Copied',
    copyHook: 'Copy Hook',
    bridgeBannerTitle: 'Bridge Phrase (speak immediately while structuring)',
    dismissLabel: 'Dismiss',
    errorTitlePrefix: 'Generation Error',
    retryBtn: 'Try Again',
    emptyTitle: 'Ready to generate answers',
    emptySub: 'Ask a technical question below or pick a prompt chip above.',
    buyTimeLabel: 'Buy Time',
    buyTimeTitle: 'Key 5 — Instant conversational bridge phrase',
    toolsToggleLabel: 'Modifiers & Shortcuts',
    hotkeySpace: 'Space Freeze',
    hotkeyMic: 'Ctrl+M Mic',
    hotkeyFocus: 'Ctrl+K Input',
    inputPlaceholder: 'Ask any interview question... (Ctrl+K or /)',
    micStopTitle: 'Stop recording (Ctrl+M)',
    micStartTitle: 'Ask by voice (Ctrl+M)',
    askBtn: 'Ask AI',
    firstTokenPrefix: 'First token in',
    firstTokenSuffix: '• Streamed live.',
    desktopAutoSub: 'In Ghostboard Desktop this runs automatically via system loopback over Zoom/Meet.',
    downloadDesktopBtn: 'Download Desktop',
    xrayScrubberLabel: 'X-Ray split curtain: candidate display vs recruiter screen share',
    xrayCandidateSide: 'Candidate Monitor · HUD Active',
    xrayRecruiterSide: 'Zoom Screen Share · Clean IDE',
    errConnect: 'Connection error with AI service',
    errEmptyBody: 'Received an empty response stream from the server.',
    errAiGen: 'AI answer generation failed.',
    errGeneric: 'Unable to fetch AI response. Please try again.',
    errSpeechUnsupported: 'Voice recognition is not supported in this browser. Use Chrome, Edge, or text input.',
    errMicDenied: 'Microphone permission denied in browser. Allow access to ask questions by voice.',
  },
};

const VU_MULTIPLIERS = [0.45, 0.85, 1.0, 0.72, 0.5] as const;

interface ISpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface ISpeechRecognitionErrorEvent {
  error: string;
}

interface ISpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: ISpeechRecognitionEvent) => void) | null;
  onerror: ((event: ISpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => ISpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => ISpeechRecognitionInstance;
  }
}

function sanitizeRenderText(raw: string): string {
  return stripRawMarkdownAsterisks(cleanStreamText(holdUnclosedTagBuffer(raw)));
}

function renderInlineClean(text: string): React.ReactNode {
  const buffered = cleanStreamText(holdUnclosedTagBuffer(text));
  if (!buffered) return null;
  const parts = buffered.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={i} className="text-[#F8FAFC] font-semibold bg-white/[0.08] px-1.5 py-0.5 rounded">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return stripRawMarkdownAsterisks(part);
  });
}

function renderBilingualPhrase(text: string, isBilingual: boolean): React.ReactNode {
  const buffered = cleanStreamText(holdUnclosedTagBuffer(text));
  if (!buffered) return null;
  const segments = splitBilingualSegments(buffered, isBilingual);
  if (segments.length <= 1 && !segments[0]?.isHint) {
    return <span>{renderInlineClean(buffered)}</span>;
  }
  return segments.map((seg, idx) =>
    seg.isHint ? (
      <span key={idx} className="text-zinc-400 text-xs italic font-normal ml-1 inline-block">
        {stripRawMarkdownAsterisks(seg.text)}
      </span>
    ) : (
      <span key={idx} className="text-[#F8FAFC]">
        {renderInlineClean(seg.text)}
      </span>
    )
  );
}

function renderPillarWithAnchor(text: string, isBilingual: boolean): React.ReactNode {
  const buffered = cleanStreamText(holdUnclosedTagBuffer(text));
  const colonIdx = buffered.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 48) {
    const cleanAnchor = stripRawMarkdownAsterisks(buffered.slice(0, colonIdx)).trim();
    const rest = buffered.slice(colonIdx + 1).trimStart();
    return (
      <>
        <span className="text-[#F8FAFC] font-semibold bg-white/[0.08] px-1.5 py-0.5 rounded mr-1.5">
          {cleanAnchor}
        </span>
        {renderBilingualPhrase(rest, isBilingual)}
      </>
    );
  }
  const dashMatch = buffered.match(/^([^-—]{3,38})\s*[-—]\s*(.*)$/);
  if (dashMatch) {
    const cleanAnchor = stripRawMarkdownAsterisks(dashMatch[1]).trim();
    return (
      <>
        <span className="text-[#F8FAFC] font-semibold bg-white/[0.08] px-1.5 py-0.5 rounded mr-1.5">
          {cleanAnchor}
        </span>
        <span className="text-zinc-500 mx-1">—</span>
        {renderBilingualPhrase(dashMatch[2], isBilingual)}
      </>
    );
  }
  return renderBilingualPhrase(buffered, isBilingual);
}

const HighlightedCodeLine = React.memo(function HighlightedCodeLine({
  line,
  lineNumber,
  showCursor,
}: {
  line: string;
  lineNumber: number;
  showCursor: boolean;
}) {
  const tokens = useMemo(() => highlightCode(line), [line]);
  return (
    <div className="flex items-start gap-3">
      <span className="select-none text-zinc-600 w-5 text-right shrink-0 text-xs tabular-nums">
        {lineNumber}
      </span>
      <span className="whitespace-pre flex-1">
        {tokens.length > 0
          ? tokens.map((tok, j) => (
              <span key={j} className={TOKEN_CLASS[tok.kind]}>
                {tok.value}
              </span>
            ))
          : '\u00A0'}
        {showCursor && (
          <span className="inline-block w-1.5 h-4 ml-1 rounded-sm bg-sky-300 animate-pulse align-middle" />
        )}
      </span>
    </div>
  );
});

const SimulatorCodeBlock = React.memo(function SimulatorCodeBlock({
  rawDeepDive,
  isGenerating,
  copiedCode,
  ui,
  onCopy,
}: {
  rawDeepDive: string;
  isGenerating: boolean;
  copiedCode: boolean;
  ui: SimUiCopy;
  onCopy: (code: string) => void;
}) {
  const cleanText = useMemo(() => cleanStreamText(holdUnclosedTagBuffer(rawDeepDive)).trim(), [rawDeepDive]);
  const blocks = useMemo(() => parseBlocks(cleanText), [cleanText]);
  const copyPayload = useMemo(() => extractCode(cleanText) || stripRawMarkdownAsterisks(cleanText), [cleanText]);

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#07090D] p-4 space-y-2.5">
      <div className="flex items-center justify-between border-b border-white/[0.07] pb-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-300 font-semibold flex items-center gap-1.5">
          <Code2 className="w-3.5 h-3.5 text-sky-400" /> {ui.phase3Label}
        </span>
        {copyPayload && (
          <button
            type="button"
            onClick={() => onCopy(copyPayload)}
            className="text-xs font-mono text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCode ? ui.copiedCheck : ui.copyLabel}</span>
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {blocks.map((block, bIdx) => {
          if (block.type === 'code') {
            const lines = block.code.split('\n');
            return (
              <div
                key={bIdx}
                className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#050507]"
              >
                <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/[0.07] bg-white/[0.02]">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    {block.lang || 'code'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(block.code)}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.1] hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCode ? ui.copiedCheck : ui.copyLabel}</span>
                  </button>
                </div>
                <pre className="p-3 font-mono text-[12.5px] leading-relaxed overflow-x-auto text-zinc-100">
                  <code>
                    {lines.map((line, i) => (
                      <HighlightedCodeLine
                        key={i}
                        line={line}
                        lineNumber={i + 1}
                        showCursor={isGenerating && bIdx === blocks.length - 1 && i === lines.length - 1}
                      />
                    ))}
                  </code>
                </pre>
              </div>
            );
          }

          const text = block.tokens.map((tok) => tok.value).join('');
          if (block.type === 'li') {
            return (
              <div key={bIdx} className="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-200 font-sans">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400/90" />
                <p className="min-w-0 flex-1">{renderInlineClean(text)}</p>
              </div>
            );
          }
          if (block.type === 'h') {
            return (
              <h4 key={bIdx} className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-100">
                {renderInlineClean(text)}
              </h4>
            );
          }
          return (
            <p key={bIdx} className="text-sm leading-relaxed text-zinc-200 font-sans">
              {renderInlineClean(text)}
            </p>
          );
        })}
      </div>
    </div>
  );
});

const SimulatorAnswerView = React.memo(function SimulatorAnswerView({
  displayedHook,
  displayedPillars,
  displayedDeepDive,
  isGenerating,
  isBilingual,
  fontScale,
  copiedCode,
  ui,
  onCopyCode,
}: {
  displayedHook: string;
  displayedPillars: string[];
  displayedDeepDive: string;
  isGenerating: boolean;
  isBilingual: boolean;
  fontScale: FontScale;
  copiedCode: boolean;
  ui: SimUiCopy;
  onCopyCode: (code: string) => void;
}) {
  const hookSizeClass =
    fontScale === 'lg'
      ? 'text-[19px] leading-[29px]'
      : fontScale === 'sm'
      ? 'text-[15px] leading-[23px]'
      : 'text-[17px] leading-[26px]';

  const pillarSizeClass =
    fontScale === 'lg'
      ? 'text-[15.5px] leading-[25px]'
      : fontScale === 'sm'
      ? 'text-[13.5px] leading-[21px]'
      : 'text-[14.5px] leading-[23px]';

  const { safeHook, safePillars, safeDeepDive } = useMemo(() => {
    const extraCode: string[] = [];
    const hookRes = extractFencedCodeBlocks(displayedHook);
    if (hookRes.codeBlocks.length > 0) extraCode.push(...hookRes.codeBlocks);

    const cleanedPillars = displayedPillars
      .map((p) => {
        const res = extractFencedCodeBlocks(p);
        if (res.codeBlocks.length > 0) extraCode.push(...res.codeBlocks);
        return res.prose;
      })
      .filter(Boolean);

    const combinedDeepDive = [...extraCode, displayedDeepDive].filter(Boolean).join('\n\n');
    return {
      safeHook: hookRes.prose,
      safePillars: cleanedPillars,
      safeDeepDive: combinedDeepDive,
    };
  }, [displayedHook, displayedPillars, displayedDeepDive]);

  return (
    <div className="space-y-3.5 pb-2">
      {safeHook && (
        <div className="gb-iridescent-card rounded-2xl border-sky-400/25 p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-sky-300 font-semibold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-sky-400" /> {ui.phase1Label}
            </span>
          </div>
          <div className={`border-l-2 border-sky-400 pl-3.5 font-medium text-[#FAFAFA] font-sans ${hookSizeClass}`}>
            {renderBilingualPhrase(safeHook, isBilingual)}
            {isGenerating && safePillars.length === 0 && !safeDeepDive && (
              <span className="inline-block w-1.5 h-4 ml-1 rounded-sm bg-sky-300 animate-pulse align-middle" />
            )}
          </div>
        </div>
      )}

      {safePillars.length > 0 && (
        <div className="gb-iridescent-card rounded-2xl p-4 space-y-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-200 font-semibold flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-violet-400" /> {ui.phase2Label}
          </span>
          <div className="grid grid-cols-1 gap-2">
            {safePillars.map((pillar, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-white/[0.025] border border-white/[0.07] flex items-start gap-2.5"
              >
                <span className="w-5 h-5 rounded-md bg-white/[0.07] text-zinc-200 font-mono text-xs font-semibold flex items-center justify-center shrink-0 border border-white/[0.1] mt-0.5 tabular-nums">
                  {idx + 1}
                </span>
                <div className={`flex-1 text-zinc-200 font-sans ${pillarSizeClass}`}>
                  {renderPillarWithAnchor(pillar, isBilingual)}
                  {isGenerating && idx === safePillars.length - 1 && !safeDeepDive && (
                    <span className="inline-block w-1.5 h-4 ml-1 rounded-sm bg-sky-300 animate-pulse align-middle" />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {safeDeepDive && (
        <SimulatorCodeBlock
          rawDeepDive={safeDeepDive}
          isGenerating={isGenerating}
          copiedCode={copiedCode}
          ui={ui}
          onCopy={onCopyCode}
        />
      )}
    </div>
  );
});

const RecruiterIdeLayer = React.memo(function RecruiterIdeLayer({
  hidden,
}: {
  hidden: boolean;
}) {
  return (
    <div
      aria-hidden={hidden}
      className="col-start-1 row-start-1 p-3 sm:p-6 flex flex-col justify-between min-h-[500px] sm:min-h-[540px] select-none"
    >
      <div className="rounded-2xl border border-white/[0.08] bg-[#08090d] p-4 sm:p-5 flex-1 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-zinc-400 pb-3 mb-3 border-b border-white/[0.07]">
          <span>src/services/payment_service.ts</span>
          <span className="inline-flex items-center gap-1.5 text-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Zoom Screen Share: Clean IDE · 0px HUD Leak</span>
          </span>
        </div>

        <pre className="text-zinc-300 font-mono text-xs sm:text-[13px] leading-6 overflow-x-auto my-auto">
{`export async function processIdempotentPayment(
  orderId: string,
  idempotencyKey: string,
  amountCents: number
): Promise<PaymentReceipt> {
  // 1. Atomic Redis lock to eliminate split-brain race conditions
  const lock = await redis.set(\`lock:pay:\${idempotencyKey}\`, '1', 'NX', 'PX', 15000);
  if (!lock) throw new ConflictError('Duplicate in-flight checkout');

  // 2. Serializable ledger commit inside PostgreSQL transaction
  return await db.transaction(async (tx) => {
    const existing = await tx.payments.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    return await tx.payments.create({
      data: { orderId, idempotencyKey, amountCents, status: 'SETTLED' },
    });
  });
}`}
        </pre>

        <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
          <span>OS Compositor Buffer: Ghostboard HWND blacklisted</span>
          <span className="text-emerald-300">100% Clean Capture</span>
        </div>
      </div>
    </div>
  );
});

const SimulatorPromptBar = React.memo(function SimulatorPromptBar({
  manualInputRef,
  ui,
  isListening,
  isGenerating,
  activeModifier,
  bridgePhrase,
  toolbarOpen,
  onToggleToolbar,
  onSubmitQuery,
  onToggleSpeech,
  onModifierClick,
  onTriggerBridge,
}: {
  manualInputRef: React.RefObject<HTMLInputElement | null>;
  ui: SimUiCopy;
  isListening: boolean;
  isGenerating: boolean;
  activeModifier: DirectorModifier;
  bridgePhrase: string | null;
  toolbarOpen: boolean;
  onToggleToolbar: () => void;
  onSubmitQuery: (query: string) => void;
  onToggleSpeech: () => void;
  onModifierClick: (mod: DirectorModifier) => void;
  onTriggerBridge: () => void;
}) {
  const [manualInput, setManualInput] = useState('');

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const q = manualInput.trim();
      if (!q || isGenerating) return;
      setManualInput('');
      onSubmitQuery(q);
    },
    [isGenerating, manualInput, onSubmitQuery]
  );

  return (
    <div className="p-2.5 sm:p-3.5 border-t border-white/[0.08] bg-[#080A0F] space-y-2.5 select-none">
      <form onSubmit={handleSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] flex items-center">
          <input
            ref={manualInputRef}
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={ui.inputPlaceholder}
            className="w-full bg-[#050507] border border-white/[0.1] rounded-xl pl-3.5 pr-10 py-2 text-xs sm:text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-sky-400/50 transition"
          />
          <button
            type="button"
            onClick={onToggleSpeech}
            title={isListening ? ui.micStopTitle : ui.micStartTitle}
            className={`absolute right-2 p-1.5 rounded-lg transition cursor-pointer ${
              isListening
                ? 'bg-sky-500 text-white animate-pulse'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 ml-auto sm:ml-0 shrink-0">
          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={!manualInput.trim() || isGenerating}
            className="gb-apple-primary px-4 py-2 rounded-xl text-xs gap-1.5 shrink-0"
          >
            <span>{ui.askBtn}</span>
            <Send className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleToolbar}
            aria-expanded={toolbarOpen}
            className="gb-apple-pill gap-1.5 px-3 py-2 rounded-xl text-xs font-mono shrink-0"
            title={ui.toolsToggleLabel}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${toolbarOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </form>

      {/* Collapsible Secondary Modifiers & Shortcuts Toolbar (CSS Grid 0fr -> 1fr) */}
      <div className="gb-accordion-panel" data-open={toolbarOpen ? 'true' : 'false'}>
        <div className="gb-accordion-inner">
          <div className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {ui.modifiers.map((mod) => {
                const Icon = mod.Icon;
                const active = activeModifier === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => onModifierClick(mod.id)}
                    disabled={isGenerating}
                    title={mod.title}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono gap-1.5 ${
                      active ? 'gb-apple-primary' : 'gb-apple-pill'
                    }`}
                  >
                    <Icon className={`w-3 h-3 ${active ? '' : 'text-sky-400'}`} />
                    <span>{mod.label}</span>
                    <span className="opacity-70">[{mod.keyHint}]</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onTriggerBridge}
                title={ui.buyTimeTitle}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono gap-1.5 ${
                  bridgePhrase ? 'gb-apple-primary' : 'gb-apple-pill'
                }`}
              >
                <MessageCircle
                  className={`w-3 h-3 ${bridgePhrase ? '' : 'text-amber-300'}`}
                />
                <span>{ui.buyTimeLabel}</span>
                <span className="opacity-70">[5]</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
              <span>{ui.hotkeySpace}</span>
              <span className="text-zinc-700">·</span>
              <span>{ui.hotkeyMic}</span>
              <span className="text-zinc-700">·</span>
              <span>{ui.hotkeyFocus}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export const InteractiveHudSimulator = React.memo(function InteractiveHudSimulator({ t }: Props) {
  const { locale } = useLocale();
  const ui = locale === 'ua' ? SIM_UI.ua : SIM_UI.en;
  const hasUserInteractedRef = useRef(false);

  // X-Ray Split Curtain state (0 = pure Recruiter View, 54 = X-Ray Split, 100 = pure Candidate View)
  const [splitPercent, setSplitPercent] = useState<number>(100);
  const viewMode: ViewMode = splitPercent >= 92 ? 'candidate' : splitPercent <= 8 ? 'recruiter' : 'split';
  const stageGridRef = useRef<HTMLDivElement>(null);
  const stageRectRef = useRef<DOMRect | null>(null);
  const stageRectDirtyRef = useRef(true);
  const curtainRafRef = useRef<number>(0);
  const pendingCurtainXRef = useRef<number | null>(null);
  const layer2Ref = useRef<HTMLDivElement>(null);
  const dividerTrackRef = useRef<HTMLDivElement>(null);
  const dividerHandleRef = useRef<HTMLDivElement>(null);
  const lastDividerEdgeRef = useRef<'right' | 'left' | 'mid'>('right');
  const candidateBadgeRef = useRef<HTMLDivElement>(null);
  const recruiterBadgeRef = useRef<HTMLDivElement>(null);
  const splitRangeRef = useRef<HTMLInputElement>(null);
  const splitReadoutRef = useRef<HTMLSpanElement>(null);
  const currentSplitRef = useRef<number>(100);
  const commitSplitTimerRef = useRef<number>(0);
  const isDraggingCurtainRef = useRef(false);

  // HUD Controls
  const [isFrozen, setIsFrozen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [isHudFocused, setIsHudFocused] = useState(false);
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [toolbarOpen, setToolbarOpen] = useState(false);

  const [selectedLanguage, setSelectedLanguage] = useState<LanguageOption>(
    locale === 'ua' ? 'uk' : 'en'
  );
  const [activeModifier, setActiveModifier] = useState<DirectorModifier>('normal');
  const [hudOpacity, setHudOpacity] = useState<number>(100);
  const [fontScale, setFontScale] = useState<FontScale>('md');
  const [bridgePhrase, setBridgePhrase] = useState<string | null>(null);
  const [screenshotNotice, setScreenshotNotice] = useState<string | null>(null);

  const [activeQuestion, setActiveQuestion] = useState(ui.seed.activeQuestionShort);

  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<ISpeechRecognitionInstance | null>(null);
  const vuMeterRef = useRef<HTMLDivElement>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const isGeneratingRef = useRef(false);
  const [ttftMs, setTtftMs] = useState<number | null>(420);
  const ttftReadoutRef = useRef<HTMLSpanElement>(null);
  const ttftPostReadoutRef = useRef<HTMLSpanElement>(null);
  const [aiMeta, setAiMeta] = useState<MetaTagInfo | null>({
    domain: 'Backend',
    level: 'Senior',
    language: ui.seed.metaLang,
    raw: ui.seed.metaRaw,
  });
  const [hudError, setHudError] = useState<{ code: string; message: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedHook, setCopiedHook] = useState(false);

  const [queuedQueries, setQueuedQueries] = useState<
    Array<{ query: string; modifier: DirectorModifier; lang: LanguageOption }>
  >([]);

  const [displayedHook, setDisplayedHook] = useState(ui.seed.hook);
  const [displayedPillars, setDisplayedPillars] = useState<string[]>(ui.seed.pillars);
  const [displayedDeepDive, setDisplayedDeepDive] = useState(ui.seed.deepDive);

  const pacerHookLenRef = useRef(ui.seed.hook.length);
  const pacerPillarLensRef = useRef<number[]>(ui.seed.pillars.map((p) => p.length));
  const pacerDeepDiveLenRef = useRef(ui.seed.deepDive.length);

  const targetAnswerRef = useRef<{
    hook: string;
    pillars: string[];
    deepDive: string;
  }>({
    hook: ui.seed.hook,
    pillars: ui.seed.pillars,
    deepDive: ui.seed.deepDive,
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const pacerTimerRef = useRef<number | null>(null);
  const ttftTimerRef = useRef<number | null>(null);
  const chunkParseRafRef = useRef<number>(0);
  const copyCodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyHookTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const screenshotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queuedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frozenRef = useRef(false);
  const answerScrollRef = useRef<HTMLDivElement>(null);
  const manualInputRef = useRef<HTMLInputElement>(null);
  const optionsMenuRef = useRef<HTMLDivElement>(null);

  // Sync seed snapshot cleanly when locale changes before interaction
  useEffect(() => {
    const nextUi = locale === 'ua' ? SIM_UI.ua : SIM_UI.en;
    const id = window.requestAnimationFrame(() => {
      setSelectedLanguage(locale === 'ua' ? 'uk' : 'en');
      if (hasUserInteractedRef.current) return;

      setActiveQuestion(nextUi.seed.activeQuestionShort);
      setAiMeta({
        domain: 'Backend',
        level: 'Senior',
        language: nextUi.seed.metaLang,
        raw: nextUi.seed.metaRaw,
      });
      targetAnswerRef.current = {
        hook: nextUi.seed.hook,
        pillars: nextUi.seed.pillars,
        deepDive: nextUi.seed.deepDive,
      };
      pacerHookLenRef.current = nextUi.seed.hook.length;
      pacerPillarLensRef.current = nextUi.seed.pillars.map((p) => p.length);
      pacerDeepDiveLenRef.current = nextUi.seed.deepDive.length;
      setDisplayedHook(nextUi.seed.hook);
      setDisplayedPillars(nextUi.seed.pillars);
      setDisplayedDeepDive(nextUi.seed.deepDive);
    });
    return () => window.cancelAnimationFrame(id);
  }, [locale]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (pacerTimerRef.current) window.clearInterval(pacerTimerRef.current);
      if (ttftTimerRef.current) window.clearInterval(ttftTimerRef.current);
      if (chunkParseRafRef.current) window.cancelAnimationFrame(chunkParseRafRef.current);
      if (curtainRafRef.current) window.cancelAnimationFrame(curtainRafRef.current);
      if (copyCodeTimerRef.current) clearTimeout(copyCodeTimerRef.current);
      if (copyHookTimerRef.current) clearTimeout(copyHookTimerRef.current);
      if (screenshotTimerRef.current) clearTimeout(screenshotTimerRef.current);
      if (queuedTimerRef.current) clearTimeout(queuedTimerRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors on stopped speech recognizer
      }
    };
  }, []);

  useEffect(() => {
    frozenRef.current = isFrozen;
  }, [isFrozen]);

  useEffect(() => {
    if (!isOptionsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        setIsOptionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [isOptionsOpen]);

  // Direct CSS-variable VU meter updates (zero React re-renders)
  useEffect(() => {
    const el = vuMeterRef.current;
    if (!el) return;
    if (!isListening && !isGenerating) {
      el.style.setProperty('--vu-level', '0');
      return;
    }
    const interval = window.setInterval(() => {
      const level = isListening
        ? Math.floor(Math.random() * 65 + 30)
        : Math.floor(Math.random() * 30 + 15);
      el.style.setProperty('--vu-level', String(level));
    }, 100);
    return () => {
      clearInterval(interval);
      el.style.setProperty('--vu-level', '0');
    };
  }, [isListening, isGenerating]);

  const paintSplitImperative = useCallback((clamped: number, forceReadout = false) => {
    currentSplitRef.current = clamped;
    const hidePct = 100 - clamped;
    const wipeTransform = hidePct === 0 ? 'translate3d(0, 0, 0)' : `translate3d(${-hidePct}%, 0, 0)`;

    if (layer2Ref.current) {
      layer2Ref.current.style.clipPath = hidePct === 0 ? 'none' : `inset(0 ${hidePct}% 0 0)`;
      layer2Ref.current.style.pointerEvents = clamped <= 2 ? 'none' : 'auto';
    }
    if (dividerTrackRef.current) {
      dividerTrackRef.current.style.transform = wipeTransform;
    }
    if (dividerHandleRef.current) {
      const nextEdge: 'right' | 'left' | 'mid' = clamped > 96 ? 'right' : clamped < 4 ? 'left' : 'mid';
      if (nextEdge !== lastDividerEdgeRef.current) {
        lastDividerEdgeRef.current = nextEdge;
        if (nextEdge === 'right') {
          dividerHandleRef.current.style.transform = 'translateX(0)';
          dividerHandleRef.current.style.justifyContent = 'flex-end';
        } else if (nextEdge === 'left') {
          dividerHandleRef.current.style.transform = 'translateX(100%)';
          dividerHandleRef.current.style.justifyContent = 'flex-start';
        } else {
          dividerHandleRef.current.style.transform = 'translateX(50%)';
          dividerHandleRef.current.style.justifyContent = 'center';
        }
      }
    }
    const showBadges = clamped > 12 && clamped < 88;
    if (candidateBadgeRef.current) {
      candidateBadgeRef.current.style.opacity = showBadges ? '1' : '0';
    }
    if (recruiterBadgeRef.current) {
      recruiterBadgeRef.current.style.opacity = showBadges ? '1' : '0';
    }
    if (splitRangeRef.current) {
      if (splitRangeRef.current.value !== String(clamped)) {
        splitRangeRef.current.value = String(clamped);
      }
    }
    if (splitReadoutRef.current && forceReadout) {
      splitReadoutRef.current.textContent = `${clamped}%`;
    }
  }, []);

  // Update X-Ray split curtain imperatively on GPU compositor (zero React re-render during drag)
  const applySplitPercent = useCallback(
    (nextPct: number, commitReact = false) => {
      const clamped = Math.max(0, Math.min(100, Math.round(nextPct)));
      paintSplitImperative(clamped, commitReact);
      if (commitSplitTimerRef.current) {
        window.clearTimeout(commitSplitTimerRef.current);
        commitSplitTimerRef.current = 0;
      }
      if (commitReact) {
        setSplitPercent(clamped);
      } else {
        commitSplitTimerRef.current = window.setTimeout(() => {
          commitSplitTimerRef.current = 0;
          if (splitReadoutRef.current) {
            splitReadoutRef.current.textContent = `${currentSplitRef.current}%`;
          }
          setSplitPercent(currentSplitRef.current);
        }, 140);
      }
    },
    [paintSplitImperative]
  );

  useEffect(() => {
    const markDirty = () => {
      stageRectDirtyRef.current = true;
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(markDirty) : null;
    if (stageGridRef.current) ro?.observe(stageGridRef.current);
    window.addEventListener('scroll', markDirty, { passive: true });
    window.addEventListener('resize', markDirty, { passive: true });
    return () => {
      if (commitSplitTimerRef.current) window.clearTimeout(commitSplitTimerRef.current);
      ro?.disconnect();
      window.removeEventListener('scroll', markDirty);
      window.removeEventListener('resize', markDirty);
    };
  }, []);

  const updateSplitFromClientX = useCallback(
    (clientX: number) => {
      const el = stageGridRef.current;
      if (!el) return;
      if (stageRectDirtyRef.current || !stageRectRef.current) {
        stageRectRef.current = el.getBoundingClientRect();
        stageRectDirtyRef.current = false;
      }
      const rect = stageRectRef.current;
      if (!rect || rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      applySplitPercent(pct, false);
    },
    [applySplitPercent]
  );

  const handleCurtainPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      isDraggingCurtainRef.current = true;
      stageRectDirtyRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      updateSplitFromClientX(e.clientX);
    },
    [updateSplitFromClientX]
  );

  const handleCurtainPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDraggingCurtainRef.current) return;
      pendingCurtainXRef.current = e.clientX;
      if (!curtainRafRef.current) {
        curtainRafRef.current = window.requestAnimationFrame(() => {
          curtainRafRef.current = 0;
          if (pendingCurtainXRef.current != null && isDraggingCurtainRef.current) {
            updateSplitFromClientX(pendingCurtainXRef.current);
          }
        });
      }
    },
    [updateSplitFromClientX]
  );

  const handleCurtainPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCurtainRef.current) return;
    isDraggingCurtainRef.current = false;
    pendingCurtainXRef.current = null;
    if (curtainRafRef.current) {
      window.cancelAnimationFrame(curtainRafRef.current);
      curtainRafRef.current = 0;
    }
    stageRectDirtyRef.current = true;
    setSplitPercent(currentSplitRef.current);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release failures on detached pointers
    }
  }, []);

  const startSmoothPacer = useCallback(() => {
    if (pacerTimerRef.current) {
      window.clearInterval(pacerTimerRef.current);
      pacerTimerRef.current = null;
    }

    pacerTimerRef.current = window.setInterval(() => {
      if (frozenRef.current || document.hidden) return;

      const target = targetAnswerRef.current;
      const targetHook = target.hook;
      const targetPillars = target.pillars;
      const targetDeepDive = target.deepDive;

      if (pacerHookLenRef.current < targetHook.length) {
        pacerHookLenRef.current = Math.min(targetHook.length, pacerHookLenRef.current + 2);
        setDisplayedHook(targetHook.slice(0, pacerHookLenRef.current));
        return;
      }

      const lens = pacerPillarLensRef.current;
      let pillarAdvanced = false;
      for (let i = 0; i < targetPillars.length; i++) {
        const tgt = targetPillars[i] || '';
        const curLen = lens[i] || 0;
        if (curLen < tgt.length) {
          lens[i] = Math.min(tgt.length, curLen + 2);
          pillarAdvanced = true;
          break;
        }
      }
      if (pillarAdvanced) {
        setDisplayedPillars(targetPillars.map((tgt, idx) => tgt.slice(0, lens[idx] || 0)));
        return;
      }

      if (pacerDeepDiveLenRef.current < targetDeepDive.length) {
        pacerDeepDiveLenRef.current = Math.min(
          targetDeepDive.length,
          pacerDeepDiveLenRef.current + 3
        );
        setDisplayedDeepDive(targetDeepDive.slice(0, pacerDeepDiveLenRef.current));
        return;
      }

      // Auto-halt pacer completely when stream is finished and all text is revealed (0% idle CPU)
      if (!isGeneratingRef.current && pacerTimerRef.current) {
        window.clearInterval(pacerTimerRef.current);
        pacerTimerRef.current = null;
      }
    }, 16);
  }, []);

  const triggerAiQuery = useCallback(
    async (
      queryText: string,
      modifier: DirectorModifier = activeModifier,
      lang: LanguageOption = selectedLanguage
    ) => {
      const q = queryText.trim();
      if (!q) return;
      hasUserInteractedRef.current = true;

      // Ensure HUD is visible if user triggers a prompt while in pure Recruiter view
      if (currentSplitRef.current < 20) {
        applySplitPercent(100, true);
      }

      if (frozenRef.current) {
        setQueuedQueries((prev) => [...prev, { query: q, modifier, lang }]);
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      setBridgePhrase(null);
      setActiveQuestion(q);
      isGeneratingRef.current = true;
      setIsGenerating(true);
      setHudError(null);
      setTtftMs(null);

      targetAnswerRef.current = { hook: '', pillars: [], deepDive: '' };
      pacerHookLenRef.current = 0;
      pacerPillarLensRef.current = [];
      pacerDeepDiveLenRef.current = 0;
      setDisplayedHook('');
      setDisplayedPillars([]);
      setDisplayedDeepDive('');

      const requestStartMs = performance.now();
      if (ttftReadoutRef.current) ttftReadoutRef.current.textContent = '20ms';
      if (ttftPostReadoutRef.current) ttftPostReadoutRef.current.textContent = '20ms';
      if (ttftTimerRef.current) clearInterval(ttftTimerRef.current);
      ttftTimerRef.current = window.setInterval(() => {
        if (frozenRef.current || document.hidden) return;
        const text = `${Math.round(performance.now() - requestStartMs)}ms`;
        if (ttftReadoutRef.current) ttftReadoutRef.current.textContent = text;
        if (ttftPostReadoutRef.current) ttftPostReadoutRef.current.textContent = text;
      }, 32);

      startSmoothPacer();

      trackFunnelEvent('simulator_question_triggered', {
        locale,
        questionId: q.slice(0, 32),
        mode: viewMode === 'recruiter' ? 'recruiter' : 'candidate',
        splitView: viewMode,
      });

      try {
        const response = await fetch('/api/ai/dual-stream?demo=1', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-ghostboard-demo': 'true',
          },
          body: JSON.stringify({
            question: q,
            directorModifier: modifier,
            outputLanguage: lang,
            helperLanguage: locale === 'ua' ? 'uk' : 'en',
          }),
          signal: abortController.signal,
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `HTTP ${response.status}: ${ui.errConnect}`);
        }

        if (!response.body) {
          throw new Error(ui.errEmptyBody);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';
        let firstTokenTime: number | null = null;

        const commitParsedStream = () => {
          const safeAccumulated = holdUnclosedTagBuffer(fullText);
          const structured = parseStructuredGhostboardOutput(safeAccumulated);
          const cleanHook = cleanStreamText(structured.hook);
          const cleanPillars = structured.pillars.map((p) => cleanStreamText(p)).filter(Boolean);
          const cleanDeepDive = cleanStreamText(structured.deepDive);

          if (
            !firstTokenTime &&
            (cleanHook.length > 0 || (!fullText.startsWith('<') && fullText.trim().length > 0))
          ) {
            firstTokenTime = performance.now();
            const ms = Math.round(firstTokenTime - requestStartMs);
            setTtftMs(ms);
            if (ttftTimerRef.current) {
              clearInterval(ttftTimerRef.current);
              ttftTimerRef.current = null;
            }
          }
          targetAnswerRef.current = {
            hook: cleanHook,
            pillars: cleanPillars,
            deepDive: cleanDeepDive,
          };
          if (structured.meta) {
            setAiMeta(structured.meta);
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          let currentEvent = 'chunk';
          let receivedChunkText = false;
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            if (trimmed.startsWith('event:')) {
              currentEvent = trimmed.replace(/^event:\s*/, '').trim();
              continue;
            }

            if (trimmed.startsWith('data:')) {
              const jsonStr = trimmed.replace(/^data:\s*/, '').trim();
              if (jsonStr === '[DONE]') continue;

              try {
                const parsed = JSON.parse(jsonStr);

                if (currentEvent === 'telemetry') {
                  const ms = parsed.ttftMs || Math.round(performance.now() - requestStartMs);
                  setTtftMs(ms);
                  if (ttftTimerRef.current) {
                    clearInterval(ttftTimerRef.current);
                    ttftTimerRef.current = null;
                  }
                } else if (currentEvent === 'meta') {
                  setAiMeta({
                    domain: parsed.domain || 'Engineering',
                    level: parsed.level || 'Senior',
                    language: parsed.language || (locale === 'ua' ? 'UA' : 'EN'),
                    raw: parsed.raw || `${parsed.domain} • ${parsed.level}`,
                  });
                } else if (currentEvent === 'chunk' && parsed.text) {
                  fullText += parsed.text;
                  receivedChunkText = true;
                } else if (currentEvent === 'error') {
                  throw new StreamPayloadError(parsed.message || ui.errAiGen);
                }
              } catch (e: unknown) {
                if (e instanceof StreamPayloadError) throw e;
              }
            }
          }

          if (receivedChunkText) {
            if (!firstTokenTime) {
              commitParsedStream();
            } else if (!chunkParseRafRef.current) {
              chunkParseRafRef.current = window.requestAnimationFrame(() => {
                chunkParseRafRef.current = 0;
                commitParsedStream();
              });
            }
          }
        }

        if (chunkParseRafRef.current) {
          window.cancelAnimationFrame(chunkParseRafRef.current);
          chunkParseRafRef.current = 0;
        }

        const finalStructured = parseStructuredGhostboardOutput(holdUnclosedTagBuffer(fullText));
        const finalDeepDive = cleanStreamText(finalStructured.deepDive);
        const finalHook =
          cleanStreamText(finalStructured.hook) ||
          (finalDeepDive ? '' : sanitizeRenderText(fullText.slice(0, 160)));
        const finalPillars =
          finalStructured.pillars.length > 0
            ? finalStructured.pillars.map((p) => cleanStreamText(p)).filter(Boolean)
            : finalDeepDive
            ? []
            : [sanitizeRenderText(fullText.slice(160, 320))].filter(Boolean);

        targetAnswerRef.current = {
          hook: finalHook,
          pillars: finalPillars,
          deepDive: finalDeepDive,
        };
      } catch (err: unknown) {
        if ((err as Error)?.name === 'AbortError') return;
        const msg = (err as Error)?.message || ui.errGeneric;
        setHudError({ code: 'AI_STREAM_ERROR', message: msg });
      } finally {
        isGeneratingRef.current = false;
        setIsGenerating(false);
        if (ttftTimerRef.current) {
          clearInterval(ttftTimerRef.current);
          ttftTimerRef.current = null;
        }
      }
    },
    [activeModifier, applySplitPercent, locale, selectedLanguage, startSmoothPacer, ui, viewMode]
  );

  const toggleFreeze = useCallback(() => {
    setIsFrozen((prevFrozen) => {
      const nextFrozen = !prevFrozen;
      frozenRef.current = nextFrozen;
      if (!nextFrozen) {
        setQueuedQueries((pending) => {
          if (pending.length > 0) {
            const latest = pending[pending.length - 1];
            if (queuedTimerRef.current) clearTimeout(queuedTimerRef.current);
            queuedTimerRef.current = setTimeout(() => {
              triggerAiQuery(latest.query, latest.modifier, latest.lang);
            }, 0);
          }
          return [];
        });
      }
      return nextFrozen;
    });
  }, [triggerAiQuery]);

  const handleSubmitPromptQuery = useCallback(
    (q: string) => {
      triggerAiQuery(q, activeModifier, selectedLanguage);
    },
    [activeModifier, selectedLanguage, triggerAiQuery]
  );

  const handleChipClick = useCallback(
    (query: string) => {
      triggerAiQuery(query, activeModifier, selectedLanguage);
    },
    [activeModifier, selectedLanguage, triggerAiQuery]
  );

  const handleModifierClick = useCallback(
    (mod: DirectorModifier) => {
      setActiveModifier(mod);
      setBridgePhrase(null);
      triggerAiQuery(activeQuestion, mod, selectedLanguage);
    },
    [activeQuestion, selectedLanguage, triggerAiQuery]
  );

  const handleTriggerBridge = useCallback(() => {
    setBridgePhrase((prev) =>
      prev ? null : ui.bridgePhrases[selectedLanguage] || ui.bridgePhrases.en
    );
  }, [selectedLanguage, ui.bridgePhrases]);

  const handleLanguageChange = (lang: LanguageOption) => {
    setSelectedLanguage(lang);
    triggerAiQuery(activeQuestion, activeModifier, lang);
  };

  const toggleSpeech = useCallback(() => {
    if (typeof window === 'undefined') return;
    const SpeechRecognitionAPI =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setHudError({
        code: 'SPEECH_UNSUPPORTED',
        message: ui.errSpeechUnsupported,
      });
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionAPI();
      recognitionRef.current = recognition;
      recognition.lang = selectedLanguage === 'en' ? 'en-US' : 'uk-UA';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      let latestSpeech = '';
      recognition.onstart = () => {
        setIsListening(true);
        setHudError(null);
      };

      recognition.onresult = (event: ISpeechRecognitionEvent) => {
        let finalTrans = '';
        let interimTrans = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTrans += event.results[i][0].transcript;
          } else {
            interimTrans += event.results[i][0].transcript;
          }
        }
        latestSpeech = (finalTrans || interimTrans).trim();
      };

      recognition.onerror = (e: ISpeechRecognitionErrorEvent) => {
        setIsListening(false);
        if (e.error === 'not-allowed') {
          setHudError({
            code: 'MIC_DENIED',
            message: ui.errMicDenied,
          });
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        if (latestSpeech.length > 3) {
          triggerAiQuery(latestSpeech, activeModifier, selectedLanguage);
        }
      };

      recognition.start();
    } catch {
      setIsListening(false);
    }
  }, [activeModifier, isListening, selectedLanguage, triggerAiQuery, ui.errMicDenied, ui.errSpeechUnsupported]);

  useEffect(() => {
    if (!hovered && !isHudFocused) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        manualInputRef.current?.focus();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleSpeech();
        return;
      }

      if (e.key === 'Escape') {
        if (isInputFocused) {
          target.blur();
          return;
        }
        if (isOptionsOpen) {
          setIsOptionsOpen(false);
          return;
        }
        return;
      }

      if (isInputFocused) return;

      if (e.key === '/') {
        e.preventDefault();
        manualInputRef.current?.focus();
      } else if (e.code === 'Space') {
        e.preventDefault();
        toggleFreeze();
      } else if (e.key === '1') {
        e.preventDefault();
        handleModifierClick('shorter');
      } else if (e.key === '2') {
        e.preventDefault();
        handleModifierClick('simpler');
      } else if (e.key === '3') {
        e.preventDefault();
        handleModifierClick('code');
      } else if (e.key === '4') {
        e.preventDefault();
        handleModifierClick('re_angle');
      } else if (e.key === '5') {
        e.preventDefault();
        handleTriggerBridge();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    handleModifierClick,
    handleTriggerBridge,
    hovered,
    isHudFocused,
    isOptionsOpen,
    toggleFreeze,
    toggleSpeech,
  ]);

  const handleCopyCode = useCallback((code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    if (copyCodeTimerRef.current) clearTimeout(copyCodeTimerRef.current);
    copyCodeTimerRef.current = setTimeout(() => setCopiedCode(false), 2000);
  }, []);

  const handleCopyHook = useCallback((hook: string) => {
    navigator.clipboard.writeText(sanitizeRenderText(hook));
    setCopiedHook(true);
    if (copyHookTimerRef.current) clearTimeout(copyHookTimerRef.current);
    copyHookTimerRef.current = setTimeout(() => setCopiedHook(false), 2000);
  }, []);

  const setPresetMode = useCallback((mode: ViewMode) => {
    const nextPct = mode === 'candidate' ? 100 : mode === 'split' ? 54 : 0;
    applySplitPercent(nextPct, true);
    trackFunnelEvent('stealth_toggle_switched', {
      locale,
      mode: mode === 'recruiter' ? 'recruiter' : 'candidate',
      splitView: mode,
    });
  }, [applySplitPercent, locale]);

  const handleToggleToolbar = useCallback(() => {
    setToolbarOpen((o) => !o);
  }, []);

  return (
    <section
      id="simulator"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        {/* Centered Header + Candidate / X-Ray Split / Recruiter Mode Switcher */}
        <div className="text-center max-w-3xl mx-auto mb-8">
          <div className="gb-apple-pill px-3.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{t.simulator.badge.replace(/^[●•]\s*/, '')}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.simulator.title}
          </h2>
          <p className="mt-3.5 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.simulator.subtitle}
          </p>

          {/* Segmented Mode Control */}
          <div className="mt-6 flex justify-center w-full">
            <div className="gb-apple-dock inline-flex max-w-full flex-wrap sm:flex-nowrap items-center justify-center p-1 rounded-2xl gap-0.5 sm:gap-0">
              {(
                [
                  { id: 'candidate' as ViewMode, label: ui.candidateToggleLabel, Icon: Eye },
                  { id: 'split' as ViewMode, label: ui.splitToggleLabel, Icon: SlidersHorizontal },
                  { id: 'recruiter' as ViewMode, label: ui.recruiterToggleLabel, Icon: Monitor },
                ] as const
              ).map((item) => {
                const isSelected = viewMode === item.id;
                const Icon = item.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPresetMode(item.id)}
                    className={`relative inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected ? 'text-[#050507] font-bold' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="sim-view-mode-pill"
                        transition={SPRING_PHYSICS}
                        className="absolute inset-0 rounded-xl bg-white"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1 sm:gap-1.5">
                      <Icon className="hidden sm:block w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Guided 1-Click Interview Question Chips */}
        <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
          <span className="text-[11px] font-mono text-zinc-400 mr-1 inline-flex items-center gap-1.5">
            <Zap className="w-3 h-3 text-sky-400" />
            <span>{ui.quickTestLabel}</span>
          </span>
          {ui.quickChips.map((chip) => {
            const isCurrent = activeQuestion === chip.query;
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleChipClick(chip.query)}
                className={`px-3 py-1.5 rounded-full text-xs font-mono transition-all cursor-pointer ${
                  isCurrent
                    ? 'gb-apple-primary'
                    : 'gb-apple-pill text-zinc-200 hover:text-white'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Workspace Stage with Interactive X-Ray Split Curtain */}
        <div className="gb-iridescent-card-static rounded-3xl overflow-hidden relative p-[1px]">
          <span aria-hidden="true" className="gb-beam-gpu-layer">
            <span className="gb-beam-gpu-spinner" />
          </span>
          <div className="gb-beam-gpu-inner rounded-[calc(1.5rem-1px)] overflow-hidden">
          {/* Top Desktop IDE & Webcam Chrome */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08] bg-white/[0.02] text-xs font-mono">
            <div className="flex items-center gap-2 text-zinc-400">
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/85" />
              <span className="ml-2 text-zinc-300">Live Answer Verification · Interactive Demo</span>
            </div>

            <div className="gb-apple-pill px-3 py-1 rounded-full text-zinc-200 text-[11px] gap-2">
              <Webcam className="w-3.5 h-3.5 text-sky-400" />
              <span>Webcam Eyeline</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            </div>

            <div className="hidden md:flex items-center gap-2 text-emerald-300 text-[11px]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Stealth Capture Isolation</span>
            </div>
          </div>

          {/* Interactive Single-Cell Split Curtain Grid */}
          <div
            ref={stageGridRef}
            className="relative grid grid-cols-1 overflow-hidden bg-[#050507]"
          >
            {/* LAYER 1 (Bottom / Full Width): Clean VS Code Screen Share (Recruiter View) */}
            <RecruiterIdeLayer hidden={splitPercent > 95} />

            {/* LAYER 2 (Top / Direct clip-path with zero nested RenderPass): Floating Ghostboard Eyeline HUD */}
            <div
              ref={layer2Ref}
              onMouseEnter={() => setHovered(true)}
              onMouseLeave={() => setHovered(false)}
              onFocus={() => setIsHudFocused(true)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setIsHudFocused(false);
                }
              }}
              style={{
                clipPath: 'none',
                pointerEvents: splitPercent <= 2 ? 'none' : 'auto',
                willChange: 'clip-path',
              }}
              className="col-start-1 row-start-1 relative z-10 p-2.5 sm:p-5 flex items-stretch justify-center bg-[#050608]/82"
            >
              <div
                style={{ opacity: hudOpacity / 100 }}
                className="w-full max-w-4xl rounded-2xl border border-white/[0.12] bg-[#0A0C10] shadow-[0_18px_40px_rgba(0,0,0,0.88)] flex flex-col justify-between overflow-hidden"
              >
                {/* Decluttered 3-Item HUD Top Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08] bg-white/[0.02] select-none">
                  {/* Item 1: Audio Equalizer + Live State + Unified TTFT */}
                  <div className="flex items-center gap-2.5">
                    <div
                      ref={vuMeterRef}
                      style={{ '--vu-level': '0' } as React.CSSProperties}
                      className="inline-flex items-center gap-[3px] h-7 px-2 rounded-lg bg-white/[0.04] border border-white/[0.08]"
                      aria-label="Audio level meter"
                    >
                      {VU_MULTIPLIERS.map((mult, idx) => (
                        <span
                          key={idx}
                          className={`w-[2.5px] h-4 origin-bottom rounded-full transition-transform duration-75 ${
                            isListening || isGenerating ? 'bg-sky-400' : 'bg-zinc-600'
                          }`}
                          style={{
                            transform:
                              isListening || isGenerating
                                ? `scaleY(clamp(0.25, calc(0.25 + var(--vu-level, 0) * ${(0.0075 * mult).toFixed(4)}), 1))`
                                : 'scaleY(0.25)',
                          }}
                        />
                      ))}
                    </div>

                    <span className="gb-apple-pill px-2.5 py-1 rounded-full text-xs font-mono text-zinc-200 tabular-nums gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isFrozen
                            ? 'bg-sky-300'
                            : isGenerating
                            ? 'bg-emerald-400 animate-ping'
                            : 'bg-emerald-400'
                        }`}
                      />
                      <span>
                        {isListening
                          ? ui.statusListening
                          : isGenerating
                          ? ui.statusStreaming
                          : isFrozen
                          ? ui.statusPaused
                          : ui.statusReady}
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span ref={ttftReadoutRef} className="text-sky-300 font-semibold">
                        {ttftMs ? `~${ttftMs}ms` : '~300ms–1.2s'}
                      </span>
                    </span>

                    {queuedQueries.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleFreeze}
                        className="gb-apple-primary px-2.5 py-1 rounded-full text-xs font-mono tabular-nums"
                        title={ui.queueTitle}
                      >
                        +{queuedQueries.length} {ui.queueSuffix}
                      </button>
                    )}
                  </div>

                  {/* Item 2: Active Question & Domain Meta */}
                  <div className="hidden md:flex items-center gap-2 min-w-0 max-w-sm">
                    {aiMeta && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-zinc-300 shrink-0">
                        {aiMeta.domain} · {aiMeta.level}
                      </span>
                    )}
                    <span className="text-xs font-mono text-zinc-400 truncate">
                      {activeQuestion}
                    </span>
                  </div>

                  {/* Item 3: Copy Hook + Freeze + Options Popover */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {displayedHook && (
                      <button
                        type="button"
                        onClick={() => handleCopyHook(displayedHook)}
                        className="gb-apple-pill text-xs font-mono px-2.5 py-1 rounded-lg gap-1.5"
                      >
                        {copiedHook ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">{copiedHook ? ui.copiedHook : ui.copyHook}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={toggleFreeze}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono gap-1.5 ${
                        isFrozen ? 'gb-apple-primary' : 'gb-apple-pill'
                      }`}
                    >
                      {isFrozen ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      <span className="hidden sm:inline">{isFrozen ? ui.resumeBtn : ui.pauseBtn}</span>
                    </button>

                    <div className="relative" ref={optionsMenuRef}>
                      <button
                        type="button"
                        onClick={() => setIsOptionsOpen((o) => !o)}
                        aria-expanded={isOptionsOpen}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono gap-1.5 ${
                          isOptionsOpen ? 'gb-apple-primary' : 'gb-apple-pill'
                        }`}
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{ui.optionsLabel}</span>
                      </button>

                      {isOptionsOpen && (
                        <div className="absolute right-0 mt-2 w-68 p-4 rounded-2xl bg-[#0A0C10]/95 border border-white/[0.14] backdrop-blur-md shadow-2xl z-40 space-y-3.5 text-xs">
                          <div className="space-y-1.5">
                            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
                              {ui.responseLangLabel}
                            </span>
                            <div className="grid grid-cols-3 gap-1 bg-black/50 p-1 rounded-xl border border-white/[0.08]">
                              {(['uk', 'en', 'bilingual'] as const).map((lng) => (
                                <button
                                  key={lng}
                                  type="button"
                                  onClick={() => handleLanguageChange(lng)}
                                  className={`px-2 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${
                                    selectedLanguage === lng
                                      ? 'bg-[#F8FAFC] text-[#050608] font-semibold'
                                      : 'text-zinc-300 hover:text-white'
                                  }`}
                                >
                                  {lng === 'uk' ? 'UA' : lng === 'en' ? 'EN' : ui.bilingualBtn}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
                              {ui.fontSizeLabel}
                            </span>
                            <div className="grid grid-cols-3 gap-1 bg-black/50 p-1 rounded-xl border border-white/[0.08]">
                              {(['sm', 'md', 'lg'] as const).map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => setFontScale(sz)}
                                  className={`px-2 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${
                                    fontScale === sz
                                      ? 'bg-[#F8FAFC] text-[#050608] font-semibold'
                                      : 'text-zinc-300 hover:text-white'
                                  }`}
                                >
                                  {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                              <span className="uppercase tracking-wider">{ui.opacityLabel}</span>
                              <span className="text-white tabular-nums">{hudOpacity}%</span>
                            </div>
                            <input
                              type="range"
                              min={65}
                              max={100}
                              value={hudOpacity}
                              onChange={(e) => setHudOpacity(Number(e.target.value))}
                              className="w-full accent-sky-500 cursor-pointer"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setScreenshotNotice(ui.screenshotDoneMsg);
                              if (screenshotTimerRef.current) clearTimeout(screenshotTimerRef.current);
                              screenshotTimerRef.current = setTimeout(() => setScreenshotNotice(null), 2600);
                              setIsOptionsOpen(false);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-mono text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5 text-sky-400" />
                            <span>{ui.screenshotBtn}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {screenshotNotice && (
                  <div className="px-4 py-1.5 bg-sky-500/12 border-b border-sky-400/25 text-xs font-mono text-sky-200 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-sky-400" />
                      <span>{screenshotNotice}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setScreenshotNotice(null)}
                      className="text-zinc-300 hover:text-white cursor-pointer text-xs"
                    >
                      {ui.closeLabel}
                    </button>
                  </div>
                )}

                {/* Stream Content Viewport */}
                <div
                  ref={answerScrollRef}
                  className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 max-h-[380px] custom-scrollbar select-text"
                >
                  {bridgePhrase && (
                    <div className="rounded-2xl border border-violet-400/35 bg-violet-500/[0.08] p-3.5 flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-violet-200 inline-flex items-center gap-1.5">
                          <MessageCircle className="w-3.5 h-3.5 text-violet-400" />
                          <span>{ui.bridgeBannerTitle}</span>
                        </span>
                        <p className="text-sm leading-relaxed font-medium text-[#F8FAFC]">
                          {bridgePhrase}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBridgePhrase(null)}
                        className="text-xs font-mono text-zinc-300 hover:text-white px-2 py-1 rounded-lg bg-white/[0.06] shrink-0 cursor-pointer"
                      >
                        {ui.dismissLabel}
                      </button>
                    </div>
                  )}

                  {hudError ? (
                    <div className="rounded-2xl border border-white/[0.12] bg-[#080A0E] p-4 text-zinc-200 space-y-3">
                      <div className="flex items-center gap-2 text-white font-semibold text-xs">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                        <span>
                          {ui.errorTitlePrefix} ({hudError.code})
                        </span>
                      </div>
                      <p className="text-xs text-zinc-300 leading-relaxed font-mono whitespace-pre-wrap bg-black/50 p-3 rounded-xl border border-white/[0.08]">
                        {hudError.message}
                      </p>
                      <button
                        type="button"
                        onClick={() => triggerAiQuery(activeQuestion, activeModifier, selectedLanguage)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#F8FAFC] text-[#050507] hover:bg-zinc-200 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{ui.retryBtn}</span>
                      </button>
                    </div>
                  ) : !displayedHook && !isGenerating ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-8 text-zinc-400">
                      <Sparkles className="w-8 h-8 mb-3 text-sky-400/75" />
                      <p className="text-sm font-medium text-zinc-200">{ui.emptyTitle}</p>
                      <p className="text-xs text-[#9CA3AF] mt-1 max-w-xs">{ui.emptySub}</p>
                    </div>
                  ) : (
                    <SimulatorAnswerView
                      displayedHook={displayedHook}
                      displayedPillars={displayedPillars}
                      displayedDeepDive={displayedDeepDive}
                      isGenerating={isGenerating}
                      isBilingual={selectedLanguage === 'bilingual'}
                      fontScale={fontScale}
                      copiedCode={copiedCode}
                      ui={ui}
                      onCopyCode={handleCopyCode}
                    />
                  )}
                </div>

                {/* Prompt Bar + Collapsible Secondary Modifiers & Shortcuts */}
                <SimulatorPromptBar
                  manualInputRef={manualInputRef}
                  ui={ui}
                  isListening={isListening}
                  isGenerating={isGenerating}
                  activeModifier={activeModifier}
                  bridgePhrase={bridgePhrase}
                  toolbarOpen={toolbarOpen}
                  onToggleToolbar={handleToggleToolbar}
                  onSubmitQuery={handleSubmitPromptQuery}
                  onToggleSpeech={toggleSpeech}
                  onModifierClick={handleModifierClick}
                  onTriggerBridge={handleTriggerBridge}
                />
              </div>
            </div>

            {/* LAYER 3 (GPU translate3d X-Ray Curtain Divider) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
            >
              <div
                ref={dividerTrackRef}
                style={{ transform: 'translate3d(0, 0, 0)' }}
                className="relative w-full h-full will-change-transform"
              >
                {/* Glowing Prism Vertical Curtain Line */}
                <div
                  ref={dividerHandleRef}
                  onPointerDown={handleCurtainPointerDown}
                  onPointerMove={handleCurtainPointerMove}
                  onPointerUp={handleCurtainPointerUp}
                  onPointerCancel={handleCurtainPointerUp}
                  style={{ transform: 'translateX(0)', justifyContent: 'flex-end' }}
                  className="pointer-events-auto absolute top-0 bottom-0 right-0 w-7 cursor-ew-resize flex items-center touch-none group"
                >
                  <div className="w-[2px] h-full bg-gradient-to-b from-sky-400 via-violet-400 to-emerald-400 shadow-[0_0_16px_rgba(48,128,255,0.85)]" />
                  <div className="gb-apple-pill absolute top-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-sky-400/80 text-white shadow-[0_0_20px_rgba(48,128,255,0.45)] flex items-center justify-center transition-transform group-hover:scale-110">
                    <GripVertical className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>

            {/* Dynamic Side Labels visible during X-Ray split */}
            <div
              ref={candidateBadgeRef}
              style={{ opacity: splitPercent > 12 && splitPercent < 88 ? 1 : 0 }}
              className="pointer-events-none hidden sm:flex items-center gap-1.5 absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-[#09090b]/92 border border-sky-400/40 text-[10px] font-mono text-sky-200 transition-opacity duration-150"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
              <span>{ui.xrayCandidateSide}</span>
            </div>
            <div
              ref={recruiterBadgeRef}
              style={{ opacity: splitPercent > 12 && splitPercent < 88 ? 1 : 0 }}
              className="pointer-events-none hidden sm:flex items-center gap-1.5 absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-[#09090b]/92 border border-white/[0.12] text-[10px] font-mono text-zinc-200 transition-opacity duration-150"
            >
              <Monitor className="w-3 h-3 text-zinc-400" />
              <span>{ui.xrayRecruiterSide}</span>
            </div>
          </div>

          {/* Accessible Native Range Scrubber Bar (Outside clip-path so focus ring is never clipped) */}
          <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#080A0F] flex items-center gap-3 text-[11px] font-mono">
            <span className="text-zinc-400 hidden sm:inline shrink-0">{ui.recruiterToggleLabel}</span>
            <input
              ref={splitRangeRef}
              type="range"
              aria-label={ui.xrayScrubberLabel}
              aria-valuetext={`${splitPercent}% Candidate HUD, ${100 - splitPercent}% Recruiter View`}
              min={0}
              max={100}
              step={1}
              defaultValue={100}
              onInput={(e) => applySplitPercent(Number(e.currentTarget.value), false)}
              onPointerUp={() => setSplitPercent(currentSplitRef.current)}
              onKeyUp={() => setSplitPercent(currentSplitRef.current)}
              onBlur={() => setSplitPercent(currentSplitRef.current)}
              className="gb-xray-range flex-1"
            />
            <span className="text-sky-300 hidden sm:inline shrink-0">{ui.candidateToggleLabel}</span>
            <span
              ref={splitReadoutRef}
              style={{ contain: 'strict', width: '2.6rem', height: '1.15rem' }}
              className="inline-block leading-[1.15rem] text-zinc-300 tabular-nums shrink-0 text-right"
            >
              {splitPercent}%
            </span>
          </div>
          </div>
        </div>

        {/* Post-Stream Conversion Strip */}
        <AnimatePresence>
          {!isGenerating && displayedHook && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={SPRING_PHYSICS}
              className="gb-iridescent-card mt-4 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-zinc-200"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-500/12 border border-sky-400/30 flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-xs leading-snug">
                  <span className="font-semibold text-[#FAFAFA] tabular-nums">
                    {ui.firstTokenPrefix}{' '}
                    <span ref={ttftPostReadoutRef}>
                      {ttftMs ? `~${ttftMs}ms` : '~300ms–1.2s'}
                    </span>{' '}
                    {ui.firstTokenSuffix}
                  </span>
                  <span className="block text-xs text-zinc-400 mt-0.5">{ui.desktopAutoSub}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <Link
                  href="/download"
                  className="gb-apple-primary flex-1 sm:flex-initial text-center px-4 py-2 rounded-xl text-xs"
                >
                  {ui.downloadDesktopBtn}
                </Link>
                <button
                  type="button"
                  onClick={() => setPresetMode(viewMode === 'recruiter' ? 'candidate' : 'split')}
                  className="gb-apple-pill flex-1 sm:flex-initial px-3.5 py-2 rounded-xl font-medium text-xs"
                >
                  {viewMode === 'recruiter' ? ui.candidateToggleLabel : ui.splitToggleLabel}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
});
export default InteractiveHudSimulator;
