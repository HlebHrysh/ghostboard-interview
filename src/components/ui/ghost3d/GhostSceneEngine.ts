import * as THREE from 'three';
import { buildGhostRig, createRadialGlowTexture, createStudioEnvMap } from './geometry';
import { AstralParticleSystem, type AstralParticleUpdate } from './particles';
import type { GhostReaction, GhostRig, GhostSceneController, GhostEngineOptions } from './types';

export type {
  GhostEngineCallbacks,
  GhostEngineOptions,
  GhostReaction,
  GhostSceneController,
} from './types';

/* ────────────────────────────────────────────────────────────────────────────
 * Constants
 * ──────────────────────────────────────────────────────────────────────────── */

const REACTION_CYCLE: readonly GhostReaction[] = [
  'veil-bloom',
  'soul-flare',
  'astral-scan',
  'phase-shift',
];

const REACTION_DURATIONS: Record<GhostReaction, number> = {
  'veil-bloom': 1.45,
  'soul-flare': 1.3,
  'astral-scan': 1.65,
  'phase-shift': 1.55,
};

/** Vertical extent of the sculpture (wisp tips → halo crest) in rig space. */
const CONTENT_TOP = 1.5;
const CONTENT_BOTTOM = -1.34;
const CONTENT_HALF_WIDTH = 1.18;
const CONTENT_CENTER_Y = (CONTENT_TOP + CONTENT_BOTTOM) * 0.5;
/** Fraction of the stage the ghost should fill (72–80% target). */
const FILL_RATIO = 0.76;
const CAMERA_FOV = 34;
const GROUND_Y = -1.28;

/* ────────────────────────────────────────────────────────────────────────────
 * Allocation-free math helpers
 * ──────────────────────────────────────────────────────────────────────────── */

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smooth01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) * 0.5;
}

/** Attack/release envelope over normalized progress p: fast ease-out rise, smooth fall. */
function envelope(p: number, attack: number): number {
  if (p <= 0 || p >= 1) return 0;
  if (p < attack) return easeOutCubic(p / attack);
  return 1 - smooth01((p - attack) / (1 - attack));
}

/** Exponential smoothing factor that is frame-rate independent. */
function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** Semi-implicit damped spring (state lives on the instance → zero allocations per step). */
class Spring {
  x = 0;
  v = 0;
  constructor(
    private readonly stiffness: number,
    private readonly damping: number
  ) {}
  step(target: number, dt: number): number {
    this.v += ((target - this.x) * this.stiffness - this.v * this.damping) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

/* ────────────────────────────────────────────────────────────────────────────
 * Engine
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Mounts the interactive "Astral Phantom" Three.js scene onto a canvas.
 * - Zero allocations inside the render loop (all scratch objects pre-allocated).
 * - Zero per-frame vertex uploads: motion is group transforms + shader uniforms only.
 * - RAF halts when off-screen or the tab is hidden; reduced-motion honored.
 */
export function createGhostScene(
  canvas: HTMLCanvasElement,
  options: GhostEngineOptions = {}
): GhostSceneController {
  const callbacks = options.callbacks ?? {};
  let reducedMotion = Boolean(options.reducedMotion);

  // ── 1. RENDERER / SCENE / CAMERA ─────────────────────────────────────────
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();

  let stageWidth = Math.max(canvas.clientWidth || 380, 1);
  let stageHeight = Math.max(canvas.clientHeight || 380, 1);

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, stageWidth / stageHeight, 0.1, 40);
  let cameraDistance = 6;
  let viewHalfHeight = 1.8;
  let viewHalfWidth = 1.8;
  let adaptiveMaxDpr = 2;
  let activeDpr = 1;
  let slowFrameCount = 0;

  const computeTargetDpr = () => {
    const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const isSmallOrLowPower =
      stageWidth < 480 ||
      (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4);
    const baseCap = isSmallOrLowPower ? 1.5 : 2;
    return Math.min(raw, baseCap, adaptiveMaxDpr);
  };

  const applyDpr = () => {
    activeDpr = computeTargetDpr();
    renderer.setPixelRatio(activeDpr);
  };

  /** Fit the whole sculpture (wisps → halo, petals) into FILL_RATIO of the stage. */
  const frameCamera = () => {
    const aspect = stageWidth / stageHeight;
    camera.aspect = aspect;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV * 0.5));
    const neededHalfH = (CONTENT_TOP - CONTENT_BOTTOM) * 0.5 / FILL_RATIO;
    const neededHalfW = CONTENT_HALF_WIDTH / FILL_RATIO;
    const halfH = Math.max(neededHalfH, neededHalfW / aspect);
    cameraDistance = halfH / tanHalf;
    viewHalfHeight = halfH;
    viewHalfWidth = halfH * aspect;
    camera.position.set(0, CONTENT_CENTER_Y, cameraDistance);
    camera.lookAt(0, CONTENT_CENTER_Y, 0);
    camera.updateProjectionMatrix();
  };

  applyDpr();
  renderer.setSize(stageWidth, stageHeight, false);
  frameCamera();

  // ── 2. ENVIRONMENT (procedural PMREM studio — zero network) ─────────────
  let envTarget = createStudioEnvMap(renderer);
  scene.environment = envTarget.texture;

  // ── 3. LIGHTING — minimalist 3-point + dual rim, zero shadow maps ───────
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x07080a, 0.55);
  const keyLight = new THREE.DirectionalLight(0xf5f7ff, 2.1);
  keyLight.position.set(-2.4, 3.4, 4.2);
  const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.55);
  fillLight.position.set(2.8, 0.6, 3.2);
  const cyanRim = new THREE.DirectionalLight(0x38bdf8, 2.2);
  cyanRim.position.set(3.2, 1.6, -2.6);
  const violetRim = new THREE.DirectionalLight(0x8b5cf6, 1.8);
  violetRim.position.set(-3.2, 0.9, -2.4);
  const coreLight = new THREE.PointLight(0x8bd8ff, 1.2, 3.2, 2);
  scene.add(hemiLight, keyLight, fillLight, cyanRim, violetRim, coreLight);

  // ── 4. GHOST RIG ─────────────────────────────────────────────────────────
  const rig: GhostRig = buildGhostRig({
    envMap: envTarget.texture,
    quality: Math.min(stageWidth, stageHeight) < 420 ? 'low' : 'high',
  });
  scene.add(rig.root);
  const U = rig.uniforms;
  const anchors = rig.anchors;

  // Rest poses captured once so animation is always applied as deltas around sculpted pivots.
  const rootBaseY = rig.root.position.y;
  const rootBaseRotY = rig.root.rotation.y;
  const bodyBaseRotX = rig.body.rotation.x;
  const bodyBaseRotY = rig.body.rotation.y;
  const bodyBaseRotZ = rig.body.rotation.z;
  const headBaseRotX = rig.head.rotation.x;
  const headBaseRotY = rig.head.rotation.y;
  const headBaseRotZ = rig.head.rotation.z;
  const shouldersBaseY = rig.shoulders.position.y;
  const shouldersBaseRotY = rig.shoulders.rotation.y;
  const shouldersBaseRotZ = rig.shoulders.rotation.z;
  const haloBaseY = rig.halo.position.y;
  const haloBaseRotX = rig.halo.rotation.x;
  const haloBaseRotY = rig.halo.rotation.y;
  const haloBaseRotZ = rig.halo.rotation.z;
  const haloBaseScale = rig.halo.scale.x || 1;
  const coreBaseY = rig.soulCore.position.y;
  const crystalBaseRotY = rig.coreCrystal.rotation.y;

  coreLight.position.set(anchors.coreCenter.x, anchors.coreCenter.y + rootBaseY, anchors.coreCenter.z + 0.35);

  // ── 5. LEVITATION GROUND HALO (single additive quad) ────────────────────
  const groundTexture = createRadialGlowTexture(
    128,
    'rgba(125,211,252,0.85)',
    'rgba(139,92,246,0.28)',
    'rgba(8,9,10,0)'
  );
  const groundGeo = new THREE.PlaneGeometry(2.6, 2.6);
  const groundMat = new THREE.MeshBasicMaterial({
    map: groundTexture,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.55,
    toneMapped: false,
  });
  const groundHalo = new THREE.Mesh(groundGeo, groundMat);
  groundHalo.rotation.x = -Math.PI / 2;
  groundHalo.position.set(0, GROUND_Y, 0);
  groundHalo.renderOrder = -1;
  scene.add(groundHalo);

  // ── 6. GPU PARTICLES (1 draw call) ──────────────────────────────────────
  const particles = new AstralParticleSystem(
    Math.min(stageWidth, stageHeight) < 420 ? 220 : 360,
    anchors.coreCenter
  );
  scene.add(particles.points);
  const syncParticleViewport = () => {
    particles.setViewport(stageHeight * renderer.getPixelRatio());
  };
  syncParticleViewport();

  // ── 7. PRE-ALLOCATED SCRATCH STATE ──────────────────────────────────────
  // Three.js ColorManagement is enabled by default, so hex constructors already convert sRGB → linear.
  const eyeBase = new THREE.Color(0x67e8f9);
  const eyePearl = new THREE.Color(0xf1f5ff);
  const eyeViolet = new THREE.Color(0xa78bfa);
  const eyeCyan = new THREE.Color(0x38bdf8);
  const eyeTarget = new THREE.Color();
  U.uEyeColor.value.copy(eyeBase);

  const particleState: AstralParticleUpdate = {
    pointerX: 0,
    pointerY: 0,
    pointerEnergy: 0,
    hover: 0,
    converge: 0,
    fade: reducedMotion ? 1 : 0.14,
    reducedMotion,
  };

  // Pointer
  let targetPtrX = 0;
  let targetPtrY = 0;
  let pointerInside = false;
  let smoothPtrX = 0;
  let smoothPtrY = 0;
  let prevPtrX = 0;
  let prevPtrY = 0;
  let pointerEnergy = 0;
  let isHovering = false;
  let hoverBlend = 0;

  // Springs: gaze (primary), body / halo / petals / core (secondary inertial lag)
  const gazeX = new Spring(120, 17);
  const gazeY = new Spring(120, 17);
  const bodyX = new Spring(26, 7.5);
  const bodyY = new Spring(26, 7.5);
  const haloX = new Spring(14, 4.2);
  const haloY = new Spring(14, 4.2);
  const coreSwing = new Spring(32, 5.5);
  const swayZ = new Spring(40, 8);

  // Organic blink + micro-saccades
  let nextBlinkAt = 1.6 + Math.random() * 2.5;
  let blinkStart = -10;
  let doubleBlinkPending = false;
  let nextSaccadeAt = 0.6;
  let saccadeX = 0;
  let saccadeY = 0;

  // Reactions
  let activeReaction: GhostReaction | null = null;
  let reactionTime = 0;
  let reactionCycleIndex = 0;
  let phaseBurstFired = false;
  let flareBurstFired = false;
  let haloSpin = 0;
  let coreSpin = 0;

  // Lifecycle
  let rafId = 0;
  let lastTime = 0;
  let elapsed = 0;
  let fade = reducedMotion ? 1 : 0.14;
  let motion = reducedMotion ? 0 : 1;
  let isVisible = true;
  let isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
  let isDisposed = false;
  let isContextLost = false;

  U.uFade.value = fade;
  U.uMotion.value = motion;

  const shouldRun = () =>
    isVisible && !isDocumentHidden && !isDisposed && !isContextLost && !reducedMotion;

  const renderStaticPose = () => {
    if (!isVisible || isDocumentHidden || isDisposed || isContextLost) return;
    U.uMotion.value = 0;
    U.uFade.value = 1;
    U.uHover.value = isHovering ? 1 : 0;
    U.uBloom.value = 0;
    U.uReactionPulse.value = 0;
    U.uScanProgress.value = 0;
    U.uPhase.value = 0;
    U.uCoreEnergy.value = 1 + (isHovering ? 0.25 : 0);
    U.uBlink.value = 0;
    U.uEyeMood.value = 0;
    U.uEyeColor.value.copy(eyeBase);
    U.uGaze.value.set(0, 0);

    rig.root.position.y = rootBaseY;
    rig.root.rotation.y = rootBaseRotY;
    rig.body.rotation.set(bodyBaseRotX, bodyBaseRotY, bodyBaseRotZ);
    rig.head.rotation.set(headBaseRotX, headBaseRotY, headBaseRotZ);
    rig.shoulders.position.y = shouldersBaseY;
    rig.shoulders.rotation.y = shouldersBaseRotY;
    rig.shoulders.rotation.z = shouldersBaseRotZ;
    rig.halo.position.y = haloBaseY;
    rig.halo.rotation.set(haloBaseRotX, haloBaseRotY, haloBaseRotZ);
    rig.halo.scale.set(haloBaseScale, haloBaseScale, haloBaseScale);
    rig.soulCore.position.y = coreBaseY;
    rig.coreCrystal.rotation.y = crystalBaseRotY;
    groundHalo.scale.set(1, 1, 1);
    groundMat.opacity = 0.5 + (isHovering ? 0.12 : 0);
    camera.position.set(0, CONTENT_CENTER_Y, cameraDistance);
    camera.lookAt(0, CONTENT_CENTER_Y, 0);

    particles.setCore(anchors.coreCenter.x, anchors.coreCenter.y + rootBaseY, anchors.coreCenter.z);
    particleState.pointerX = 0;
    particleState.pointerY = CONTENT_CENTER_Y;
    particleState.pointerEnergy = 0;
    particleState.hover = isHovering ? 1 : 0;
    particleState.converge = 0;
    particleState.fade = 1;
    particleState.reducedMotion = true;
    particles.update(0, particleState);

    renderer.render(scene, camera);
  };

  const startLoop = () => {
    if (rafId || !shouldRun()) return;
    lastTime = 0;
    slowFrameCount = 0;
    rafId = requestAnimationFrame(tick);
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  // ── 8. ANIMATION LOOP (zero allocations) ────────────────────────────────
  function tick(now: number) {
    rafId = 0;
    if (!shouldRun()) return;

    const rawDt = lastTime ? (now - lastTime) / 1000 : 1 / 60;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    elapsed += dt;

    // Global motion scale & intro materialize
    motion += ((reducedMotion ? 0.15 : 1) - motion) * damp(5, dt);
    fade = Math.min(1, fade + dt * (reducedMotion ? 10 : 1.25));
    U.uMotion.value = motion;
    U.uFade.value = smooth01(fade);
    U.uTime.value = elapsed;

    // ── Pointer smoothing & velocity ─────────────────────────────────────
    const ptrK = damp(reducedMotion ? 4 : 9, dt);
    smoothPtrX += (targetPtrX - smoothPtrX) * ptrK;
    smoothPtrY += (targetPtrY - smoothPtrY) * ptrK;
    const invDt = dt > 1e-4 ? 1 / dt : 0;
    const velX = (smoothPtrX - prevPtrX) * invDt;
    const velY = (smoothPtrY - prevPtrY) * invDt;
    prevPtrX = smoothPtrX;
    prevPtrY = smoothPtrY;
    const speed = Math.sqrt(velX * velX + velY * velY);
    const energyTarget = pointerInside ? clamp(0.35 + speed * 0.22, 0, 1) : clamp(speed * 0.08, 0, 0.3);
    pointerEnergy += (energyTarget - pointerEnergy) * damp(energyTarget > pointerEnergy ? 8 : 2.2, dt);

    hoverBlend += ((isHovering ? 1 : 0) - hoverBlend) * damp(6, dt);
    U.uHover.value = hoverBlend;

    // ── Reaction choreography ────────────────────────────────────────────
    let bloom = 0;
    let pulse = 0;
    let coreEnergy = 1;
    let scan = 0;
    let phase = 0;
    let mood = 0;
    let eyeMix = 0;
    let gazeSweep = 0;
    let rootSpin = 0;
    let lift = 0;
    let haloScaleBoost = 0;
    let haloSpinBoost = 0;
    let converge = 0;
    let forcedBlink = 0;
    const rm = reducedMotion;

    if (activeReaction) {
      reactionTime += dt;
      const dur = REACTION_DURATIONS[activeReaction];
      const p = reactionTime / dur;

      if (p >= 1) {
        activeReaction = null;
      } else if (activeReaction === 'veil-bloom') {
        // Mantle + petals unfurl, halo widens, serene smile, pearl eyes
        const e = envelope(p, 0.32);
        bloom = e;
        pulse = e * 0.55;
        mood = -0.6 * e;
        eyeMix = e;
        eyeTarget.copy(eyePearl);
        lift = (rm ? 0.02 : 0.09) * e;
        haloScaleBoost = (rm ? 0.04 : 0.12) * e;
      } else if (activeReaction === 'soul-flare') {
        // Soul core ignites → shockwave of embers, violet gaze, slight recoil
        const e = envelope(p, 0.16);
        coreEnergy = 1 + (rm ? 0.8 : 2) * e;
        pulse = e;
        mood = 0.3 * e;
        eyeMix = e;
        eyeTarget.copy(eyeViolet);
        haloSpinBoost = (rm ? 0.6 : 3.2) * e;
        lift = -(rm ? 0.01 : 0.04) * e;
        if (!flareBurstFired && p > 0.08) {
          flareBurstFired = true;
          particles.triggerBurst(0.95);
        }
      } else if (activeReaction === 'astral-scan') {
        // Luminous band sweeps top→bottom while gaze surveys left→right
        scan = easeInOutCubic(clamp((p - 0.05) / 0.85, 0, 1));
        if (p > 0.92) scan = 0;
        const e = envelope(p, 0.2);
        mood = 0.5 * e;
        pulse = 0.35 * e;
        eyeMix = e;
        eyeTarget.copy(eyeCyan);
        gazeSweep = Math.sin(p * Math.PI * 2) * (rm ? 0.25 : 0.9) * e;
        haloSpinBoost = (rm ? 0.8 : 4.5) * e;
        particles.triggerFlash(0.25 * e);
      } else {
        // phase-shift: dematerialize, full turn while ethereal, rematerialize with a burst
        const e = Math.sin(clamp(p, 0, 1) * Math.PI);
        phase = rm ? e * 0.45 : e;
        rootSpin = rm ? 0 : Math.PI * 2 * easeInOutCubic(clamp((p - 0.08) / 0.8, 0, 1));
        // Embers implode into the core while ethereal, then snap outward on rematerialize
        const gather = p < 0.5 ? easeInOutCubic(p / 0.5) : 1 - smooth01((p - 0.5) / 0.12);
        converge = (rm ? 0.2 : 0.65) * gather;
        pulse = 0.4 * e;
        eyeMix = 0.6 * e;
        eyeTarget.copy(eyePearl);
        const bp = (p - 0.45) / 0.12;
        forcedBlink = bp > 0 && bp < 1 ? Math.sin(bp * Math.PI) : 0;
        if (!phaseBurstFired && p > 0.52) {
          phaseBurstFired = true;
          particles.triggerBurst(0.7);
        }
      }
    }

    U.uBloom.value = bloom;
    U.uReactionPulse.value = pulse;
    U.uCoreEnergy.value = coreEnergy + hoverBlend * 0.25;
    U.uScanProgress.value = scan;
    U.uPhase.value = phase;
    U.uEyeMood.value += (mood - U.uEyeMood.value) * damp(10, dt);
    U.uEyeColor.value.copy(eyeBase);
    if (eyeMix > 0) U.uEyeColor.value.lerp(eyeTarget, eyeMix);

    // ── Organic blinking ─────────────────────────────────────────────────
    if (elapsed >= nextBlinkAt) {
      blinkStart = elapsed;
      if (doubleBlinkPending) {
        doubleBlinkPending = false;
        nextBlinkAt = elapsed + 2.4 + Math.random() * 3.6;
      } else if (Math.random() < 0.18) {
        doubleBlinkPending = true;
        nextBlinkAt = elapsed + 0.26;
      } else {
        nextBlinkAt = elapsed + 2.4 + Math.random() * 3.6;
      }
    }
    const bt = (elapsed - blinkStart) / 0.17;
    // Asymmetric lid: fast close, slower open
    const blink = bt >= 0 && bt < 1 ? (bt < 0.4 ? smooth01(bt / 0.4) : 1 - smooth01((bt - 0.4) / 0.6)) : 0;
    U.uBlink.value = Math.max(blink, forcedBlink);

    // ── Micro-saccades (tiny held gaze jitters) ──────────────────────────
    if (elapsed >= nextSaccadeAt) {
      const amp = rm ? 0 : pointerInside ? 0.035 : 0.07;
      saccadeX = (Math.random() * 2 - 1) * amp;
      saccadeY = (Math.random() * 2 - 1) * amp * 0.6;
      nextSaccadeAt = elapsed + 0.35 + Math.random() * 1.4;
    }

    // ── Gaze (primary spring) ────────────────────────────────────────────
    const idleWanderX = pointerInside ? 0 : Math.sin(elapsed * 0.31) * 0.12 * motion;
    const idleWanderY = pointerInside ? 0 : Math.sin(elapsed * 0.23 + 1.3) * 0.06 * motion;
    const gTargetX = clamp(smoothPtrX + idleWanderX + gazeSweep, -1, 1);
    const gTargetY = clamp(smoothPtrY + idleWanderY, -1, 1);
    const gx = gazeX.step(gTargetX, dt);
    const gy = gazeY.step(gTargetY, dt);
    U.uGaze.value.set(clamp(gx + saccadeX, -1, 1), clamp(gy + saccadeY, -1, 1));

    rig.head.rotation.y = headBaseRotY + gx * 0.3;
    rig.head.rotation.x = headBaseRotX - gy * 0.2;
    rig.head.rotation.z = headBaseRotZ - gx * 0.04;

    // ── Secondary inertial lag (body → halo → core) ──────────────────────
    const bx = bodyX.step(gx, dt);
    const by = bodyY.step(gy, dt);
    const hx = haloX.step(bx, dt);
    const hy = haloY.step(by, dt);
    const sz = swayZ.step(clamp(-velX * 0.05, -0.12, 0.12) * motion, dt);

    const floatY = Math.sin(elapsed * 1.15) * 0.065 * motion + Math.sin(elapsed * 0.53 + 0.7) * 0.025 * motion;

    rig.root.position.y = rootBaseY + floatY + lift;
    rig.root.rotation.y = rootBaseRotY + rootSpin + bx * 0.1;

    rig.body.rotation.y = bodyBaseRotY + bx * 0.12;
    rig.body.rotation.x = bodyBaseRotX - by * 0.06 + Math.sin(elapsed * 0.9) * 0.015 * motion;
    rig.body.rotation.z = bodyBaseRotZ + sz + Math.sin(elapsed * 0.7 + 0.4) * 0.02 * motion;

    rig.shoulders.rotation.y = shouldersBaseRotY + bx * 0.08;
    rig.shoulders.rotation.z = shouldersBaseRotZ + sz * 0.6;
    rig.shoulders.position.y = shouldersBaseY + Math.sin(elapsed * 1.15 - 0.6) * 0.02 * motion;

    haloSpin += dt * (0.12 * motion + haloSpinBoost);
    rig.halo.rotation.z = haloBaseRotZ + haloSpin;
    rig.halo.rotation.x = haloBaseRotX - hy * 0.14;
    rig.halo.rotation.y = haloBaseRotY + hx * 0.18;
    rig.halo.position.y = haloBaseY + Math.sin(elapsed * 1.15 - 0.9) * 0.03 * motion;
    const hs = haloBaseScale * (1 + haloScaleBoost + hoverBlend * 0.02);
    rig.halo.scale.set(hs, hs, hs);

    const cs = coreSwing.step(-floatY * 2.2 + lift * -1.5, dt);
    coreSpin += dt * (0.5 + (coreEnergy - 1) * 2.4) * motion;
    rig.soulCore.position.y = coreBaseY + cs * 0.25;
    rig.coreCrystal.rotation.y = crystalBaseRotY + coreSpin;

    // ── Light choreography ──────────────────────────────────────────────
    keyLight.position.x = -2.4 + smoothPtrX * 1.4;
    keyLight.position.y = 3.4 + smoothPtrY * 0.9;
    cyanRim.intensity = 2.0 + Math.max(0, smoothPtrX) * 0.8 + scan * 1.4 + hoverBlend * 0.3;
    violetRim.intensity = 1.6 + Math.max(0, -smoothPtrX) * 0.8 + (coreEnergy - 1) * 0.9;
    coreLight.intensity = 0.9 + (coreEnergy - 1) * 2.2 + hoverBlend * 0.35;
    coreLight.position.y = anchors.coreCenter.y + rig.root.position.y;
    coreLight.color.copy(U.uEyeColor.value);

    // Ground halo breathes inversely with levitation height
    const gs = 1 - floatY * 1.4 - lift * 1.2 + hoverBlend * 0.06 + (coreEnergy - 1) * 0.08;
    groundHalo.scale.set(gs, gs, 1);
    groundMat.opacity = (0.5 + hoverBlend * 0.12 + pulse * 0.2) * (1 - phase * 0.6) * U.uFade.value;

    // ── Particles (zero allocations — reuses pre-allocated particleState) ──
    particles.setCore(anchors.coreCenter.x, anchors.coreCenter.y + rig.root.position.y, anchors.coreCenter.z);
    particleState.pointerX = smoothPtrX * viewHalfWidth;
    particleState.pointerY = CONTENT_CENTER_Y + smoothPtrY * viewHalfHeight;
    particleState.pointerEnergy = pointerEnergy;
    particleState.hover = hoverBlend;
    particleState.converge = converge;
    particleState.fade = U.uFade.value;
    particleState.reducedMotion = reducedMotion;
    particles.update(dt, particleState);

    // Subtle camera parallax (lookAt reuses three's internal scratch → no alloc)
    camera.position.x = smoothPtrX * 0.12 * motion;
    camera.position.y = CONTENT_CENTER_Y + smoothPtrY * 0.08 * motion;
    camera.lookAt(0, CONTENT_CENTER_Y, 0);

    const renderStart = performance.now();
    renderer.render(scene, camera);
    const renderMs = performance.now() - renderStart;

    // Adaptive DPR protection: step down resolution if GPU render exceeds 16ms budget repeatedly
    if (renderMs > 16.5 && activeDpr > 1) {
      slowFrameCount += 1;
      if (slowFrameCount >= 10) {
        slowFrameCount = 0;
        adaptiveMaxDpr = activeDpr > 1.5 ? 1.5 : activeDpr > 1.25 ? 1.25 : 1;
        applyDpr();
        renderer.setSize(stageWidth, stageHeight, false);
        syncParticleViewport();
      }
    } else if (slowFrameCount > 0) {
      slowFrameCount -= 1;
    }

    rafId = requestAnimationFrame(tick);
  }

  // ── 9. CONTEXT LOSS & DOCUMENT VISIBILITY ───────────────────────────────
  const handleContextLost = (event: Event) => {
    event.preventDefault();
    isContextLost = true;
    stopLoop();
    callbacks.onContextLost?.();
  };

  const handleContextRestored = () => {
    if (isDisposed) return;
    isContextLost = false;
    // PMREM render-target contents do not survive a context loss → rebuild and rebind.
    const old = envTarget;
    envTarget = createStudioEnvMap(renderer);
    scene.environment = envTarget.texture;
    rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        if (mat && !Array.isArray(mat) && 'envMap' in mat) {
          const envMat = mat as THREE.MeshStandardMaterial;
          if (envMat.envMap === old.texture) {
            envMat.envMap = envTarget.texture;
            envMat.needsUpdate = true;
          }
        }
      }
    });
    old.dispose();

    // Re-sync viewport & render a crisp frame in case the canvas resized while lost.
    applyDpr();
    renderer.setSize(stageWidth, stageHeight, false);
    frameCamera();
    syncParticleViewport();
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    callbacks.onReady?.();
    startLoop();
  };

  const handleVisibilityChange = () => {
    isDocumentHidden = document.hidden;
    if (isDocumentHidden) stopLoop();
    else startLoop();
  };

  canvas.addEventListener('webglcontextlost', handleContextLost, false);
  canvas.addEventListener('webglcontextrestored', handleContextRestored, false);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange, false);
  }

  // Sync ground halo & particle fade with initial uFade so frame 0 has zero brightness flash.
  const initialFade = smooth01(fade);
  U.uFade.value = initialFade;
  groundMat.opacity = 0.5 * initialFade;
  particleState.fade = initialFade;
  particles.update(0, particleState);

  // Compile all programs up-front so the first interactive frame never hitches.
  renderer.compile(scene, camera);
  if (reducedMotion) {
    renderStaticPose();
  } else {
    renderer.render(scene, camera);
  }
  callbacks.onReady?.();
  startLoop();

  // ── 10. PUBLIC CONTROLLER API ───────────────────────────────────────────
  return {
    setPointer(nx: number, ny: number, inside: boolean) {
      targetPtrX = clamp(nx, -1, 1);
      targetPtrY = clamp(ny, -1, 1);
      pointerInside = inside;
    },

    triggerReaction(reaction?: GhostReaction) {
      if (isDisposed) return;
      const chosen = reaction ?? REACTION_CYCLE[reactionCycleIndex++ % REACTION_CYCLE.length];
      callbacks.onReaction?.(chosen);
      if (reducedMotion) {
        renderStaticPose();
        return;
      }
      activeReaction = chosen;
      reactionTime = 0;
      phaseBurstFired = false;
      flareBurstFired = false;

      if (chosen === 'veil-bloom') {
        particles.triggerBurst(0.4);
      } else if (chosen === 'astral-scan') {
        particles.triggerFlash(0.4);
      }

      // If paused (e.g. reduced visibility edge cases), render one frame of feedback.
      if (!rafId && shouldRun()) startLoop();
    },

    setHovering(hovering: boolean) {
      isHovering = hovering;
      if (reducedMotion) {
        renderStaticPose();
      }
    },

    setReducedMotion(reduced: boolean) {
      reducedMotion = reduced;
      if (reduced) {
        fade = 1;
        motion = 0;
        activeReaction = null;
        stopLoop();
        renderStaticPose();
      } else {
        startLoop();
      }
    },

    setVisible(visible: boolean) {
      isVisible = visible;
      if (visible) {
        if (reducedMotion) renderStaticPose();
        else startLoop();
      } else {
        stopLoop();
      }
    },

    resize(width: number, height: number) {
      if (isDisposed || width <= 0 || height <= 0) return;
      if (width === stageWidth && height === stageHeight) return;
      stageWidth = width;
      stageHeight = height;
      applyDpr();
      renderer.setSize(width, height, false);
      frameCamera();
      syncParticleViewport();
      if (!rafId && !isContextLost && isVisible && !isDocumentHidden) {
        if (reducedMotion) renderStaticPose();
        else renderer.render(scene, camera);
      }
    },

    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      stopLoop();

      canvas.removeEventListener('webglcontextlost', handleContextLost, false);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored, false);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange, false);
      }

      scene.remove(rig.root);
      rig.dispose();
      particles.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      groundTexture.dispose();
      coreLight.dispose();
      keyLight.dispose();
      fillLight.dispose();
      cyanRim.dispose();
      violetRim.dispose();
      hemiLight.dispose();

      scene.environment = null;
      envTarget.dispose();
      scene.clear();

      renderer.renderLists.dispose();
      renderer.dispose();
    },
  };
}
