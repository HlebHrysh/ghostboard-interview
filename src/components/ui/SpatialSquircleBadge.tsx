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

const ACCENT_GLOW: Record<SquircleAccent, string> = {
  crimson: 'from-[#ff5959]/25 via-[#f6339a]/14 to-[#8d54ff]/12',
  emerald: 'from-[#00d294]/28 via-[#3080ff]/14 to-transparent',
  violet: 'from-[#8d54ff]/28 via-[#f6339a]/15 to-[#3080ff]/10',
  cyan: 'from-[#3080ff]/28 via-[#00d294]/18 to-white/10',
  amber: 'from-[#ffb347]/28 via-[#ff5959]/14 to-transparent',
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(undefined);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [userPaused, setUserPaused] = useState(false);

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

  // Native loading="lazy" check + IntersectionObserver fallback for offscreen decorative videos
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const supportsNativeLazy =
      typeof HTMLMediaElement !== 'undefined' &&
      Object.hasOwn(HTMLMediaElement.prototype, 'loading');

    if (supportsNativeLazy) {
      setResolvedSrc(src);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          setResolvedSrc(src);
          observer.unobserve(video);
        }
      },
      { rootMargin: '200px 0px' }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [src]);

  // Sync play/pause state with user control & reduced motion
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolvedSrc) return;
    if (prefersReducedMotion || userPaused) {
      video.pause();
    } else {
      video.play().catch(() => {});
    }
  }, [prefersReducedMotion, userPaused, resolvedSrc]);

  const isPaused = prefersReducedMotion || userPaused;

  return (
    <motion.div
      whileHover={prefersReducedMotion ? undefined : { scale: 1.045, y: -3 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
      transition={SPRING_SQUIRCLE}
      className={`group relative ${s.outer} ${centered ? 'mx-auto' : ''} ${className} select-none`}
    >
      {/* Diffused colored ambient glow halo behind the squircle */}
      <motion.div
        aria-hidden="true"
        animate={
          prefersReducedMotion
            ? { opacity: 0.5, scale: 1 }
            : { opacity: [0.45, 0.72, 0.45], scale: [0.96, 1.04, 0.96] }
        }
        transition={
          prefersReducedMotion
            ? undefined
            : { duration: 4.5, repeat: Infinity, ease: 'easeInOut' }
        }
        className={`pointer-events-none absolute -inset-3 rounded-full bg-gradient-to-tr ${ACCENT_GLOW[accent]} blur-2xl group-hover:opacity-95 transition-opacity`}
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
