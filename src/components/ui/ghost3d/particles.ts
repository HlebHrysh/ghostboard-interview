import * as THREE from 'three';

/**
 * Astral particle field — ONE draw call, 100% GPU-animated.
 *
 * All geometry attributes are uploaded once at construction. Every frame the CPU
 * only writes scalar/vector uniforms (zero buffer uploads, zero heap allocations).
 *
 * Three particle families share a single `THREE.Points` + `ShaderMaterial`:
 *   0 — Orbital stardust: elliptical orbits around the phantom on tilted planes.
 *   1 — Ascending spectral motes: drift upward from the wispy hem and fade near the crown.
 *   2 — Astral embers: slow, larger, softly breathing violet/cyan sparks near the soul core.
 *
 * Interactions:
 *   - Pointer: tangential vortex swirl + gentle radial parting around projected pointer.
 *   - Burst: analytic radial shockwave evaluated from `uBurstAge` (no CPU velocity integration).
 *   - Converge: inward implosion toward `uCore` during phase-shift gather.
 */

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uViewportScale;
  uniform float uSize;
  uniform vec3 uPointer;
  uniform float uPointerEnergy;
  uniform float uHover;
  uniform float uBurstAge;
  uniform float uBurstStrength;
  uniform float uConverge;
  uniform vec3 uCore;

  attribute vec4 aOrbit;   // x: radius, y: angle0, z: angular speed, w: base height / phase0
  attribute vec4 aParams;  // x: kind, y: phase, z: size, w: tilt
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float kind = aParams.x;
    float phase = aParams.y;
    float t = uTime;
    vec3 p;
    float alpha = 1.0;

    if (kind < 0.5) {
      // Orbital stardust on a tilted ellipse
      float a = aOrbit.y + t * aOrbit.z;
      float r = aOrbit.x * (1.0 + 0.04 * sin(t * 0.7 + phase));
      p = vec3(cos(a) * r, aOrbit.w, sin(a) * r * 0.62);
      float tilt = aParams.w;
      float cy = cos(tilt);
      float sy = sin(tilt);
      p = vec3(p.x, p.y * cy - p.z * sy, p.y * sy + p.z * cy);
      p.y += sin(t * 0.9 + phase) * 0.06;
      alpha = 0.55 + 0.45 * sin(t * 2.1 + phase * 2.3);
    } else if (kind < 1.5) {
      // Ascending spectral motes: rise from hem (-1.35) to crown (+1.45), wrapping seamlessly
      float span = 2.8;
      float rise = fract(aOrbit.w + t * aOrbit.z * 0.11);
      float y = -1.35 + rise * span;
      float sway = sin(t * 0.8 + phase + y * 1.7) * 0.12;
      float a = aOrbit.y + y * 0.6 + t * 0.12;
      float r = aOrbit.x * (1.0 - rise * 0.35);
      p = vec3(cos(a) * r + sway, y, sin(a) * r * 0.7);
      alpha = smoothstep(0.0, 0.14, rise) * (1.0 - smoothstep(0.7, 1.0, rise));
    } else {
      // Astral embers: slow breathing drift near the soul core
      float a = aOrbit.y + t * aOrbit.z * 0.5;
      float r = aOrbit.x + 0.08 * sin(t * 0.6 + phase);
      p = uCore + vec3(cos(a) * r, aOrbit.w + sin(t * 0.5 + phase) * 0.1, sin(a) * r * 0.8);
      alpha = 0.45 + 0.55 * (0.5 + 0.5 * sin(t * 1.3 + phase * 1.7));
    }

    // Converge toward the soul core (gather reaction)
    p = mix(p, uCore + (p - uCore) * 0.22, uConverge * (0.65 + 0.35 * fract(phase * 3.17)));

    // Radial shockwave burst, analytic impulse response: rises fast, settles smoothly
    if (uBurstStrength > 0.0001) {
      float age = uBurstAge * (0.75 + 0.5 * fract(phase * 7.31));
      float wave = (1.0 - exp(-7.0 * age)) * exp(-2.1 * age);
      vec3 dir = p - uCore;
      float len = max(length(dir), 0.0001);
      dir /= len;
      dir.y *= 0.7;
      p += dir * uBurstStrength * wave * (0.55 + 0.45 * fract(phase * 5.13));
      alpha *= 1.0 + uBurstStrength * wave * 0.9;
    }

    // Pointer vortex: tangential swirl + gentle radial parting around the pointer
    vec2 d = p.xy - uPointer.xy;
    float dist = length(d);
    float influence = (1.0 - smoothstep(0.0, 1.55, dist)) * uPointerEnergy;
    if (influence > 0.0001) {
      vec2 rd = d / max(dist, 0.0001);
      vec2 tangent = vec2(-rd.y, rd.x);
      p.xy += (rd * 0.16 + tangent * 0.24) * influence;
      p.z += sin(t * 2.0 + phase) * 0.05 * influence;
      alpha *= 1.0 + influence * 0.6;
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float size = uSize * aParams.z * (1.0 + uHover * 0.18 + uConverge * 0.25);
    gl_PointSize = clamp(size * uViewportScale * projectionMatrix[1][1] / max(-mv.z, 0.1), 0.0, 64.0);

    vColor = aColor;
    vAlpha = clamp(alpha, 0.0, 2.2);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform float uFlash;
  uniform float uFade;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    if (r2 > 1.0) discard;

    // Smooth edge taper hits exactly 0 at r2 = 1.0 so additive alpha never leaves dark discs
    // on a transparent (alpha: true) WebGL canvas.
    float edge = smoothstep(1.0, 0.06, r2);
    float core = exp(-r2 * 14.0);
    float halo = exp(-r2 * 3.6) * 0.55;
    float glow = (core + halo) * edge;

    float energy = glow * vAlpha * uOpacity * uFade * (1.0 + uFlash * 0.6);
    float alpha = clamp(energy, 0.0, 1.0);
    vec3 col = mix(vColor, vec3(1.0), clamp(core * 0.55 + uFlash * 0.25, 0.0, 1.0));

    // Three.js AdditiveBlending (premultipliedAlpha: false) uses
    // blendFuncSeparate(SRC_ALPHA, ONE, ONE, ONE): dstRGB += alpha * rgb, dstA += alpha.
    gl_FragColor = vec4(col * (1.0 + core * 0.5 + uFlash * 0.4), alpha);
  }
`;

export interface AstralParticleUpdate {
  /** Pointer projected onto the ghost plane, world units. */
  pointerX: number;
  pointerY: number;
  /** 0..1 smoothed pointer energy (velocity + inside). */
  pointerEnergy: number;
  /** 0..1 hover blend. */
  hover: number;
  /** 0..1 implosion toward the soul core. */
  converge: number;
  /** 0..1 global intro fade-in. */
  fade: number;
  reducedMotion: boolean;
}

export class AstralParticleSystem {
  public readonly points: THREE.Points;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly uniforms: {
    uTime: THREE.IUniform<number>;
    uViewportScale: THREE.IUniform<number>;
    uSize: THREE.IUniform<number>;
    uPointer: THREE.IUniform<THREE.Vector3>;
    uPointerEnergy: THREE.IUniform<number>;
    uHover: THREE.IUniform<number>;
    uBurstAge: THREE.IUniform<number>;
    uBurstStrength: THREE.IUniform<number>;
    uConverge: THREE.IUniform<number>;
    uCore: THREE.IUniform<THREE.Vector3>;
    uOpacity: THREE.IUniform<number>;
    uFlash: THREE.IUniform<number>;
    uFade: THREE.IUniform<number>;
  };

  private burstAge = 99;
  private burstStrength = 0;
  private flash = 0;
  private motion = 1;
  private time = 0;

  constructor(count = 360, corePosition?: THREE.Vector3) {
    const orbit = new Float32Array(count * 4);
    const params = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    // Positions are computed in the vertex shader; a zeroed attribute satisfies three.js.
    const positions = new Float32Array(count * 3);

    let seed = 90210;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Ice white, pale cyan, luminous cyan (#38bdf8), astral violet (#8b5cf6), silver pearl
    const palette: ReadonlyArray<readonly [number, number, number]> = [
      [0.97, 0.98, 0.99],
      [0.73, 0.9, 0.99],
      [0.22, 0.74, 0.97],
      [0.55, 0.36, 0.96],
      [0.85, 0.86, 0.95],
    ];

    for (let i = 0; i < count; i++) {
      const i4 = i * 4;
      const i3 = i * 3;
      const roll = rand();
      let kind: number;
      let col: readonly [number, number, number];

      if (roll < 0.5) {
        kind = 0;
        orbit[i4] = 1.0 + rand() * 1.25;
        orbit[i4 + 1] = rand() * Math.PI * 2;
        orbit[i4 + 2] = (0.12 + rand() * 0.24) * (rand() > 0.35 ? 1 : -1);
        orbit[i4 + 3] = (rand() - 0.45) * 2.2;
        params[i4 + 2] = 0.55 + rand() * 0.7;
        params[i4 + 3] = (rand() - 0.5) * 0.7;
        col = palette[rand() < 0.6 ? (rand() < 0.5 ? 0 : 1) : rand() < 0.5 ? 2 : 4];
      } else if (roll < 0.82) {
        kind = 1;
        orbit[i4] = 0.18 + rand() * 0.75;
        orbit[i4 + 1] = rand() * Math.PI * 2;
        orbit[i4 + 2] = 0.55 + rand() * 0.9;
        orbit[i4 + 3] = rand();
        params[i4 + 2] = 0.5 + rand() * 0.6;
        params[i4 + 3] = 0;
        col = palette[rand() < 0.55 ? 2 : rand() < 0.5 ? 1 : 3];
      } else {
        kind = 2;
        orbit[i4] = 0.22 + rand() * 0.6;
        orbit[i4 + 1] = rand() * Math.PI * 2;
        orbit[i4 + 2] = (0.2 + rand() * 0.35) * (rand() > 0.5 ? 1 : -1);
        orbit[i4 + 3] = (rand() - 0.5) * 0.7;
        params[i4 + 2] = 1.0 + rand() * 0.9;
        params[i4 + 3] = 0;
        col = palette[rand() < 0.55 ? 3 : 2];
      }

      params[i4] = kind;
      params[i4 + 1] = rand() * Math.PI * 2;
      const brightness = 0.6 + rand() * 0.4;
      colors[i3] = col[0] * brightness;
      colors[i3 + 1] = col[1] * brightness;
      colors[i3 + 2] = col[2] * brightness;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4));
    this.geometry.setAttribute('aParams', new THREE.BufferAttribute(params, 4));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    // Generous static bounds; frustum culling disabled anyway because motion is GPU-side.
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4);

    this.uniforms = {
      uTime: { value: 0 },
      uViewportScale: { value: 400 },
      uSize: { value: 0.05 },
      uPointer: { value: new THREE.Vector3(0, 0, 0) },
      uPointerEnergy: { value: 0 },
      uHover: { value: 0 },
      uBurstAge: { value: 99 },
      uBurstStrength: { value: 0 },
      uConverge: { value: 0 },
      uCore: { value: corePosition ? corePosition.clone() : new THREE.Vector3(0, 0.05, 0.1) },
      uOpacity: { value: 0.88 },
      uFlash: { value: 0 },
      uFade: { value: 1 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;
  }

  /** Call on resize: drawing-buffer height in device pixels (cssHeight * dpr). */
  public setViewport(drawingBufferHeight: number): void {
    this.uniforms.uViewportScale.value = Math.max(1, drawingBufferHeight) * 0.5;
  }

  public setCore(x: number, y: number, z: number): void {
    this.uniforms.uCore.value.set(x, y, z);
  }

  /** Radial shockwave from the soul core; strength is in world units of peak displacement. */
  public triggerBurst(strength = 0.9): void {
    this.burstAge = 0;
    this.burstStrength = strength;
    this.flash = 1;
  }

  /** Brief brightness flare without displacement. */
  public triggerFlash(amount = 0.7): void {
    if (amount > this.flash) this.flash = amount;
  }

  /** Zero allocations: only scalar uniform writes. Caller should reuse `state`. */
  public update(dt: number, state: AstralParticleUpdate): void {
    const targetMotion = state.reducedMotion ? 0.18 : 1;
    this.motion += (targetMotion - this.motion) * Math.min(1, dt * 4);
    // Integrate time with the motion scale so slowing down never makes particles jump.
    this.time += dt * this.motion;

    this.burstAge += dt;
    if (this.burstAge > 4) this.burstStrength = 0;
    this.flash = Math.max(0, this.flash - dt * 1.8);

    const u = this.uniforms;
    u.uTime.value = this.time;
    u.uPointer.value.set(state.pointerX, state.pointerY, 0);
    u.uPointerEnergy.value = state.reducedMotion ? state.pointerEnergy * 0.25 : state.pointerEnergy;
    u.uHover.value = state.hover;
    u.uConverge.value = state.converge;
    u.uBurstAge.value = this.burstAge;
    u.uBurstStrength.value = state.reducedMotion ? this.burstStrength * 0.3 : this.burstStrength;
    u.uFlash.value = state.reducedMotion ? this.flash * 0.3 : this.flash;
    u.uFade.value = state.fade;
  }

  public dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
