"use client";

import { useEffect, useRef } from "react";

/** Event-horizon reading gutter: pure CSS scroll-driven progress spine with lightweight JS fallback. Desktop only. */
export function ReadingSpine() {
  const spineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = spineRef.current;
    if (!el) return;

    const supportsNative =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "scroll()");
    if (supportsNative) return;

    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mqReduce.matches) return;

    let rafId = 0;
    const syncProgress = () => {
      rafId = 0;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      el.style.setProperty("--spine-p", ratio.toFixed(4));
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncProgress);
    };

    syncProgress();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      ref={spineRef}
      aria-hidden="true"
      className="gb-reading-spine pointer-events-none fixed left-4 top-[10vh] h-[80vh] z-30 hidden w-px xl:block"
      style={{ background: "rgb(var(--sg-ink) / 0.12)" }}
    >
      <div
        className="gb-reading-spine-fill absolute inset-0 origin-top"
        style={{
          background:
            "linear-gradient(to bottom, rgba(48, 128, 255, 0.55), rgba(0, 210, 148, 0.72), rgba(141, 84, 255, 0.75), rgb(var(--sg-ink) / 0.92))",
        }}
      />
      <span
        className="gb-reading-spine-dot absolute -left-[3px] top-0 h-[7px] w-[7px] rounded-full"
        style={{
          background: "rgb(var(--sg-ink))",
          boxShadow: "0 0 12px 3px rgba(48, 128, 255, 0.42), 0 0 8px 2px rgb(var(--sg-ink) / 0.45)",
        }}
      />
    </div>
  );
}
