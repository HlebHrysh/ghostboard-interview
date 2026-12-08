'use client';

import React, { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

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
    'radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(141,84,255,0.14) 44%, rgba(0,210,148,0.06) 62%, transparent 74%)',
  emerald:
    'radial-gradient(circle, rgba(0,210,148,0.24) 0%, rgba(48,128,255,0.12) 44%, transparent 74%)',
  violet:
    'radial-gradient(circle, rgba(141,84,255,0.24) 0%, rgba(56,189,248,0.14) 46%, transparent 74%)',
  cyan:
    'radial-gradient(circle, rgba(56,189,248,0.24) 0%, rgba(0,210,148,0.14) 44%, rgba(141,84,255,0.08) 60%, transparent 74%)',
  amber:
    'radial-gradient(circle, rgba(56,189,248,0.20) 0%, rgba(141,84,255,0.12) 48%, transparent 74%)',
};

const ACCENT_RING: Record<SquircleAccent, string> = {
  crimson: 'group-hover:border-[#38bdf8]/45',
  emerald: 'group-hover:border-[#00d294]/45',
  violet: 'group-hover:border-[#8d54ff]/45',
  cyan: 'group-hover:border-[#38bdf8]/45',
  amber: 'group-hover:border-[#38bdf8]/45',
};

const SIZE_CLASSES: Record<
  SquircleSize,
  { outer: string; radiusOuter: string; radiusInner: string }
> = {
  sm: {
    outer: 'w-16 h-16 sm:w-[74px] sm:h-[74px]',
    radiusOuter: 'rounded-[20px]',
    radiusInner: 'rounded-[18.5px]',
  },
  md: {
    outer: 'w-20 h-20 sm:w-24 sm:h-24',
    radiusOuter: 'rounded-[24px]',
    radiusInner: 'rounded-[22.5px]',
  },
  lg: {
    outer: 'w-28 h-28 sm:w-32 sm:h-32',
    radiusOuter: 'rounded-[28px]',
    radiusInner: 'rounded-[26.5px]',
  },
  hero: {
    outer: 'w-28 h-28 sm:w-36 sm:h-36',
    radiusOuter: 'rounded-[2rem] sm:rounded-[2.25rem]',
    radiusInner: 'rounded-[calc(2rem-1.5px)] sm:rounded-[calc(2.25rem-1.5px)]',
  },
};

const SPRING_SQUIRCLE = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

function resolveEmblemKind(src: string): 'money' | 'book' | 'headphones' | 'ghost' {
  const lower = src.toLowerCase();
  if (lower.includes('money') || lower.includes('pricing')) return 'money';
  if (lower.includes('book') || lower.includes('guide')) return 'book';
  if (lower.includes('headphone') || lower.includes('audio')) return 'headphones';
  return 'ghost';
}

export function SpatialSquircleBadge({
  src,
  accent = 'cyan',
  size = 'hero',
  className = '',
  centered = false,
  monochrome = false,
}: SpatialSquircleBadgeProps) {
  const s = SIZE_CLASSES[size];
  const uid = useId().replace(/:/g, '');
  const prefersReducedMotion = useReducedMotion();
  const kind = resolveEmblemKind(src);

  const gradId = `gb-sq-grad-${uid}`;
  const strokeA = monochrome ? '#FAFAFA' : '#38bdf8';
  const strokeB = monochrome ? '#d4d4d8' : '#00d294';
  const strokeC = monochrome ? '#a1a1aa' : '#8d54ff';

  return (
    <motion.div
      whileHover={prefersReducedMotion ? undefined : { scale: 1.045, y: -3 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
      transition={SPRING_SQUIRCLE}
      className={`group relative ${s.outer} ${centered ? 'mx-auto' : ''} ${className} select-none`}
    >
      {/* Pre-softened radial glow halo (zero CSS filter blur cost, zero 10MB video download) */}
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
          className={`relative w-full h-full ${s.radiusInner} overflow-hidden bg-[#050507] shadow-[inset_0_1px_1px_rgba(255,255,255,0.22)] border border-white/[0.08] flex items-center justify-center`}
        >
          {/* Subtle internal radial prism glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(56,189,248,0.16),transparent_55%),radial-gradient(circle_at_75%_80%,rgba(141,84,255,0.14),transparent_58%)]"
          />

          <svg
            viewBox="0 0 96 96"
            fill="none"
            aria-hidden="true"
            className={`relative z-10 w-[64%] h-[64%] transition-transform duration-500 ${
              prefersReducedMotion ? '' : 'group-hover:scale-105'
            }`}
          >
            <defs>
              <linearGradient id={gradId} x1="12" y1="12" x2="84" y2="84" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={strokeA} />
                <stop offset="52%" stopColor={strokeB} />
                <stop offset="100%" stopColor={strokeC} />
              </linearGradient>
            </defs>

            {kind === 'money' && (
              <>
                <polygon
                  points="48,14 78,34 66,80 30,80 18,34"
                  fill="rgba(255,255,255,0.03)"
                  stroke={`url(#${gradId})`}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <path
                  d="M18 34 L78 34 M48 14 L36 34 L48 80 L60 34 Z"
                  stroke={`url(#${gradId})`}
                  strokeWidth="1.6"
                  strokeOpacity="0.72"
                  strokeLinejoin="round"
                />
                <circle cx="48" cy="48" r="4.5" fill="#FAFAFA" />
              </>
            )}

            {kind === 'book' && (
              <>
                <path
                  d="M48 16 L76 28 V50 C76 66 64 78 48 83 C32 78 20 66 20 50 V28 Z"
                  fill="rgba(255,255,255,0.03)"
                  stroke={`url(#${gradId})`}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <path
                  d="M37 49 L45 57 L60 40"
                  stroke="#FAFAFA"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            )}

            {kind === 'headphones' && (
              <>
                <rect x="20" y="42" width="6" height="16" rx="3" fill={strokeA} />
                <rect x="31" y="30" width="6" height="36" rx="3" fill={strokeB} />
                <rect x="42" y="20" width="6" height="56" rx="3" fill="#FAFAFA" />
                <rect x="53" y="28" width="6" height="40" rx="3" fill={strokeC} />
                <rect x="64" y="38" width="6" height="22" rx="3" fill={strokeA} />
                <rect x="75" y="45" width="4" height="10" rx="2" fill={strokeB} opacity="0.8" />
              </>
            )}

            {kind === 'ghost' && (
              <>
                <path
                  d="M48 16 C31 16 22 29 22 47 V74 C26 71 31 75 36 72 C41 69 45 75 48 72 C51 75 55 69 60 72 C65 75 70 71 74 74 V47 C74 29 65 16 48 16 Z"
                  fill="rgba(255,255,255,0.04)"
                  stroke={`url(#${gradId})`}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <circle cx="39" cy="43" r="3.5" fill="#FAFAFA" />
                <circle cx="57" cy="43" r="5" fill="#050507" stroke={`url(#${gradId})`} strokeWidth="2.2" />
                <circle cx="57" cy="43" r="2" fill="#FAFAFA" />
              </>
            )}
          </svg>

          {/* Top-edge specular sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.12] via-transparent to-black/35"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${s.radiusInner} ring-1 ring-inset ring-white/[0.08]`}
          />
        </div>
      </div>
    </motion.div>
  );
}
