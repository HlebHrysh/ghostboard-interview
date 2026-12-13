"use client";

import { useEffect, useRef, useState, type HTMLAttributes, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { motion, useMotionValue, useSpring, useReducedMotion, AnimatePresence } from "framer-motion";

interface GravitationalCardProps extends Omit<HTMLAttributes<HTMLDivElement>, "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"> {
  children: ReactNode;
  /** Max tilt in degrees. */
  tilt?: number;
  /** Local ripple on click (never doubles up with the global wave on inner buttons/links). */
  shockwave?: boolean;
  /** Always-on ember border (e.g. best-value plan). */
  ignited?: boolean;
  /** Classes for the inner content wrapper (e.g. "flex h-full flex-col justify-between"). */
  contentClassName?: string;
}

const INTERACTIVE = 'a[href],button,[role="button"],input,textarea,select';

/**
 * Event-horizon surface: frosted obsidian, 3D tidal tilt, a 1px kinetic light-wrap
 * border that follows the pointer, and a click shockwave.
 */
export function GravitationalCard({ children, className = "", tilt = 5, shockwave = true, ignited = false, contentClassName = "", ...rest }: GravitationalCardProps) {
  const reduce = useReducedMotion();
  const rx = useSpring(useMotionValue(0), { stiffness: 180, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 180, damping: 18 });
  const [hover, setHover] = useState(false);
  const [rings, setRings] = useState<{ id: number; x: number; y: number }[]>([]);
  const rectRef = useRef<DOMRect | null>(null);
  const rectDirtyRef = useRef(true);
  const rafRef = useRef<number>(0);
  const pendingMoveRef = useRef<{ x: number; y: number } | null>(null);
  const ringTimersRef = useRef<Set<number>>(new Set());
  const isCoarseRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const borderRef = useRef<HTMLSpanElement>(null);
  const glareRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    isCoarseRef.current = mq.matches;
    const onMq = () => {
      isCoarseRef.current = mq.matches;
    };
    mq.addEventListener("change", onMq);

    const markDirty = () => {
      rectDirtyRef.current = true;
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(markDirty) : null;
    if (cardRef.current) ro?.observe(cardRef.current);

    window.addEventListener("scroll", markDirty, { passive: true });
    window.addEventListener("resize", markDirty, { passive: true });
    const timers = ringTimersRef.current;
    return () => {
      mq.removeEventListener("change", onMq);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      window.removeEventListener("scroll", markDirty);
      window.removeEventListener("resize", markDirty);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const flushMove = () => {
    rafRef.current = 0;
    const pos = pendingMoveRef.current;
    const card = cardRef.current;
    if (!pos || !card) return;
    if (rectDirtyRef.current || !rectRef.current) {
      rectRef.current = card.getBoundingClientRect();
      rectDirtyRef.current = false;
    }
    const r = rectRef.current;
    if (!r || r.width <= 0 || r.height <= 0) return;

    const px = (pos.x - r.left) / r.width;
    const py = (pos.y - r.top) / r.height;
    const gx = `${(px * 100).toFixed(1)}%`;
    const gy = `${(py * 100).toFixed(1)}%`;
    if (borderRef.current) {
      borderRef.current.style.setProperty("--gx", gx);
      borderRef.current.style.setProperty("--gy", gy);
    }
    if (glareRef.current) {
      glareRef.current.style.setProperty("--gx", gx);
      glareRef.current.style.setProperty("--gy", gy);
    }
    if (!reduce && tilt > 0) {
      ry.set((px - 0.5) * 2 * tilt);
      rx.set((0.5 - py) * 2 * tilt);
    }
  };

  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || isCoarseRef.current) return;
    pendingMoveRef.current = { x: e.clientX, y: e.clientY };
    if (!rafRef.current) {
      rafRef.current = window.requestAnimationFrame(flushMove);
    }
  };
  const onLeave = () => {
    pendingMoveRef.current = null;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    setHover(false);
    rectDirtyRef.current = true;
    rx.set(0);
    ry.set(0);
  };
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!shockwave || reduce) return;
    if (e.target instanceof Element && e.target.closest(INTERACTIVE)) return;
    if (rectDirtyRef.current || !rectRef.current) {
      rectRef.current = e.currentTarget.getBoundingClientRect();
      rectDirtyRef.current = false;
    }
    const r = rectRef.current;
    const id = performance.now();
    setRings((p) => [...p, { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
    const tid = window.setTimeout(() => {
      ringTimersRef.current.delete(tid);
      setRings((p) => p.filter((q) => q.id !== id));
    }, 420);
    ringTimersRef.current.add(tid);
  };

  return (
    <motion.div
      ref={cardRef}
      {...(rest as object)}
      onPointerEnter={() => {
        setHover(true);
        rectDirtyRef.current = true;
      }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onPointerDown={onDown}
      style={{
        rotateX: tilt === 0 ? 0 : rx,
        rotateY: tilt === 0 ? 0 : ry,
        transformPerspective: tilt === 0 ? undefined : 1000,
        transformStyle: tilt === 0 ? undefined : "preserve-3d",
        willChange: hover && tilt > 0 ? "transform" : undefined,
      }}
      className={`group relative isolate overflow-hidden rounded-2xl surface-specular ${className}`}
    >
      {/* Static hairline */}
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] border border-white/[0.08]" />
      {/* Kinetic 1px Iridescent Prism light-wrap */}
      <span
        ref={borderRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 motion-reduce:transition-none"
        style={{
          opacity: ignited ? 1 : hover ? 1 : 0,
          padding: 1,
          ["--gx" as string]: "50%",
          ["--gy" as string]: "50%",
          background:
            "radial-gradient(280px circle at var(--gx) var(--gy), rgba(215, 239, 248, 0.88), rgba(48, 128, 255, 0.56) 38%, rgba(141, 84, 255, 0.36) 58%, transparent 75%)",
          WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
          maskComposite: "exclude",
        }}
      />
      {/* Interior glare */}
      <span
        ref={glareRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 motion-reduce:transition-none"
        style={{
          opacity: hover ? 1 : 0,
          ["--gx" as string]: "50%",
          ["--gy" as string]: "50%",
          background:
            "radial-gradient(360px circle at var(--gx) var(--gy), rgba(48, 128, 255, 0.09), rgba(141, 84, 255, 0.05) 38%, rgba(0, 210, 148, 0.03) 56%, transparent 72%)",
        }}
      />
      <div className={`relative z-10 ${contentClassName}`}>{children}</div>
      <AnimatePresence>
        {rings.map((r) => (
          <motion.span
            key={r.id}
            aria-hidden
            className="pointer-events-none absolute z-20 rounded-full border"
            style={{ borderColor: "rgba(56, 189, 248, 0.58)", left: r.x, top: r.y, width: 24, height: 24, marginLeft: -12, marginTop: -12 }}
            initial={{ scale: 0.2, opacity: 0.8 }}
            animate={{ scale: 14, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          />
        ))}
      </AnimatePresence>
    </motion.div>
  );
}
