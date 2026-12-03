"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function isCopilotPerformanceRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === "/interview" ||
    pathname.startsWith("/interview/") ||
    pathname === "/companion" ||
    pathname.startsWith("/companion/")
  );
}

/**
 * Global interaction layer: cursor spotlight on cards, magnetic buttons,
 * and a top scroll-progress bar (driven by native CSS scroll-timeline where supported).
 */
export function GhostFx() {
  const barRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const skipFx = isCopilotPerformanceRoute(pathname);

  useEffect(() => {
    if (skipFx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bar = barRef.current;
    const supportsScrollTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "scroll()");

    let pendingMove: PointerEvent | null = null;
    let rafId = 0;

    const flushMove = () => {
      rafId = 0;
      const e = pendingMove;
      pendingMove = null;
      if (!e) return;
      const t = e.target as HTMLElement | null;
      const card = t?.closest<HTMLElement>(
        '.spotlight, .gb-card, .bento-card, .liquid-glass-card, .stealth-card, .spotlight-card-wrapper, .gb-iridescent-card'
      );
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
      if (reduce) return;
      const btn = t?.closest<HTMLElement>("[data-magnetic]");
      if (btn) {
        const r = btn.getBoundingClientRect();
        btn.style.setProperty("--tx", `${(e.clientX - r.left - r.width / 2) * 0.08}px`);
        btn.style.setProperty("--ty", `${(e.clientY - r.top - r.height / 2) * 0.1}px`);
      }
    };

    const onMove = (e: PointerEvent) => {
      pendingMove = e;
      if (!rafId) {
        rafId = requestAnimationFrame(flushMove);
      }
    };
    const onLeave = (e: PointerEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-magnetic]");
      btn?.style.removeProperty("--tx");
      btn?.style.removeProperty("--ty");
    };

    let scrollRaf = 0;
    const onScroll = () => {
      if (!bar || scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const h = document.documentElement;
        bar.style.setProperty("--p", String(h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)));
      });
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onLeave, { passive: true });
    if (!supportsScrollTimeline) {
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onLeave);
      if (!supportsScrollTimeline) {
        window.removeEventListener("scroll", onScroll);
      }
    };
  }, [skipFx]);

  if (skipFx) return null;

  return <div ref={barRef} className="gp-progress" aria-hidden="true" />;
}
