"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { usePathname } from "next/navigation";
import { isCopilotPerformanceRoute } from "@/components/ui/GhostFx";

export type SubpagePattern = "horizon" | "blueprint" | "spine" | "telemetry" | "fracture" | "dots";

interface SubpageStripesContainerProps {
  pattern?: SubpagePattern;
  className?: string;
  glowIntensity?: number;
  interactive?: boolean;
  children: React.ReactNode;
}

const CONE_HALF_PX = 320;
const MASK_HALF_HORIZON = 800;
const MASK_HALF_BLUEPRINT = 700;

export function SubpageStripesContainer({
  pattern = "blueprint",
  className = "",
  glowIntensity = 0.025,
  interactive = true,
  children,
}: SubpageStripesContainerProps) {
  const linesRef = useRef<HTMLDivElement>(null);
  const coneRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const isCopilot = isCopilotPerformanceRoute(pathname);
  const usesCursorMask = pattern === "horizon" || pattern === "blueprint";
  const maskHalf = pattern === "horizon" ? MASK_HALF_HORIZON : MASK_HALF_BLUEPRINT;

  useEffect(() => {
    const linesEl = linesRef.current;
    const coneEl = coneRef.current;
    if ((!linesEl && !coneEl) || !interactive || isCopilot) return;

    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (coarse || mqReduce.matches) return;

    let rafId = 0;
    let lastX = 0;
    let lastY = 0;
    let committedX = -9999;
    let committedY = -9999;
    let maskX = -9999;
    let maskY = -9999;
    let lastMaskTs = 0;

    const flush = () => {
      rafId = 0;
      if (document.hidden) return;
      if (Math.abs(lastX - committedX) < 2 && Math.abs(lastY - committedY) < 2) {
        return;
      }
      committedX = lastX;
      committedY = lastY;

      if (coneEl) {
        coneEl.style.transform = `translate3d(${lastX - CONE_HALF_PX}px, ${lastY - CONE_HALF_PX}px, 0) scale(2)`;
      }
      if (usesCursorMask && linesEl) {
        const now = performance.now();
        if (
          now - lastMaskTs >= 40 &&
          (Math.abs(lastX - maskX) >= 10 || Math.abs(lastY - maskY) >= 10)
        ) {
          lastMaskTs = now;
          maskX = lastX;
          maskY = lastY;
          const pos = `${lastX - maskHalf}px ${lastY - maskHalf}px`;
          linesEl.style.maskPosition = pos;
          linesEl.style.webkitMaskPosition = pos;
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || document.hidden) return;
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
        if (linesEl && usesCursorMask) {
          const defPos = `calc(50vw - ${maskHalf}px) calc(28vh - ${maskHalf}px)`;
          linesEl.style.maskPosition = defPos;
          linesEl.style.webkitMaskPosition = defPos;
        }
        if (coneEl) {
          coneEl.style.removeProperty("transform");
        }
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    mqReduce.addEventListener("change", handleReduceChange);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handlePointerMove);
      mqReduce.removeEventListener("change", handleReduceChange);
    };
  }, [interactive, isCopilot, usesCursorMask, maskHalf]);

  const backgroundStyle = useMemo((): React.CSSProperties => {
    switch (pattern) {
      case "horizon":
        return {
          contain: "strict",
          backgroundImage: `
            linear-gradient(to right, rgba(215,239,248,0.022) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(176,199,217,0.015) 1px, transparent 1px)
          `,
          backgroundSize: "24px 64px",
          maskImage:
            "radial-gradient(circle 800px at 50% 50%, black 30%, transparent 90%)",
          WebkitMaskImage:
            "radial-gradient(circle 800px at 50% 50%, black 30%, transparent 90%)",
          maskSize: "1600px 1600px",
          WebkitMaskSize: "1600px 1600px",
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
          maskPosition: "calc(50vw - 800px) calc(30vh - 800px)",
          WebkitMaskPosition: "calc(50vw - 800px) calc(30vh - 800px)",
        };
      case "spine":
        return {
          contain: "strict",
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
          contain: "strict",
          backgroundImage: `
            radial-gradient(circle, rgba(215,239,248,0.032) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(176,199,217,0.015) 1px, transparent 1px)
          `,
          backgroundSize: "16px 16px, 100% 32px",
        };
      case "fracture":
        return {
          contain: "strict",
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
          contain: "strict",
          backgroundImage: `
            linear-gradient(to right, rgba(215,239,248,0.024) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(176,199,217,0.02) 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
          maskImage:
            "radial-gradient(circle 700px at 50% 50%, black 25%, transparent 85%)",
          WebkitMaskImage:
            "radial-gradient(circle 700px at 50% 50%, black 25%, transparent 85%)",
          maskSize: "1400px 1400px",
          WebkitMaskSize: "1400px 1400px",
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
          maskPosition: "calc(50vw - 700px) calc(28vh - 700px)",
          WebkitMaskPosition: "calc(50vw - 700px) calc(28vh - 700px)",
        };
    }
  }, [pattern]);

  return (
    <div
      className={`relative w-full min-h-screen bg-transparent text-[var(--text-primary)] overflow-x-clip ${className}`}
    >
      {/* Viewport-bound procedural hairline grid (isolated leaf node, zero parent style cascade) */}
      <div
        ref={linesRef}
        aria-hidden="true"
        className="sg-lines pointer-events-none fixed inset-0 z-0 opacity-80 transition-opacity duration-500"
        style={backgroundStyle}
      />

      {/* GPU-composited Iridescent Prism specular pointer light cone (0ms paint, translate3d only) */}
      <div
        aria-hidden="true"
        style={{ "--sg-glow": glowIntensity, contain: "strict" } as React.CSSProperties}
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-65"
      >
        <div
          ref={coneRef}
          className="sg-specular-cone-sprite pointer-events-none absolute left-0 top-0"
          style={{
            transform: "translate3d(calc(50vw - 320px), calc(28vh - 320px), 0) scale(2)",
          }}
        />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 w-full">{children}</div>
    </div>
  );
}
