'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useSpring,
  useTransform,
  useReducedMotion,
} from 'framer-motion';
import { Eye, ShieldCheck, Sparkles } from 'lucide-react';
import { useLocale } from '@/contexts/LocaleContext';
import { trackFunnelEvent } from '@/lib/croTelemetry';

export function BrandLogo() {
  return (
    <svg
      viewBox="0 0 240 54"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="w-full h-auto"
    >
      <g transform="translate(4, 6) scale(0.42)">
        <path
          d="M 50 15 C 32 15 24 28 24 46 C 24 66 25 76 31 74 C 36 72 40 76 45 74 C 50 72 54 76 59 74 C 64 72 68 76 73 74 C 77 72 76 66 76 46 C 76 28 68 15 50 15 Z"
          fill="#f4f4f5"
          opacity="0.95"
        />
        <path
          d="M 12 24 C 28 18 72 18 88 24 C 92 25 89 29 79 28 C 58 25 42 25 21 28 C 11 29 8 25 12 24 Z"
          fill="#18181b"
        />
        <path
          d="M 28 22 C 27 10 36 2 44 4 C 48 5 52 5 56 4 C 64 2 73 10 72 22 Z"
          fill="#18181b"
        />
        <path
          d="M 27 20 C 40 18 60 18 73 20 L 73 23 C 60 21 40 21 27 23 Z"
          fill="#e4e4e7"
        />
        <path
          d="M 36 38 C 39 35 44 36 45 38"
          stroke="#18181b"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="62" cy="38" r="7.5" fill="#09090b" stroke="#ffffff" strokeWidth="2.2" />
        <circle cx="62" cy="38" r="2.8" fill="#ffffff" />
      </g>
      <text
        x="56"
        y="34"
        fill="#f4f4f5"
        fontSize="23"
        fontWeight="900"
        fontFamily="var(--font-mono, monospace)"
        letterSpacing="-0.03em"
      >
        GHOST<tspan fill="#e4e4e7">BOARD</tspan>
      </text>
      <text
        x="58"
        y="47"
        fill="#a1a1aa"
        fontSize="9.5"
        fontWeight="700"
        fontFamily="var(--font-mono, monospace)"
        letterSpacing="0.16em"
      >
        AI TELEPROMPTER & COACH
      </text>
    </svg>
  );
}

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

interface HeroHudCopy {
  candidateTab: string;
  shareTab: string;
  liveStatus: string;
  interviewerLabel: string;
  question: string;
  hookLabel: string;
  hookText: string;
  bullets: string[];
  hotkeys: [string, string, string];
  shareCleanBadge: string;
  shareTitle: string;
  shareDesc: string;
}

function getHeroHudCopy(locale: string): HeroHudCopy {
  if (locale === 'ua') {
    return {
      candidateTab: 'Ваш екран',
      shareTab: 'Шеринг Zoom',
      liveStatus: 'Live · Nova-3 · ~300ms–1.2s',
      interviewerLabel: 'Інтервʼюер · 16kHz Loopback',
      question: '«Як забезпечити ідемпотентність платежів під високим навантаженням?»',
      hookLabel: 'HOOK',
      hookText: 'Захищаємо endpoint унікальним idempotency-ключем у Redis NX + атомарним записом у БД.',
      bullets: [
        'Ключ запиту зберігається в Redis із TTL і блокує паралельні ретраї.',
        'У PostgreSQL стан оновлюється у транзакції SERIALIZABLE з unique-індексом.',
        'За повторного запиту повертаємо збережену відповідь без повторного списання.',
      ],
      hotkeys: ['[Space] Freeze', '[Q] Стисло', '[Esc] Shield'],
      shareCleanBadge: '0px Витоку захоплення · Zoom / Meet',
      shareTitle: 'Інтервʼюер бачить лише ваш код',
      shareDesc: 'Прапорці ОС WDA_EXCLUDEFROMCAPTURE і NSWindowSharingNone виключають вікно суфлера із відеопотоку.',
    };
  }
  if (locale === 'pl') {
    return {
      candidateTab: 'Twój ekran',
      shareTab: 'Udostępnianie Zoom',
      liveStatus: 'Live · Nova-3 · ~300ms–1.2s',
      interviewerLabel: 'Rekruter · 16kHz Loopback',
      question: '„Jak zagwarantować idempotentność płatności przy dużym obciążeniu?”',
      hookLabel: 'HOOK',
      hookText: 'Łączymy klucz idempotency w Redis NX z atomowym zapisem transakcyjnym w bazie.',
      bullets: [
        'Klucz żądania w Redis z TTL blokuje równoległe ponowienia klienta.',
        'Transakcja PostgreSQL z indeksem unikalnym chroni przed podwójną księgą.',
        'Przy retry zwracamy zapisany wynik HTTP bez ponownego obciążenia karty.',
      ],
      hotkeys: ['[Space] Freeze', '[Q] Skróć', '[Esc] Shield'],
      shareCleanBadge: '0px Wycieku · Zoom / Google Meet',
      shareTitle: 'Rozmówca widzi wyłącznie Twój kod',
      shareDesc: 'Flagi systemowe WDA_EXCLUDEFROMCAPTURE oraz NSWindowSharingNone wykluczają sufler z obrazu.',
    };
  }
  return {
    candidateTab: 'Candidate View',
    shareTab: 'Zoom Screen Share',
    liveStatus: 'Live · Nova-3 · ~300ms–1.2s',
    interviewerLabel: 'Interviewer · 16kHz Loopback',
    question: '“How do you enforce idempotent payments under high concurrency?”',
    hookLabel: 'HOOK',
    hookText: 'Pair a deterministic idempotency key in Redis NX with a transactional DB state guard.',
    bullets: [
      'Cache the client key in Redis with a short TTL to block concurrent retries.',
      'Commit ledger mutations inside a SERIALIZABLE transaction + unique constraint.',
      'Replay the stored response on duplicate requests without re-charging.',
    ],
    hotkeys: ['[Space] Freeze', '[Q] Concise', '[Esc] Shield'],
    shareCleanBadge: '0px Capture Leak · Zoom / Meet',
    shareTitle: 'Interviewers only see your IDE',
    shareDesc: 'OS compositor flags (WDA_EXCLUDEFROMCAPTURE & NSWindowSharingNone) exclude the HUD buffer cleanly.',
  };
}

// ── Interactive Live Mini-HUD Preview (Apple/Linear Obsidian + Iridescent Prism) ──
export function GhostDetective3D({ className }: { className?: string } = {}) {
  const { locale } = useLocale();
  const copy = getHeroHudCopy(locale);

  const containerRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const [viewMode, setViewMode] = useState<'candidate' | 'share'>('candidate');
  const [inView, setInView] = useState(true);
  const prefersReducedMotion = useReducedMotion();

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springConfig = { stiffness: 150, damping: 20, mass: 0.6 };
  const smoothX = useSpring(mouseX, springConfig);
  const smoothY = useSpring(mouseY, springConfig);

  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-7, 7]);
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [5, -5]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const invalidateRect = () => {
      rectRef.current = null;
    };
    window.addEventListener('scroll', invalidateRect, { passive: true });
    window.addEventListener('resize', invalidateRect, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            setInView(entry.isIntersecting);
          }
        },
        { rootMargin: '120px 0px' }
      );
      observer.observe(el);
    }

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', invalidateRect);
      window.removeEventListener('resize', invalidateRect);
    };
  }, []);

  const handleMouseEnter = () => {
    rectRef.current = containerRef.current?.getBoundingClientRect() ?? null;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = rectRef.current || containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    rectRef.current = rect;
    mouseX.set((e.clientX - rect.left) / rect.width - 0.5);
    mouseY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleMouseLeave = () => {
    rectRef.current = null;
    mouseX.set(0);
    mouseY.set(0);
  };

  const handleToggleMode = (mode: 'candidate' | 'share') => {
    setViewMode(mode);
    trackFunnelEvent('hero_hud_mode_toggled', { locale, mode });
  };

  return (
    <div
      ref={containerRef}
      data-paused={!inView ? 'true' : undefined}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{ perspective: 1100 }}
      className={
        className ??
        'relative w-full h-full flex items-center justify-center select-none pointer-events-auto'
      }
    >
      {/* Subtle Iridescent Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[32px] bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.16)_0%,rgba(141,84,255,0.10)_42%,rgba(0,210,148,0.05)_65%,transparent_80%)]"
      />

      <motion.div
        style={{
          rotateX: prefersReducedMotion ? 0 : rotateX,
          rotateY: prefersReducedMotion ? 0 : rotateY,
          transformStyle: 'preserve-3d',
        }}
        className="relative z-10 w-full max-w-[500px] rounded-3xl p-px bg-gradient-to-br from-sky-400/35 via-white/[0.12] to-violet-500/30 shadow-[0_28px_70px_rgba(0,0,0,0.88)]"
      >
        <div className="rounded-[23px] bg-[#07080b]/95 backdrop-blur-xl overflow-hidden border border-white/[0.06]">
          {/* Top Switcher Chrome */}
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0b0d12] flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono text-zinc-300">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="w-2 h-2 rounded-full bg-zinc-600" />
                <span className="w-2 h-2 rounded-full bg-zinc-600" />
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(0,210,148,0.85)]" />
              </span>
              <span className="truncate font-semibold text-zinc-200">payment-service.ts</span>
            </div>

            <div
              role="group"
              aria-label="Preview perspective"
              className="inline-flex p-0.5 rounded-xl bg-black/70 border border-white/[0.1] font-mono text-[11px]"
            >
              <button
                type="button"
                onClick={() => handleToggleMode('candidate')}
                aria-pressed={viewMode === 'candidate'}
                className={`relative px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 z-10 ${
                  viewMode === 'candidate' ? 'text-[#050507] font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {viewMode === 'candidate' && (
                  <motion.span
                    layoutId="hero-hud-perspective-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-[#FAFAFA] -z-10"
                  />
                )}
                <Eye className="w-3 h-3" />
                <span>{copy.candidateTab}</span>
              </button>

              <button
                type="button"
                onClick={() => handleToggleMode('share')}
                aria-pressed={viewMode === 'share'}
                className={`relative px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 z-10 ${
                  viewMode === 'share' ? 'text-[#050507] font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {viewMode === 'share' && (
                  <motion.span
                    layoutId="hero-hud-perspective-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-[#FAFAFA] -z-10"
                  />
                )}
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                <span>{copy.shareTab}</span>
              </button>
            </div>
          </div>

          {/* IDE + Floating HUD Viewport */}
          <div className="relative p-4 sm:p-5 min-h-[340px] sm:min-h-[368px] flex flex-col justify-between bg-[#050507]">
            {/* Background Clean IDE Code Lines (always visible to screen share) */}
            <div
              aria-hidden="true"
              className={`font-mono text-[11px] leading-relaxed transition-opacity duration-300 ${
                viewMode === 'candidate' ? 'opacity-35' : 'opacity-90'
              }`}
            >
              <div className="text-zinc-500">1 &nbsp;import &#123; redis, db &#125; from &apos;@/infra/store&apos;;</div>
              <div className="text-sky-300/90">
                2 &nbsp;export async function charge(req: ChargeInput) &#123;
              </div>
              <div className="text-zinc-300">
                3 &nbsp;&nbsp;&nbsp;const lock = await redis.set(req.key, &apos;pending&apos;, &#123; NX: true &#125;);
              </div>
              <div className="text-zinc-300">
                4 &nbsp;&nbsp;&nbsp;if (!lock) return replayCachedResult(req.key);
              </div>
              <div className="text-emerald-300/90">
                5 &nbsp;&nbsp;&nbsp;return db.$transaction((tx) =&gt; tx.ledger.create(...));
              </div>
              <div className="text-sky-300/90">6 &nbsp;&#125;</div>
            </div>

            <AnimatePresence mode="wait">
              {viewMode === 'candidate' ? (
                <motion.div
                  key="candidate-hud"
                  initial={{ opacity: 0, y: 8, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={SPRING_SNAPPY}
                  className="relative z-10 mt-3 rounded-2xl border border-sky-400/35 bg-[#090b10]/92 backdrop-blur-xl p-4 shadow-[0_20px_50px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)] space-y-3"
                >
                  {/* HUD Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                      <span
                        className={`w-1.5 h-1.5 rounded-full bg-emerald-400 ${
                          inView && !prefersReducedMotion ? 'animate-pulse' : ''
                        }`}
                      />
                      <span>{copy.interviewerLabel}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-200">
                      {copy.liveStatus}
                    </span>
                  </div>

                  {/* Transcribed Question */}
                  <p className="text-xs font-mono text-zinc-400 leading-snug border-l-2 border-white/15 pl-2.5">
                    {copy.question}
                  </p>

                  {/* Streaming Hook Answer */}
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-sky-300 font-bold">
                      <Sparkles className="w-3 h-3 text-sky-400" />
                      <span>{copy.hookLabel}</span>
                    </div>
                    <p className="text-xs sm:text-[13px] text-[#FAFAFA] font-medium leading-snug">
                      {copy.hookText}
                      {inView && !prefersReducedMotion && (
                        <span
                          aria-hidden="true"
                          className="inline-block w-1.5 h-3.5 ml-1 bg-sky-400 align-middle animate-pulse"
                        />
                      )}
                    </p>
                  </div>

                  {/* Key Recall Bullets */}
                  <ul className="space-y-1.5 text-[11px] sm:text-xs text-zinc-300 leading-snug pt-1 border-t border-white/[0.08]">
                    {copy.bullets.map((b, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 w-1 h-1 rounded-full bg-emerald-400 shrink-0" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Compact Hotkey Strip */}
                  <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-zinc-400">
                    {copy.hotkeys.map((hk) => (
                      <span
                        key={hk}
                        className="px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-zinc-300"
                      >
                        {hk}
                      </span>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="share-clean"
                  initial={{ opacity: 0, y: 8, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={SPRING_SNAPPY}
                  className="relative z-10 mt-6 rounded-2xl border border-emerald-400/35 bg-emerald-500/[0.07] p-4 space-y-2"
                >
                  <div className="inline-flex items-center gap-2 text-[11px] font-mono font-bold text-emerald-200 uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>{copy.shareCleanBadge}</span>
                  </div>
                  <div className="text-sm font-bold text-white">{copy.shareTitle}</div>
                  <p className="text-xs text-zinc-300 leading-relaxed">{copy.shareDesc}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
