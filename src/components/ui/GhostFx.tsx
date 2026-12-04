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

const CARD_SELECTOR =
  '.spotlight, .gb-card, .bento-card, .liquid-glass-card, .stealth-card, .spotlight-card-wrapper, .gb-iridescent-card';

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
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const bar = barRef.current;
    const supportsScrollTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "scroll()");

    let pendingMove: PointerEvent | null = null;
    let rafId = 0;
    let scrollPauseUntil = 0;

    let cachedCard: HTMLElement | null = null;
    let cachedCardRect: DOMRect | null = null;
    let cachedBtn: HTMLElement | null = null;
    let cachedBtnRect: DOMRect | null = null;

    const invalidateRects = () => {
      cachedCardRect = null;
      cachedBtnRect = null;
      scrollPauseUntil = performance.now() + 120;
    };

    const flushMove = () => {
      rafId = 0;
      const e = pendingMove;
      pendingMove = null;
      if (!e || performance.now() < scrollPauseUntil) return;
      const t = e.target as HTMLElement | null;
      const card = t?.closest<HTMLElement>(CARD_SELECTOR) ?? null;
      if (card && !card.classList.contains("bento-spotlight-card")) {
        if (card !== cachedCard || !cachedCardRect) {
          cachedCard = card;
          cachedCardRect = card.getBoundingClientRect();
        }
        card.style.setProperty("--mx", `${e.clientX - cachedCardRect.left}px`);
        card.style.setProperty("--my", `${e.clientY - cachedCardRect.top}px`);
      } else {
        cachedCard = null;
        cachedCardRect = null;
      }

      if (reduce) return;
      const btn = t?.closest<HTMLElement>("[data-magnetic]") ?? null;
      if (btn) {
        if (btn !== cachedBtn || !cachedBtnRect) {
          cachedBtn = btn;
          cachedBtnRect = btn.getBoundingClientRect();
        }
        btn.style.setProperty("--tx", `${(e.clientX - cachedBtnRect.left - cachedBtnRect.width / 2) * 0.08}px`);
        btn.style.setProperty("--ty", `${(e.clientY - cachedBtnRect.top - cachedBtnRect.height / 2) * 0.1}px`);
      } else {
        cachedBtn = null;
        cachedBtnRect = null;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pendingMove = e;
      if (!rafId) {
        rafId = requestAnimationFrame(flushMove);
      }
    };
    const onLeave = (e: PointerEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-magnetic]");
      if (btn) {
        btn.style.removeProperty("--tx");
        btn.style.removeProperty("--ty");
        if (btn === cachedBtn) {
          cachedBtn = null;
          cachedBtnRect = null;
        }
      }
    };

    let scrollRaf = 0;
    const onScrollBar = () => {
      if (!bar || scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const h = document.documentElement;
        bar.style.setProperty("--p", String(h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)));
      });
    };

    if (!coarse) {
      document.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerout", onLeave, { passive: true });
      window.addEventListener("scroll", invalidateRects, { passive: true });
      window.addEventListener("resize", invalidateRects, { passive: true });
    }
    if (!supportsScrollTimeline) {
      onScrollBar();
      window.addEventListener("scroll", onScrollBar, { passive: true });
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      if (!coarse) {
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerout", onLeave);
        window.removeEventListener("scroll", invalidateRects);
        window.removeEventListener("resize", invalidateRects);
      }
      if (!supportsScrollTimeline) {
        window.removeEventListener("scroll", onScrollBar);
      }
    };
  }, [skipFx]);

  if (skipFx) return null;

  return <div ref={barRef} className="gp-progress" aria-hidden="true" />;
}
