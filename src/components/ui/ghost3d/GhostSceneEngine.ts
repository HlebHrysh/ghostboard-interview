import * as THREE from 'three';
import {
  createFedoraBrimGeometry,
  createFedoraCrownGeometry,
  createGhostBodyGeometry,
  createHatbandGeometry,
  createLapelWingGeometry,
  createRadialGlowTexture,
  createStudioEnvMap,
} from './geometry';
import { SpectralParticleSystem } from './particles';
import type {
  GhostEngineOptions,
  GhostReaction,
  GhostSceneController,
} from './types';

export type {
  GhostEngineCallbacks,
  GhostEngineOptions,
  GhostReaction,
  GhostSceneController,
} from './types';

const REACTION_CYCLE: readonly GhostReaction[] = [
  'hat-tip',
  'monocle-scan',
  'spectral-burst',
  'spin-dash',
];

const REACTION_DURATIONS: Record<GhostReaction, number> = {
  'hat-tip': 1.05,
  'monocle-scan': 1.35,
  'spectral-burst': 1.15,
  'spin-dash': 0.95,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) * 0.5;
}

/**
 * Creates and mounts the interactive Three.js 3D Detective Ghost engine onto a canvas.
 * Zero allocations inside the render loop; pauses automatically when hidden or off-screen.
 */
export function createGhostScene(
  canvas: HTMLCanvasElement,
  options: GhostEngineOptions = {}
): GhostSceneController {
  const callbacks = options.callbacks ?? {};
  let reducedMotion = Boolean(options.reducedMotion);

  // ── 1. RENDERER, SCENE, CAMERA ────────────────────────────────────────────
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();

  const initialWidth = Math.max(canvas.clientWidth || 360, 1);
  const initialHeight = Math.max(canvas.clientHeight || 360, 1);

  const camera = new THREE.PerspectiveCamera(34, initialWidth / initialHeight, 0.1, 30);
  camera.position.set(0, 0.16, 4.95);
  camera.lookAt(0, 0.08, 0);

  const applyDpr = (width: number) => {
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const maxDpr = width < 640 ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(rawDpr, maxDpr));
  };
  applyDpr(initialWidth);
  renderer.setSize(initialWidth, initialHeight, false);

  // Procedural studio PMREM reflections (zero network requests)
  const studioEnvTarget = createStudioEnvMap(renderer);
  scene.environment = studioEnvTarget.texture;

  // Track all disposable resources centrally for guaranteed leak-free cleanup
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // ── 2. ATMOSPHERIC STUDIO LIGHTING ────────────────────────────────────────
  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x09090b, 0.72);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xf8fafc, 2.2);
  keyLight.position.set(-2.6, 3.6, 3.8);
  scene.add(keyLight);

  const cyanRimLight = new THREE.DirectionalLight(0x38bdf8, 1.9);
  cyanRimLight.position.set(3.2, 1.2, -2.5);
  scene.add(cyanRimLight);

  const violetRimLight = new THREE.DirectionalLight(0x818cf8, 1.35);
  violetRimLight.position.set(-3.0, -0.4, -2.8);
  scene.add(violetRimLight);

  // Dynamic cursor-following specular point light
  const cursorLight = new THREE.PointLight(0xdbf4ff, 2.6, 9, 1.6);
  cursorLight.position.set(0.6, 0.6, 2.6);
  scene.add(cursorLight);

  // ── 3. ROOT RIG & SPECTRAL GROUND HALO ────────────────────────────────────
  const ghostRoot = new THREE.Group();
  ghostRoot.position.set(0, -0.02, 0);
  scene.add(ghostRoot);

  const haloTex = trackTex(
    createRadialGlowTexture(
      128,
      'rgba(186, 230, 253, 0.34)',
      'rgba(56, 189, 248, 0.14)',
      'rgba(129, 140, 248, 0)'
    )
  );
  const groundHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const groundHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 2.6)), groundHaloMat);
  groundHalo.rotation.x = -Math.PI * 0.5;
  groundHalo.position.set(0, -1.28, -0.05);
  scene.add(groundHalo);

  // ── 4. LIQUID-PEARL GHOST BODY (REAL-TIME VERTEX-ANIMATED HEM) ────────────
  const bodyData = createGhostBodyGeometry(48, 32);
  trackGeo(bodyData.geometry);

  const pearlSheenBase = new THREE.Color(0xbbe8ff);
  const pearlSheenAlt = new THREE.Color(0xd8ccff);
  const pearlBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f6fb,
      roughness: 0.2,
      metalness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
      sheen: 0.9,
      sheenRoughness: 0.32,
      sheenColor: pearlSheenBase.clone(),
      iridescence: 0.48,
      iridescenceIOR: 1.32,
      emissive: new THREE.Color(0x0f172a),
      emissiveIntensity: 0.18,
    })
  );

  const bodyMesh = new THREE.Mesh(bodyData.geometry, pearlBodyMat);
  ghostRoot.add(bodyMesh);

  // ── 5. DETECTIVE TRENCHCOAT COLLAR & LAPELS ───────────────────────────────
  const lapelGroup = new THREE.Group();
  lapelGroup.position.set(0, -0.26, 0.0);
  ghostRoot.add(lapelGroup);

  const obsidianCoatMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x141418,
      roughness: 0.36,
      metalness: 0.42,
      clearcoat: 0.45,
      clearcoatRoughness: 0.28,
    })
  );

  const leftLapel = new THREE.Mesh(trackGeo(createLapelWingGeometry(-1)), obsidianCoatMat);
  const rightLapel = new THREE.Mesh(trackGeo(createLapelWingGeometry(1)), obsidianCoatMat);
  lapelGroup.add(leftLapel, rightLapel);

  // Upturned back collar rim hugging the ghost's shoulders
  const backCollarGeo = trackGeo(
    new THREE.TorusGeometry(0.68, 0.042, 10, 36, Math.PI * 1.15)
  );
  const backCollar = new THREE.Mesh(backCollarGeo, obsidianCoatMat);
  backCollar.rotation.x = Math.PI * 0.5;
  backCollar.rotation.z = Math.PI * 0.925;
  backCollar.position.set(0, 0.11, -0.04);
  backCollar.scale.set(1.02, 0.92, 1.45);
  lapelGroup.add(backCollar);

  // Crisp silver-titanium lapel center clasp/tie accent
  const silverTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe4e4e7,
      metalness: 0.92,
      roughness: 0.16,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.12,
    })
  );
  const lapelPin = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.036, 0)), silverTrimMat);
  lapelPin.position.set(0, -0.17, 0.72);
  lapelPin.scale.set(0.85, 1.35, 0.55);
  lapelGroup.add(lapelPin);

  // ── 6. BRUSHED TITANIUM FEDORA HAT ────────────────────────────────────────
  const fedoraGroup = new THREE.Group();
  const fedoraBaseY = 0.54;
  fedoraGroup.position.set(0, fedoraBaseY, 0.02);
  fedoraGroup.rotation.set(0.06, 0, -0.045); // Slight jaunty detective tilt
  ghostRoot.add(fedoraGroup);

  const titaniumHatMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2a2b32,
      metalness: 0.76,
      roughness: 0.28,
      clearcoat: 0.42,
      clearcoatRoughness: 0.22,
    })
  );

  const brimMesh = new THREE.Mesh(trackGeo(createFedoraBrimGeometry(56, 8)), titaniumHatMat);
  const crownMesh = new THREE.Mesh(trackGeo(createFedoraCrownGeometry(48, 20)), titaniumHatMat);
  crownMesh.position.y = 0.01;
  fedoraGroup.add(brimMesh, crownMesh);

  // Luminous silver-titanium hatband ribbon
  const hatbandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe4e4e7,
      metalness: 0.9,
      roughness: 0.15,
      emissive: new THREE.Color(0x94a3b8),
      emissiveIntensity: 0.22,
      side: THREE.DoubleSide,
    })
  );
  const hatbandMesh = new THREE.Mesh(trackGeo(createHatbandGeometry()), hatbandMat);
  hatbandMesh.position.y = 0.085;
  fedoraGroup.add(hatbandMesh);

  // Iconic detective shield pin centered on front of the hatband
  const shieldPinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.95,
      roughness: 0.1,
      emissive: new THREE.Color(0xbae6fd),
      emissiveIntensity: 0.45,
    })
  );
  const shieldPin = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.028, 20)),
    shieldPinMat
  );
  shieldPin.rotation.x = Math.PI * 0.5;
  shieldPin.position.set(0, 0.09, 0.648);
  fedoraGroup.add(shieldPin);

  // ── 7. EXPRESSIVE 3D EYES & GLOWING DETECTIVE MONOCLE ─────────────────────
  const obsidianEyeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x09090b,
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );
  const pupilGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
    })
  );
  const cyanGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.92,
    })
  );

  // Left Eye (sleek investigative obsidian eye with cursor-tracking catchlight)
  const leftEyeGroup = new THREE.Group();
  leftEyeGroup.position.set(-0.24, 0.18, 0.575);
  leftEyeGroup.rotation.y = -0.26;
  ghostRoot.add(leftEyeGroup);

  const leftEyeOrb = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.085, 20, 16)),
    obsidianEyeMat
  );
  leftEyeOrb.scale.set(1.25, 0.72, 0.58); // Investigative sleek squint proportion
  leftEyeGroup.add(leftEyeOrb);

  const leftPupil = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.024, 12, 10)),
    pupilGlowMat
  );
  leftPupil.position.set(0, 0.008, 0.052);
  leftEyeGroup.add(leftPupil);

  // Right Eye (behind monocle)
  const rightEyeGroup = new THREE.Group();
  rightEyeGroup.position.set(0.24, 0.19, 0.575);
  rightEyeGroup.rotation.y = 0.26;
  ghostRoot.add(rightEyeGroup);

  const rightEyeOrb = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.095, 20, 16)),
    obsidianEyeMat
  );
  rightEyeOrb.scale.set(1.05, 1.0, 0.58);
  rightEyeGroup.add(rightEyeOrb);

  const rightPupil = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.032, 14, 12)),
    cyanGlowMat
  );
  rightPupil.position.set(0, 0, 0.058);
  rightEyeGroup.add(rightPupil);

  // Monocle assembly mounted over the right eye
  const monocleGroup = new THREE.Group();
  monocleGroup.position.set(0.255, 0.19, 0.65);
  monocleGroup.rotation.y = 0.24;
  ghostRoot.add(monocleGroup);

  // Brushed silver rim
  const monocleRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      metalness: 0.94,
      roughness: 0.12,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.22,
    })
  );
  const monocleRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.165, 0.02, 14, 42)),
    monocleRimMat
  );
  monocleGroup.add(monocleRim);

  // Refractive glass lens
  const monocleLensMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd8f3ff,
      roughness: 0.05,
      metalness: 0.08,
      transmission: 0.25,
      transparent: true,
      opacity: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      depthWrite: false,
    })
  );
  const monocleLens = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.155, 32)),
    monocleLensMat
  );
  monocleLens.position.z = 0.004;
  monocleGroup.add(monocleLens);

  // Soft luminous monocle aura sprite/plane
  const monocleAuraTex = trackTex(
    createRadialGlowTexture(
      96,
      'rgba(224, 242, 254, 0.85)',
      'rgba(56, 189, 248, 0.32)',
      'rgba(56, 189, 248, 0)'
    )
  );
  const monocleAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: monocleAuraTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const monocleAura = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.58, 0.58)),
    monocleAuraMat
  );
  monocleAura.position.z = 0.015;
  monocleGroup.add(monocleAura);

  // Holographic rotating scan reticle (ring + 4 crosshair ticks, matching logo crosshair!)
  const reticleGroup = new THREE.Group();
  reticleGroup.position.z = 0.024;
  monocleGroup.add(reticleGroup);

  const reticleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const reticleRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.115, 0.128, 36)),
    reticleMat
  );
  reticleGroup.add(reticleRing);

  // 4 crosshair ticks merged into 4 tiny thin planes inside reticleGroup
  const tickGeo = trackGeo(new THREE.PlaneGeometry(0.014, 0.055));
  const tickOffsets: [number, number, number][] = [
    [0, 0.135, 0],
    [0, -0.135, 0],
    [0.135, 0, Math.PI * 0.5],
    [-0.135, 0, Math.PI * 0.5],
  ];
  for (let i = 0; i < tickOffsets.length; i++) {
    const [tx, ty, rot] = tickOffsets[i];
    const tick = new THREE.Mesh(tickGeo, reticleMat);
    tick.position.set(tx, ty, 0.001);
    tick.rotation.z = rot;
    reticleGroup.add(tick);
  }

  // Holographic scan beam cone (activates smoothly during 'monocle-scan')
  const scanBeamGeo = trackGeo(new THREE.ConeGeometry(0.46, 1.35, 28, 1, true));
  scanBeamGeo.translate(0, -0.675, 0);
  scanBeamGeo.rotateX(-Math.PI * 0.5); // Apex at monocle, flaring forward (+Z)
  const scanBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  const scanBeam = new THREE.Mesh(scanBeamGeo, scanBeamMat);
  scanBeam.position.z = 0.02;
  scanBeam.visible = false;
  monocleGroup.add(scanBeam);

  // Delicate beaded monocle chain draping from right rim down to right lapel (single InstancedMesh!)
  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.41, 0.16, 0.62),
    new THREE.Vector3(0.57, 0.06, 0.56),
    new THREE.Vector3(0.61, -0.11, 0.52),
    new THREE.Vector3(0.51, -0.26, 0.56),
    new THREE.Vector3(0.39, -0.34, 0.61),
  ]);
  const chainBeadCount = 14;
  const chainBeadGeo = trackGeo(new THREE.SphereGeometry(0.014, 8, 8));
  const chainMesh = new THREE.InstancedMesh(chainBeadGeo, silverTrimMat, chainBeadCount);
  const chainPoints = chainCurve.getPoints(chainBeadCount - 1);
  const tmpMatrix = new THREE.Matrix4();
  for (let i = 0; i < chainBeadCount; i++) {
    const pt = chainPoints[i];
    tmpMatrix.makeTranslation(pt.x, pt.y, pt.z);
    chainMesh.setMatrixAt(i, tmpMatrix);
  }
  chainMesh.instanceMatrix.needsUpdate = true;
  ghostRoot.add(chainMesh);

  // ── 8. SPECTRAL STARDUST PARTICLES ────────────────────────────────────────
  const particles = new SpectralParticleSystem(88);
  scene.add(particles.points);

  // ── 9. INTERACTION & PHYSICS STATE (ZERO ALLOCATION IN RENDER LOOP) ───────
  let targetPointerX = 0;
  let targetPointerY = 0;
  let pointerInside = false;
  let isHovering = false;
  let isVisible = true;
  let isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
  let isDisposed = false;
  let isContextLost = false;

  // Smoothed pointer & velocity
  let smoothPtrX = 0;
  let smoothPtrY = 0;
  let prevPtrX = 0;
  let prevPtrY = 0;
  let ptrVelX = 0;
  let ptrVelY = 0;
  let hoverBlend = 0;

  // Spring states for fedora lift/tilt
  let fedoraLift = 0;
  let fedoraLiftVel = 0;
  let fedoraTiltZ = 0;
  let fedoraTiltVel = 0;

  // Blink state
  let nextBlinkTime = 2.6;
  let blinkElapsed = -1;
  const blinkDuration = 0.16;

  // Reaction state machine
  let reactionCycleIndex = 0;
  let activeReaction: GhostReaction | null = null;
  let reactionTime = 0;

  // Pre-allocated scratch color for pearl iridescence
  const scratchColor = new THREE.Color();

  // ── 10. RENDER LOOP MANAGEMENT ────────────────────────────────────────────
  let rafId = 0;
  let elapsed = 0;
  let lastTimestamp = 0;

  const shouldRun = () => !isDisposed && !isContextLost && isVisible && !isDocumentHidden;

  const stopLoop = () => {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const startLoop = () => {
    if (rafId === 0 && shouldRun()) {
      lastTimestamp = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  const updateHemVertices = (time: number, velX: number, velY: number, burstBoost: number) => {
    const posAttr = bodyData.geometry.attributes.position as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const baseArr = bodyData.basePositions;
    const weights = bodyData.hemWeights;
    const angles = bodyData.angles;
    const count = weights.length;

    const motionScale = reducedMotion ? 0.25 : 1.0;
    const waveSpeed = time * 2.5;
    const trailX = clamp(-velX * 0.095, -0.18, 0.18) * motionScale;
    const trailY = clamp(-velY * 0.055, -0.1, 0.1) * motionScale;
    const rippleAmp = (0.028 + Math.min(Math.abs(velX) * 0.012, 0.035) + burstBoost * 0.055) * motionScale;

    for (let i = 0; i < count; i++) {
      const w = weights[i];
      if (w <= 0) continue;

      const i3 = i * 3;
      const theta = angles[i];
      const wave1 = Math.sin(theta * 3 - waveSpeed) * rippleAmp;
      const wave2 = Math.cos(theta * 5 + waveSpeed * 1.35) * (rippleAmp * 0.55);

      posArr[i3] = baseArr[i3] + trailX * w + Math.sin(theta) * wave2 * w;
      posArr[i3 + 1] = baseArr[i3 + 1] + (wave1 + trailY) * w;
      posArr[i3 + 2] = baseArr[i3 + 2] + Math.cos(theta) * wave2 * w;
    }

    posAttr.needsUpdate = true;
    bodyData.geometry.computeVertexNormals();
  };

  const tick = (now: number) => {
    rafId = 0;
    if (!shouldRun()) return;

    if (lastTimestamp === 0) {
      lastTimestamp = now;
    }
    const rawDt = (now - lastTimestamp) * 0.001;
    lastTimestamp = now;
    const dt = clamp(rawDt, 0.001, 0.05);
    elapsed += dt;

    // Smooth hover blend
    const hoverTarget = isHovering ? 1 : 0;
    hoverBlend += (hoverTarget - hoverBlend) * Math.min(1, dt * 6.5);

    // Smooth pointer tracking & velocity estimation
    const followRate = Math.min(1, dt * (pointerInside ? 9.5 : 4.2));
    const goalX = pointerInside ? targetPointerX : targetPointerX * 0.45;
    const goalY = pointerInside ? targetPointerY : targetPointerY * 0.45;

    prevPtrX = smoothPtrX;
    prevPtrY = smoothPtrY;
    smoothPtrX += (goalX - smoothPtrX) * followRate;
    smoothPtrY += (goalY - smoothPtrY) * followRate;

    const instVelX = (smoothPtrX - prevPtrX) / dt;
    const instVelY = (smoothPtrY - prevPtrY) / dt;
    ptrVelX += (instVelX - ptrVelX) * Math.min(1, dt * 10);
    ptrVelY += (instVelY - ptrVelY) * Math.min(1, dt * 10);
    const pointerSpeed = Math.sqrt(ptrVelX * ptrVelX + ptrVelY * ptrVelY);

    // ── Reaction timelines ──────────────────────────────────────────────────
    let rxHatLift = 0;
    let rxHatPitch = 0;
    let rxHatRoll = 0;
    let rxBodySpinY = 0;
    let rxBodyBounceY = 0;
    let rxScanIntensity = 0;
    let rxBurstBoost = 0;

    if (activeReaction !== null) {
      reactionTime += dt;
      const duration = REACTION_DURATIONS[activeReaction];
      const p = clamp(reactionTime / duration, 0, 1);

      if (activeReaction === 'hat-tip') {
        // Smooth detective fedora tip forward-right & playful rise
        const env = Math.sin(p * Math.PI);
        const smoothEnv = Math.pow(env, 0.85);
        rxHatLift = smoothEnv * (reducedMotion ? 0.07 : 0.17);
        rxHatPitch = smoothEnv * (reducedMotion ? 0.14 : 0.34);
        rxHatRoll = -smoothEnv * (reducedMotion ? 0.08 : 0.22);
        rxBodyBounceY = smoothEnv * 0.05;
      } else if (activeReaction === 'monocle-scan') {
        const env = Math.sin(p * Math.PI);
        rxScanIntensity = Math.pow(env, 0.65);
        rxBodyBounceY = env * 0.035;
      } else if (activeReaction === 'spectral-burst') {
        const env = Math.sin(p * Math.PI);
        rxBurstBoost = env;
        rxBodyBounceY = Math.sin(p * Math.PI * 2) * 0.06 * (1 - p);
        rxHatLift = env * (reducedMotion ? 0.04 : 0.12);
      } else if (activeReaction === 'spin-dash') {
        const eased = easeInOutQuad(p);
        rxBodySpinY = reducedMotion ? Math.sin(p * Math.PI) * 0.35 : eased * Math.PI * 2;
        rxBodyBounceY = Math.sin(p * Math.PI) * (reducedMotion ? 0.04 : 0.14);
        rxHatLift = Math.sin(p * Math.PI) * (reducedMotion ? 0.03 : 0.1);
      }

      if (p >= 1) {
        activeReaction = null;
        reactionTime = 0;
      }
    }

    // ── Ghost root floating, cursor look-at, and velocity banking ───────────
    const motionScale = reducedMotion ? 0.25 : 1.0;
    const floatY = Math.sin(elapsed * 1.75) * 0.085 * motionScale;
    const hoverLift = hoverBlend * 0.07;

    ghostRoot.position.y = -0.02 + floatY + hoverLift + rxBodyBounceY;
    ghostRoot.position.x = smoothPtrX * 0.12 * motionScale;

    const targetRotY = smoothPtrX * 0.44 * motionScale + rxBodySpinY;
    const targetRotX = -smoothPtrY * 0.26 * motionScale + Math.sin(elapsed * 1.1) * 0.025 * motionScale;
    const bankRoll = clamp(-ptrVelX * 0.048, -0.22, 0.22) * motionScale;

    ghostRoot.rotation.y = targetRotY;
    ghostRoot.rotation.x = targetRotX;
    ghostRoot.rotation.z = bankRoll + Math.sin(elapsed * 0.9) * 0.02 * motionScale;

    // ── Fedora spring physics (reacts to upward flicks & swipes) ────────────
    const targetHatLift =
      (clamp(ptrVelY * 0.022, -0.03, 0.11) + hoverBlend * 0.025) * motionScale + rxHatLift;
    const targetHatTilt = clamp(-ptrVelX * 0.032, -0.14, 0.14) * motionScale + rxHatRoll;

    const hatSpring = 46;
    const hatDamp = Math.exp(-8.5 * dt);
    fedoraLiftVel = (fedoraLiftVel + (targetHatLift - fedoraLift) * hatSpring * dt) * hatDamp;
    fedoraLift += fedoraLiftVel * dt;

    fedoraTiltVel = (fedoraTiltVel + (targetHatTilt - fedoraTiltZ) * hatSpring * dt) * hatDamp;
    fedoraTiltZ += fedoraTiltVel * dt;

    fedoraGroup.position.y = fedoraBaseY + fedoraLift;
    fedoraGroup.rotation.z = -0.045 + fedoraTiltZ;
    fedoraGroup.rotation.x = 0.06 + rxHatPitch - smoothPtrY * 0.08 * motionScale;
    fedoraGroup.rotation.y = smoothPtrX * 0.08 * motionScale;

    // ── Independent eye tracking + natural blinking ─────────────────────────
    const eyeLookX = clamp(smoothPtrX * 0.032, -0.035, 0.035);
    const eyeLookY = clamp(smoothPtrY * 0.022, -0.024, 0.024);

    leftPupil.position.x = eyeLookX;
    leftPupil.position.y = 0.008 + eyeLookY;
    rightPupil.position.x = eyeLookX * 1.08;
    rightPupil.position.y = eyeLookY * 1.08;

    // Blink schedule
    let blinkScaleY = 1;
    if (blinkElapsed < 0 && elapsed >= nextBlinkTime) {
      blinkElapsed = 0;
    }
    if (blinkElapsed >= 0) {
      blinkElapsed += dt;
      const bp = blinkElapsed / blinkDuration;
      if (bp >= 1) {
        blinkElapsed = -1;
        nextBlinkTime = elapsed + 3.1 + ((Math.sin(elapsed * 12.9898) * 0.5 + 0.5) * 2.6);
      } else {
        // Close quickly, open smoothly
        blinkScaleY = 1 - Math.sin(bp * Math.PI) * 0.88;
      }
    }
    leftEyeGroup.scale.y = blinkScaleY;
    rightEyeGroup.scale.y = Math.max(0.25, blinkScaleY);

    // ── Monocle holographic reticle lock-on & scan beam ─────────────────────
    reticleGroup.rotation.z += dt * (0.45 + hoverBlend * 0.65 + rxScanIntensity * 3.8) * (reducedMotion ? 0.3 : 1);
    reticleGroup.position.x = eyeLookX * 0.7;
    reticleGroup.position.y = eyeLookY * 0.7;

    const reticlePulse = 1 + Math.sin(elapsed * 3.2) * 0.045 + rxScanIntensity * 0.24;
    reticleGroup.scale.set(reticlePulse, reticlePulse, 1);

    const auraOpacity = 0.42 + hoverBlend * 0.22 + rxScanIntensity * 0.45 + rxBurstBoost * 0.35;
    monocleAuraMat.opacity = clamp(auraOpacity, 0, 1);
    const auraScale = 1 + hoverBlend * 0.14 + rxScanIntensity * 0.42;
    monocleAura.scale.set(auraScale, auraScale, 1);

    if (rxScanIntensity > 0.01) {
      scanBeam.visible = true;
      scanBeamMat.opacity = rxScanIntensity * 0.34;
      const beamScale = 0.85 + easeOutCubic(rxScanIntensity) * 0.35;
      scanBeam.scale.set(beamScale, beamScale, beamScale);
    } else {
      scanBeam.visible = false;
      scanBeamMat.opacity = 0;
    }

    // ── Dynamic pearl iridescence & cursor lighting ─────────────────────────
    const iridMix = clamp((smoothPtrX + 1) * 0.5, 0, 1);
    scratchColor.copy(pearlSheenBase).lerp(pearlSheenAlt, iridMix);
    pearlBodyMat.sheenColor.copy(scratchColor);
    pearlBodyMat.emissiveIntensity = 0.16 + hoverBlend * 0.1 + rxBurstBoost * 0.32;

    cursorLight.position.x = smoothPtrX * 2.15;
    cursorLight.position.y = 0.35 + smoothPtrY * 1.55;
    cursorLight.position.z = 2.45 + hoverBlend * 0.35;
    cursorLight.intensity = 2.35 + hoverBlend * 0.85 + rxBurstBoost * 2.2 + rxScanIntensity * 1.1;

    cyanRimLight.intensity = 1.75 + Math.max(0, smoothPtrX) * 0.75 + rxScanIntensity * 1.2;
    violetRimLight.intensity = 1.25 + Math.max(0, -smoothPtrX) * 0.75 + rxBurstBoost * 1.1;

    // Subtle ground halo pulse synced to ghost hover height
    const haloScale = 0.94 + hoverBlend * 0.14 + rxBurstBoost * 0.28 - floatY * 0.6;
    groundHalo.scale.set(haloScale, haloScale, 1);
    groundHaloMat.opacity = 0.65 + hoverBlend * 0.18 + rxBurstBoost * 0.25;

    // ── Real-time scalloped hem vertex ripple ───────────────────────────────
    updateHemVertices(elapsed, ptrVelX, ptrVelY, rxBurstBoost);

    // ── Spectral stardust particles (magnetic cursor swirl & bursts) ────────
    particles.update(
      dt,
      elapsed,
      smoothPtrX * 1.85,
      smoothPtrY * 1.45,
      pointerInside,
      pointerSpeed,
      reducedMotion
    );

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  };

  // ── 11. EVENT LISTENERS (CONTEXT LOST & DOCUMENT VISIBILITY) ──────────────
  const handleContextLost = (event: Event) => {
    event.preventDefault();
    isContextLost = true;
    stopLoop();
    callbacks.onContextLost?.();
  };

  const handleVisibilityChange = () => {
    isDocumentHidden = document.hidden;
    if (isDocumentHidden) {
      stopLoop();
    } else {
      startLoop();
    }
  };

  canvas.addEventListener('webglcontextlost', handleContextLost, false);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange, false);
  }

  // Render first frame immediately so there's zero blank flash, then fire onReady
  renderer.render(scene, camera);
  callbacks.onReady?.();
  startLoop();

  // ── 12. PUBLIC CONTROLLER API ─────────────────────────────────────────────
  return {
    setPointer(nx: number, ny: number, inside: boolean) {
      targetPointerX = clamp(nx, -1, 1);
      targetPointerY = clamp(ny, -1, 1);
      pointerInside = inside;
    },

    triggerReaction(reaction?: GhostReaction) {
      const chosen =
        reaction ?? REACTION_CYCLE[reactionCycleIndex++ % REACTION_CYCLE.length];
      activeReaction = chosen;
      reactionTime = 0;

      if (chosen === 'spectral-burst') {
        particles.triggerBurst(reducedMotion ? 1.3 : 3.4);
      } else if (chosen === 'spin-dash') {
        particles.triggerBurst(reducedMotion ? 0.8 : 1.9);
      }

      callbacks.onReaction?.(chosen);
    },

    setHovering(hovering: boolean) {
      isHovering = hovering;
    },

    setReducedMotion(reduced: boolean) {
      reducedMotion = reduced;
    },

    setVisible(visible: boolean) {
      isVisible = visible;
      if (visible) {
        startLoop();
      } else {
        stopLoop();
      }
    },

    resize(width: number, height: number) {
      if (isDisposed || width <= 0 || height <= 0) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      applyDpr(width);
      renderer.setSize(width, height, false);
      if (!rafId && shouldRun()) {
        renderer.render(scene, camera);
      }
    },

    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      stopLoop();

      canvas.removeEventListener('webglcontextlost', handleContextLost, false);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange, false);
      }

      particles.dispose();
      chainMesh.dispose();
      studioEnvTarget.dispose();

      for (let i = 0; i < geometries.length; i++) {
        geometries[i].dispose();
      }
      for (let i = 0; i < materials.length; i++) {
        materials[i].dispose();
      }
      for (let i = 0; i < textures.length; i++) {
        textures[i].dispose();
      }

      scene.environment = null;
      scene.clear();
      renderer.dispose();
    },
  };
}
