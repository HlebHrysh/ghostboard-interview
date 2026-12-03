"use client";

import React, { useEffect, useRef } from "react";

export type SubpagePattern = "horizon" | "blueprint" | "spine" | "telemetry" | "fracture" | "dots";

interface SubpageStripesContainerProps {
  pattern?: SubpagePattern;
  className?: string;
  glowIntensity?: number;
  interactive?: boolean;
  children: React.ReactNode;
}

export function SubpageStripesContainer({
  pattern = "blueprint",
  className = "",
  glowIntensity = 0.025,
  interactive = true,
  children,
}: SubpageStripesContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !interactive) return;

    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (coarse || mqReduce.matches) return;

    let rafId = 0;
    let lastX = 0;
    let lastY = 0;

    const flush = () => {
      rafId = 0;
      el.style.setProperty("--cursor-x", `${lastX}px`);
      el.style.setProperty("--cursor-y", `${lastY}px`);
    };

    const handlePointerMove = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handleReduceChange = () => {
      if (mqReduce.matches) {
        window.removeEventListener("pointermove", handlePointerMove);
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        el.style.removeProperty("--cursor-x");
        el.style.removeProperty("--cursor-y");
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    mqReduce.addEventListener("change", handleReduceChange);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handlePointerMove);
      mqReduce.removeEventListener("change", handleReduceChange);
    };
  }, [interactive]);

  const getBackgroundStyle = (): React.CSSProperties => {
    switch (pattern) {
      case "horizon":
        return {
          backgroundImage: `
            linear-gradient(to right, rgba(215,239,248,0.022) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(176,199,217,0.015) 1px, transparent 1px)
          `,
          backgroundSize: "24px 64px",
          maskImage:
            "radial-gradient(circle 800px at var(--cursor-x, 50vw) var(--cursor-y, 30vh), black 30%, transparent 90%)",
          WebkitMaskImage:
            "radial-gradient(circle 800px at var(--cursor-x, 50vw) var(--cursor-y, 30vh), black 30%, transparent 90%)",
        };
      case "spine":
        return {
          backgroundImage:
            "repeating-linear-gradient(to right, rgba(215,239,248,0.018) 0px, rgba(215,239,248,0.018) 1px, transparent 1px, transparent 48px)",
          maskImage:
            "linear-gradient(to right, black 20%, rgba(0,0,0,0.5) 70%, transparent 95%)",
          WebkitMaskImage:
            "linear-gradient(to right, black 20%, rgba(0,0,0,0.5) 70%, transparent 95%)",
        };
      case "telemetry":
      case "dots":
        return {
          backgroundImage: `
            radial-gradient(circle, rgba(215,239,248,0.032) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(176,199,217,0.015) 1px, transparent 1px)
          `,
          backgroundSize: "16px 16px, 100% 32px",
        };
      case "fracture":
        return {
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(215,239,248,0.02) 0px, rgba(215,239,248,0.02) 1px, transparent 2px, transparent 8px)",
          maskImage:
            "radial-gradient(ellipse 70% 60% at 50% 50%, black 20%, transparent 80%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 70% 60% at 50% 50%, black 20%, transparent 80%)",
        };
      case "blueprint":
      default:
        return {
          backgroundImage: `
            linear-gradient(to right, rgba(215,239,248,0.024) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(176,199,217,0.02) 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
          maskImage:
            "radial-gradient(circle 700px at var(--cursor-x, 50vw) var(--cursor-y, 28vh), black 25%, transparent 85%)",
          WebkitMaskImage:
            "radial-gradient(circle 700px at var(--cursor-x, 50vw) var(--cursor-y, 28vh), black 25%, transparent 85%)",
        };
    }
  };

  return (
    <div
      ref={containerRef}
      style={{ "--sg-glow": glowIntensity } as React.CSSProperties}
      className={`relative w-full min-h-screen bg-transparent text-[var(--text-primary)] overflow-x-clip ${className}`}
    >
      {/* Viewport-bound procedural hairline grid (zero full-page GPU texture allocation) */}
      <div
        aria-hidden="true"
        className="sg-lines pointer-events-none fixed inset-0 z-0 opacity-80 transition-opacity duration-500"
        style={getBackgroundStyle()}
      />

      {/* Viewport-bound Iridescent Prism specular pointer light cone */}
      <div
        aria-hidden="true"
        className="sg-specular-cone pointer-events-none fixed inset-0 z-0 opacity-65"
      />

      {/* Foreground Content */}
      <div className="relative z-10 w-full">{children}</div>
    </div>
  );
}
