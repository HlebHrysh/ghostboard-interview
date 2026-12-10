import type * as THREE from 'three';

/**
 * Reaction choreography IDs for the "Astral Phantom" ghost.
 *
 * - `veil-bloom`  : the spectral mantle and shoulder petals unfurl outward, hem lifts, halo widens.
 * - `soul-flare`  : the suspended soul core ignites, gyroscopic rings spin up, runes flash.
 * - `astral-scan` : a luminous scan band sweeps top→bottom over mask + mantle while the gaze sweeps.
 * - `phase-shift` : the phantom dematerialises (dissolve shimmer) and rematerialises mid-spin.
 */
export type GhostReaction = 'veil-bloom' | 'soul-flare' | 'astral-scan' | 'phase-shift';

export interface GhostEngineCallbacks {
  onReady?: () => void;
  onReaction?: (reaction: GhostReaction) => void;
  onContextLost?: () => void;
}

export interface GhostEngineOptions {
  reducedMotion?: boolean;
  callbacks?: GhostEngineCallbacks;
}

export interface GhostSceneController {
  setPointer: (nx: number, ny: number, inside: boolean) => void; // nx, ny in [-1, 1]
  triggerReaction: (reaction?: GhostReaction) => void;
  setHovering: (hovering: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setVisible: (visible: boolean) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

/* ──────────────────────────────────────────────────────────────────────────
 * GHOST RIG CONTRACT (geometry.ts / shaders.ts → GhostSceneEngine.ts)
 * ────────────────────────────────────────────────────────────────────────── */

/**
 * One shared uniform object bound into EVERY ghost shader/material.
 * The engine only writes `.value` each frame (never reassigns the objects) → zero allocations.
 * All continuous motion (cloth flow, hem flutter, petal float, ring spin, rune pulse,
 * eye blink/gaze, core shimmer, billboarding) runs on the GPU from these values.
 */
export interface GhostUniforms {
  /** Seconds, monotonically increasing (scale by motion yourself or rely on uMotion). */
  uTime: THREE.IUniform<number>;
  /** 0..1 smoothed hover / attention (brightens rims, eyes, runes). */
  uHover: THREE.IUniform<number>;
  /** 0..1 generic reaction envelope (rune flash, rim surge). Rise fast, decay smooth. */
  uReactionPulse: THREE.IUniform<number>;
  /** 0..1 scan band position top→bottom for `astral-scan`; keep at 0 when idle (band hidden at 0 and 1). */
  uScanProgress: THREE.IUniform<number>;
  /** 0..1 mantle/petal unfurl amount for `veil-bloom`. */
  uBloom: THREE.IUniform<number>;
  /** 0..1 dematerialise amount for `phase-shift` (0 = solid, 1 = mostly dissolved shimmer). */
  uPhase: THREE.IUniform<number>;
  /** Soul-core energy: 1 = idle, up to ~3 during `soul-flare` (glow + ring spin speed). */
  uCoreEnergy: THREE.IUniform<number>;
  /** 0 = eyes open, 1 = fully closed (blink). */
  uBlink: THREE.IUniform<number>;
  /** Pupil/iris gaze offset, each axis in [-1, 1] (x right, y up). */
  uGaze: THREE.IUniform<THREE.Vector2>;
  /** Eye emission colour (linear). Mutate via `.value.set(...)` / `.lerp(...)`, never replace. */
  uEyeColor: THREE.IUniform<THREE.Color>;
  /** Eye expression: 0 neutral almond, +1 wide/round (alert), -1 serene smile-arc squint. */
  uEyeMood: THREE.IUniform<number>;
  /** Motion amplitude 0..1 (set ~0.15 for prefers-reduced-motion). */
  uMotion: THREE.IUniform<number>;
  /** Global materialise fade 0..1 (intro fade-in). */
  uFade: THREE.IUniform<number>;
}

/** World-ish anchor points (in `rig.root` local space) for particle emitters / lights. */
export interface GhostAnchors {
  headCenter: THREE.Vector3;
  eyeCenter: THREE.Vector3;
  coreCenter: THREE.Vector3;
  haloCenter: THREE.Vector3;
  /** Approx. y of the mantle hem (wisps trail below this). */
  hemY: number;
  /** Approx. silhouette half-width at the shoulders. */
  shoulderHalfWidth: number;
}

export interface GhostRigStats {
  triangles: number;
  drawCalls: number;
}

/**
 * Handles returned by `buildGhostRig()`. Engine animates TRANSFORMS of these groups
 * (float, sway, gaze, spins) + writes `uniforms`. Never mutates vertex buffers.
 *
 * Hierarchy:
 *   root
 *   ├─ body            (mantle outer + inner + ribbon wisps + hood trim; sway/lean pivot at y≈0.3)
 *   │   └─ soulCore    (crystal + gyro rings + billboard aura; pivot = anchors.coreCenter)
 *   ├─ head            (mask + eyes; pivot = anchors.headCenter; rotate x/y ≤ ±0.3 rad for gaze)
 *   ├─ halo            (astrolabe crown behind the cowl; pivot = anchors.haloCenter; rotate z / scale)
 *   └─ shoulders       (InstancedMesh of spectral petals; animated in shader, splay via uBloom)
 */
export interface GhostRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  halo: THREE.Group;
  soulCore: THREE.Group;
  eyes: THREE.Mesh;
  coreCrystal: THREE.Mesh;
  shoulders: THREE.InstancedMesh;
  uniforms: GhostUniforms;
  anchors: GhostAnchors;
  stats: GhostRigStats;
  /** Disposes every geometry / material / texture the rig created (not the envMap). */
  dispose: () => void;
}

export interface GhostRigOptions {
  /** PMREM texture from `createStudioEnvMap(renderer).texture` (also fine to set scene.environment). */
  envMap?: THREE.Texture | null;
  /** 'low' reduces tessellation (~55%) for small/mobile canvases. Default 'high'. */
  quality?: 'high' | 'low';
}

export type BuildGhostRig = (options?: GhostRigOptions) => GhostRig;
export type CreateStudioEnvMap = (renderer: THREE.WebGLRenderer) => THREE.WebGLRenderTarget;
