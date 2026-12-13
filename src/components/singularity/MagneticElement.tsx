"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { motion, useMotionValue, useSpring, type MotionValue } from "framer-motion";
import { magneticOffset } from "./gravity";

interface MagneticElementProps {
  children: ReactNode;
  className?: string;
  /** Halo around the element (px) in which attraction starts. */
  radius?: number;
  /** 0‥1 fraction of the pointer offset the element follows. */
  strength?: number;
  maxPull?: number;
}

interface MagneticEntry {
  el: HTMLElement;
  x: MotionValue<number>;
  y: MotionValue<number>;
  radius: number;
  strength: number;
  maxPull: number;
  visible: boolean;
  rectDirty: boolean;
  baseRect: { cx: number; cy: number; hw: number; hh: number } | null;
}

const entries = new Map<HTMLElement, MagneticEntry>();
let sharedIo: IntersectionObserver | null = null;
let sharedRo: ResizeObserver | null = null;
let listenersAttached = false;
let sharedRaf = 0;
let lastPtrX = 0;
let lastPtrY = 0;
let hasActivePtr = false;

function resetEntry(entry: MagneticEntry) {
  if (entry.x.get() !== 0) entry.x.set(0);
  if (entry.y.get() !== 0) entry.y.set(0);
}

function flushSharedMagnetic() {
  sharedRaf = 0;
  if (!hasActivePtr || document.hidden) return;

  // Phase 1: Batch ALL DOM rect reads before any Framer Motion writes (zero layout thrash)
  for (const entry of entries.values()) {
    if (!entry.visible) continue;
    if (entry.rectDirty || !entry.baseRect) {
      const r = entry.el.getBoundingClientRect();
      entry.baseRect = {
        cx: r.left + r.width * 0.5 - entry.x.get(),
        cy: r.top + r.height * 0.5 - entry.y.get(),
        hw: r.width * 0.5,
        hh: r.height * 0.5,
      };
      entry.rectDirty = false;
    }
  }

  // Phase 2: Compute offsets & write MotionValues
  for (const entry of entries.values()) {
    if (!entry.visible || !entry.baseRect) continue;
    const o = magneticOffset(
      lastPtrX,
      lastPtrY,
      entry.baseRect.cx,
      entry.baseRect.cy,
      entry.baseRect.hw,
      entry.baseRect.hh,
      entry.radius,
      entry.strength,
      entry.maxPull
    );
    if (o.x !== entry.x.get()) entry.x.set(o.x);
    if (o.y !== entry.y.get()) entry.y.set(o.y);
  }
}

function onSharedPointerMove(e: PointerEvent) {
  if (e.pointerType === "touch" || document.hidden) return;
  hasActivePtr = true;
  lastPtrX = e.clientX;
  lastPtrY = e.clientY;
  if (!sharedRaf) {
    sharedRaf = window.requestAnimationFrame(flushSharedMagnetic);
  }
}

function invalidateAllRects() {
  for (const entry of entries.values()) {
    entry.rectDirty = true;
  }
}

function resetAllEntries() {
  hasActivePtr = false;
  if (sharedRaf) {
    window.cancelAnimationFrame(sharedRaf);
    sharedRaf = 0;
  }
  for (const entry of entries.values()) {
    resetEntry(entry);
  }
}

function ensureSharedObservers() {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;

  if (typeof IntersectionObserver !== "undefined") {
    sharedIo = new IntersectionObserver(
      (list) => {
        for (const item of list) {
          const entry = entries.get(item.target as HTMLElement);
          if (!entry) continue;
          entry.visible = item.isIntersecting;
          if (!item.isIntersecting) {
            entry.rectDirty = true;
            resetEntry(entry);
          }
        }
      },
      { rootMargin: "80px 0px" }
    );
  }

  if (typeof ResizeObserver !== "undefined") {
    sharedRo = new ResizeObserver((list) => {
      for (const item of list) {
        const entry = entries.get(item.target as HTMLElement);
        if (entry) entry.rectDirty = true;
      }
    });
  }

  window.addEventListener("pointermove", onSharedPointerMove, { passive: true });
  window.addEventListener("scroll", invalidateAllRects, { passive: true });
  window.addEventListener("resize", invalidateAllRects, { passive: true });
  window.addEventListener("blur", resetAllEntries);
  document.addEventListener("mouseleave", resetAllEntries);
}

function teardownSharedObserversIfEmpty() {
  if (entries.size > 0 || !listenersAttached) return;
  listenersAttached = false;
  hasActivePtr = false;
  if (sharedRaf) {
    window.cancelAnimationFrame(sharedRaf);
    sharedRaf = 0;
  }
  sharedIo?.disconnect();
  sharedIo = null;
  sharedRo?.disconnect();
  sharedRo = null;
  window.removeEventListener("pointermove", onSharedPointerMove);
  window.removeEventListener("scroll", invalidateAllRects);
  window.removeEventListener("resize", invalidateAllRects);
  window.removeEventListener("blur", resetAllEntries);
  document.removeEventListener("mouseleave", resetAllEntries);
}

/** Wraps any control; it gently falls toward the cursor inside a 40px halo. Fine pointers only. */
export function MagneticElement({ children, className = "inline-flex", radius = 40, strength = 0.35, maxPull = 14 }: MagneticElementProps) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 220, damping: 16, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 220, damping: 16, mass: 0.4 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mq = window.matchMedia("(pointer: coarse), (prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    ensureSharedObservers();
    const entry: MagneticEntry = {
      el,
      x,
      y,
      radius,
      strength,
      maxPull,
      visible: sharedIo ? false : true,
      rectDirty: true,
      baseRect: null,
    };
    entries.set(el, entry);
    sharedIo?.observe(el);
    sharedRo?.observe(el);

    const onMqChange = () => {
      if (mq.matches) {
        resetEntry(entry);
        entries.delete(el);
        sharedIo?.unobserve(el);
        sharedRo?.unobserve(el);
        teardownSharedObserversIfEmpty();
      }
    };
    mq.addEventListener("change", onMqChange);

    return () => {
      mq.removeEventListener("change", onMqChange);
      entries.delete(el);
      sharedIo?.unobserve(el);
      sharedRo?.unobserve(el);
      resetEntry(entry);
      teardownSharedObserversIfEmpty();
    };
  }, [radius, strength, maxPull, x, y]);

  return (
    <motion.div ref={ref} data-magnetic style={{ x: sx, y: sy, willChange: "transform" }} className={className}>
      {children}
    </motion.div>
  );
}
