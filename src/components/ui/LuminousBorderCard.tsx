"use client";

import React, { useEffect, useRef } from "react";

interface LuminousBorderCardProps {
  children: React.ReactNode;
  className?: string;
  badge?: string;
  animated?: boolean;
}

export const LuminousBorderCard = React.memo(function LuminousBorderCard({
  children,
  className = "",
  badge,
  animated = true,
}: LuminousBorderCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || !animated) return;

    let isIntersecting = true;
    const syncPaused = () => {
      const paused = !isIntersecting || document.hidden;
      if (paused) el.setAttribute("data-paused", "true");
      else el.removeAttribute("data-paused");
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            isIntersecting = entry.isIntersecting;
            syncPaused();
          }
        },
        { rootMargin: "120px 0px" }
      );
      io.observe(el);
    }

    document.addEventListener("visibilitychange", syncPaused);
    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", syncPaused);
    };
  }, [animated]);

  return (
    <div
      ref={cardRef}
      className={`group relative overflow-hidden rounded-2xl bg-white/[0.04] p-px transition-shadow duration-300 hover:shadow-[0_0_40px_rgba(48,128,255,0.14),0_0_24px_rgba(141,84,255,0.12)] ${className}`}
    >
      {/* Animated rotating Iridescent Prism border beam (sized to cover card diagonal without 3x overscan) */}
      {animated && (
        <div
          aria-hidden="true"
          style={{ width: "240%", aspectRatio: "1", left: "50%", top: "50%", translate: "-50% -50%" }}
          className="pointer-events-none absolute z-0 opacity-55 transition-opacity duration-500 group-hover:opacity-100 animate-border-spin"
        >
          <div
            className="w-full h-full"
            style={{
              background:
                "conic-gradient(from 0deg at 50% 50%, transparent 0deg, transparent 215deg, rgba(255,89,89,0.72) 248deg, rgba(255,179,71,0.72) 272deg, rgba(0,210,148,0.82) 298deg, rgba(48,128,255,0.85) 324deg, rgba(141,84,255,0.85) 342deg, rgba(246,51,154,0.78) 354deg, transparent 360deg)",
            }}
          />
        </div>
      )}

      {/* Crystalline micro-border */}
      <div className="absolute inset-0 z-[1] rounded-2xl border border-[var(--gb-border-subtle)] pointer-events-none group-hover:border-[var(--gb-border-highlight)] transition-colors" />

      {/* Obsidian glass card body */}
      <div className="relative z-[2] h-full w-full rounded-[15px] bg-[#09090b] shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.16)] p-6 sm:p-8 flex flex-col justify-between">
        {badge && (
          <div className="mb-4 inline-flex items-center gap-1.5 self-start rounded-full border border-[var(--gb-border-highlight)] bg-white/[0.06] px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-zinc-100">
            <span className="h-1.5 w-1.5 rounded-full bg-[#00d294] animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            <span>{badge}</span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
});
