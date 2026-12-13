'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  CheckCircle,
  Zap,
  Headphones,
  MicOff,
  Mic,
  Smartphone,
  Webcam,
  ArrowUpRight,
  RotateCw,
  ShieldCheck,
} from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { useLocale } from '@/contexts/LocaleContext';

interface Props {
  t: HomeTranslations;
}

const SPRING = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

type KernelOsId = 'windows' | 'macos' | 'linux';

const KERNEL_OS_SPECS: Record<
  KernelOsId,
  {
    label: string;
    flag: string;
    layerNote: string;
  }
> = {
  windows: {
    label: 'Windows',
    flag: 'WDA_EXCLUDEFROMCAPTURE',
    layerNote: 'SetWindowDisplayAffinity · Win10/11 DWM',
  },
  macos: {
    label: 'macOS',
    flag: 'NSWindowSharingNone',
    layerNote: 'AppKit Window Server · macOS 12+',
  },
  linux: {
    label: 'Linux',
    flag: 'PipeWire + Compositor Layer',
    layerNote: 'Wayland / X11 Window Isolation',
  },
};

const WAVE_DELAYS = [0, 0.14, 0.28, 0.08, 0.36, 0.18, 0.42, 0.1, 0.24, 0.32, 0.06, 0.2] as const;

export const EngineeringBentoGrid = React.memo(function EngineeringBentoGrid({ t }: Props) {
  const { locale } = useLocale();
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';

  const gridRef = useRef<HTMLDivElement>(null);
  const waveContainerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const cachedRectsRef = useRef<Array<DOMRect | null>>([null, null, null, null]);
  const rectsDirtyRef = useRef(true);
  const rafRef = useRef<number>(0);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const inViewRef = useRef(true);
  const reducedMotionRef = useRef(false);

  const [kernelOs, setKernelOs] = useState<KernelOsId>('windows');
  const [raceSeed, setRaceSeed] = useState(1);
  const [audioMode, setAudioMode] = useState<'loopback' | 'dual'>('loopback');
  const [phoneFontLg, setPhoneFontLg] = useState(false);

  const measureRects = useCallback(() => {
    cachedRectsRef.current = cardRefs.current.map((el) =>
      el ? el.getBoundingClientRect() : null
    );
    rectsDirtyRef.current = false;
  }, []);

  useEffect(() => {
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mqReduce.matches;
    const onReduceChange = () => {
      reducedMotionRef.current = mqReduce.matches;
    };
    mqReduce.addEventListener('change', onReduceChange);

    const markDirty = () => {
      rectsDirtyRef.current = true;
    };
    const ro = new ResizeObserver(markDirty);
    if (gridRef.current) ro.observe(gridRef.current);

    let io: IntersectionObserver | null = null;
    if (gridRef.current && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            inViewRef.current = entry.isIntersecting;
            const waveEl = waveContainerRef.current;
            if (waveEl) {
              if (entry.isIntersecting) waveEl.removeAttribute('data-paused');
              else waveEl.setAttribute('data-paused', 'true');
            }
          }
        },
        { rootMargin: '150px 0px' }
      );
      io.observe(gridRef.current);
    }

    window.addEventListener('scroll', markDirty, { passive: true });
    window.addEventListener('resize', markDirty, { passive: true });
    return () => {
      mqReduce.removeEventListener('change', onReduceChange);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      io?.disconnect();
      window.removeEventListener('scroll', markDirty);
      window.removeEventListener('resize', markDirty);
    };
  }, []);

  const flushSpotlight = useCallback(() => {
    rafRef.current = 0;
    const pos = pointerPosRef.current;
    if (!pos || !inViewRef.current || document.hidden || reducedMotionRef.current) return;

    if (rectsDirtyRef.current) {
      measureRects();
    }

    const rects = cachedRectsRef.current;
    for (let i = 0; i < cardRefs.current.length; i++) {
      const card = cardRefs.current[i];
      const rect = rects[i];
      if (!card || !rect) continue;
      card.style.setProperty('--mx', `${pos.x - rect.left}px`);
      card.style.setProperty('--my', `${pos.y - rect.top}px`);
    }
  }, [measureRects]);

  const handleGridPointerEnter = useCallback(() => {
    rectsDirtyRef.current = true;
  }, []);

  const handleGridPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch' || !inViewRef.current || reducedMotionRef.current) return;
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(flushSpotlight);
      }
    },
    [flushSpotlight]
  );

  const handleGridPointerLeave = useCallback(() => {
    pointerPosRef.current = null;
    for (const card of cardRefs.current) {
      if (!card) continue;
      card.style.setProperty('--mx', '-500px');
      card.style.setProperty('--my', '-500px');
    }
  }, []);

  return (
    <section id="features" className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24">
      <div className="max-w-6xl mx-auto">
        {/* Editorial Left-Aligned Header */}
        <div className="max-w-2xl mb-12">
          <div className="gb-apple-pill px-3 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span>{t.bento.badge}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.bento.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.bento.subtitle}
          </p>
        </div>

        {/* Asymmetric 12-Column Engineering Bento Grid */}
        <div
          ref={gridRef}
          onPointerEnter={handleGridPointerEnter}
          onPointerMove={handleGridPointerMove}
          onPointerLeave={handleGridPointerLeave}
          className="bento-spotlight-grid grid grid-cols-1 lg:grid-cols-12 gap-5"
        >
          {/* ROW 1, CARD 1 (col-span-7): OS Kernel-Level Stream Exclusion */}
          <div
            ref={(el) => {
              cardRefs.current[0] = el;
            }}
            className="gb-iridescent-card bento-spotlight-card lg:col-span-7 rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5"
          >
            <div className="relative z-10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-emerald-200 font-semibold px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/25">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t.bento.cardKernel.tag}</span>
                </span>

                {/* OS Compositor Switcher */}
                <div className="inline-flex p-1 rounded-xl bg-[#050507] border border-white/[0.09]">
                  {(['windows', 'macos', 'linux'] as KernelOsId[]).map((osKey) => {
                    const active = kernelOs === osKey;
                    return (
                      <button
                        key={osKey}
                        type="button"
                        onClick={() => setKernelOs(osKey)}
                        className={`relative px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                          active ? 'text-[#050507] font-semibold' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="bento-kernel-os-pill"
                            transition={SPRING}
                            className="absolute inset-0 rounded-lg bg-white"
                          />
                        )}
                        <span className="relative z-10">{KERNEL_OS_SPECS[osKey].label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <h3 className="font-display text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                {t.bento.cardKernel.title}
              </h3>

              <p className="text-sm text-zinc-400 leading-relaxed">
                {isUa
                  ? 'Суфлер апаратно виключено з відеопотоку Zoom, Google Meet, Teams і Discord — на шарингу екрана видно лише ваш редактор коду.'
                  : isPl
                    ? 'Sufler jest sprzętowo wykluczony ze strumienia Zoom, Google Meet, Teams i Discord — rozmówcy widzą wyłącznie Twój kod.'
                    : 'Hardware-excluded from Zoom, Google Meet, Teams, and Discord screen captures while staying razor-sharp to your eyes.'}
              </p>
            </div>

            <div className="relative z-10 rounded-2xl bg-[#050507] border border-white/[0.08] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="text-zinc-300 font-semibold">
                  {KERNEL_OS_SPECS[kernelOs].layerNote}
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>0px Capture Leak</span>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="p-3 rounded-xl bg-white/[0.025] border border-white/[0.07] space-y-1">
                  <div className="text-zinc-400">Zoom / Google Meet Feed</div>
                  <div className="text-[#FAFAFA] font-semibold flex items-center justify-between">
                    <span>IDE & Browser Only</span>
                    <span className="text-emerald-300">CLEAN</span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-sky-500/[0.08] border border-sky-400/30 space-y-1">
                  <div className="text-sky-200">Candidate Display Buffer</div>
                  <div className="text-[#FAFAFA] font-semibold flex items-center justify-between gap-2">
                    <span className="truncate">{KERNEL_OS_SPECS[kernelOs].flag}</span>
                    <span className="text-sky-300 shrink-0">ACTIVE</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-200 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-400/25">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t.bento.cardKernel.metric}</span>
              </div>
              <span className="text-xs font-mono text-zinc-400">Click-Through Transparent Layer</span>
            </div>
          </div>

          {/* ROW 1, CARD 2 (col-span-5): Edge Latency Race */}
          <div
            ref={(el) => {
              cardRefs.current[1] = el;
            }}
            className="gb-iridescent-card bento-spotlight-card lg:col-span-5 rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5"
          >
            <div className="relative z-10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="gb-apple-pill text-[11px] font-mono uppercase tracking-wider text-zinc-200 font-semibold px-3 py-1 rounded-full gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-sky-400" />
                  <span>Edge Latency Race</span>
                </span>
                <button
                  type="button"
                  onClick={() => setRaceSeed((s) => s + 1)}
                  className="gb-apple-pill px-2.5 py-1 rounded-xl text-xs font-mono gap-1.5"
                >
                  <RotateCw className="w-3 h-3 text-sky-400" />
                  <span>{isUa ? 'Повторити тест' : isPl ? 'Powtórz test' : 'Replay Race'}</span>
                </button>
              </div>

              <h3 className="font-display text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                {isUa
                  ? 'Перший токен за ~300ms–1.2s без пауз'
                  : isPl
                    ? 'Pierwszy token w ~300ms–1.2s bez pauz'
                    : '~300ms–1.2s Edge TTFT Before You Exhale'}
              </h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {isUa
                  ? 'Стрімінг Deepgram Nova-3 + Gemini Flash починає друкувати Phase 1 (Hook) доки стандартні інструменти лише чекають кінця фрази.'
                  : isPl
                    ? 'Strumień Deepgram Nova-3 + Gemini Flash zaczyna wypisywać Phase 1 (Hook), zanim klasyczne narzędzia skończą buforować.'
                    : 'Deepgram Nova-3 + Gemini Flash edge streaming displays Phase 1 before traditional tools even finish buffering.'}
              </p>
            </div>

            {/* GPU-Only scaleX Comparison Bars */}
            <div
              key={raceSeed}
              className="relative z-10 rounded-2xl bg-[#050507] border border-white/[0.08] p-4 space-y-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#FAFAFA] font-semibold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-sky-400" />
                    <span>Ghostboard Engine</span>
                  </span>
                  <span className="text-sky-300 font-bold tabular-nums">~300ms–1.2s</span>
                </div>
                <div className="h-2.5 rounded-full bg-white/[0.05] overflow-hidden p-0.5 border border-white/[0.07]">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full origin-left rounded-full bg-gradient-to-r from-sky-400 via-violet-400 to-emerald-400"
                  />
                </div>
                <div className="text-xs font-mono text-emerald-300">
                  {isUa
                    ? '✓ Phase 1 (Hook) готовий — читайте вголос'
                    : isPl
                      ? '✓ Phase 1 (Hook) gotowy — odpowiadaj naturalnie'
                      : '✓ Phase 1 (Hook) ready — speak immediately'}
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-400">
                    {isUa
                      ? 'Звичайний ChatGPT / Whisper'
                      : isPl
                        ? 'Zwykły ChatGPT / Whisper'
                        : 'Standard ChatGPT / Whisper'}
                  </span>
                  <span className="text-zinc-400 tabular-nums">2,400+ ms</span>
                </div>
                <div className="h-2.5 rounded-full bg-white/[0.04] overflow-hidden p-0.5 border border-white/[0.06]">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 0.78 }}
                    transition={{ duration: 2.2, ease: 'linear' }}
                    className="h-full w-full origin-left rounded-full bg-zinc-600"
                  />
                </div>
                <div className="text-xs font-mono text-zinc-400">
                  {isUa
                    ? 'Чекає завершення тиші та повної відповіді…'
                    : isPl
                      ? 'Czeka na ciszę i pełne wygenerowanie odpowiedzi…'
                      : 'Waiting for silence & full response…'}
                </div>
              </div>
            </div>

            <div className="relative z-10 text-xs font-mono text-zinc-400">
              Deepgram Nova-3 16kHz PCM · Gemini Edge Streaming
            </div>
          </div>

          {/* ROW 2, CARD 3 (col-span-5): Interviewer-Only Loopback Audio */}
          <div
            ref={(el) => {
              cardRefs.current[2] = el;
            }}
            className="gb-iridescent-card bento-spotlight-card lg:col-span-5 rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5"
          >
            <div className="relative z-10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="gb-apple-pill text-[11px] font-mono uppercase tracking-wider text-zinc-200 font-semibold px-3 py-1 rounded-full gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-sky-400" />
                  <span>Audio Loopback</span>
                </span>

                <div className="inline-flex p-1 rounded-xl bg-[#050507] border border-white/[0.09]">
                  {[
                    { id: 'loopback' as const, label: 'Loopback' },
                    { id: 'dual' as const, label: isUa ? '2 Канали' : isPl ? '2 Kanały' : 'Dual Ch' },
                  ].map((opt) => {
                    const active = audioMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAudioMode(opt.id)}
                        className={`relative px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                          active ? 'text-[#050507] font-semibold' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="bento-audio-router-pill"
                            transition={SPRING}
                            className="absolute inset-0 rounded-lg bg-white"
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <h3 className="font-display text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                {isUa
                  ? 'Чує тільки рекрутера — ігнорує ваш голос'
                  : isPl
                    ? 'Słucha tylko rekrutera — ignoruje Twój głos'
                    : 'Interviewer-Only Loopback Audio'}
              </h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {audioMode === 'loopback'
                  ? isUa
                    ? 'Системний loopback забирає потік із навушників/вкладки Zoom, а ваш мікрофон ізольовано — ШІ ніколи не реагує на ваші відповіді.'
                    : isPl
                      ? 'Systemowy loopback odbiera dźwięk ze słuchawek/karty Zoom, izolując Twój mikrofon — AI nigdy nie reaguje na Twoją wypowiedź.'
                      : 'Loopback captures the meeting audio stream cleanly while isolating your own mic to prevent self-triggers.'
                  : isUa
                    ? 'Опціональний режим 2 каналів для запису повного діалогу у ваш особистий Post-Interview скоркард.'
                    : isPl
                      ? 'Opcjonalny tryb dwukanałowy zapisuje pełny dialog do raportu Post-Interview Scorecard.'
                      : 'Optional dual-channel stream logs both speakers directly into your Post-Interview scorecard.'}
              </p>
            </div>

            {/* Slim Crystalline Prism Level Meter + Candidate Mic Isolation */}
            <div className="relative z-10 rounded-2xl bg-[#050507] border border-white/[0.08] p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="inline-flex items-center gap-1.5 text-zinc-200 font-semibold">
                    <Headphones className="w-3.5 h-3.5 text-sky-400" />
                    <span>Interviewer (System)</span>
                  </span>
                  <span className="text-sky-300">16kHz PCM</span>
                </div>
                <div
                  ref={waveContainerRef}
                  className="flex items-center gap-1.5 h-8 px-2.5 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.06]"
                >
                  {WAVE_DELAYS.map((delay, i) => (
                    <span
                      key={i}
                      style={
                        {
                          ['--wave-min' as string]: '0.25',
                          ['--wave-max' as string]: String(0.45 + ((i * 19) % 55) / 100),
                          animationDelay: `${delay}s`,
                          animationDuration: '1.35s',
                        } as React.CSSProperties
                      }
                      className="gb-wave-bar-dyn flex-1 max-w-[3px] mx-auto h-full origin-center rounded-full bg-gradient-to-t from-sky-400 via-violet-400 to-emerald-300"
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2.5 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    {audioMode === 'loopback' ? (
                      <MicOff className="w-3.5 h-3.5 text-zinc-400" />
                    ) : (
                      <Mic className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Candidate Mic</span>
                  </span>
                  <span className={audioMode === 'loopback' ? 'text-zinc-400' : 'text-emerald-300'}>
                    {audioMode === 'loopback' ? 'MUTED FOR AI' : 'LOGGED ONLY'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.05] overflow-hidden">
                  <div
                    style={{
                      transform: `scaleX(${audioMode === 'loopback' ? 0.04 : 0.58})`,
                    }}
                    className={`h-full w-full origin-left transition-transform duration-300 ease-out ${
                      audioMode === 'loopback' ? 'bg-zinc-500' : 'bg-emerald-400'
                    }`}
                  />
                </div>
              </div>
            </div>

            <div className="relative z-10 text-xs font-mono text-zinc-400">
              WASAPI · CoreAudio · PipeWire · Zero Virtual Cables
            </div>
          </div>

          {/* ROW 2, CARD 4 (col-span-7): Mobile Eyeline Companion */}
          <div
            ref={(el) => {
              cardRefs.current[3] = el;
            }}
            className="gb-iridescent-card bento-spotlight-card lg:col-span-7 rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5"
          >
            <div className="relative z-10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="gb-apple-pill text-[11px] font-mono uppercase tracking-wider text-zinc-200 font-semibold px-3 py-1 rounded-full gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Mobile Eyeline Companion</span>
                </span>

                <button
                  type="button"
                  onClick={() => setPhoneFontLg((v) => !v)}
                  className="gb-apple-pill px-2.5 py-1 rounded-xl text-xs font-mono"
                >
                  {phoneFontLg ? 'Text: Large' : 'Text: Normal'}
                </button>
              </div>

              <h3 className="font-display text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                {isUa
                  ? 'Смартфон прямо під камерою — 100% зоровий контакт'
                  : isPl
                    ? 'Smartfon tuż pod kamerą — 100% kontaktu wzrokowego'
                    : 'Phone Under Your Webcam — Zero Gaze Drift'}
              </h3>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {isUa
                  ? 'Синхронізуйте OLED-суфлер зі смартфоном по QR-коду за 2 секунди: під час важких питань текст підказок пливе прямо біля обʼєктива.'
                  : isPl
                    ? 'Zeskanuj QR w 2 sekundy i wyświetl czarny sufler OLED na smartfonie bezpośrednio pod obiektywem kamery.'
                    : 'Pair your phone via QR in 2 seconds: high-contrast OLED true-black phrases mirror instantaneously right beneath your webcam lens.'}
              </p>
            </div>

            {/* Ultra-Crisp OLED Black Phone Frame Tilted Subtly Under Webcam Lens Indicator */}
            <div className="relative z-10 rounded-2xl bg-[#050507] border border-white/[0.08] p-5 flex flex-col items-center gap-3 overflow-hidden">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#09090b] border border-white/[0.12] text-xs font-mono text-zinc-200">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <Webcam className="w-3.5 h-3.5 text-sky-400" />
                <span>Webcam Lens · 0.8° Gaze Angle</span>
              </div>

              <div
                style={{ transform: 'perspective(900px) rotateX(6deg)' }}
                className="w-full max-w-lg rounded-[22px] bg-[#000000] border border-white/[0.18] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16),0_20px_48px_rgba(0,0,0,0.95)] p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>SYNCED · 12ms SSE</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-zinc-400 text-[10px]">
                    OLED TRUE BLACK
                  </span>
                </div>

                <p
                  className={`font-sans font-medium text-[#FAFAFA] leading-snug border-l-2 border-sky-400 pl-3.5 ${
                    phoneFontLg ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
                  }`}
                >
                  {isUa
                    ? '«Ми використовуємо Redis NX-блокування з TTL + SERIALIZABLE транзакцію в PostgreSQL, щоб гарантувати ідемпотентність.»'
                    : isPl
                      ? '„Łączymy blokadę Redis NX z TTL oraz transakcję SERIALIZABLE w PostgreSQL dla pełnej idempotentności.”'
                      : '“We combine a Redis NX lock with a SERIALIZABLE PostgreSQL transaction to enforce strict idempotency.”'}
                </p>
              </div>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs font-mono text-zinc-400">
                Real-time SSE Sync · WebSocket Fallback
              </span>
              <Link
                href="/download"
                className="gb-apple-pill px-3 py-1.5 rounded-xl text-xs font-mono font-semibold gap-1.5"
              >
                <span>
                  {isUa ? 'Підключити телефон' : isPl ? 'Połącz telefon' : 'Pair Mobile Companion'}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
export default EngineeringBentoGrid;
