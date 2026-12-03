"use client";

import React, { useEffect, useRef } from "react";

export type StripeDirection = "vertical" | "diagonal" | "horizontal" | "perspective";
export type StripeDensity = "tight" | "normal" | "sparse";

interface MonochromeStripesCanvasProps {
  density?: StripeDensity;
  direction?: StripeDirection;
  glowIntensity?: number;
  showScanlines?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export function MonochromeStripesCanvas({
  density = "normal",
  direction = "vertical",
  glowIntensity = 0.025,
  showScanlines = true,
  className = "",
  children,
}: MonochromeStripesCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (coarse || mqReduce.matches) return;

    let rafId = 0;
    const handlePointerMove = (e: PointerEvent) => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        el.style.setProperty("--mouse-x", `${x.toFixed(2)}%`);
        el.style.setProperty("--mouse-y", `${y.toFixed(2)}%`);
      });
    };

    const handleReduceChange = () => {
      if (mqReduce.matches) {
        window.removeEventListener("pointermove", handlePointerMove);
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        el.style.setProperty("--mouse-x", "50%");
        el.style.setProperty("--mouse-y", "25%");
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    mqReduce.addEventListener("change", handleReduceChange);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handlePointerMove);
      mqReduce.removeEventListener("change", handleReduceChange);
    };
  }, []);

  const gapMap: Record<StripeDensity, string> = {
    tight: "16px",
    normal: "32px",
    sparse: "56px",
  };

  const getStripePattern = () => {
    switch (direction) {
      case "diagonal":
        return "repeating-linear-gradient(45deg, rgba(215,239,248,0.022) 0px, rgba(215,239,248,0.022) 1px, transparent 1px, transparent 24px)";
      case "horizontal":
        return `repeating-linear-gradient(to bottom, rgba(215,239,248,0.018) 0px, rgba(215,239,248,0.018) 1px, transparent 1px, transparent ${gapMap[density]})`;
      case "perspective":
        return `repeating-linear-gradient(to right, rgba(215,239,248,0.024) 0px, rgba(215,239,248,0.024) 1px, transparent 1px, transparent ${gapMap[density]})`;
      case "vertical":
      default:
        return `repeating-linear-gradient(to right, rgba(215,239,248,0.024) 0px, rgba(215,239,248,0.024) 1px, transparent 1px, transparent ${gapMap[density]})`;
    }
  };

  return (
    <div
      ref={containerRef}
      style={
        {
          "--mouse-x": "50%",
          "--mouse-y": "25%",
          "--glow-opacity": glowIntensity,
        } as React.CSSProperties
      }
      className={`relative w-full overflow-x-clip gb-stripes-canvas text-[var(--text-primary)] ${className}`}
    >
      {/* Layer 1: Procedural architectural pinstripes */}
      <div
        aria-hidden="true"
        className="sg-lines pointer-events-none absolute inset-0 z-0 opacity-80"
        style={{
          backgroundImage: getStripePattern(),
          maskImage:
            "radial-gradient(circle 800px at var(--mouse-x) var(--mouse-y), black 20%, rgba(0,0,0,0.35) 60%, transparent 95%)",
          WebkitMaskImage:
            "radial-gradient(circle 800px at var(--mouse-x) var(--mouse-y), black 20%, rgba(0,0,0,0.35) 60%, transparent 95%)",
        }}
      />

      {/* Layer 2: Iridescent Prism ambient specular light cone */}
      <div
        aria-hidden="true"
        className="sg-specular-cone-pct pointer-events-none absolute inset-0 z-0"
      />

      {/* Layer 3: Architectural horizontal scanlines (subtle depth) */}
      {showScanlines && (
        <div
          aria-hidden="true"
          className="sg-lines pointer-events-none absolute inset-0 z-0 opacity-20"
          style={{
            backgroundImage:
              "linear-gradient(to bottom, rgba(215,239,248,0.045) 1px, transparent 1px)",
            backgroundSize: "100% 120px",
            maskImage:
              "linear-gradient(to bottom, transparent, black 15%, black 85%, transparent)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent, black 15%, black 85%, transparent)",
          }}
        />
      )}

      {/* Foreground Content */}
      <div className="relative z-10 w-full">{children}</div>
    </div>
  );
}
