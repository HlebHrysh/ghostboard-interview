import * as THREE from 'three';
import { createRadialGlowTexture } from './geometry';

/**
 * Single-draw-call spectral stardust & magnetic cursor-attracted wisp system.
 * Uses flat Float32Arrays for zero per-frame allocations.
 */
export class SpectralParticleSystem {
  public readonly points: THREE.Points;

  private readonly count: number;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly texture: THREE.CanvasTexture;

  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly baseColors: Float32Array;

  // Orbital parameters per particle
  private readonly orbitRadius: Float32Array;
  private readonly orbitAngle: Float32Array;
  private readonly orbitSpeed: Float32Array;
  private readonly baseY: Float32Array;
  private readonly phase: Float32Array;

  // Dynamic displacement (for magnetic cursor swirl & spectral burst)
  private readonly offsetX: Float32Array;
  private readonly offsetY: Float32Array;
  private readonly offsetZ: Float32Array;
  private readonly velX: Float32Array;
  private readonly velY: Float32Array;
  private readonly velZ: Float32Array;

  private burstFlash = 0;

  constructor(count = 88) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.baseColors = new Float32Array(count * 3);

    this.orbitRadius = new Float32Array(count);
    this.orbitAngle = new Float32Array(count);
    this.orbitSpeed = new Float32Array(count);
    this.baseY = new Float32Array(count);
    this.phase = new Float32Array(count);

    this.offsetX = new Float32Array(count);
    this.offsetY = new Float32Array(count);
    this.offsetZ = new Float32Array(count);
    this.velX = new Float32Array(count);
    this.velY = new Float32Array(count);
    this.velZ = new Float32Array(count);

    // Deterministic pseudo-random distribution for consistent luxury look
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const palette = [
      new THREE.Color(0xf8fafc), // ice white
      new THREE.Color(0xbae6fd), // pale cyan
      new THREE.Color(0x38bdf8), // luminous cyan
      new THREE.Color(0xa5b4fc), // soft indigo-violet
    ];

    for (let i = 0; i < count; i++) {
      const r = 1.05 + rand() * 1.35;
      const angle = rand() * Math.PI * 2;
      const y = (rand() - 0.48) * 2.5;
      const speed = (0.14 + rand() * 0.28) * (rand() > 0.5 ? 1 : -1);

      this.orbitRadius[i] = r;
      this.orbitAngle[i] = angle;
      this.orbitSpeed[i] = speed;
      this.baseY[i] = y;
      this.phase[i] = rand() * Math.PI * 2;

      const i3 = i * 3;
      this.positions[i3] = Math.cos(angle) * r;
      this.positions[i3 + 1] = y;
      this.positions[i3 + 2] = Math.sin(angle) * r * 0.72;

      const col = palette[Math.floor(rand() * palette.length)];
      const brightness = 0.55 + rand() * 0.45;
      this.baseColors[i3] = col.r * brightness;
      this.baseColors[i3 + 1] = col.g * brightness;
      this.baseColors[i3 + 2] = col.b * brightness;

      this.colors[i3] = this.baseColors[i3];
      this.colors[i3 + 1] = this.baseColors[i3 + 1];
      this.colors[i3 + 2] = this.baseColors[i3 + 2];
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.texture = createRadialGlowTexture(
      64,
      'rgba(255,255,255,1)',
      'rgba(186,230,253,0.55)',
      'rgba(56,189,248,0)'
    );

    this.material = new THREE.PointsMaterial({
      size: 0.085,
      map: this.texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  /**
   * Triggers a radial shockwave burst outward from the ghost center.
   */
  public triggerBurst(strength = 3.2): void {
    this.burstFlash = 1.0;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const px = this.positions[i3];
      const py = this.positions[i3 + 1];
      const pz = this.positions[i3 + 2];
      const len = Math.sqrt(px * px + py * py + pz * pz) || 1;
      const boost = strength * (0.75 + (i % 5) * 0.14);
      this.velX[i] += (px / len) * boost;
      this.velY[i] += (py / len) * boost * 0.7;
      this.velZ[i] += (pz / len) * boost;
    }
  }

  /**
   * Updates particle orbits, magnetic cursor swirl/parting, and shockwave spring return.
   * Strictly zero allocations.
   */
  public update(
    dt: number,
    elapsed: number,
    pointerWorldX: number,
    pointerWorldY: number,
    pointerActive: boolean,
    pointerSpeed: number,
    reducedMotion: boolean
  ): void {
    const motionScale = reducedMotion ? 0.22 : 1.0;
    const springK = 5.2;
    const damping = Math.exp(-3.4 * dt);

    if (this.burstFlash > 0.001) {
      this.burstFlash = Math.max(0, this.burstFlash - dt * 1.6);
    } else {
      this.burstFlash = 0;
    }

    const swirlStrength = pointerActive && !reducedMotion ? 1.8 + Math.min(pointerSpeed * 0.35, 2.4) : 0;
    const attractRadiusSq = 1.65 * 1.65;

    for (let i = 0; i < this.count; i++) {
      this.orbitAngle[i] += this.orbitSpeed[i] * dt * motionScale;
      const angle = this.orbitAngle[i];
      const r = this.orbitRadius[i];

      const homeX = Math.cos(angle) * r;
      const homeY = this.baseY[i] + Math.sin(elapsed * 0.85 + this.phase[i]) * 0.14 * motionScale;
      const homeZ = Math.sin(angle) * r * 0.72;

      // Magnetic vortex & gentle parting around cursor
      if (swirlStrength > 0) {
        const curX = homeX + this.offsetX[i];
        const curY = homeY + this.offsetY[i];
        const dx = curX - pointerWorldX;
        const dy = curY - pointerWorldY;
        const distSq = dx * dx + dy * dy;

        if (distSq < attractRadiusSq && distSq > 0.0004) {
          const dist = Math.sqrt(distSq);
          const falloff = (1 - dist / 1.65) * swirlStrength * dt;
          // Gentle radial parting + tangential swirl
          const invD = 1 / dist;
          const rx = dx * invD;
          const ry = dy * invD;
          this.velX[i] += (rx * 0.85 - ry * 1.25) * falloff;
          this.velY[i] += (ry * 0.85 + rx * 1.25) * falloff;
          this.velZ[i] += Math.sin(elapsed * 2 + this.phase[i]) * falloff * 0.4;
        }
      }

      // Spring-damper back to natural orbit
      this.velX[i] = (this.velX[i] - this.offsetX[i] * springK * dt) * damping;
      this.velY[i] = (this.velY[i] - this.offsetY[i] * springK * dt) * damping;
      this.velZ[i] = (this.velZ[i] - this.offsetZ[i] * springK * dt) * damping;

      this.offsetX[i] += this.velX[i] * dt;
      this.offsetY[i] += this.velY[i] * dt;
      this.offsetZ[i] += this.velZ[i] * dt;

      const i3 = i * 3;
      this.positions[i3] = homeX + this.offsetX[i];
      this.positions[i3 + 1] = homeY + this.offsetY[i];
      this.positions[i3 + 2] = homeZ + this.offsetZ[i];

      // Subtle twinkle + burst flash
      const twinkle = 0.78 + 0.22 * Math.sin(elapsed * 2.1 + this.phase[i] * 2.3);
      const flash = 1 + this.burstFlash * 0.9;
      this.colors[i3] = Math.min(1, this.baseColors[i3] * twinkle * flash);
      this.colors[i3 + 1] = Math.min(1, this.baseColors[i3 + 1] * twinkle * flash);
      this.colors[i3 + 2] = Math.min(1, this.baseColors[i3 + 2] * twinkle * flash);
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.material.size = 0.085 + this.burstFlash * 0.045;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
