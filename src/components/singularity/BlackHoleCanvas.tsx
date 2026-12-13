"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { isCopilotPerformanceRoute } from "@/components/ui/GhostFx";
import {
  warpPoint,
  mulberry32,
  easeOutCubic,
  lineHasNearCurvature,
  computeAdaptiveGridStep,
  WAVE_MS,
  WAVE_RADIUS,
  type Mass,
  type Wave,
  type Warped,
} from "./gravity";

const INTERACTIVE = 'a[href],button:not(:disabled),[role="tab"],[role="button"],[data-shockwave],summary';
const TEXT_INPUT =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="submit"]):not([type="button"]),textarea';

export const SHOCKWAVE_EVENT = "singularity:shockwave";

/** Fire a gravitational wave from anywhere in the app. */
export function emitShockwave(x: number, y: number) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SHOCKWAVE_EVENT, { detail: { x, y } }));
}

interface CanvasProfile {
  gridSize: number;
  nearStep: number;
  farStep: number;
  maxDpr: number;
  minFrameMs: number;
  enableFocusWormhole: boolean;
  baseAlphaDark: number;
  baseAlphaLight: number;
  hotAlphaDark: number;
  hotAlphaLight: number;
}

const FULL_PROFILE: CanvasProfile = {
  gridSize: 56,
  nearStep: 18,
  farStep: 72,
  maxDpr: 1.25,
  minFrameMs: 15,
  enableFocusWormhole: true,
  baseAlphaDark: 0.024,
  baseAlphaLight: 0.06,
  hotAlphaDark: 0.095,
  hotAlphaLight: 0.18,
};

const COPILOT_PROFILE: CanvasProfile = {
  gridSize: 64,
  nearStep: 24,
  farStep: 88,
  maxDpr: 1,
  minFrameMs: 33,
  enableFocusWormhole: false,
  baseAlphaDark: 0.018,
  baseAlphaLight: 0.05,
  hotAlphaDark: 0.065,
  hotAlphaLight: 0.14,
};

/**
 * The Optimized Gravitational Canvas.
 *
 *  • Space-time grid + starfield warped by a spring-driven lens that follows the cursor
 *    (touch-drag / tilt on mobile where coarse pointer is present).
 *  • Adaptive curve sampling (`nearStep` inside lens/shockwave radius, `farStep` outside)
 *    + idle straight-line fast path + 3-bucket batched star drawing + pre-rendered glow sprite.
 *  • Two-tier profile: `full` for `/`, `/guide`, marketing pages; lightweight `copilot` mode
 *    for `/interview` that auto-freezes to 0% CPU during live audio capture.
 */
export function BlackHoleCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();
  const isCopilot = isCopilotPerformanceRoute(pathname);

  useEffect(() => {
    if (isCopilot) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const profile = isCopilot ? COPILOT_PROFILE : FULL_PROFILE;
    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    let reduce = mqReduce.matches;
    let capturing =
      isCopilot && document.documentElement.dataset.gbCapturing === "true";

    // Theme ink (rgb triplet), cached fill styles & pre-rendered cursor glow sprite
    let ink = "250,250,250";
    let paper = "0,0,0";
    let light = false;
    let starBucketStyles: [string, string, string] = [
      "rgba(250,250,250,0.11)",
      "rgba(250,250,250,0.21)",
      "rgba(250,250,250,0.32)",
    ];
    let baseStrokeStyle = "rgba(250,250,250,0.024)";
    let hotStrokeStyle = "rgba(215,239,248,0.095)";
    let waveStrokeColor = "rgb(215,239,248)";
    let lensStrokeColor = "rgb(255,255,255)";
    let lensFillColor = "rgb(0,0,0)";
    const haloStrokeColor = "rgb(215,239,248)";
    const glowSize = 220;
    const glowHalf = glowSize / 2;
    let glowSprite: HTMLCanvasElement | null = null;

    const buildThemeResources = () => {
      const cs = getComputedStyle(document.documentElement);
      ink = cs.getPropertyValue("--sg-ink").trim().split(/\s+/).join(",") || "250,250,250";
      paper = cs.getPropertyValue("--sg-paper").trim().split(/\s+/).join(",") || "0,0,0";
      light = document.documentElement.dataset.theme === "light";

      const starScale = light ? 0.72 : 1;
      starBucketStyles = [
        `rgba(${ink},${(0.11 * starScale).toFixed(3)})`,
        `rgba(${ink},${(0.21 * starScale).toFixed(3)})`,
        `rgba(${ink},${(0.32 * starScale).toFixed(3)})`,
      ];
      baseStrokeStyle = `rgba(${ink},${light ? profile.baseAlphaLight : profile.baseAlphaDark})`;
      hotStrokeStyle = light
        ? `rgba(${ink},${profile.hotAlphaLight})`
        : `rgba(215,239,248,${profile.hotAlphaDark})`;
      waveStrokeColor = light ? `rgb(${ink})` : "rgb(215,239,248)";
      lensStrokeColor = light ? `rgb(${ink})` : "rgb(255,255,255)";
      lensFillColor = `rgb(${paper})`;

      if (!glowSprite) {
        glowSprite = document.createElement("canvas");
        glowSprite.width = glowSize;
        glowSprite.height = glowSize;
      }
      const gctx = glowSprite.getContext("2d");
      if (gctx) {
        gctx.clearRect(0, 0, glowSize, glowSize);
        const grad = gctx.createRadialGradient(glowHalf, glowHalf, 0, glowHalf, glowHalf, glowHalf);
        if (light) {
          grad.addColorStop(0, `rgba(${ink},0.036)`);
          grad.addColorStop(0.38, "rgba(48,128,255,0.018)");
          grad.addColorStop(0.7, "rgba(141,84,255,0.01)");
          grad.addColorStop(1, `rgba(${ink},0)`);
          gctx.fillStyle = grad;
          gctx.fillRect(0, 0, glowSize, glowSize);
        } else {
          grad.addColorStop(0, "rgba(250,250,250,0.06)");
          grad.addColorStop(0.22, "rgba(48,128,255,0.032)");
          grad.addColorStop(0.42, "rgba(141,84,255,0.024)");
          grad.addColorStop(0.62, "rgba(0,210,148,0.014)");
          grad.addColorStop(0.8, "rgba(255,179,71,0.008)");
          grad.addColorStop(1, "rgba(0,0,0,0)");
          gctx.fillStyle = grad;
          gctx.fillRect(0, 0, glowSize, glowSize);

          gctx.beginPath();
          gctx.arc(glowHalf, glowHalf, 16, 0, Math.PI * 2);
          gctx.strokeStyle = "rgba(255,255,255,0.12)";
          gctx.lineWidth = 0.75;
          gctx.stroke();
        }
      }
    };
    buildThemeResources();

    let w = 0;
    let h = 0;
    let currentDpr = 0;
    let raf = 0;
    let resizeRaf = 0;
    let focalRaf = 0;
    let last = performance.now();
    let lastDraw = 0;
    let scrollPauseUntil = 0;
    let avgDrawMs = 0;
    let isCanvasVisible = true;
    let idleKey = "";
    const hwConcurrency = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 8 : 8;
    const isLowPowerDevice = coarse || hwConcurrency <= 4;
    const baseMinFrameMs = isLowPowerDevice ? Math.max(profile.minFrameMs, 33) : profile.minFrameMs;
    const activeNearStep = isLowPowerDevice ? Math.max(profile.nearStep, 24) : profile.nearStep;
    const activeFarStep = isLowPowerDevice ? Math.max(profile.farStep, 88) : profile.farStep;
    let adaptiveMinFrameMs = baseMinFrameMs;

    // Preallocated hot-segment buffers (zero Path2D / array allocation per frame)
    const hotX: number[] = [];
    const hotY: number[] = [];
    const hotMove: number[] = [];
    let hotLen = 0;

    // Spring state ---------------------------------------------------------
    let tx = 0;
    let ty = 0;
    let seen = false;
    let active = false;
    const lens = { x: 0, y: 0, s: 0 };
    let focalTX = 0;
    let focalTY = 0;
    let focalOn = false;
    let focusEl: HTMLElement | null = null;
    const focal = { x: 0, y: 0, s: 0 };
    const waves: Wave[] = [];

    const lensMass: Mass = { x: 0, y: 0, k: 0, r: 170 };
    const focalMass: Mass = { x: 0, y: 0, k: 0, r: 240 };
    const masses: Mass[] = [];
    const out: Warped = { x: 0, y: 0, a: 0 };

    // Stars (normalised coordinates & pre-assigned brightness bucket 0..2) -
    const rng = mulberry32(0x5eed);
    const stars = Array.from({ length: 140 }, () => {
      const b = 0.15 + rng() * 0.45;
      const bucket = b < 0.3 ? 0 : b < 0.46 ? 1 : 2;
      return { x: rng(), y: rng(), bucket };
    });
    const starBucketsX: [number[], number[], number[]] = [[], [], []];
    const starBucketsY: [number[], number[], number[]] = [[], [], []];
    let starCount = 0;

    const applySizeAndDraw = () => {
      const cappedMax = isLowPowerDevice ? 1 : profile.maxDpr;
      const dpr = Math.min(window.devicePixelRatio || 1, cappedMax);
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      if (nextW === w && nextH === h && dpr === currentDpr) return;
      w = nextW;
      h = nextH;
      currentDpr = dpr;
      idleKey = "";
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      starCount = Math.round(Math.min(stars.length, Math.max(36, (w * h) / (isCopilot ? 18000 : 14000))));
      lensMass.r = Math.max(120, Math.min(190, w * 0.18));
      draw(performance.now());
    };

    const scheduleResize = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        applySizeAndDraw();
      });
    };

    // Rendering -------------------------------------------------------------
    function draw(now: number) {
      if (!isCanvasVisible || document.hidden) return;
      const tStart = performance.now();

      masses.length = 0;
      if (!reduce && !capturing) {
        lensMass.x = lens.x;
        lensMass.y = lens.y;
        lensMass.k = (isCopilot ? 0.45 : 0.6) * lens.s;
        focalMass.x = focal.x;
        focalMass.y = focal.y;
        focalMass.k = 0.5 * focal.s;
        if (lensMass.k > 0.004) masses.push(lensMass);
        if (focalMass.k > 0.004) masses.push(focalMass);
        for (let i = waves.length - 1; i >= 0; i--) {
          if (now - waves[i].t0 >= WAVE_MS) waves.splice(i, 1);
        }
      } else {
        waves.length = 0;
      }

      const grid = profile.gridSize;
      const cols = Math.ceil(w / grid) + 1;
      const rows = Math.ceil(h / grid) + 1;
      const isIdle = masses.length === 0 && waves.length === 0;
      const nextIdleKey = isIdle ? `${w}x${h}x${currentDpr}:${light ? 1 : 0}:${starCount}` : "";
      if (isIdle && idleKey === nextIdleKey) {
        return;
      }
      idleKey = nextIdleKey;

      ctx!.clearRect(0, 0, w, h);
      ctx!.lineWidth = 1;

      if (isIdle) {
        // Zero-warp idle fast path: single straight segment per grid line
        ctx!.beginPath();
        for (let i = 0; i < cols; i++) {
          const x = i * grid;
          ctx!.moveTo(x, 0);
          ctx!.lineTo(x, h);
        }
        for (let i = 0; i < rows; i++) {
          const y = i * grid;
          ctx!.moveTo(0, y);
          ctx!.lineTo(w, y);
        }
        ctx!.strokeStyle = baseStrokeStyle;
        ctx!.stroke();

        starBucketsX[0].length = starBucketsX[1].length = starBucketsX[2].length = 0;
        starBucketsY[0].length = starBucketsY[1].length = starBucketsY[2].length = 0;
        for (let i = 0; i < starCount; i++) {
          const st = stars[i];
          starBucketsX[st.bucket].push(st.x * w);
          starBucketsY[st.bucket].push(st.y * h);
        }
        for (let b = 0; b < 3; b++) {
          const xs = starBucketsX[b];
          const ys = starBucketsY[b];
          if (xs.length === 0) continue;
          ctx!.fillStyle = starBucketStyles[b];
          for (let i = 0; i < xs.length; i++) {
            ctx!.fillRect(xs[i], ys[i], 1.2, 1.2);
          }
        }
        return;
      }

      // Active warped path with adaptive curve sampling (zero Path2D allocation)
      hotLen = 0;
      ctx!.beginPath();

      for (let pass = 0; pass < 2; pass++) {
        const vertical = pass === 0;
        const n = vertical ? cols : rows;
        const len = vertical ? h : w;
        for (let i = 0; i < n; i++) {
          const fixed = i * grid;
          const hasNear = lineHasNearCurvature(fixed, vertical, masses, waves, now);
          let prevHot = false;
          let s = 0;
          while (true) {
            const px = vertical ? fixed : s;
            const py = vertical ? s : fixed;
            warpPoint(px, py, masses, waves, now, out);
            if (s === 0) ctx!.moveTo(out.x, out.y);
            else ctx!.lineTo(out.x, out.y);
            if (out.a > 0.12) {
              hotX[hotLen] = out.x;
              hotY[hotLen] = out.y;
              hotMove[hotLen] = prevHot ? 0 : 1;
              hotLen++;
              prevHot = true;
            } else {
              prevHot = false;
            }
            if (s >= len) break;
            const step = hasNear
              ? computeAdaptiveGridStep(px, py, masses, waves, now, activeNearStep, activeFarStep)
              : activeFarStep;
            s = Math.min(len, s + step);
          }
        }
      }

      ctx!.strokeStyle = baseStrokeStyle;
      ctx!.stroke();

      if (hotLen > 0) {
        ctx!.beginPath();
        for (let i = 0; i < hotLen; i++) {
          if (hotMove[i] === 1) ctx!.moveTo(hotX[i], hotY[i]);
          else ctx!.lineTo(hotX[i], hotY[i]);
        }
        ctx!.strokeStyle = hotStrokeStyle;
        ctx!.stroke();
      }

      // Stars batched into 3 alpha buckets (zero per-star rgba allocations)
      starBucketsX[0].length = starBucketsX[1].length = starBucketsX[2].length = 0;
      starBucketsY[0].length = starBucketsY[1].length = starBucketsY[2].length = 0;
      for (let i = 0; i < starCount; i++) {
        const st = stars[i];
        warpPoint(st.x * w, st.y * h, masses, waves, now, out);
        const bucket = out.a > 0.22 ? 2 : out.a > 0.08 ? Math.min(2, st.bucket + 1) : st.bucket;
        starBucketsX[bucket].push(out.x);
        starBucketsY[bucket].push(out.y);
      }
      for (let b = 0; b < 3; b++) {
        const xs = starBucketsX[b];
        const ys = starBucketsY[b];
        if (xs.length === 0) continue;
        ctx!.fillStyle = starBucketStyles[b];
        for (let i = 0; i < xs.length; i++) {
          ctx!.fillRect(xs[i], ys[i], 1.2, 1.2);
        }
      }

      // Shockwave rings
      if (waves.length > 0) {
        ctx!.strokeStyle = waveStrokeColor;
        for (const wv of waves) {
          const rawT = (now - wv.t0) / WAVE_MS;
          if (!Number.isFinite(rawT) || rawT >= 1) continue;
          const t = Math.max(0, rawT);
          const waveRadius = WAVE_RADIUS * easeOutCubic(t);
          if (
            !Number.isFinite(waveRadius) ||
            waveRadius <= 0 ||
            !Number.isFinite(wv.x) ||
            !Number.isFinite(wv.y)
          ) {
            continue;
          }
          ctx!.globalAlpha = (1 - t) * (light ? 0.2 : 0.22);
          ctx!.beginPath();
          ctx!.arc(wv.x, wv.y, waveRadius, 0, Math.PI * 2);
          ctx!.stroke();
        }
        ctx!.globalAlpha = 1;
      }

      // Event horizon + photon ring + cached radial glow sprite at cursor
      if (lens.s > 0.02 && Number.isFinite(lens.x) && Number.isFinite(lens.y)) {
        if (glowSprite) {
          ctx!.globalAlpha = Math.max(0, Math.min(1, lens.s));
          ctx!.drawImage(glowSprite, lens.x - glowHalf, lens.y - glowHalf, glowSize, glowSize);
        }
        const radius = (isCopilot ? 6.5 : 8) * lens.s;
        if (Number.isFinite(radius) && radius > 0) {
          ctx!.globalAlpha = 1;
          ctx!.beginPath();
          ctx!.arc(lens.x, lens.y, radius, 0, Math.PI * 2);
          ctx!.fillStyle = lensFillColor;
          ctx!.fill();
          ctx!.globalAlpha = (light ? 0.35 : 0.42) * lens.s;
          ctx!.strokeStyle = lensStrokeColor;
          ctx!.stroke();

          if (!isCopilot && !light) {
            const haloRadius = radius + 2.5;
            if (Number.isFinite(haloRadius) && haloRadius > 0) {
              ctx!.globalAlpha = 0.14 * lens.s;
              ctx!.beginPath();
              ctx!.arc(lens.x, lens.y, haloRadius, 0, Math.PI * 2);
              ctx!.strokeStyle = haloStrokeColor;
              ctx!.stroke();
            }
          }
        }
        ctx!.globalAlpha = 1;
      }

      const drawCost = performance.now() - tStart;
      avgDrawMs = avgDrawMs === 0 ? drawCost : avgDrawMs * 0.8 + drawCost * 0.2;
      adaptiveMinFrameMs = avgDrawMs > 12 ? Math.max(baseMinFrameMs, 33) : baseMinFrameMs;
    }

    // Loop (sleeps when settled) -------------------------------------------
    const frame = (now: number) => {
      raf = 0;
      if (document.hidden || capturing || reduce || !isCanvasVisible) return;

      const effectiveMinMs = adaptiveMinFrameMs;
      if (effectiveMinMs > 0 && lastDraw > 0 && now - lastDraw < effectiveMinMs) {
        raf = requestAnimationFrame(frame);
        return;
      }

      const rawDt = (now - last) / 1000;
      const dt = Number.isFinite(rawDt) ? Math.max(0, Math.min(0.05, rawDt)) : 0;
      last = Math.max(last, now);
      lastDraw = now;

      const follow = 1 - Math.exp(-dt * 11);
      const fade = 1 - Math.exp(-dt * 5);

      lens.x += (tx - lens.x) * follow;
      lens.y += (ty - lens.y) * follow;
      lens.s += ((active ? 1 : 0) - lens.s) * fade;
      focal.x += (focalTX - focal.x) * follow;
      focal.y += (focalTY - focal.y) * follow;
      focal.s += ((focalOn ? 1 : 0) - focal.s) * fade;

      draw(now);

      const busy =
        Math.abs(tx - lens.x) > 0.25 ||
        Math.abs(ty - lens.y) > 0.25 ||
        Math.abs((active ? 1 : 0) - lens.s) > 0.004 ||
        Math.abs(focalTX - focal.x) > 0.25 ||
        Math.abs(focalTY - focal.y) > 0.25 ||
        Math.abs((focalOn ? 1 : 0) - focal.s) > 0.004 ||
        waves.length > 0;
      if (busy && !document.hidden && !capturing && !reduce && isCanvasVisible) {
        raf = requestAnimationFrame(frame);
      }
    };

    const wake = () => {
      if (raf || document.hidden || reduce || capturing || !isCanvasVisible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    // Input -----------------------------------------------------------------
    const aim = (x: number, y: number) => {
      if (capturing || !Number.isFinite(x) || !Number.isFinite(y)) return;
      tx = x;
      ty = y;
      if (!seen) {
        lens.x = x;
        lens.y = y;
        seen = true;
      }
      active = true;
      wake();
    };
    const onMove = (e: PointerEvent) => {
      if (!reduce && !capturing) aim(e.clientX, e.clientY);
    };
    const onDown = (e: PointerEvent) => {
      if (reduce || capturing) return;
      aim(e.clientX, e.clientY);
      const el = e.target instanceof Element ? e.target.closest(INTERACTIVE) : null;
      if (el) spawn(e.clientX, e.clientY);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") {
        active = false;
        wake();
      }
    };
    const onLeave = () => {
      active = false;
      wake();
    };
    const spawn = (x: number, y: number) => {
      if (reduce || capturing || !Number.isFinite(x) || !Number.isFinite(y)) return;
      waves.push({ x, y, t0: performance.now() });
      if (waves.length > 6) waves.shift();
      wake();
    };
    const onWave = (e: Event) => {
      const d = (e as CustomEvent<{ x: number; y: number }>).detail;
      if (d) spawn(d.x, d.y);
    };
    let lastTiltTs = 0;
    let lastTiltNx = 0;
    let lastTiltNy = 0;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (reduce || !coarse || capturing || e.gamma == null || e.beta == null) return;
      const now = performance.now();
      if (now < scrollPauseUntil || now - lastTiltTs < 66) return;
      const nx = Math.max(-1, Math.min(1, e.gamma / 40));
      const ny = Math.max(-1, Math.min(1, (e.beta - 45) / 40));
      if (Math.abs(nx - lastTiltNx) < 0.025 && Math.abs(ny - lastTiltNy) < 0.025) return;
      lastTiltTs = now;
      lastTiltNx = nx;
      lastTiltNy = ny;
      aim(w * (0.5 + nx * 0.4), h * (0.5 + ny * 0.4));
    };

    const onScrollCooldown = () => {
      scrollPauseUntil = performance.now() + 130;
    };

    // Wormhole: converge on the focused field (full mode only) ---------------
    const measureFocal = () => {
      if (!profile.enableFocusWormhole || !focusEl || !focusEl.isConnected) return;
      const r = focusEl.getBoundingClientRect();
      focalTX = r.left + r.width / 2;
      focalTY = r.top + r.height / 2;
      if (focal.s < 0.01) {
        focal.x = focalTX;
        focal.y = focalTY;
      }
      wake();
    };
    const syncFocal = () => {
      if (!profile.enableFocusWormhole || !focusEl || focalRaf) return;
      focalRaf = requestAnimationFrame(() => {
        focalRaf = 0;
        measureFocal();
      });
    };
    const onFocusIn = (e: FocusEvent) => {
      if (!profile.enableFocusWormhole) return;
      const t = e.target;
      if (reduce || !(t instanceof HTMLElement) || !t.matches(TEXT_INPUT)) return;
      focusEl = t;
      focalOn = true;
      measureFocal();
    };
    const onFocusOut = () => {
      if (!profile.enableFocusWormhole) return;
      focusEl = null;
      focalOn = false;
      wake();
    };

    const onVis = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        return;
      }
      raf = 0;
      draw(performance.now());
      wake();
    };

    const onReduce = () => {
      reduce = mqReduce.matches;
      if (reduce) {
        active = false;
        focalOn = false;
        lens.s = focal.s = 0;
        waves.length = 0;
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      }
      idleKey = "";
      draw(performance.now());
    };

    const attrObs = new MutationObserver((mutations) => {
      let themeChanged = false;
      let captureChanged = false;
      for (const m of mutations) {
        if (m.attributeName === "data-theme") themeChanged = true;
        if (m.attributeName === "data-gb-capturing") captureChanged = true;
      }
      if (themeChanged) {
        buildThemeResources();
        idleKey = "";
      }
      if (captureChanged) {
        capturing = isCopilot && document.documentElement.dataset.gbCapturing === "true";
        if (capturing) {
          if (raf) {
            cancelAnimationFrame(raf);
            raf = 0;
          }
          active = false;
          lens.s = 0;
          waves.length = 0;
          idleKey = "";
        }
      }
      if (themeChanged || captureChanged) {
        draw(performance.now());
      }
    });
    attrObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-gb-capturing"],
    });

    let visObs: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      visObs = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          isCanvasVisible = entry.isIntersecting;
          if (!isCanvasVisible) {
            if (raf) {
              cancelAnimationFrame(raf);
              raf = 0;
            }
          } else {
            draw(performance.now());
            wake();
          }
        }
      });
      visObs.observe(canvas);
    }

    applySizeAndDraw();
    window.addEventListener("resize", scheduleResize, { passive: true });
    if (profile.enableFocusWormhole) {
      window.addEventListener("scroll", syncFocal, { passive: true });
      document.addEventListener("focusin", onFocusIn);
      document.addEventListener("focusout", onFocusOut);
    }
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    window.addEventListener("blur", onLeave);
    window.addEventListener(SHOCKWAVE_EVENT, onWave);
    if (coarse) {
      window.addEventListener("scroll", onScrollCooldown, { passive: true });
      window.addEventListener("deviceorientation", onTilt, { passive: true });
    }
    document.documentElement.addEventListener("pointerleave", onLeave, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    mqReduce.addEventListener("change", onReduce);

    return () => {
      attrObs.disconnect();
      visObs?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (focalRaf) cancelAnimationFrame(focalRaf);
      window.removeEventListener("resize", scheduleResize);
      if (profile.enableFocusWormhole) {
        window.removeEventListener("scroll", syncFocal);
        document.removeEventListener("focusin", onFocusIn);
        document.removeEventListener("focusout", onFocusOut);
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onLeave);
      window.removeEventListener(SHOCKWAVE_EVENT, onWave);
      if (coarse) {
        window.removeEventListener("scroll", onScrollCooldown);
        window.removeEventListener("deviceorientation", onTilt);
      }
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
      mqReduce.removeEventListener("change", onReduce);
    };
  }, [isCopilot]);

  if (isCopilot) return null;

  return <canvas ref={ref} aria-hidden className="cosmic-field" />;
}
