'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Pause, Play } from 'lucide-react';

export type SquircleAccent = 'crimson' | 'emerald' | 'violet' | 'cyan' | 'amber';
export type SquircleSize = 'sm' | 'md' | 'lg' | 'hero';

interface SpatialSquircleBadgeProps {
  src: string;
  accent?: SquircleAccent;
  size?: SquircleSize;
  className?: string;
  centered?: boolean;
  monochrome?: boolean;
}

const ACCENT_RADIAL: Record<SquircleAccent, string> = {
  crimson:
    'radial-gradient(circle, rgba(255,89,89,0.22) 0%, rgba(246,51,154,0.12) 40%, rgba(141,84,255,0.08) 58%, transparent 74%)',
  emerald:
    'radial-gradient(circle, rgba(0,210,148,0.24) 0%, rgba(48,128,255,0.12) 44%, transparent 74%)',
  violet:
    'radial-gradient(circle, rgba(141,84,255,0.24) 0%, rgba(246,51,154,0.12) 42%, rgba(48,128,255,0.08) 58%, transparent 74%)',
  cyan:
    'radial-gradient(circle, rgba(48,128,255,0.24) 0%, rgba(0,210,148,0.14) 44%, transparent 74%)',
  amber:
    'radial-gradient(circle, rgba(255,179,71,0.24) 0%, rgba(255,89,89,0.12) 44%, transparent 74%)',
};

const ACCENT_RING: Record<SquircleAccent, string> = {
  crimson: 'group-hover:border-[#ff5959]/40',
  emerald: 'group-hover:border-[#00d294]/40',
  violet: 'group-hover:border-[#8d54ff]/40',
  cyan: 'group-hover:border-[#38bdf8]/40',
  amber: 'group-hover:border-[#ffb347]/40',
};

const SIZE_CLASSES: Record<
  SquircleSize,
  { outer: string; radiusOuter: string; radiusInner: string; px: number }
> = {
  sm: {
    outer: 'w-16 h-16 sm:w-[74px] sm:h-[74px]',
    radiusOuter: 'rounded-[20px]',
    radiusInner: 'rounded-[18.5px]',
    px: 74,
  },
  md: {
    outer: 'w-20 h-20 sm:w-24 sm:h-24',
    radiusOuter: 'rounded-[24px]',
    radiusInner: 'rounded-[22.5px]',
    px: 96,
  },
  lg: {
    outer: 'w-28 h-28 sm:w-32 sm:h-32',
    radiusOuter: 'rounded-[28px]',
    radiusInner: 'rounded-[26.5px]',
    px: 128,
  },
  hero: {
    outer: 'w-32 h-32 sm:w-40 sm:h-40',
    radiusOuter: 'rounded-[2rem] sm:rounded-[2.35rem]',
    radiusInner: 'rounded-[calc(2rem-1.5px)] sm:rounded-[calc(2.35rem-1.5px)]',
    px: 160,
  },
};

const SPRING_SQUIRCLE = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

export function SpatialSquircleBadge({
  src,
  accent = 'crimson',
  size = 'hero',
  className = '',
  centered = false,
  monochrome = false,
}: SpatialSquircleBadgeProps) {
  const s = SIZE_CLASSES[size];
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(undefined);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [inView, setInView] = useState(true);

  // Respect prefers-reduced-motion dynamically
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setPrefersReducedMotion(mq.matches);
      if (mq.matches && videoRef.current) {
        videoRef.current.removeAttribute('autoplay');
        videoRef.current.pause();
      }
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Lazy-attach video src & pause video/aura automatically when offscreen
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setResolvedSrc(src);
      return;
    }

    let idleHandle: number | null = null;
    const scheduleSrc = () => {
      if (idleHandle !== null) return;
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) {
        idleHandle = ric(() => {
          setResolvedSrc((prev) => prev || src);
        }, { timeout: 250 });
      } else {
        idleHandle = window.setTimeout(() => {
          setResolvedSrc((prev) => prev || src);
        }, 120);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting);
          if (entry.isIntersecting) {
            scheduleSrc();
          }
        }
      },
      { rootMargin: '180px 0px' }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (idleHandle !== null) {
        const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
        if (cic) cic(idleHandle);
        else clearTimeout(idleHandle);
      }
    };
  }, [src]);

  // Sync play/pause state with visibility, user control & reduced motion
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolvedSrc) return;
    if (prefersReducedMotion || userPaused || !inView) {
      video.pause();
    } else {
      video.play().catch(() => {});
    }
  }, [prefersReducedMotion, userPaused, resolvedSrc, inView]);

  const isPaused = prefersReducedMotion || userPaused;

  return (
    <motion.div
      ref={containerRef}
      data-paused={!inView || isPaused ? 'true' : undefined}
      whileHover={prefersReducedMotion ? undefined : { scale: 1.045, y: -3 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
      transition={SPRING_SQUIRCLE}
      className={`group relative ${s.outer} ${centered ? 'mx-auto' : ''} ${className} select-none`}
    >
      {/* Pre-softened radial glow halo (0ms CSS filter blur, compositor-only transform/opacity) */}
      <div
        aria-hidden="true"
        style={{ background: ACCENT_RADIAL[accent] }}
        className={`pointer-events-none absolute -inset-6 rounded-full transition-opacity ${
          prefersReducedMotion ? 'opacity-50' : 'gb-aura-pulse'
        } group-hover:opacity-95`}
      />

      {/* Precision Chamfer Gradient Rim */}
      <div
        className={`relative w-full h-full ${s.radiusOuter} p-[1.5px] bg-gradient-to-b from-white/30 via-white/[0.1] to-white/[0.03] shadow-[0_24px_55px_-12px_rgba(0,0,0,0.85)] transition-colors border border-[rgba(176,199,217,0.16)] ${ACCENT_RING[accent]}`}
      >
        {/* Obsidian Lens Container */}
        <div
          className={`relative w-full h-full ${s.radiusInner} overflow-hidden bg-[#050507] shadow-[inset_0_1px_1px_rgba(255,255,255,0.22)] border border-white/[0.08]`}
        >
          <video
            ref={videoRef}
            src={resolvedSrc}
            width={s.px}
            height={s.px}
            autoPlay={!isPaused}
            loop
            muted
            playsInline
            preload="metadata"
            {...({ loading: 'lazy' } as Record<string, string>)}
            className={`w-full h-full object-cover scale-[1.03] transition-transform duration-500 group-hover:scale-[1.07] ${
              monochrome ? 'grayscale contrast-125 brightness-95' : ''
            }`}
          />

          {/* Top-edge specular sheen & soft radial edge vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.1] via-transparent to-black/35"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${s.radiusInner} ring-1 ring-inset ring-white/[0.08]`}
          />

          {/* WCAG 2.2.2 Pause/Play Control for looping animation */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setUserPaused((p) => !p);
            }}
            aria-label={isPaused ? 'Play decorative animation' : 'Pause decorative animation'}
            className="gb-apple-pill absolute bottom-1.5 right-1.5 z-20 w-7 h-7 rounded-full text-white flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
          >
            {isPaused ? <Play className="w-3 h-3 ml-0.5" aria-hidden="true" /> : <Pause className="w-3 h-3" aria-hidden="true" />}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
