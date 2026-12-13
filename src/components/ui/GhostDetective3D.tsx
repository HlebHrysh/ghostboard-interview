'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import { useLocale } from '@/contexts/LocaleContext';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import type { GhostReaction, GhostSceneController } from './ghost3d/types';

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
        AI TELEPROMPTER &amp; COACH
      </text>
    </svg>
  );
}

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };
const REACTION_ORDER: GhostReaction[] = [
  'veil-bloom',
  'soul-flare',
  'astral-scan',
  'phase-shift',
];

/** Per-reaction accent (RGB triplets) used by the click ripple + telemetry pill. */
const REACTION_ACCENTS: Record<GhostReaction, string> = {
  'veil-bloom': '226, 232, 255', // silver pearl
  'soul-flare': '139, 92, 246', // astral violet
  'astral-scan': '56, 189, 248', // ice cyan
  'phase-shift': '165, 180, 252', // spectral lavender
};

interface GhostStageCopy {
  ariaLabel: string;
  reactions: Record<GhostReaction, string>;
}

function getGhostStageCopy(locale: string): GhostStageCopy {
  if (locale === 'ua') {
    return {
      ariaLabel:
        'Інтерактивний 3D-маскот Ghostboard — Астральний Фантом. Рухайте курсором, щоб привид стежив поглядом, натисніть або Enter для реакції.',
      reactions: {
        'veil-bloom': 'Розквіт вуалі',
        'soul-flare': 'Спалах душі',
        'astral-scan': 'Астральний скан',
        'phase-shift': 'Фазовий зсув',
      },
    };
  }
  if (locale === 'pl') {
    return {
      ariaLabel:
        'Interaktywna maskotka 3D Ghostboard — Astralny Fantom. Poruszaj kursorem, aby śledziła wzrokiem, kliknij lub naciśnij Enter, aby wywołać reakcję.',
      reactions: {
        'veil-bloom': 'Rozkwit welonu',
        'soul-flare': 'Rozbłysk duszy',
        'astral-scan': 'Skan astralny',
        'phase-shift': 'Przesunięcie fazowe',
      },
    };
  }
  return {
    ariaLabel:
      'Interactive 3D Ghostboard Astral Phantom mascot. Move your pointer to guide its gaze, click or press Enter for a reaction.',
    reactions: {
      'veil-bloom': 'Veil Bloom',
      'soul-flare': 'Soul Flare',
      'astral-scan': 'Astral Scan',
      'phase-shift': 'Phase Shift',
    },
  };
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

interface ActiveReactionState {
  id: number;
  type: GhostReaction;
}

export function GhostDetective3D({ className }: { className?: string } = {}) {
  const { locale } = useLocale();
  const copy = getGhostStageCopy(locale);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<GhostSceneController | null>(null);

  // Cached bounding rect updated via ResizeObserver & invalidated on scroll/resize
  const rectRef = useRef<DOMRect | null>(null);
  const rectDirtyRef = useRef(true);
  const isVisibleRef = useRef(true);
  const reducedMotionRef = useRef(false);
  const webglFailedRef = useRef(false);
  const pointerRafRef = useRef<number>(0);
  const pendingPointerRef = useRef<{ x: number; y: number } | null>(null);
  const reactionSeqRef = useRef(0);
  const fallbackReactionIdxRef = useRef(0);
  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeReaction, setActiveReaction] = useState<ActiveReactionState | null>(null);

  useEffect(() => {
    webglFailedRef.current = webglFailed;
  }, [webglFailed]);

  // 2.5D fallback motion values (updated directly without React re-renders)
  const fallbackX = useMotionValue(0);
  const fallbackY = useMotionValue(0);
  const smoothFallbackX = useSpring(fallbackX, { stiffness: 180, damping: 20, mass: 0.6 });
  const smoothFallbackY = useSpring(fallbackY, { stiffness: 180, damping: 20, mass: 0.6 });
  const fallbackRotateY = useTransform(smoothFallbackX, [-1, 1], [-14, 14]);
  const fallbackRotateX = useTransform(smoothFallbackY, [-1, 1], [-12, 12]);
  const fallbackShiftX = useTransform(smoothFallbackX, [-1, 1], [-10, 10]);
  const fallbackShiftY = useTransform(smoothFallbackY, [-1, 1], [8, -8]);

  const showReactionFeedback = useCallback((reaction: GhostReaction) => {
    const id = ++reactionSeqRef.current;
    setActiveReaction({ id, type: reaction });
    if (reactionTimerRef.current) {
      clearTimeout(reactionTimerRef.current);
    }
    reactionTimerRef.current = setTimeout(() => {
      setActiveReaction((prev) => (prev && prev.id === id ? null : prev));
    }, 1750);
  }, []);

  // Track prefers-reduced-motion media query
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = (matches: boolean) => {
      reducedMotionRef.current = matches;
      setReducedMotion(matches);
      controllerRef.current?.setReducedMotion(matches);
    };
    apply(mq.matches);

    const onChange = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Lazy-load Three.js GhostSceneEngine client-side only when near/in viewport + observers
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    if (typeof window === 'undefined' || !('WebGLRenderingContext' in window)) {
      setWebglFailed(true);
      setWebglUnavailable(true);
      return;
    }

    let cancelled = false;
    let engineStarted = false;
    let resizeObserver: ResizeObserver | null = null;
    let intersectionObserver: IntersectionObserver | null = null;

    const markRectDirty = () => {
      rectDirtyRef.current = true;
    };

    const startEngine = () => {
      if (engineStarted || cancelled) return;
      engineStarted = true;
      import('./ghost3d/GhostSceneEngine')
        .then(({ createGhostScene }) => {
          if (cancelled || !canvasRef.current || !containerRef.current) return;
          try {
            const controller = createGhostScene(canvasRef.current, {
              reducedMotion: reducedMotionRef.current,
              callbacks: {
                onReady: () => {
                  if (!cancelled) {
                    setWebglFailed(false);
                    setIsReady(true);
                  }
                },
                onReaction: (reaction) => {
                  if (!cancelled) showReactionFeedback(reaction);
                },
                onContextLost: () => {
                  if (!cancelled) {
                    setWebglFailed(true);
                    setIsReady(false);
                  }
                },
              },
            });

            controllerRef.current = controller;

            const rect = containerRef.current.getBoundingClientRect();
            rectRef.current = rect;
            rectDirtyRef.current = false;
            if (rect.width > 0 && rect.height > 0) {
              controller.resize(rect.width, rect.height);
            }
            controller.setVisible(isVisibleRef.current);
            controller.setReducedMotion(reducedMotionRef.current);
          } catch {
            if (!cancelled) {
              setWebglFailed(true);
              setWebglUnavailable(true);
              setIsReady(false);
            }
          }
        })
        .catch(() => {
          if (!cancelled) {
            setWebglFailed(true);
            setWebglUnavailable(true);
            setIsReady(false);
          }
        });
    };

    window.addEventListener('scroll', markRectDirty, { passive: true });
    window.addEventListener('resize', markRectDirty, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          rectDirtyRef.current = true;
          if (width > 0 && height > 0) {
            controllerRef.current?.resize(width, height);
          }
        }
      });
      resizeObserver.observe(container);
    }

    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            isVisibleRef.current = entry.isIntersecting;
            controllerRef.current?.setVisible(entry.isIntersecting);
            if (entry.isIntersecting) {
              startEngine();
            }
          }
        },
        { rootMargin: '160px 0px' }
      );
      intersectionObserver.observe(container);
    } else {
      startEngine();
    }

    return () => {
      cancelled = true;
      window.removeEventListener('scroll', markRectDirty);
      window.removeEventListener('resize', markRectDirty);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      if (reactionTimerRef.current) {
        clearTimeout(reactionTimerRef.current);
        reactionTimerRef.current = null;
      }
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, [showReactionFeedback]);

  // Global passive pointer tracking coalesced through single RAF frame gate (zero React re-renders)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateSpotlight = (nx: number, ny: number) => {
      const spot = spotlightRef.current;
      if (!spot) return;
      const mx = (50 + nx * 18).toFixed(2);
      const my = (50 - ny * 18).toFixed(2);
      spot.style.setProperty('--mx', `${mx}%`);
      spot.style.setProperty('--my', `${my}%`);
    };

    const flushPointerMove = () => {
      pointerRafRef.current = 0;
      const pos = pendingPointerRef.current;
      const container = containerRef.current;
      if (!pos || !container || !isVisibleRef.current || document.hidden) return;

      if (rectDirtyRef.current || !rectRef.current) {
        rectRef.current = container.getBoundingClientRect();
        rectDirtyRef.current = false;
      }

      const rect = rectRef.current;
      if (!rect || rect.width <= 0 || rect.height <= 0) return;

      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const inside =
        pos.x >= rect.left &&
        pos.x <= rect.right &&
        pos.y >= rect.top &&
        pos.y <= rect.bottom;

      const halfW = inside
        ? rect.width * 0.5
        : Math.max(rect.width, window.innerWidth * 0.65) * 0.5;
      const halfH = inside
        ? rect.height * 0.5
        : Math.max(rect.height, window.innerHeight * 0.65) * 0.5;

      const nx = clamp((pos.x - cx) / halfW, -1, 1);
      const ny = clamp(-((pos.y - cy) / halfH), -1, 1);

      controllerRef.current?.setPointer(nx, ny, inside);
      updateSpotlight(nx, ny);

      if (webglFailedRef.current && !reducedMotionRef.current) {
        fallbackX.set(nx);
        fallbackY.set(ny);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !isVisibleRef.current || document.hidden) return;
      pendingPointerRef.current = { x: e.clientX, y: e.clientY };
      if (!pointerRafRef.current) {
        pointerRafRef.current = window.requestAnimationFrame(flushPointerMove);
      }
    };

    const resetPointer = () => {
      pendingPointerRef.current = null;
      if (pointerRafRef.current) {
        window.cancelAnimationFrame(pointerRafRef.current);
        pointerRafRef.current = 0;
      }
      controllerRef.current?.setPointer(0, 0, false);
      controllerRef.current?.setHovering(false);
      updateSpotlight(0, 0);
      if (webglFailedRef.current) {
        fallbackX.set(0);
        fallbackY.set(0);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', resetPointer);
    document.addEventListener('mouseleave', resetPointer);

    return () => {
      if (pointerRafRef.current) {
        window.cancelAnimationFrame(pointerRafRef.current);
        pointerRafRef.current = 0;
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', resetPointer);
      document.removeEventListener('mouseleave', resetPointer);
    };
  }, [fallbackX, fallbackY]);

  const handlePointerEnter = () => {
    rectDirtyRef.current = true;
    controllerRef.current?.setHovering(true);
  };

  const handlePointerLeave = () => {
    controllerRef.current?.setHovering(false);
  };

  const handleInteract = useCallback(() => {
    if (controllerRef.current && !webglFailed) {
      controllerRef.current.triggerReaction();
      return;
    }
    const nextReaction =
      REACTION_ORDER[fallbackReactionIdxRef.current % REACTION_ORDER.length];
    fallbackReactionIdxRef.current += 1;
    showReactionFeedback(nextReaction);
  }, [webglFailed, showReactionFeedback]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleInteract();
    }
  };

  const reactionLabel = activeReaction ? copy.reactions[activeReaction.type] : null;

  return (
    <div
      ref={containerRef}
      role="button"
      tabIndex={0}
      aria-label={copy.ariaLabel}
      onClick={handleInteract}
      onKeyDown={handleKeyDown}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={
        className ??
        'relative w-full h-full min-h-[380px] sm:min-h-[440px] flex items-center justify-center select-none pointer-events-auto rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50'
      }
      style={{ touchAction: 'manipulation' }}
    >
      {/* Interactive Stage Container with subtle focus ring */}
      <div className="relative w-full h-full min-h-[380px] sm:min-h-[440px] flex items-center justify-center rounded-3xl cursor-pointer outline-none group focus-within:ring-2 focus-within:ring-sky-400/50">
        {/* Cursor-tracking Ambient Radial Spotlight (DOM CSS vars, zero React re-renders) */}
        <div
          ref={spotlightRef}
          aria-hidden="true"
          style={
            {
              '--mx': '50%',
              '--my': '50%',
              background:
                'radial-gradient(circle at var(--mx) var(--my), rgba(56, 189, 248, 0.14) 0%, rgba(139, 92, 246, 0.1) 30%, rgba(226, 232, 255, 0.025) 54%, transparent 72%)',
            } as React.CSSProperties
          }
          className="pointer-events-none absolute inset-0 rounded-full transition-opacity duration-500"
        />

        {/* Subtle Levitation Ground Halo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-6 sm:bottom-8 left-1/2 -translate-x-1/2 w-52 sm:w-64 h-8 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(125,211,252,0.16)_0%,rgba(139,92,246,0.1)_45%,transparent_74%)] blur-lg opacity-70"
        />

        {/* Live Three.js WebGL Canvas (kept mounted during transient context loss so webglcontextrestored can recover) */}
        {!webglUnavailable && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 w-full h-full block transition-opacity duration-500 ease-out ${
              isReady && !webglFailed ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {/* Zero-CLS Loading Silhouette (cross-fades out when WebGL signals onReady) */}
        {!webglFailed && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-500 ease-out ${
              isReady ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div className="relative flex items-center justify-center">
              <div className="absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.18)_0%,rgba(139,92,246,0.08)_50%,transparent_75%)] blur-xl animate-pulse" />
              <GhostDetectiveLogo
                variant="plain"
                animated={!reducedMotion}
                className="!w-44 !h-44 sm:!w-56 sm:!h-56 opacity-85 drop-shadow-[0_0_28px_rgba(56,189,248,0.22)]"
              />
            </div>
          </div>
        )}

        {/* Graceful 2.5D Interactive Parallax Fallback (WebGL unsupported or context lost) */}
        {webglFailed && (
          <div
            style={{ perspective: 1000 }}
            className="relative z-10 flex items-center justify-center w-full h-full"
          >
            <motion.div
              animate={
                activeReaction && !reducedMotion
                  ? {
                      scale: [1, 1.07, 0.97, 1],
                      rotateZ:
                        activeReaction.type === 'phase-shift'
                          ? [0, 360]
                          : activeReaction.type === 'astral-scan'
                            ? [0, -6, 6, 0]
                            : [0, 2, -2, 0],
                      opacity: activeReaction.type === 'phase-shift' ? [1, 0.35, 1] : 1,
                    }
                  : { scale: 1, rotateZ: 0, opacity: 1 }
              }
              transition={SPRING_SNAPPY}
              style={{
                rotateX: reducedMotion ? 0 : fallbackRotateX,
                rotateY: reducedMotion ? 0 : fallbackRotateY,
                x: reducedMotion ? 0 : fallbackShiftX,
                y: reducedMotion ? 0 : fallbackShiftY,
                transformStyle: 'preserve-3d',
              }}
              className="relative flex items-center justify-center"
            >
              <GhostDetectiveLogo
                variant="plain"
                animated={!reducedMotion}
                className="!w-52 !h-52 sm:!w-64 sm:!h-64 drop-shadow-[0_24px_48px_rgba(0,0,0,0.75)]"
              />
            </motion.div>
          </div>
        )}

        {/* Ultra-Subtle Click Micro-Ripple */}
        <AnimatePresence>
          {activeReaction && !reducedMotion && (
            <motion.span
              key={`ripple-${activeReaction.id}`}
              aria-hidden="true"
              initial={{ scale: 0.45, opacity: 0.45 }}
              animate={{ scale: 1.45, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
              style={{
                borderColor: `rgba(${REACTION_ACCENTS[activeReaction.type]}, 0.38)`,
                boxShadow: `0 0 28px rgba(${REACTION_ACCENTS[activeReaction.type]}, 0.22), inset 0 0 18px rgba(${REACTION_ACCENTS[activeReaction.type]}, 0.1)`,
              }}
              className="pointer-events-none absolute w-48 h-48 sm:w-56 sm:h-56 rounded-full border"
            />
          )}
        </AnimatePresence>

        {/* Tasteful Floating Reaction Telemetry Pill */}
        <AnimatePresence mode="wait">
          {activeReaction && reactionLabel && (
            <motion.div
              key={`pill-${activeReaction.id}`}
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              className="pointer-events-none absolute bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0d0f12]/80 backdrop-blur-xl border border-white/[0.08] shadow-[0_8px_24px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]"
            >
              <span
                aria-hidden="true"
                style={{
                  backgroundColor: `rgb(${REACTION_ACCENTS[activeReaction.type]})`,
                  boxShadow: `0 0 10px rgba(${REACTION_ACCENTS[activeReaction.type]}, 0.95)`,
                }}
                className="w-1.5 h-1.5 rounded-full"
              />
              <span className="text-[11px] font-mono tracking-wide text-zinc-200 whitespace-nowrap">
                {reactionLabel}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
