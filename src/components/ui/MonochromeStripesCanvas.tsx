"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { usePathname } from "next/navigation";
import { isCopilotPerformanceRoute } from "@/components/ui/GhostFx";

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

const CONE_HALF_PX = 360;
const MASK_HALF_PX = 800;

const GAP_MAP: Record<StripeDensity, string> = {
  tight: "16px",
  normal: "32px",
  sparse: "56px",
};

export function MonochromeStripesCanvas({
  density = "normal",
  direction = "vertical",
  glowIntensity = 0.025,
  showScanlines = true,
  className = "",
  children,
}: MonochromeStripesCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const linesRef = useRef<HTMLDivElement>(null);
  const coneRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const isCopilot = isCopilotPerformanceRoute(pathname);

  useEffect(() => {
    const el = containerRef.current;
    const linesEl = linesRef.current;
    const coneEl = coneRef.current;
    if (!el || (!linesEl && !coneEl)) return;

    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)").matches;

    let cachedRect: DOMRect | null = null;
    let rectDirty = true;
    let isVisible = true;

    const syncDefaultPositions = () => {
      if (rectDirty || !cachedRect) {
        cachedRect = el.getBoundingClientRect();
        rectDirty = false;
      }
      if (cachedRect.width > 0 && cachedRect.height > 0) {
        const defX = Math.round(cachedRect.width * 0.5);
        const defY = Math.round(cachedRect.height * 0.25);
        if (coneEl) {
          coneEl.style.transform = `translate3d(${defX - CONE_HALF_PX}px, ${defY - CONE_HALF_PX}px, 0) scale(2)`;
        }
        if (linesEl) {
          const pos = `${defX - MASK_HALF_PX}px ${defY - MASK_HALF_PX}px`;
          linesEl.style.maskPosition = pos;
          linesEl.style.webkitMaskPosition = pos;
        }
      }
    };

    syncDefaultPositions();

    if (isCopilot || coarse || mqReduce.matches) return;

    let rafId = 0;
    let hasPointer = false;
    let lastClientX = 0;
    let lastClientY = 0;
    let committedX = -9999;
    let committedY = -9999;

    const markDirty = () => {
      rectDirty = true;
    };

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(markDirty) : null;
    ro?.observe(el);

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                isVisible = entry.isIntersecting;
                if (!isVisible && rafId) {
                  window.cancelAnimationFrame(rafId);
                  rafId = 0;
                }
              }
            },
            { rootMargin: "120px 0px" }
          )
        : null;
    io?.observe(el);

    const flush = () => {
      rafId = 0;
      if (!hasPointer || !isVisible || document.hidden) return;
      if (rectDirty || !cachedRect) {
        cachedRect = el.getBoundingClientRect();
        rectDirty = false;
      }
      if (!cachedRect || cachedRect.width <= 0 || cachedRect.height <= 0) return;

      const relX = Math.round(lastClientX - cachedRect.left);
      const relY = Math.round(lastClientY - cachedRect.top);
      if (Math.abs(relX - committedX) < 2 && Math.abs(relY - committedY) < 2) {
        return;
      }
      committedX = relX;
      committedY = relY;

      if (coneEl) {
        coneEl.style.transform = `translate3d(${relX - CONE_HALF_PX}px, ${relY - CONE_HALF_PX}px, 0) scale(2)`;
      }
      if (linesEl) {
        const pos = `${relX - MASK_HALF_PX}px ${relY - MASK_HALF_PX}px`;
        linesEl.style.maskPosition = pos;
        linesEl.style.webkitMaskPosition = pos;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || !isVisible || document.hidden) return;
      hasPointer = true;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handleScroll = () => {
      rectDirty = true;
      if (hasPointer && isVisible && !document.hidden && !rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const handleReduceChange = () => {
      if (mqReduce.matches) {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("scroll", handleScroll);
        window.removeEventListener("resize", markDirty);
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        syncDefaultPositions();
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", markDirty, { passive: true });
    mqReduce.addEventListener("change", handleReduceChange);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      io?.disconnect();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", markDirty);
      mqReduce.removeEventListener("change", handleReduceChange);
    };
  }, [isCopilot]);

  const stripePattern = useMemo(() => {
    switch (direction) {
      case "diagonal":
        return "repeating-linear-gradient(45deg, rgba(215,239,248,0.022) 0px, rgba(215,239,248,0.022) 1px, transparent 1px, transparent 24px)";
      case "horizontal":
        return `repeating-linear-gradient(to bottom, rgba(215,239,248,0.018) 0px, rgba(215,239,248,0.018) 1px, transparent 1px, transparent ${GAP_MAP[density]})`;
      case "perspective":
      case "vertical":
      default:
        return `repeating-linear-gradient(to right, rgba(215,239,248,0.024) 0px, rgba(215,239,248,0.024) 1px, transparent 1px, transparent ${GAP_MAP[density]})`;
    }
  }, [density, direction]);

  return (
    <div
      ref={containerRef}
      style={{ "--glow-opacity": glowIntensity } as React.CSSProperties}
      className={`relative w-full overflow-x-clip gb-stripes-canvas text-[var(--text-primary)] ${className}`}
    >
      {/* Isolated background layer container (zero CSS var cascade into foreground children) */}
      <div
        aria-hidden="true"
        style={{ contain: "strict" }}
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        {/* Layer 1: Procedural architectural pinstripes */}
        <div
          ref={linesRef}
          className="sg-lines pointer-events-none absolute inset-0 opacity-80"
          style={{
            contain: "strict",
            backgroundImage: stripePattern,
            maskImage:
              "radial-gradient(circle 800px at 50% 50%, black 20%, rgba(0,0,0,0.35) 60%, transparent 95%)",
            WebkitMaskImage:
              "radial-gradient(circle 800px at 50% 50%, black 20%, rgba(0,0,0,0.35) 60%, transparent 95%)",
            maskSize: "1600px 1600px",
            WebkitMaskSize: "1600px 1600px",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
            maskPosition: "calc(50vw - 800px) calc(25vh - 800px)",
            WebkitMaskPosition: "calc(50vw - 800px) calc(25vh - 800px)",
          }}
        />

        {/* Layer 2: GPU-composited Iridescent Prism ambient specular light cone */}
        <div
          ref={coneRef}
          className="sg-specular-cone-pct-sprite pointer-events-none absolute left-0 top-0"
          style={{
            transform: "translate3d(calc(50vw - 360px), calc(25vh - 360px), 0) scale(2)",
          }}
        />

        {/* Layer 3: Architectural horizontal scanlines (subtle depth) */}
        {showScanlines && (
          <div
            className="sg-lines pointer-events-none absolute inset-0 opacity-20"
            style={{
              contain: "strict",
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
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 w-full">{children}</div>
    </div>
  );
}
