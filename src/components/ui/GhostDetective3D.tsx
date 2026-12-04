'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform, useReducedMotion } from 'framer-motion';

export function BrandLogo() {
  return (
    <svg viewBox="0 0 240 54" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="w-full h-auto">
      <g transform="translate(4, 6) scale(0.42)">
        <path
          d="M 50 15 C 32 15 24 28 24 46 C 24 66 25 76 31 74 C 36 72 40 76 45 74 C 50 72 54 76 59 74 C 64 72 68 76 73 74 C 77 72 76 66 76 46 C 76 28 68 15 50 15 Z"
          fill="#f4f4f5"
          opacity="0.95"
        />
        <path d="M 12 24 C 28 18 72 18 88 24 C 92 25 89 29 79 28 C 58 25 42 25 21 28 C 11 29 8 25 12 24 Z" fill="#18181b" />
        <path d="M 28 22 C 27 10 36 2 44 4 C 48 5 52 5 56 4 C 64 2 73 10 72 22 Z" fill="#18181b" />
        <path d="M 27 20 C 40 18 60 18 73 20 L 73 23 C 60 21 40 21 27 23 Z" fill="#e4e4e7" />
        <path d="M 36 38 C 39 35 44 36 45 38" stroke="#18181b" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="62" cy="38" r="7.5" fill="#09090b" stroke="#ffffff" strokeWidth="2.2" />
        <circle cx="62" cy="38" r="2.8" fill="#ffffff" />
      </g>
      <text x="56" y="34" fill="#f4f4f5" fontSize="23" fontWeight="900" fontFamily="var(--font-mono, monospace)" letterSpacing="-0.03em">
        GHOST<tspan fill="#e4e4e7">BOARD</tspan>
      </text>
      <text x="58" y="47" fill="#a1a1aa" fontSize="9.5" fontWeight="700" fontFamily="var(--font-mono, monospace)" letterSpacing="0.16em">
        AI TELEPROMPTER & COACH
      </text>
    </svg>
  );
}

const AURA_THEMES = [
  'radial-gradient(circle, rgba(48,128,255,0.2) 0%, rgba(141,84,255,0.12) 44%, rgba(255,255,255,0.04) 62%, transparent 74%)',
  'radial-gradient(circle, rgba(0,210,148,0.18) 0%, rgba(48,128,255,0.12) 46%, transparent 74%)',
  'radial-gradient(circle, rgba(215,239,248,0.18) 0%, rgba(141,84,255,0.14) 46%, transparent 74%)',
] as const;

// ── Stealth Telemetry Wraith (Obsidian & Iridescent Prism) ──
// Pure mascot with 60 FPS GPU-composited CSS levitation, magnetic 3D cursor tracking,
// hover lift, and interactive click stealth-phase shift. Pauses automatically offscreen.
export function GhostDetective3D({ className }: { className?: string } = {}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const [hovered, setHovered] = useState(false);
  const [phasePulse, setPhasePulse] = useState(0);
  const [inView, setInView] = useState(true);
  const prefersReducedMotion = useReducedMotion();

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springConfig = { stiffness: 140, damping: 18, mass: 0.6 };
  const smoothX = useSpring(mouseX, springConfig);
  const smoothY = useSpring(mouseY, springConfig);

  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-12, 12]);
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [10, -10]);
  const shiftX = useTransform(smoothX, [-0.5, 0.5], [-12, 12]);
  const shiftY = useTransform(smoothY, [-0.5, 0.5], [-8, 8]);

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
    setHovered(true);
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
    setHovered(false);
    rectRef.current = null;
    mouseX.set(0);
    mouseY.set(0);
  };

  const handleClick = () => {
    setPhasePulse((p) => p + 1);
  };

  const auraBackground = AURA_THEMES[phasePulse % AURA_THEMES.length];

  return (
    <div
      ref={containerRef}
      data-paused={!inView ? 'true' : undefined}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      style={{ perspective: 1000 }}
      className={
        className ??
        'relative w-full h-full flex items-center justify-center cursor-pointer select-none pointer-events-auto'
      }
    >
      {/* Soft ambient aura (pure CSS compositor pulse, 0 JS rAF) */}
      <motion.div
        aria-hidden="true"
        style={{ background: auraBackground, x: shiftX, y: shiftY }}
        className={`pointer-events-none absolute w-[76%] h-[76%] rounded-full ${
          prefersReducedMotion ? 'opacity-55' : 'gb-aura-pulse'
        } ${hovered ? 'opacity-90 scale-105 transition-[opacity,transform] duration-300' : ''}`}
      />

      {/* Interactive Stealth Phase Shockwave on Click */}
      <AnimatePresence>
        {phasePulse > 0 && !prefersReducedMotion && (
          <motion.div
            key={phasePulse}
            aria-hidden="true"
            initial={{ scale: 0.55, opacity: 0.55 }}
            animate={{ scale: 1.45, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full bg-[radial-gradient(circle,rgba(48,128,255,0.24)_0%,rgba(141,84,255,0.14)_40%,transparent_72%)]"
          />
        )}
      </AnimatePresence>

      {/* 3D Cursor-Tracking + Weightless CSS Compositor Levitation */}
      <motion.div
        style={{
          x: prefersReducedMotion ? 0 : shiftX,
          y: prefersReducedMotion ? 0 : shiftY,
          rotateX: prefersReducedMotion ? 0 : rotateX,
          rotateY: prefersReducedMotion ? 0 : rotateY,
          transformStyle: 'preserve-3d',
        }}
        animate={
          phasePulse > 0 && !prefersReducedMotion
            ? {
                scale: [1, 0.94, 1.05, 1],
                opacity: [1, 0.5, 1],
              }
            : undefined
        }
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full h-full flex items-center justify-center"
      >
        <div
          data-hovered={hovered ? 'true' : 'false'}
          className={`relative w-full h-full flex flex-col items-center justify-center transition-transform duration-300 ease-out ${
            prefersReducedMotion ? '' : 'gb-mascot-float'
          } ${hovered ? 'scale-[1.03]' : ''}`}
        >
          <div className="gb-ghost-stage-frame relative w-[84%] max-w-[380px] aspect-square rounded-full flex items-center justify-center overflow-hidden">
            <Image
              src="/hero-ghost-stealth-monolith.jpg"
              alt="Ghostboard Stealth Telemetry Wraith"
              width={800}
              height={800}
              priority
              fetchPriority="high"
              draggable={false}
              style={{
                WebkitMaskImage:
                  'radial-gradient(circle at center, black 42%, rgba(0, 0, 0, 0.9) 56%, transparent 78%)',
                maskImage:
                  'radial-gradient(circle at center, black 42%, rgba(0, 0, 0, 0.9) 56%, transparent 78%)',
              }}
              className="w-full h-full object-contain rounded-full select-none"
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
