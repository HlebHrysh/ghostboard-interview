import React from 'react';

/** Shared motion physics for the whole Interview HUD. */
export const SPRING = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

/** Glass surface used by every major HUD pane. */
export const PANE =
  'relative flex min-h-0 flex-col overflow-hidden rounded-[22px] border border-white/[0.08] bg-[#0a0b0e]/80 backdrop-blur-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.07),0_30px_60px_-30px_rgba(0,0,0,0.9)]';

export const EYEBROW = 'text-[11px] font-mono font-semibold uppercase tracking-[0.18em]';

export function fmtTime(secs: number): string {
  const m = Math.floor(secs / 60)
    .toString()
    .padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function Kbd({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <kbd className={`gb-kbd ${className}`}>{children}</kbd>;
}

export type RefineKey = 'shorter' | 'simpler' | 'code' | 're_angle';
