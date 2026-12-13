'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Upload,
  Check,
  Copy,
  Monitor,
  Globe,
  ShieldCheck,
  Webcam,
  Smartphone,
  ArrowRight,
  RotateCcw,
  Headphones,
  Mic,
  MicOff,
  Film,
  Layers,
  Eye,
  EyeOff,
  Snowflake,
  Zap,
  Sparkles,
  FileText,
  QrCode,
} from 'lucide-react';
import { useLocale } from '@/contexts/LocaleContext';
import {
  DEMO_VIDEOS,
  getDemoVideoCopy,
  type DemoVideoChapter,
  type DemoVideoConfig,
  type DemoVideoTrackId,
  type DemoVideoUiCopy,
} from '@/lib/demoVideos';

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };
const PLAYBACK_RATES = [1, 1.25, 1.5] as const;
type ShowcaseViewMode = 'interactive' | 'video';

function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface TrackStagePanelProps {
  track: DemoVideoTrackId;
  config: DemoVideoConfig;
  ui: DemoVideoUiCopy;
  chapters: DemoVideoChapter[];
  viewMode: ShowcaseViewMode;
  onChangeViewMode: (mode: ShowcaseViewMode) => void;
  isSelected: boolean;
  isUa: boolean;
  isPl: boolean;
  isDevTester: boolean;
  serverSrc: string | null;
  serverPoster: string | null;
  localSrc: string | null;
  onSelectLocalFile: (track: DemoVideoTrackId, file: File) => void;
  onResetLocalFile: (track: DemoVideoTrackId) => void;
}

const InteractiveChapterStage = React.memo(function InteractiveChapterStage({
  track,
  chapterIndex,
  chapter,
  tabCopy,
  isUa,
  isPl,
  canSwitchToVideo,
  onSwitchToVideo,
}: {
  track: DemoVideoTrackId;
  chapterIndex: number;
  chapter: DemoVideoChapter;
  tabCopy: DemoVideoUiCopy['tabs'][DemoVideoTrackId];
  isUa: boolean;
  isPl: boolean;
  canSwitchToVideo: boolean;
  onSwitchToVideo: () => void;
}) {
  // Interactive scene local states so every element is genuinely clickable
  const [desktopPerspective, setDesktopPerspective] = useState<'candidate' | 'recruiter'>('candidate');
  const [micIsolated, setMicIsolated] = useState(true);
  const [demoControlState, setDemoControlState] = useState<'live' | 'frozen' | 'shorter' | 'shield'>('live');
  const [webStep, setWebStep] = useState<0 | 1 | 2>(1);
  const [cvPhase, setCvPhase] = useState<'hook' | 'pillars' | 'details'>('hook');
  const [phoneLargeText, setPhoneLargeText] = useState(false);
  const [phoneMirrored, setPhoneMirrored] = useState(false);

  return (
    <div className="relative w-full h-full flex flex-col justify-between gap-5 p-5 sm:p-8 lg:p-9 select-none overflow-hidden">
      {/* Subtle Resend-style iridescent prism ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_18%,rgba(48,128,255,0.11),rgba(141,84,255,0.06)_42%,transparent_75%)]"
      />

      {/* Top Stage Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <span className="gb-apple-pill px-3 py-1 rounded-full gap-2 text-zinc-200">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(0,210,148,0.85)]" />
          <span>
            {isUa
              ? `Жива сцена ${chapter.number} · ${track === 'desktop' ? 'Desktop Stealth HUD' : 'Web-студія'}`
              : isPl
                ? `Interaktywna scena ${chapter.number} · ${track === 'desktop' ? 'Desktop Stealth HUD' : 'Studio Web'}`
                : `Interactive Scene ${chapter.number} · ${track === 'desktop' ? 'Desktop Stealth HUD' : 'Web Workspace'}`}
          </span>
        </span>
        {canSwitchToVideo ? (
          <button
            type="button"
            onClick={onSwitchToVideo}
            className="gb-apple-pill px-3 py-1 rounded-full gap-1.5 text-zinc-300 hover:text-white"
          >
            <Film className="w-3 h-3 text-sky-400" />
            <span>
              {isUa ? 'Дивитися відео-огляд →' : isPl ? 'Obejrzyj wideo →' : 'Watch Overview Video →'}
            </span>
          </button>
        ) : (
          <a
            href="#simulator"
            className="gb-apple-pill px-3 py-1 rounded-full gap-1.5 text-zinc-300 hover:text-white"
          >
            <Sparkles className="w-3 h-3 text-sky-400" />
            <span>
              {isUa
                ? 'Випробувати живий симулятор →'
                : isPl
                  ? 'Wypróbuj symulator na żywo →'
                  : 'Try Live Simulator →'}
            </span>
          </a>
        )}
      </div>

      {/* Main Two-Column Composition */}
      <div className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left Interactive Visual Scene (100% understandable, zero raw code or fat red bars) */}
        <div className="lg:col-span-7 gb-iridescent-card rounded-2xl p-4 sm:p-5 overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${track}-${chapterIndex}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={SPRING_SNAPPY}
            >
              {/* DESKTOP SCENE 1: Invisible to Screen Share */}
              {track === 'desktop' && chapterIndex === 0 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                    <span className="text-xs font-mono text-zinc-300">
                      {isUa ? 'Порівняйте, що бачите ви та інтерв’юер:' : 'Compare what you see vs. the interviewer:'}
                    </span>
                    <div className="inline-flex p-0.5 rounded-xl bg-black/70 border border-white/[0.1]">
                      <button
                        type="button"
                        onClick={() => setDesktopPerspective('candidate')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          desktopPerspective === 'candidate'
                            ? 'bg-white text-zinc-950 font-semibold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        <span>{isUa ? 'Ваш екран' : 'Your Screen'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDesktopPerspective('recruiter')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          desktopPerspective === 'recruiter'
                            ? 'bg-white text-zinc-950 font-semibold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>{isUa ? 'Шеринг Zoom' : 'Zoom Share'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Clean Simulated Video Call Window */}
                  <div className="relative rounded-xl border border-white/[0.08] bg-[#050507] p-4 min-h-[210px] flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span>{isUa ? 'Дзвінок · Співбесіда (Демонстрація екрана)' : 'Active Call · Screen Sharing On'}</span>
                      </span>
                      <span className="text-zinc-300">
                        {desktopPerspective === 'candidate'
                          ? isUa
                            ? 'Підказка видна лише вам'
                            : 'Private HUD visible only to you'
                          : isUa
                            ? '100% чистий екран'
                            : '100% clean capture'}
                      </span>
                    </div>

                    {/* Interviewer Question Bubble */}
                    <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3.5 py-2.5 flex items-start gap-3">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-sky-400/30 to-violet-500/30 border border-white/15 flex items-center justify-center shrink-0 text-[11px] font-bold text-white">
                        HR
                      </div>
                      <div className="text-xs text-zinc-200 leading-relaxed">
                        <span className="block text-[10px] font-mono text-zinc-400 uppercase mb-0.5">
                          {isUa ? 'Питання на дзвінку' : 'Question asked on call'}
                        </span>
                        {isUa
                          ? '«Розкажіть про ситуацію, коли довелося оптимізувати повільний сервіс під навантаженням.»'
                          : '“Tell me about a time you solved a major bottleneck under tight production traffic.”'}
                      </div>
                    </div>

                    {/* Floating Private Answer Overlay (Hidden in Recruiter View!) */}
                    {desktopPerspective === 'candidate' ? (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={SPRING_SNAPPY}
                        className="gb-iridescent-beam rounded-xl bg-[#0b0d12] border border-white/15 p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.85)]"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono mb-1.5">
                          <span className="inline-flex items-center gap-1.5 text-sky-300 font-semibold">
                            <Sparkles className="w-3 h-3" />
                            <span>{isUa ? 'ПРИВАТНА ПІДКАЗКА (НЕВИДИМА У ZOOM)' : isPl ? 'PRYWATNA PODPOWIEDŹ (UKRYTA W ZOOM)' : 'PRIVATE HINT (HIDDEN IN ZOOM)'}</span>
                          </span>
                          <span className="text-emerald-300">~300ms–1.2s</span>
                        </div>
                        <p className="text-xs text-zinc-100 leading-relaxed">
                          {isUa
                            ? '«Почніть із результату: ми скоротили час відповіді з 920ms до 140ms завдяки кешуванню гарячих запитів та асинхронній черзі.»'
                            : '“Start with the outcome: we cut p95 latency from 920ms to 140ms by caching hot reads and offloading heavy jobs to a queue.”'}
                        </p>
                      </motion.div>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={SPRING_SNAPPY}
                        className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.06] p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 text-xs text-emerald-100">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>
                            {isUa
                              ? 'У потоці Zoom/Meet вікна Ghostboard не існує — жодних рамок чи підказок.'
                              : 'Zero Ghostboard pixels exist in the shared Zoom or Google Meet stream.'}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 shrink-0">
                          CLEAN
                        </span>
                      </motion.div>
                    )}
                  </div>
                </div>
              )}

              {/* DESKTOP SCENE 2: Listens to Interviewer, Ignores Candidate Mic */}
              {track === 'desktop' && chapterIndex === 1 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                    <span className="inline-flex items-center gap-2 text-xs font-mono text-zinc-200">
                      <Headphones className="w-3.5 h-3.5 text-sky-400" />
                      <span>{isUa ? 'Розділення аудіопотоків' : 'Smart Two-Channel Listening'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setMicIsolated((v) => !v)}
                      className="gb-apple-pill px-3 py-1 rounded-full text-[11px] font-mono gap-1.5"
                    >
                      {micIsolated ? (
                        <MicOff className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Mic className="w-3 h-3 text-amber-300" />
                      )}
                      <span>
                        {micIsolated
                          ? isUa
                            ? 'Ваш мікрофон: ізольовано'
                            : 'Your Mic: Isolated'
                          : isUa
                            ? 'Запис 2 каналів для звіту'
                            : 'Both Channels Logged'}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {/* Interviewer Channel */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#050507] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="inline-flex items-center gap-2 text-zinc-100 font-medium">
                          <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                          <span>{isUa ? 'Голос співрозмовника (Zoom / Навушники)' : 'Interviewer Voice (System Audio)'}</span>
                        </span>
                        <span className="text-[11px] text-sky-300">
                          {isUa ? 'РОЗПІЗНАЄ ПИТАННЯ' : 'ACTIVE LISTENING'}
                        </span>
                      </div>

                      {/* Slim Crystalline Spectrum Line (Compositor-only CSS scaleY, 0 JS rAF) */}
                      <div className="flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white/[0.02] border border-white/[0.06]">
                        {[0.28, 0.52, 0.86, 0.64, 0.95, 0.72, 0.44, 0.88, 0.62, 0.36, 0.78, 0.92, 0.54, 0.4, 0.7, 0.32].map(
                          (height, i) => (
                            <span
                              key={i}
                              style={
                                {
                                  height: '100%',
                                  ['--wave-min' as string]: '0.35',
                                  ['--wave-max' as string]: String(height),
                                  animationDelay: `${(i * 0.07).toFixed(2)}s`,
                                  animationDuration: '1.4s',
                                } as React.CSSProperties
                              }
                              className="gb-wave-bar-dyn flex-1 max-w-[3px] mx-auto origin-center rounded-full bg-gradient-to-t from-sky-500 via-violet-400 to-emerald-300 opacity-85"
                            />
                          )
                        )}
                      </div>

                      <div className="text-xs text-zinc-200 bg-white/[0.03] rounded-lg px-3 py-2 border border-white/[0.06]">
                        “{isUa ? 'Як ви тестуєте надійність перед релізом?' : 'How do you guarantee reliability before a major release?'}”
                      </div>
                    </div>

                    {/* Candidate Mic Isolation */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#050507] px-3.5 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2.5">
                        {micIsolated ? (
                          <MicOff className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Mic className="w-4 h-4 text-amber-300 shrink-0" />
                        )}
                        <div>
                          <div className="font-medium text-zinc-100">
                            {isUa ? 'Ваш власний голос у мікрофоні' : 'Your Own Microphone'}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {micIsolated
                              ? isUa
                                ? 'ШІ не перебиває вас і не реагує на ваші слова.'
                                : 'AI never triggers on your own answers while you speak.'
                              : isUa
                                ? 'Логується лише для підсумкового звіту після інтервʼю.'
                                : 'Logged silently for your post-interview scorecard only.'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-mono shrink-0 border ${
                          micIsolated
                            ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                            : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                        }`}
                      >
                        {micIsolated ? 'IGNORED BY AI' : 'SCORECARD LOG'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* DESKTOP SCENE 3: Tactile 1-Tap Controls */}
              {track === 'desktop' && chapterIndex === 2 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs font-mono text-zinc-300 border-b border-white/[0.08] pb-3">
                    <span>{isUa ? 'Клікніть по кнопках — перевірте реакцію HUD:' : 'Click any Apple-style HUD button to test:'}</span>
                    <span className="text-sky-300">
                      {demoControlState === 'shield'
                        ? isUa
                          ? 'Оверлей приховано'
                          : 'HUD Hidden'
                        : demoControlState === 'frozen'
                          ? isUa
                            ? 'Текст зафіксовано'
                            : 'Frozen'
                          : demoControlState === 'shorter'
                            ? isUa
                              ? 'Стислий режим'
                              : 'Short Mode'
                            : isUa
                              ? 'Активно'
                              : 'Live'}
                    </span>
                  </div>

                  {/* Interactive Mini Preview Box */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#050507] p-4 min-h-[120px] flex flex-col justify-center">
                    {demoControlState === 'shield' ? (
                      <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                        <span className="inline-flex items-center gap-2">
                          <EyeOff className="w-4 h-4 text-zinc-400" />
                          <span>{isUa ? 'Panic Shield увімкнено — суфлер миттєво сховано.' : 'Panic Shield active — overlay hidden in 0ms.'}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setDemoControlState('live')}
                          className="gb-apple-pill px-2.5 py-1 rounded-lg text-[11px]"
                        >
                          {isUa ? 'Показати' : 'Restore'}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-[10px] font-mono">
                          {demoControlState === 'frozen' && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-sky-200">
                              FROZEN · Space
                            </span>
                          )}
                          {demoControlState === 'shorter' && (
                            <span className="px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/35 text-violet-200">
                              3 BULLETS · Key 1
                            </span>
                          )}
                          {demoControlState === 'live' && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200">
                              LIVE STREAMING
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-100 leading-relaxed">
                          {demoControlState === 'shorter'
                            ? isUa
                              ? '• Аудит навантаження → • Кеш + черги → • Час відповіді -84%'
                              : '• Profiled slow queries → • Added cache & queue → • Latency dropped 84%'
                            : isUa
                              ? '«Ми розділили читання і запис, винесли важкі задачі в чергу та зафіксували стабільні 140ms під піком.»'
                              : '“We separated read/write paths, moved batch tasks to async queues, and held p95 at 140ms under peak load.”'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Interactive Mini Apple Dock */}
                  <div className="gb-apple-dock rounded-2xl p-2 flex flex-wrap items-center justify-center gap-2">
                    {[
                      {
                        id: 'live' as const,
                        label: isUa ? 'Наживо' : 'Live',
                        hotkey: 'Enter',
                        Icon: Zap,
                      },
                      {
                        id: 'frozen' as const,
                        label: isUa ? 'Пауза' : 'Freeze',
                        hotkey: 'Space',
                        Icon: Snowflake,
                      },
                      {
                        id: 'shorter' as const,
                        label: isUa ? 'Коротше' : 'Shorter',
                        hotkey: '1',
                        Icon: Layers,
                      },
                      {
                        id: 'shield' as const,
                        label: 'Panic',
                        hotkey: 'Esc',
                        Icon: EyeOff,
                      },
                    ].map((btn) => {
                      const active = demoControlState === btn.id;
                      const Icon = btn.Icon;
                      return (
                        <button
                          key={btn.id}
                          type="button"
                          onClick={() => setDemoControlState(btn.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-mono inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                            active ? 'gb-apple-primary' : 'gb-apple-pill text-zinc-200'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{btn.label}</span>
                          <kbd className="text-[10px] opacity-70">[{btn.hotkey}]</kbd>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* WEB SCENE 1: Ready in 10 Seconds */}
              {track === 'web' && chapterIndex === 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs font-mono text-zinc-300 border-b border-white/[0.08] pb-3">
                    <span>ghostboard.app/interview</span>
                    <span className="text-emerald-300">{isUa ? 'Працює в Chrome / Edge' : 'Works in Chrome & Edge'}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      {
                        title: isUa ? '1. Відкрийте вкладку' : '1. Open Studio',
                        desc: isUa ? 'Без завантажень та налаштувань драйверів' : 'Zero downloads or virtual audio cables',
                      },
                      {
                        title: isUa ? '2. Оберіть дзвінок' : '2. Share Tab Audio',
                        desc: isUa ? 'Підключіть звук вкладки Google Meet або Zoom' : 'Select your Google Meet or Zoom tab sound',
                      },
                      {
                        title: isUa ? '3. Читайте підказки' : '3. Read Natural Hooks',
                        desc: isUa ? 'Живі відповіді з’являються прямо під час розмови' : 'Clean structured points stream in real time',
                      },
                    ].map((item, idx) => {
                      const active = webStep === idx;
                      return (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => setWebStep(idx as 0 | 1 | 2)}
                          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                            active
                              ? 'gb-iridescent-beam bg-white/[0.06] border-white/25 text-white'
                              : 'bg-[#050507] border-white/[0.08] text-zinc-300 hover:border-white/20'
                          }`}
                        >
                          <div className="text-xs font-semibold text-white mb-1">{item.title}</div>
                          <div className="text-[11px] text-zinc-400 leading-relaxed">{item.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* WEB SCENE 2: Resume-Calibrated Answers */}
              {track === 'web' && chapterIndex === 1 && (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                    <span className="inline-flex items-center gap-2 text-xs font-mono text-zinc-200">
                      <FileText className="w-3.5 h-3.5 text-violet-400" />
                      <span>{isUa ? 'Відповідь на основі вашого резюме' : 'Grounded in Your Real Resume'}</span>
                    </span>
                    <div className="inline-flex p-0.5 rounded-xl bg-black/70 border border-white/[0.1]">
                      {(
                        [
                          { id: 'hook' as const, label: isUa ? '1. Вступ' : '1. Opener' },
                          { id: 'pillars' as const, label: isUa ? '2. Тези' : '2. Pillars' },
                          { id: 'details' as const, label: isUa ? '3. Деталі' : '3. Proof' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setCvPhase(tab.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                            cvPhase === tab.id ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#050507] p-4 space-y-2.5">
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-violet-500/10 border border-violet-400/25 text-[11px] font-mono text-violet-200">
                      <span>{isUa ? 'Контекст: Старший продукт-розробник · 5 років досвіду' : 'Profile Context: Senior Full-Stack · FinTech Billing'}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed">
                      {cvPhase === 'hook'
                        ? isUa
                          ? '«У моєму останньому фінтех-проєкті ми прибрали дублювання списань при повторних кліках користувача.»'
                          : '“On my last fintech billing project, we eliminated duplicate charges during mobile network retries.”'
                        : cvPhase === 'pillars'
                          ? isUa
                            ? '1. Ідемпотентний ключ на кожен платіж · 2. Захист від гонки запитів · 3. Прозорий аудит у базі.'
                            : '1. Per-checkout idempotency key · 2. Atomic request locking · 3. Immutable ledger verification.'
                          : isUa
                            ? 'Результат для інтерв’юера: 0 дублікатів за 14 місяців та +99.98% успішних чекаутів у пікові дні.'
                            : 'Business impact: zero double-charges across 14 months and 99.98% peak-day checkout reliability.'}
                    </p>
                  </div>
                </div>
              )}

              {/* WEB SCENE 3: Phone Teleprompter Under Webcam */}
              {track === 'web' && chapterIndex === 2 && (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                    <span className="inline-flex items-center gap-2 text-xs font-mono text-zinc-200">
                      <QrCode className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isUa ? 'Мобільний суфлер по QR' : 'OLED Phone Teleprompter'}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPhoneLargeText((v) => !v)}
                        className="gb-apple-pill px-2.5 py-1 rounded-lg text-[11px] font-mono"
                      >
                        {phoneLargeText ? 'A-' : 'A+'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhoneMirrored((v) => !v)}
                        className="gb-apple-pill px-2.5 py-1 rounded-lg text-[11px] font-mono"
                      >
                        {isUa ? (phoneMirrored ? 'Звичайний' : 'Дзеркало') : phoneMirrored ? 'Normal' : 'Mirror'}
                      </button>
                    </div>
                  </div>

                  <div className="mx-auto max-w-sm rounded-[24px] border border-white/[0.14] bg-black p-4 space-y-2.5 shadow-[0_18px_48px_rgba(0,0,0,0.9)]">
                    <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                      <span className="inline-flex items-center gap-1.5 text-emerald-300">
                        <Smartphone className="w-3 h-3" />
                        <span>QR SYNCED · 12ms</span>
                      </span>
                      <span>OLED #000000</span>
                    </div>
                    <div
                      className={`border-l-2 border-sky-400 pl-3 text-white leading-relaxed transition-all ${
                        phoneLargeText ? 'text-sm sm:text-base font-medium' : 'text-xs'
                      } ${phoneMirrored ? '-scale-x-100' : ''}`}
                    >
                      {isUa
                        ? 'Покладіть смартфон прямо під камеру ноутбука — ви читаєте підказку, дивлячись точно в очі співрозмовнику.'
                        : 'Rest your phone right under your laptop webcam — read live answers with natural, unbroken eye contact.'}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Right Plain-English Chapter Summary & Actions */}
        <div className="lg:col-span-5 flex flex-col justify-center text-left space-y-4 px-1">
          <div className="gb-apple-pill w-fit px-3 py-1 rounded-full gap-2 text-[11px] font-mono text-zinc-200">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span>
              {chapter.number} · {chapter.timeLabel}
            </span>
          </div>
          <h3 className="font-display text-xl sm:text-2xl font-bold gb-display-heading tracking-tight leading-snug">
            {chapter.title}
          </h3>
          <p className="text-sm text-zinc-300 leading-relaxed">{chapter.desc}</p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <a
              href="#simulator"
              className="gb-apple-primary px-4 py-2.5 rounded-xl text-xs gap-2"
            >
              <span>
                {isUa
                  ? 'Перевірити відповідь наживо'
                  : isPl
                    ? 'Przetestuj odpowiedź na żywo'
                    : 'Try Live Answer Check'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
            <Link
              href={tabCopy.ctaHref}
              className="gb-apple-pill px-4 py-2.5 rounded-xl text-xs font-medium"
            >
              <span>{tabCopy.ctaLabel}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom Specular Hairline */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.08] text-[11px] font-mono text-zinc-400">
        <span>
          {track === 'desktop'
            ? isUa
              ? 'Невидимий для запису екрана · Слухає співрозмовника · Працює на Windows / macOS / Linux'
              : isPl
                ? 'Niewidoczny przy nagrywaniu · Słucha rozmówcy · Windows / macOS / Linux'
                : 'Hidden from screen capture · Isolates your mic · Windows / macOS / Linux'
            : isUa
              ? 'Працює в браузері · Звук вкладки · Жива перевірка відповіді · Синхронізація з телефоном'
              : isPl
                ? 'Działa w przeglądarce · Dźwięk karty · Odpowiedzi na żywo · Synchronizacja QR'
                : 'Runs in browser · Tab audio · Live answer check · QR mobile sync'}
        </span>
        <span className="text-sky-300">~300ms–1.2s TTFT</span>
      </div>
    </div>
  );
});

const TrackStagePanel = React.memo(function TrackStagePanel({
  track,
  config,
  ui,
  chapters,
  viewMode,
  onChangeViewMode,
  isSelected,
  isUa,
  isPl,
  isDevTester,
  serverSrc,
  serverPoster,
  localSrc,
  onSelectLocalFile,
  onResetLocalFile,
}: TrackStagePanelProps) {
  const tabCopy = ui.tabs[track];
  const activeVideoSrc = localSrc || serverSrc;
  const isLocalPreview = Boolean(localSrc);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rateIndex, setRateIndex] = useState(0);
  const [copiedPath, setCopiedPath] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState(chapters[0]?.id ?? '');
  const activeChapterIdRef = useRef(activeChapterId);
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);

  useEffect(() => {
    activeChapterIdRef.current = activeChapterId;
  }, [activeChapterId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const activeChapterIdx = Math.max(
    0,
    chapters.findIndex((c) => c.id === activeChapterId)
  );
  const activeChapter = chapters[activeChapterIdx] || chapters[0];

  // Pause video cleanly when scrolled offscreen or when tab is hidden
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const pauseIfPlaying = () => {
      const video = videoRef.current;
      if (video && !video.paused) {
        video.pause();
        setIsPlaying(false);
      }
    };

    const onVis = () => {
      if (document.hidden) pauseIfPlaying();
    };
    document.addEventListener('visibilitychange', onVis);

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) pauseIfPlaying();
        }
      });
      io.observe(stage);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      io?.disconnect();
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeVideoSrc) return;

    setVideoLoadFailed(false);
    setIsPlaying(false);
    setCurrentTime(0);

    const supportsNativeLazy =
      typeof HTMLMediaElement !== 'undefined' &&
      Object.hasOwn(HTMLMediaElement.prototype, 'loading');

    if (isLocalPreview || supportsNativeLazy) {
      if (!isLocalPreview && serverPoster) {
        video.poster = serverPoster;
      } else {
        video.removeAttribute('poster');
      }
      video.src = activeVideoSrc;
      video.load();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          if (serverPoster) video.poster = serverPoster;
          video.src = activeVideoSrc;
          video.load();
          observer.unobserve(video);
        }
      },
      { rootMargin: '200px 0px' }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [activeVideoSrc, isLocalPreview, serverPoster]);

  useEffect(() => {
    if (!isSelected && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  }, [isSelected]);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      try {
        await video.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    const video = videoRef.current;
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextIdx);
    if (video) {
      video.playbackRate = PLAYBACK_RATES[nextIdx];
    }
  }, [rateIndex]);

  const handleSeek = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seconds;
    setCurrentTime(seconds);
  }, []);

  const handleChapterClick = useCallback(
    async (chapter: DemoVideoChapter) => {
      setActiveChapterId(chapter.id);
      const video = videoRef.current;
      if (!video || !activeVideoSrc || videoLoadFailed || viewMode !== 'video') return;
      video.currentTime = chapter.seconds;
      setCurrentTime(chapter.seconds);
      try {
        await video.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    [activeVideoSrc, videoLoadFailed, viewMode]
  );

  const handleFullscreen = useCallback(() => {
    const target = stageRef.current || videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (target.requestFullscreen) {
      target.requestFullscreen().catch(() => {});
    }
  }, []);

  const handleCopyPath = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(config.dropInPath).catch(() => {});
    setCopiedPath(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedPath(false), 2000);
  }, [config.dropInPath]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!isDevTester) return;
      e.preventDefault();
      setIsDraggingOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file && file.type.startsWith('video/')) {
        onSelectLocalFile(track, file);
        onChangeViewMode('video');
      }
    },
    [isDevTester, onChangeViewMode, onSelectLocalFile, track]
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        onSelectLocalFile(track, file);
        onChangeViewMode('video');
      }
      e.target.value = '';
    },
    [onChangeViewMode, onSelectLocalFile, track]
  );

  const hasRealVideo = Boolean(activeVideoSrc) && !videoLoadFailed;
  const effectiveViewMode: ShowcaseViewMode =
    viewMode === 'video' && (hasRealVideo || isDevTester) ? 'video' : 'interactive';
  const showRealPlayer = effectiveViewMode === 'video' && hasRealVideo;
  const showEmptyVideoSlot = effectiveViewMode === 'video' && !showRealPlayer && isDevTester;
  const progressRatio = showRealPlayer
    ? duration > 0
      ? Math.min(1, Math.max(0, currentTime / duration))
      : 0
    : (activeChapterIdx + 1) / Math.max(1, chapters.length);

  return (
    <div className="gb-iridescent-card-static rounded-3xl overflow-hidden relative p-[1px]">
      <span aria-hidden="true" className="gb-beam-gpu-layer">
        <span className="gb-beam-gpu-spinner" />
      </span>
      <div className="gb-beam-gpu-inner rounded-[calc(1.5rem-1px)] overflow-hidden">
      {/* Top Apple-Grade Chrome Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-white/[0.02] text-xs font-mono">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-zinc-600 shrink-0" />
          <span className="w-2.5 h-2.5 rounded-full bg-zinc-600 shrink-0" />
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/90 shrink-0" />
          <span className="ml-2 text-zinc-200 truncate flex items-center gap-1.5">
            {track === 'desktop' ? (
              <Monitor className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            ) : (
              <Globe className="w-3.5 h-3.5 text-violet-400 shrink-0" />
            )}
            <span className="truncate">{tabCopy.chromeTitle}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-emerald-200 text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>{tabCopy.chromeStatus}</span>
          </span>
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-zinc-300 text-[11px]">
            <Webcam className="w-3.5 h-3.5 text-zinc-400" />
            <span>{tabCopy.chromeMeta}</span>
          </span>
          {isDevTester && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="gb-apple-pill px-2.5 py-1 rounded-full text-zinc-100 text-[11px] gap-1.5"
            >
              <Upload className="w-3 h-3 text-sky-300" />
              <span>{ui.posterSelectBtn}</span>
            </button>
          )}
        </div>
      </div>

      {isDevTester && (
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          onChange={handleFileChange}
          className="hidden"
        />
      )}

      {/* Stage Viewport: Interactive Walkthrough OR 16:9 Overview Video Slot */}
      <div
        ref={stageRef}
        onDragEnter={
          isDevTester
            ? (e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }
            : undefined
        }
        onDragOver={
          isDevTester
            ? (e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }
            : undefined
        }
        onDragLeave={isDevTester ? () => setIsDraggingOver(false) : undefined}
        onDrop={isDevTester ? handleDrop : undefined}
        className={`relative w-full bg-[#050507] overflow-hidden ${
          effectiveViewMode === 'video' ? 'aspect-video flex items-center justify-center' : 'min-h-[380px] sm:min-h-[420px] lg:min-h-[455px] flex items-center'
        }`}
      >
        {isDevTester && isDraggingOver && (
          <div className="absolute inset-0 z-40 bg-black/90 border-2 border-dashed border-sky-400 flex flex-col items-center justify-center gap-3 text-center p-6">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center">
              <Upload className="w-6 h-6 text-sky-300" />
            </div>
            <p className="font-display text-base font-bold text-white">{ui.dropActiveOverlay}</p>
            <button
              type="button"
              onClick={handleCopyPath}
              className="gb-apple-pill px-3 py-1.5 rounded-xl text-xs font-mono text-sky-200 gap-2"
            >
              <code>{config.dropInPath}</code>
              {copiedPath ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {showRealPlayer ? (
          <>
            <video
              ref={videoRef}
              width={config.width}
              height={config.height}
              preload="metadata"
              playsInline
              poster={isLocalPreview ? undefined : (serverPoster ?? undefined)}
              onClick={togglePlay}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                setCurrentTime(t);
                for (let i = chapters.length - 1; i >= 0; i--) {
                  if (t >= chapters[i].seconds) {
                    if (chapters[i].id !== activeChapterIdRef.current) {
                      setActiveChapterId(chapters[i].id);
                    }
                    break;
                  }
                }
              }}
              onLoadedMetadata={(e) => {
                setDuration(e.currentTarget.duration || 0);
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onError={() => {
                if (!isLocalPreview) setVideoLoadFailed(true);
              }}
              className="w-full h-full object-contain bg-black cursor-pointer"
            />

            {isDevTester && isLocalPreview && (
              <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/80 border border-white/15 text-xs font-mono">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-zinc-200">{ui.localPreviewBadge}</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="gb-apple-pill ml-1 px-2 py-0.5 rounded-lg text-white text-xs"
                >
                  {ui.replaceVideoLabel}
                </button>
                <button
                  type="button"
                  onClick={() => onResetLocalFile(track)}
                  className="gb-apple-pill p-1 rounded-lg text-zinc-300 hover:text-white"
                  aria-label={ui.resetVideoLabel}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!isPlaying && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label={ui.playLabel}
                className="gb-apple-primary absolute inset-0 m-auto w-16 h-16 sm:w-20 sm:h-20 rounded-full z-20"
              >
                <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current ml-1" />
              </button>
            )}

            {/* Apple Liquid Glass Player Dock */}
            <div className="gb-apple-dock absolute inset-x-3 bottom-3 z-20 rounded-2xl px-3.5 py-2.5 flex items-center gap-3 text-xs font-mono text-white">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? ui.pauseLabel : ui.playLabel}
                className="gb-apple-pill w-8 h-8 rounded-xl shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <span className="tabular-nums text-zinc-200 shrink-0">
                {formatMediaTime(currentTime)} <span className="text-zinc-500">/</span>{' '}
                {formatMediaTime(duration)}
              </span>

              <input
                type="range"
                aria-label="Seek video timeline"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.1}
                value={Math.min(currentTime, duration || 100)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="flex-1 accent-sky-400 cursor-pointer h-1.5"
              />

              <button
                type="button"
                onClick={cyclePlaybackRate}
                className="gb-apple-pill px-2.5 py-1 rounded-lg tabular-nums shrink-0 text-xs"
                title="Playback speed"
              >
                {PLAYBACK_RATES[rateIndex]}x
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? ui.unmuteLabel : ui.muteLabel}
                className="gb-apple-pill w-8 h-8 rounded-xl shrink-0"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleFullscreen}
                aria-label={ui.fullscreenLabel}
                className="gb-apple-pill w-8 h-8 rounded-xl shrink-0"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : showEmptyVideoSlot ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center text-center p-6 sm:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_45%,rgba(48,128,255,0.12),rgba(141,84,255,0.08)_45%,transparent_75%)]"
            />
            <div className="relative z-10 max-w-lg space-y-4">
              <div className="gb-apple-pill mx-auto w-14 h-14 rounded-2xl gb-iridescent-beam">
                <Film className="w-6 h-6 text-sky-300" />
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-sky-300">
                  {ui.posterSpecs}
                </div>
                <h3 className="font-display text-lg sm:text-2xl font-bold gb-display-heading">
                  {tabCopy.posterHeadline}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {tabCopy.posterDesc}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onChangeViewMode('interactive')}
                  className="gb-apple-primary px-4 py-2 rounded-xl text-xs gap-2"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isUa ? 'Дивитися інтерактивні сцени' : 'Explore Interactive Scenes'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="gb-apple-pill px-3.5 py-2 rounded-xl text-xs font-mono gap-2"
                >
                  {copiedPath ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPath ? ui.copiedPathLabel : config.dropInPath}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <InteractiveChapterStage
            track={track}
            chapterIndex={activeChapterIdx}
            chapter={activeChapter}
            tabCopy={tabCopy}
            isUa={isUa}
            isPl={isPl}
            canSwitchToVideo={hasRealVideo || isDevTester}
            onSwitchToVideo={() => onChangeViewMode('video')}
          />
        )}
      </div>

      {/* Docked Interactive Chapter Rail */}
      <div className="border-t border-white/[0.08] bg-[#09090b]">
        <div className="h-[2px] w-full bg-white/[0.06] overflow-hidden">
          <div
            style={{ transform: `scaleX(${progressRatio})` }}
            className="h-full w-full origin-left bg-gradient-to-r from-sky-400 via-violet-400 to-emerald-400 transition-transform duration-300 ease-out"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
          {chapters.map((chapter) => {
            const isActiveChapter = activeChapterId === chapter.id;
            return (
              <button
                key={chapter.id}
                type="button"
                onClick={() => handleChapterClick(chapter)}
                className={`relative text-left p-4 sm:p-5 transition-colors cursor-pointer ${
                  isActiveChapter ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5 text-xs font-mono">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isActiveChapter
                          ? 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]'
                          : 'bg-zinc-600'
                      }`}
                    />
                    <span className={isActiveChapter ? 'text-white font-semibold' : 'text-zinc-400'}>
                      {chapter.number}
                    </span>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-zinc-300 tabular-nums text-[11px]">
                    {chapter.timeLabel}
                  </span>
                </div>
                <div className="font-display text-sm font-bold text-[#FAFAFA] tracking-tight mb-1">
                  {chapter.title}
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">{chapter.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
});

interface ServerVideoAvailability {
  src: string | null;
  poster: string | null;
}

export const ProductVideoShowcase = React.memo(function ProductVideoShowcase() {
  const { locale } = useLocale();
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';
  const { ui, chapterLocale } = getDemoVideoCopy(locale);

  const sectionRef = useRef<HTMLElement>(null);
  const [activeTrack, setActiveTrack] = useState<DemoVideoTrackId>('desktop');
  const [viewMode, setViewMode] = useState<ShowcaseViewMode>('interactive');
  const [isDevTester, setIsDevTester] = useState(false);
  const [serverVideos, setServerVideos] = useState<
    Record<DemoVideoTrackId, ServerVideoAvailability>
  >({
    desktop: { src: null, poster: null },
    web: { src: null, poster: null },
  });
  const [localVideos, setLocalVideos] = useState<Record<DemoVideoTrackId, string | null>>({
    desktop: null,
    web: null,
  });

  const localUrlsRef = useRef<Record<DemoVideoTrackId, string | null>>({
    desktop: null,
    web: null,
  });
  const tabRefs = useRef<Record<DemoVideoTrackId, HTMLButtonElement | null>>({
    desktop: null,
    web: null,
  });
  const panelRefs = useRef<Record<DemoVideoTrackId, HTMLDivElement | null>>({
    desktop: null,
    web: null,
  });

  useEffect(() => {
    if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.has('debug') || params.has('preview')) {
        const raf = window.requestAnimationFrame(() => setIsDevTester(true));
        return () => window.cancelAnimationFrame(raf);
      }
    }
  }, []);

  // Defer /api/demo-videos fetch until section is near viewport
  useEffect(() => {
    let cancelled = false;
    let started = false;

    async function loadDemoAvailability() {
      if (started || cancelled) return;
      started = true;
      try {
        const res = await fetch('/api/demo-videos', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<
          Record<DemoVideoTrackId, Partial<ServerVideoAvailability>>
        >;
        if (cancelled) return;
        setServerVideos({
          desktop: {
            src: data.desktop?.src ?? null,
            poster: data.desktop?.poster ?? null,
          },
          web: {
            src: data.web?.src ?? null,
            poster: data.web?.poster ?? null,
          },
        });
      } catch {
        // Ignore transient network errors
      }
    }

    const section = sectionRef.current;
    if (section && typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              io.disconnect();
              void loadDemoAvailability();
              break;
            }
          }
        },
        { rootMargin: '400px 0px' }
      );
      io.observe(section);
      return () => {
        cancelled = true;
        io.disconnect();
      };
    }

    void loadDemoAvailability();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const urls = localUrlsRef.current;
    return () => {
      (['desktop', 'web'] as DemoVideoTrackId[]).forEach((track) => {
        if (urls[track]) {
          URL.revokeObjectURL(urls[track]!);
        }
      });
    };
  }, []);

  useEffect(() => {
    const cleanups: Array<() => void> = [];
    (['desktop', 'web'] as DemoVideoTrackId[]).forEach((track) => {
      const el = panelRefs.current[track];
      if (!el) return;
      const onBeforeMatch = () => setActiveTrack(track);
      el.addEventListener('beforematch', onBeforeMatch);
      cleanups.push(() => el.removeEventListener('beforematch', onBeforeMatch));
    });
    return () => cleanups.forEach((fn) => fn());
  }, []);

  const handleSelectLocalFile = useCallback((track: DemoVideoTrackId, file: File) => {
    const previous = localUrlsRef.current[track];
    if (previous) URL.revokeObjectURL(previous);
    const nextUrl = URL.createObjectURL(file);
    localUrlsRef.current[track] = nextUrl;
    setLocalVideos((prev) => ({ ...prev, [track]: nextUrl }));
  }, []);

  const handleResetLocalFile = useCallback((track: DemoVideoTrackId) => {
    const previous = localUrlsRef.current[track];
    if (previous) URL.revokeObjectURL(previous);
    localUrlsRef.current[track] = null;
    setLocalVideos((prev) => ({ ...prev, [track]: null }));
  }, []);

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, current: DemoVideoTrackId) => {
      const order: DemoVideoTrackId[] = ['desktop', 'web'];
      const idx = order.indexOf(current);
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = order.length - 1;

      if (nextIdx !== null) {
        e.preventDefault();
        tabRefs.current[order[nextIdx]]?.focus();
      }
    },
    []
  );

  const tracks: DemoVideoTrackId[] = ['desktop', 'web'];
  const activeHasRealVideo = Boolean(localVideos[activeTrack] || serverVideos[activeTrack].src);

  return (
    <section
      ref={sectionRef}
      id="demo-video"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-9">
          <div className="max-w-2xl">
            <div className="gb-apple-pill px-3 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
              <span>{ui.badge}</span>
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
              {ui.title}
            </h2>
            <p className="mt-3.5 text-sm sm:text-base text-zinc-300 leading-relaxed">
              {ui.subtitle}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end gap-2.5 shrink-0">
            {/* Track Switcher: Desktop App / Web Workspace */}
            <div
              role="tablist"
              aria-label={ui.tablistLabel}
              {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
              className="gb-apple-dock inline-flex flex-nowrap overflow-x-auto max-w-full items-center gap-1 p-1 rounded-2xl"
            >
              {tracks.map((track) => {
                const isSelected = activeTrack === track;
                const tabId = `demo-video-tab-${track}`;
                return (
                  <button
                    key={track}
                    ref={(el) => {
                      tabRefs.current[track] = el;
                    }}
                    type="button"
                    role="tab"
                    id={tabId}
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    {...(isSelected ? ({ focusgroupstart: '' } as Record<string, string>) : {})}
                    onClick={() => setActiveTrack(track)}
                    onKeyDown={(e) => handleTabKeyDown(e, track)}
                    className={`gb-tab-trigger relative flex-none inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected ? 'text-[#050507] font-bold' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="video-showcase-tab-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-xl bg-white"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-2">
                      {track === 'desktop' ? (
                        <Monitor className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="sm:hidden">{ui.tabs[track].shortLabel}</span>
                      <span className="hidden sm:inline">{ui.tabs[track].label}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* View Mode Switcher: Interactive Walkthrough vs Overview Video */}
            {(activeHasRealVideo || isDevTester) && (
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#09090b] border border-white/[0.1]">
                {(
                  [
                    { id: 'interactive' as const, label: ui.viewModes.interactive, Icon: Layers },
                    { id: 'video' as const, label: ui.viewModes.video, Icon: Film },
                  ] as const
                ).map((m) => {
                  const active = viewMode === m.id;
                  const Icon = m.Icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setViewMode(m.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-mono inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        active ? 'gb-apple-primary' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1">
          {tracks.map((track) => {
            const isSelected = activeTrack === track;
            const cfg = DEMO_VIDEOS[track];
            return (
              <div
                key={track}
                ref={(el) => {
                  panelRefs.current[track] = el;
                }}
                role="tabpanel"
                aria-labelledby={`demo-video-tab-${track}`}
                tabIndex={isSelected ? 0 : undefined}
                hidden={isSelected ? undefined : ('until-found' as unknown as boolean)}
                data-paused={!isSelected ? 'true' : undefined}
                className="col-start-1 row-start-1"
              >
                <TrackStagePanel
                  track={track}
                  config={cfg}
                  ui={ui}
                  chapters={cfg.chapters[chapterLocale]}
                  viewMode={viewMode}
                  onChangeViewMode={setViewMode}
                  isSelected={isSelected}
                  isUa={isUa}
                  isPl={isPl}
                  isDevTester={isDevTester}
                  serverSrc={serverVideos[track].src}
                  serverPoster={serverVideos[track].poster}
                  localSrc={localVideos[track]}
                  onSelectLocalFile={handleSelectLocalFile}
                  onResetLocalFile={handleResetLocalFile}
                />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
});
export default ProductVideoShowcase;
