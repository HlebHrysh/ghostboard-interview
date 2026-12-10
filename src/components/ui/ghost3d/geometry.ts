import * as THREE from 'three';
import {
  createCoreAuraMaterial,
  createCoreCrystalMaterial,
  createEyesMaterial,
  createGhostUniforms,
  createGyroRingsMaterial,
  createHaloEnergyMaterial,
  createHaloMetalMaterial,
  createInnerShroudMaterial,
  createMantleMaterial,
  createMantleTrimMaterial,
  createMaskMaterial,
  createRadialGlowTexture,
  createShoulderPetalsMaterial,
  createStudioEnvMap,
  createWispsMaterial,
} from './shaders';
import type { GhostAnchors, GhostRig, GhostRigOptions } from './types';

export { createRadialGlowTexture, createStudioEnvMap };

/* ──────────────────────────────────────────────────────────────────────────
 * Constants & Shared Rig Anchor Coordinates (root local space)
 * ────────────────────────────────────────────────────────────────────────── */

const BODY_PIVOT_Y = 0.25;
const HEAD_CENTER = new THREE.Vector3(0, 0.54, 0.04);
const EYE_CENTER = new THREE.Vector3(0, 0.56, 0.30);
const CORE_CENTER = new THREE.Vector3(0, -0.02, 0.09);
const HALO_CENTER = new THREE.Vector3(0, 0.68, -0.32);

/* ──────────────────────────────────────────────────────────────────────────
 * Pure Geometry Helpers (Indexed Merging, Beveled Rings, Diamond Spires)
 * ────────────────────────────────────────────────────────────────────────── */

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Merges multiple indexed BufferGeometries sharing identical attribute layouts
 * into a single compact indexed BufferGeometry, then disposes the source parts.
 */
function mergeIndexedGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BufferGeometry();
  const attrNames = Object.keys(parts[0].attributes);

  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of parts) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const merged = new THREE.BufferGeometry();
  for (const name of attrNames) {
    const itemSize = parts[0].attributes[name].itemSize;
    const arr = new Float32Array(totalVerts * itemSize);
    let offset = 0;
    for (const g of parts) {
      const attr = g.attributes[name];
      arr.set(attr.array as Float32Array, offset);
      offset += attr.count * itemSize;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  }

  const indexArr = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);
  let idxOffset = 0;
  let vertOffset = 0;
  for (const g of parts) {
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) {
        indexArr[idxOffset++] = src[i] + vertOffset;
      }
    } else {
      const count = g.attributes.position.count;
      for (let i = 0; i < count; i++) {
        indexArr[idxOffset++] = i + vertOffset;
      }
    }
    vertOffset += g.attributes.position.count;
    g.dispose();
  }

  merged.setIndex(new THREE.BufferAttribute(indexArr, 1));
  return merged;
}

function attachScalarAttribute(
  geo: THREE.BufferGeometry,
  name: string,
  value: number
): THREE.BufferGeometry {
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count);
  arr.fill(value);
  geo.setAttribute(name, new THREE.BufferAttribute(arr, 1));
  return geo;
}

/**
 * Architectural 6-facet beveled ring in the XY plane (normal facing +Z).
 * Optional `widthScaleFn(angle)` lets top crown sections thicken organically like luxury horology.
 */
function createBeveledRingGeometry(
  radius: number,
  halfWidth: number,
  halfThickness: number,
  radialSegments: number,
  widthScaleFn?: (angle: number) => number
): THREE.BufferGeometry {
  // 6-point chamfered hexagonal jewelry profile (rOffset, zOffset)
  const profile: readonly [number, number][] = [
    [-1.0, 0.0],
    [-0.55, 1.0],
    [0.55, 1.0],
    [1.0, 0.0],
    [0.55, -1.0],
    [-0.55, -1.0],
  ];
  const pCount = profile.length;
  const vertCount = (radialSegments + 1) * (pCount + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let vi = 0;
  for (let ir = 0; ir <= radialSegments; ir++) {
    const u = ir / radialSegments;
    const ang = u * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const wScale = widthScaleFn ? widthScaleFn(ang) : 1;

    for (let ip = 0; ip <= pCount; ip++) {
      const [pr, pz] = profile[ip % pCount];
      const r = radius + pr * halfWidth * wScale;
      const z = pz * halfThickness * (0.85 + 0.15 * wScale);

      positions[vi * 3] = ca * r;
      positions[vi * 3 + 1] = sa * r;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = ip / pCount;
      vi++;
    }
  }

  const indices: number[] = [];
  const stride = pCount + 1;
  for (let ir = 0; ir < radialSegments; ir++) {
    for (let ip = 0; ip < pCount; ip++) {
      const a = ir * stride + ip;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      // Outward CCW winding around profile loop
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Crisp 8-face faceted gothic diamond lance/spire oriented along +Y from base (0) to tip (length).
 */
function createDiamondSpireGeometry(
  length: number,
  halfWidth: number,
  halfDepth: number,
  waistFrac = 0.28
): THREE.BufferGeometry {
  const waistY = length * waistFrac;
  const basePt: [number, number, number] = [0, 0, 0];
  const tipPt: [number, number, number] = [0, length, 0];
  const ring: [number, number, number][] = [
    [halfWidth, waistY, 0],
    [0, waistY, halfDepth],
    [-halfWidth, waistY, 0],
    [0, waistY, -halfDepth],
  ];

  // Crisp per-face vertices so every metallic bevel catches sharp studio reflections
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    v0: number,
    v1: number,
    v2: number
  ) => {
    const base = pos.length / 3;
    pos.push(...p0, ...p1, ...p2);
    uv.push(0.5, v0, 0, v1, 1, v2);
    idx.push(base, base + 1, base + 2);
  };

  for (let i = 0; i < 4; i++) {
    const curr = ring[i];
    const next = ring[(i + 1) % 4];
    // Upper pyramid face (outward CCW)
    pushTri(tipPt, next, curr, 1, waistFrac, waistFrac);
    // Lower tapered base face (outward CCW)
    pushTri(basePt, curr, next, 0, waistFrac, waistFrac);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Faceted beveled rectangular horology tick oriented radially along +Y, centered at origin.
 */
function createHorologyTickGeometry(
  width: number,
  length: number,
  depth: number
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, length, depth);
  // Subtle taper at inner tip for sharp architectural precision
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0) {
      pos.setX(i, pos.getX(i) * 0.55);
      pos.setZ(i, pos.getZ(i) * 0.72);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 1. OUTER SPECTRAL MANTLE + SHARED PARAMETRIC PROFILE EVALUATOR
 * ────────────────────────────────────────────────────────────────────────── */

interface MantleSample {
  x: number;
  y: number;
  z: number;
  theta: number;
  openAngle: number;
  hemWeight: number;
  edgeDist: number;
}

/**
 * Computes front opening half-angle (radians around +Z) at height parameter v in [0..1]:
 *   - [0..0.045]    closed gothic pointed hood crest
 *   - [0.045..0.34] cathedral pointed-arch cowl face opening (sweeps in at collarbone)
 *   - [0.34..0.64]  sculpted lancet chest keyhole framing the suspended Soul Core
 *   - [0.64..1.0]   closed, flowing pleated spectral cloak
 */
function evalMantleOpenAngle(v: number): number {
  if (v <= 0.045 || v >= 0.665) return 0;

  if (v < 0.34) {
    const f = (v - 0.045) / (0.34 - 0.045); // 0 brow -> 1 collarbone
    // Sharp gothic arch rising swiftly from brow to wide cheek frame, pinching elegantly at collar
    const archRise = Math.pow(Math.sin(Math.min(1, f / 0.62) * Math.PI * 0.5), 0.78);
    const collarPinch = smoothstep(0.56, 1.0, f);
    return archRise * (0.96 - 0.56 * collarPinch);
  }

  // Chest keyhole window [0.34..0.665] generously framing the suspended Soul Core & gyro rings
  const k = (v - 0.34) / (0.665 - 0.34); // 0 collar -> 1 closed chest seam
  const baseCollar = 0.40 * (1 - smoothstep(0.0, 0.72, k));
  const keyholeSwell = 0.54 * Math.pow(Math.sin(k * Math.PI), 0.85);
  return Math.max(0, baseCollar + keyholeSwell * (1 - 0.12 * k));
}

/**
 * Evaluates a point on the sculpted Astral Phantom hooded mantle in `body` local space
 * (already shifted by -BODY_PIVOT_Y so root alignment is exact).
 */
function evalMantleSurface(u: number, v: number): MantleSample {
  const openAngle = evalMantleOpenAngle(v);
  const theta = openAngle + u * (Math.PI * 2 - 2 * openAngle);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta); // +1 front (+Z), -1 back (-Z)

  // Distance from opening rim [0 at u=0/1 when open, 1 on back/closed skirt]
  const rawEdge = Math.min(u, 1 - u) * 2; // 0 at u=0,1; 1 at u=0.5 (back)
  const openFactor = smoothstep(0.0, 0.12, openAngle);
  const edgeDist = THREE.MathUtils.lerp(1.0, rawEdge, openFactor);

  // Base vertical progression (root space y: 1.12 apex -> -0.96 hem)
  let rootY: number;
  if (v < 0.14) {
    // Sweeping gothic hood crown
    const ht = v / 0.14;
    rootY = 1.12 - 0.26 * Math.pow(ht, 1.25);
  } else {
    const bt = (v - 0.14) / 0.86;
    rootY = 0.86 - bt * 1.82;
  }

  // Sculpted silhouette cross-section radii (rx, rz) and graceful S-curve spine offset (zCenter)
  let rx: number;
  let rz: number;
  let zCenter: number;

  if (v < 0.14) {
    // Pointed gothic hood apex widening cleanly into cowl dome
    const ht = v / 0.14;
    const dome = Math.pow(Math.sin(ht * Math.PI * 0.5), 0.72);
    rx = 0.012 + 0.43 * dome;
    rz = 0.012 + 0.44 * dome;
    zCenter = THREE.MathUtils.lerp(-0.16, 0.01, smoothstep(0, 1, ht));
  } else if (v < 0.37) {
    // Cowl temples flowing seamlessly over tailored couture shoulders
    const st = (v - 0.14) / (0.37 - 0.14);
    const shoulderBell = smoothstep(0.25, 1.0, st);
    rx = 0.442 + 0.185 * shoulderBell;
    rz = 0.452 - 0.032 * shoulderBell;
    zCenter = THREE.MathUtils.lerp(0.01, -0.04, st);
  } else if (v < 0.65) {
    // Sleek tapered waist cinch below the shoulders
    const wt = (v - 0.37) / (0.65 - 0.37);
    const cinch = Math.sin(wt * Math.PI * 0.82);
    rx = 0.627 - 0.175 * cinch;
    rz = 0.42 - 0.08 * cinch;
    zCenter = THREE.MathUtils.lerp(-0.04, -0.055, wt);
  } else {
    // Graceful billowing spectral cloak flaring toward trailing hem
    const lt = (v - 0.65) / (1.0 - 0.65);
    const flare = Math.pow(lt, 1.18);
    rx = 0.472 + 0.225 * flare;
    rz = 0.352 + 0.185 * flare;
    zCenter = THREE.MathUtils.lerp(-0.055, -0.15, flare);
  }

  // Dramatic forward overhanging gothic hood brow (+Z)
  const browZone = Math.exp(-Math.pow((v - 0.085) / 0.075, 2));
  const frontMask = Math.pow(Math.max(0, cosT), 1.35);
  const browOverhang = 0.17 * browZone * frontMask;
  // Subtle pointed peak lift right along the top-front centerline
  const peakCrest = 0.045 * Math.exp(-Math.pow((v - 0.055) / 0.055, 2)) * frontMask;

  // Tailored rolled couture lip right along the cowl/keyhole physical opening edge
  const lipCurl =
    openFactor > 0.01
      ? -0.022 * Math.pow(Math.max(0, 1 - rawEdge / 0.11), 2) * openFactor
      : 0;

  // Flowing vertical drapery pleats ramping smoothly down from shoulders to hem
  const pleatW = smoothstep(0.28, 0.96, v);
  const hemWeight = v > 0.36 ? Math.pow((v - 0.36) / 0.64, 1.65) : 0;

  const majorPleat = Math.cos(theta * 5.0 + 0.32) * 0.068;
  const secondaryPleat = Math.sin(theta * 8.0 - 0.65) * 0.024;
  const radialFlute = 1.0 + (majorPleat + secondaryPleat) * pleatW;

  // Organic asymmetric flame-scalloped hemline + regal trailing back cape extension
  const scallopWave =
    Math.cos(theta * 5.0 + 0.32) * 0.092 +
    Math.sin(theta * 3.0 - 0.45) * 0.048 +
    Math.cos(theta * 9.0 + 0.9) * 0.018;
  const backTrain = -0.11 * Math.pow(Math.max(0, -cosT), 1.6) * hemWeight;

  const finalRx = rx * radialFlute + lipCurl;
  const finalRz = rz * radialFlute + lipCurl;

  const x = sinT * finalRx;
  const z = zCenter + cosT * finalRz + browOverhang;
  const y = rootY + peakCrest + scallopWave * hemWeight + backTrain - BODY_PIVOT_Y;

  return { x, y, z, theta, openAngle, hemWeight, edgeDist };
}

function createMantleGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const radialSegs = quality === 'high' ? 56 : 38;
  const heightSegs = quality === 'high' ? 34 : 24;
  const stride = radialSegs + 1;
  const vertCount = (radialSegs + 1) * (heightSegs + 1);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const meta = new Float32Array(vertCount * 4);
  const rowClosed = new Uint8Array(heightSegs + 1);

  let vi = 0;
  for (let iv = 0; iv <= heightSegs; iv++) {
    const v = iv / heightSegs;
    const openAngle = evalMantleOpenAngle(v);
    rowClosed[iv] = openAngle <= 0.0001 ? 1 : 0;

    for (let iu = 0; iu <= radialSegs; iu++) {
      const u = iu / radialSegs;
      const s = evalMantleSurface(u, v);

      positions[vi * 3] = s.x;
      positions[vi * 3 + 1] = s.y;
      positions[vi * 3 + 2] = s.z;

      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = 1 - v;

      meta[vi * 4] = v;
      meta[vi * 4 + 1] = s.edgeDist;
      meta[vi * 4 + 2] = s.hemWeight;
      meta[vi * 4 + 3] = s.theta;
      vi++;
    }
  }

  const indices: number[] = [];
  for (let iv = 0; iv < heightSegs; iv++) {
    for (let iu = 0; iu < radialSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aMantleMeta', new THREE.BufferAttribute(meta, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld seam normals cleanly on closed rows (lower front cloak & top hood point)
  const nAttr = geo.attributes.normal;
  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  for (let iv = 0; iv <= heightSegs; iv++) {
    if (!rowClosed[iv]) continue;
    const first = iv * stride;
    const last = first + radialSegs;
    nA.fromBufferAttribute(nAttr, first);
    nB.fromBufferAttribute(nAttr, last);
    nA.add(nB).normalize();
    nAttr.setXYZ(first, nA.x, nA.y, nA.z);
    nAttr.setXYZ(last, nA.x, nA.y, nA.z);
  }
  nAttr.needsUpdate = true;
  return geo;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 2. MANTLE COUTURE METALLIC TRIM (Cowl Brow Arch + Keyhole Lapel Piping)
 * ────────────────────────────────────────────────────────────────────────── */

function createMantleTrimGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const steps = quality === 'high' ? 38 : 26;
  const tubeSides = 6;
  const vStart = 0.038;
  const vEnd = 0.667;

  const buildEdgeTube = (uEdge: 0 | 1): THREE.BufferGeometry => {
    const pts: THREE.Vector3[] = [];
    const metas: [number, number, number, number][] = [];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const v = THREE.MathUtils.lerp(vStart, vEnd, t);
      const s = evalMantleSurface(uEdge, v);
      // Offset 0.005 outward along XZ normal so metallic piping sits crisply on the mantle hem
      const xzL = Math.hypot(s.x, s.z) || 1;
      pts.push(new THREE.Vector3(s.x + (s.x / xzL) * 0.005, s.y, s.z + (s.z / xzL) * 0.005));
      metas.push([v, 0, s.hemWeight, s.theta]);
    }

    const vertCount = (steps + 1) * (tubeSides + 1);
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const mantleMeta = new Float32Array(vertCount * 4);

    const tang = new THREE.Vector3();
    const radial = new THREE.Vector3();
    const binorm = new THREE.Vector3();
    const norm = new THREE.Vector3();

    let vi = 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const pCurr = pts[i];
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(steps, i + 1)];
      tang.subVectors(pNext, pPrev).normalize();

      // Stable frame anchored by outward radial vector from Y-axis
      radial.set(pCurr.x, 0.15, pCurr.z).normalize();
      binorm.crossVectors(tang, radial).normalize();
      norm.crossVectors(binorm, tang).normalize();

      // Elegant calligraphic taper: boldest along cowl brow & collarbone, sleeker toward keyhole tip
      const rTube = 0.0115 * (0.72 + 0.42 * Math.sin(t * Math.PI) + 0.18 * (1 - t));
      const m = metas[i];

      for (let j = 0; j <= tubeSides; j++) {
        const phi = (j / tubeSides) * Math.PI * 2;
        const cp = Math.cos(phi) * rTube;
        const sp = Math.sin(phi) * rTube * 0.78;

        positions[vi * 3] = pCurr.x + norm.x * cp + binorm.x * sp;
        positions[vi * 3 + 1] = pCurr.y + norm.y * cp + binorm.y * sp;
        positions[vi * 3 + 2] = pCurr.z + norm.z * cp + binorm.z * sp;

        uvs[vi * 2] = j / tubeSides;
        uvs[vi * 2 + 1] = t;

        mantleMeta[vi * 4] = m[0];
        mantleMeta[vi * 4 + 1] = m[1];
        mantleMeta[vi * 4 + 2] = m[2];
        mantleMeta[vi * 4 + 3] = m[3];
        vi++;
      }
    }

    const indices: number[] = [];
    const stride = tubeSides + 1;
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < tubeSides; j++) {
        const a = i * stride + j;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        // Outward CCW winding: (d - a) x (b - a) = binorm x tang = +norm
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aMantleMeta', new THREE.BufferAttribute(mantleMeta, 4));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  // Sculpted gothic brow crest jewel & lower keyhole clasp diamond
  const buildClasp = (vPos: number, scale: [number, number, number]): THREE.BufferGeometry => {
    const s = evalMantleSurface(0, vPos);
    const spire = createDiamondSpireGeometry(scale[1], scale[0], scale[2], 0.45);
    spire.translate(0, -scale[1] * 0.45, 0);
    spire.translate(0, s.y, s.z + 0.012);
    const count = spire.attributes.position.count;
    const mArr = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      mArr[i * 4] = vPos;
      mArr[i * 4 + 1] = 0;
      mArr[i * 4 + 2] = s.hemWeight;
      mArr[i * 4 + 3] = 0;
    }
    spire.setAttribute('aMantleMeta', new THREE.BufferAttribute(mArr, 4));
    return spire;
  };

  return mergeIndexedGeometries([
    buildEdgeTube(0),
    buildEdgeTube(1),
    buildClasp(0.044, [0.022, 0.072, 0.014]),
    buildClasp(0.665, [0.026, 0.088, 0.016]),
  ]);
}

/* ──────────────────────────────────────────────────────────────────────────
 * 3. INNER VOID SHROUD (Cathedral Alcove Shadow Lining Behind Mask & Core)
 * ────────────────────────────────────────────────────────────────────────── */

function createInnerShroudGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const radialSegs = quality === 'high' ? 30 : 22;
  const heightSegs = quality === 'high' ? 20 : 14;
  const stride = radialSegs + 1;
  const vertCount = (radialSegs + 1) * (heightSegs + 1);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let vi = 0;
  for (let iv = 0; iv <= heightSegs; iv++) {
    const t = iv / heightSegs; // 0 top inner hood dome -> 1 tapered dark mist tail below core
    // Height: root y from 0.94 down to -0.46
    const rootY = 0.94 - t * 1.40;

    // Concave rear-hemisphere cathedral alcove: closes at very top crown (t < 0.08),
    // opens generously in front behind both mask (y: 0.3..0.8) & spinning Soul Core (y: -0.24..0.22)
    // so there is ZERO clipping while completely occluding eyes/core from behind (180 deg view).
    const crownClose = smoothstep(0.0, 0.12, t);
    const coreZone = Math.exp(-Math.pow((rootY - CORE_CENTER.y) / 0.28, 2));
    const startAng = crownClose * (Math.PI * 0.50 + coreZone * 0.26);

    const topCap = Math.pow(Math.sin(Math.min(1, t / 0.18) * Math.PI * 0.5), 0.75);
    const botTaper = 1 - smoothstep(0.68, 1.0, t);
    const rx = 0.39 * topCap * (0.04 + 0.96 * botTaper);
    const rz = 0.34 * topCap * (0.04 + 0.96 * botTaper);
    // Curve gently rearward behind the Soul Core for generous spinning gyro ring clearance
    const zCenter = THREE.MathUtils.lerp(-0.07, -0.14, t) - coreZone * 0.06;

    for (let iu = 0; iu <= radialSegs; iu++) {
      const u = iu / radialSegs;
      const theta = startAng + u * (Math.PI * 2 - 2 * startAng);
      positions[vi * 3] = Math.sin(theta) * rx;
      positions[vi * 3 + 1] = rootY - BODY_PIVOT_Y;
      positions[vi * 3 + 2] = zCenter + Math.cos(theta) * rz;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = 1 - t;
      vi++;
    }
  }

  const indices: number[] = [];
  for (let iv = 0; iv < heightSegs; iv++) {
    for (let iu = 0; iu < radialSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 4. PORCELAIN-OBSIDIAN PHANTOM MASK (Sculpted Couture Visage)
 * ────────────────────────────────────────────────────────────────────────── */

function evalMaskPoint(uSigned: number, v: number): [number, number, number] {
  // uSigned in [-1..1] (left to right), v in [0..1] (pointed chin to noble domed brow)
  const au = Math.abs(uSigned);

  // Silhouette half-width profile: serene tapered chin -> architectural cheekbones -> noble brow
  const chinToCheek = Math.pow(Math.sin(Math.min(1, v / 0.56) * Math.PI * 0.5), 0.72);
  const crownClose = v > 0.62 ? Math.cos(((v - 0.62) / 0.38) * Math.PI * 0.5) : 1;
  const templePinch = 1 - 0.045 * Math.exp(-Math.pow((v - 0.66) / 0.11, 2));
  const halfW = (0.016 + 0.198 * chinToCheek * Math.pow(Math.max(0, crownClose), 0.68)) * templePinch;

  const x = uSigned * halfW;
  const y = -0.225 + v * 0.465;

  // Base convex porcelain shell wrapping smoothly into the cowl alcove
  const wrapX = Math.sqrt(Math.max(0.02, 1 - 0.84 * uSigned * uSigned));
  const wrapY = 0.68 + 0.32 * Math.sin(v * Math.PI);
  let z = 0.235 * wrapX * wrapY - 0.03;

  // Curl outer rim smoothly backward for realistic porcelain shell thickness from 3/4 views
  const rimCurl = smoothstep(0.84, 1.0, au);
  z -= rimCurl * 0.045;

  // 1. Sculpted central aerodynamic nose bridge / crest
  const noseRidge =
    Math.exp(-Math.pow(au / 0.15, 2)) *
    Math.exp(-Math.pow((v - 0.47) / 0.22, 2)) *
    (0.026 + 0.010 * smoothstep(0.60, 0.38, v));
  z += noseRidge;

  // 2. Recessed symmetrical almond orbital eye sockets
  const eyeDu = (au - 0.43) / 0.20;
  const eyeDv = (v - 0.555) / 0.105;
  const socketDepth = 0.028 * Math.exp(-(eyeDu * eyeDu + eyeDv * eyeDv));
  z -= socketDepth;

  // 3. Sculpted sweeping brow arches (subtle aristocratic upward slant toward temples)
  const browTargetV = 0.655 + 0.032 * smoothstep(0.18, 0.65, au);
  const browArch =
    0.017 *
    Math.exp(-Math.pow((v - browTargetV) / 0.055, 2)) *
    smoothstep(0.06, 0.22, au) *
    smoothstep(0.86, 0.55, au);
  z += browArch;

  // 4. High architectural cheekbone planes
  const cheekPlane =
    0.019 *
    Math.exp(-Math.pow((au - 0.54) / 0.22, 2)) *
    Math.exp(-Math.pow((v - 0.41) / 0.11, 2));
  z += cheekPlane;

  // 5. Delicate serene pointed chin poise
  const chinPoise =
    0.011 * Math.exp(-Math.pow(au / 0.24, 2)) * Math.exp(-Math.pow((v - 0.10) / 0.09, 2));
  z += chinPoise;

  return [x, y, z];
}

function createMaskGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const segX = quality === 'high' ? 36 : 24;
  const segY = quality === 'high' ? 32 : 22;
  const stride = segX + 1;
  const vertCount = (segX + 1) * (segY + 1);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let vi = 0;
  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const uSigned = u * 2 - 1;
      const [x, y, z] = evalMaskPoint(uSigned, v);

      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
      vi++;
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = b + stride;
      const d = a + stride;
      // (+X) x (+Y) = +Z outward CCW
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 5. BIOLUMINESCENT EXPRESSIVE EYES (Conformal Curved Patches, 1 Draw Call)
 * ────────────────────────────────────────────────────────────────────────── */

function createEyesGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const nx = quality === 'high' ? 10 : 7;
  const ny = quality === 'high' ? 7 : 5;

  const buildEyePatch = (side: -1 | 1): THREE.BufferGeometry => {
    const stride = nx + 1;
    const vertCount = (nx + 1) * (ny + 1);
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const sides = new Float32Array(vertCount);

    const uCenter = side * 0.43;
    const vCenter = 0.555;
    const uHalf = 0.255;
    const vHalf = 0.108;

    let vi = 0;
    for (let iy = 0; iy <= ny; iy++) {
      const ty = iy / ny;
      const vMask = vCenter + (ty * 2 - 1) * vHalf;

      for (let ix = 0; ix <= nx; ix++) {
        const tx = ix / nx;
        const uMask = uCenter + (tx * 2 - 1) * uHalf;
        const [x, y, z] = evalMaskPoint(uMask, vMask);

        // Hover smoothly ahead of the recessed socket (zero z-fighting, slight lens dome)
        const dome = 0.008 * Math.sin(tx * Math.PI) * Math.sin(ty * Math.PI);
        positions[vi * 3] = x * 1.02;
        positions[vi * 3 + 1] = y;
        positions[vi * 3 + 2] = z + 0.024 + dome;

        uvs[vi * 2] = tx;
        uvs[vi * 2 + 1] = ty;
        sides[vi] = side;
        vi++;
      }
    }

    const indices: number[] = [];
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iy * stride + ix;
        const b = a + 1;
        const c = b + stride;
        const d = a + stride;
        indices.push(a, b, c);
        indices.push(a, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aEyeSide', new THREE.BufferAttribute(sides, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  return mergeIndexedGeometries([buildEyePatch(-1), buildEyePatch(1)]);
}

/* ──────────────────────────────────────────────────────────────────────────
 * 6. SUSPENDED SOUL CORE (Faceted Astral Prism + Nested Inner Core)
 * ────────────────────────────────────────────────────────────────────────── */

function createCoreCrystalGeometry(): THREE.BufferGeometry {
  const buildFacetedPrism = (
    sides: number,
    radius: number,
    topY: number,
    botY: number,
    girdleHalfH: number,
    layerVal: number
  ): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const layer: number[] = [];
    const idx: number[] = [];

    const topPt: [number, number, number] = [0, topY, 0];
    const botPt: [number, number, number] = [0, botY, 0];
    const upperRing: [number, number, number][] = [];
    const lowerRing: [number, number, number][] = [];

    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      // Subtle alternating kite radius gives artisanal gem faceting
      const rMod = i % 2 === 0 ? 1.0 : 0.90;
      const x = Math.cos(a) * radius * rMod;
      const z = Math.sin(a) * radius * rMod;
      upperRing.push([x, girdleHalfH, z]);
      lowerRing.push([x, -girdleHalfH, z]);
    }

    const pushFace = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number]
    ) => {
      const base = pos.length / 3;
      pos.push(...p0, ...p1, ...p2);
      uv.push(0.5, 1, 0, 0, 1, 0);
      layer.push(layerVal, layerVal, layerVal);
      idx.push(base, base + 1, base + 2);
    };

    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const u0 = upperRing[i];
      const u1 = upperRing[next];
      const l0 = lowerRing[i];
      const l1 = lowerRing[next];

      // Note: angle increases CCW in XZ around +Y -> (cos a, sin a): next is clockwise from front,
      // so outward CCW normal for upper face is (topPt, u1, u0)
      pushFace(topPt, u1, u0);
      // Equatorial bevel girdle
      pushFace(u0, u1, l1);
      pushFace(u0, l1, l0);
      // Lower spire
      pushFace(botPt, l0, l1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  return mergeIndexedGeometries([
    buildFacetedPrism(8, 0.084, 0.148, -0.128, 0.020, 1),
    buildFacetedPrism(6, 0.042, 0.075, -0.066, 0.011, 0),
  ]);
}

/* ──────────────────────────────────────────────────────────────────────────
 * 7. SOUL CORE GYROSCOPIC MICRO-RINGS (2 Counter-Rotating Rings, 1 Draw Call)
 * ────────────────────────────────────────────────────────────────────────── */

function createGyroRingsGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const segsInner = quality === 'high' ? 44 : 28;
  const segsOuter = quality === 'high' ? 52 : 34;
  const parts: THREE.BufferGeometry[] = [];

  // Inner tilted gyro ring (aRingId = 0)
  const innerTilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.68, 0.25, 0.42));
  const innerRing = createBeveledRingGeometry(0.134, 0.008, 0.005, segsInner);
  innerRing.applyMatrix4(innerTilt);
  parts.push(attachScalarAttribute(innerRing, 'aRingId', 0));

  // 4 cardinal diamond micro-nodes welded onto inner ring
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const node = createDiamondSpireGeometry(0.028, 0.010, 0.009, 0.5);
    node.translate(0, -0.014, 0);
    node.rotateZ(a - Math.PI * 0.5);
    node.translate(Math.cos(a) * 0.134, Math.sin(a) * 0.134, 0);
    node.applyMatrix4(innerTilt);
    parts.push(attachScalarAttribute(node, 'aRingId', 0));
  }

  // Outer counter-tilted gyro ring (aRingId = 1)
  const outerTilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.56, 0.35, -0.58));
  const outerRing = createBeveledRingGeometry(0.178, 0.007, 0.0048, segsOuter);
  outerRing.applyMatrix4(outerTilt);
  parts.push(attachScalarAttribute(outerRing, 'aRingId', 1));

  // 2 opposing slender fin needles on outer gyro ring
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI;
    const fin = createDiamondSpireGeometry(0.036, 0.009, 0.008, 0.32);
    fin.rotateZ(a - Math.PI * 0.5);
    fin.translate(Math.cos(a) * 0.175, Math.sin(a) * 0.175, 0);
    fin.applyMatrix4(outerTilt);
    parts.push(attachScalarAttribute(fin, 'aRingId', 1));
  }

  return mergeIndexedGeometries(parts);
}

/* ──────────────────────────────────────────────────────────────────────────
 * 8. CHRONO-ASTROLABE HALO CROWN (Brushed Titanium + Spires + Dial Ticks)
 * ────────────────────────────────────────────────────────────────────────── */

function createHaloMetalGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const segsOuter = quality === 'high' ? 64 : 42;
  const segsInner = quality === 'high' ? 52 : 34;
  const parts: THREE.BufferGeometry[] = [];

  // Primary outer architectural beveled ring (slightly bolder at top crown +Y, finer at bottom)
  parts.push(
    createBeveledRingGeometry(0.60, 0.022, 0.014, segsOuter, (ang) => {
      const topBias = 0.5 + 0.5 * Math.sin(ang);
      return 0.78 + 0.48 * topBias;
    })
  );

  // Eccentric inner compass ring nested subtly forward
  const innerRing = createBeveledRingGeometry(0.468, 0.010, 0.008, segsInner);
  innerRing.translate(0, 0.024, 0.022);
  parts.push(innerRing);

  // 8 Sculpted gothic cardinal & diagonal needle spires radiating from outer ring
  const spireSpecs: readonly [number, number, number, number][] = [
    // [angleRad, length, halfWidth, halfDepth]
    [Math.PI * 0.5, 0.22, 0.036, 0.017], // Top crown spire -> reaches r ≈ 0.79 (world y ≈ 1.47)
    [0, 0.145, 0.026, 0.014],            // Right cardinal blade
    [Math.PI, 0.145, 0.026, 0.014],      // Left cardinal blade
    [-Math.PI * 0.5, 0.105, 0.022, 0.012], // Bottom anchor diamond
    [Math.PI * 0.25, 0.115, 0.018, 0.011],
    [Math.PI * 0.75, 0.115, 0.018, 0.011],
    [-Math.PI * 0.25, 0.095, 0.016, 0.010],
    [-Math.PI * 0.75, 0.095, 0.016, 0.010],
  ];

  for (const [ang, len, hw, hd] of spireSpecs) {
    const spire = createDiamondSpireGeometry(len, hw, hd, 0.26);
    spire.rotateZ(ang - Math.PI * 0.5);
    spire.translate(Math.cos(ang) * 0.565, Math.sin(ang) * 0.565, 0.002);
    parts.push(spire);
  }

  // 24 Precision horology dial ticks seated cleanly inside the outer bevel
  const tickCount = quality === 'high' ? 24 : 16;
  for (let i = 0; i < tickCount; i++) {
    const ang = (i / tickCount) * Math.PI * 2;
    const isMajor = i % 3 === 0;
    const tick = createHorologyTickGeometry(
      isMajor ? 0.013 : 0.007,
      isMajor ? 0.056 : 0.036,
      isMajor ? 0.011 : 0.008
    );
    tick.rotateZ(ang - Math.PI * 0.5);
    const rCenter = 0.58 - (isMajor ? 0.028 : 0.018);
    tick.translate(Math.cos(ang) * rCenter, Math.sin(ang) * rCenter, 0.004);
    parts.push(tick);
  }

  return mergeIndexedGeometries(parts);
}

function createHaloEnergyGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const segs = quality === 'high' ? 64 : 40;
  const geo = new THREE.RingGeometry(0.526, 0.544, segs, 1);
  geo.translate(0, 0.01, 0.014);
  return geo;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 9. ARTICULATED SPECTRAL SHOULDER PETALS (InstancedMesh, 10 Wing Shards)
 * ────────────────────────────────────────────────────────────────────────── */

/**
 * Sculpted double-beveled aerodynamic feather-blade extending from root (0,0,0) to tip (0,length,0)
 * with a crisp raised central spine ridge on both faces and subtle forward camber.
 */
function createSinglePetalGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const segY = quality === 'high' ? 12 : 8;
  const length = 0.44;
  // 4 perimeter points per cross-section: leftEdge -> frontSpine -> rightEdge -> backSpine
  const ringPts = 4;
  const stride = ringPts + 1;
  const vertCount = (segY + 1) * stride;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let vi = 0;
  for (let iy = 0; iy <= segY; iy++) {
    const t = iy / segY; // 0 root -> 1 needle tip
    const y = t * length;

    // Calligraphic aerodynamic leaf width: swift flare near root, long sweeping razor taper
    const widthCurve =
      t < 0.30
        ? Math.sin((t / 0.30) * Math.PI * 0.5)
        : Math.pow(Math.cos(((t - 0.30) / 0.70) * Math.PI * 0.5), 1.25);
    const hw = 0.004 + 0.068 * widthCurve;
    const ridgeZ = 0.003 + 0.020 * widthCurve;

    // Gentle forward camber & subtle sweep curvature so blades cradle the shoulders organically
    const camberZ = -0.048 * t * t + 0.018 * Math.sin(t * Math.PI);
    const sweepX = 0.018 * Math.sin(t * Math.PI);

    const ring: readonly [number, number, number][] = [
      [-hw + sweepX, y, camberZ],
      [sweepX, y, camberZ + ridgeZ],
      [hw + sweepX, y, camberZ],
      [sweepX, y, camberZ - ridgeZ * 0.72],
    ];

    for (let ip = 0; ip <= ringPts; ip++) {
      const p = ring[ip % ringPts];
      positions[vi * 3] = p[0];
      positions[vi * 3 + 1] = p[1];
      positions[vi * 3 + 2] = p[2];
      uvs[vi * 2] = ip / ringPts;
      uvs[vi * 2 + 1] = t;
      vi++;
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < segY; iy++) {
    for (let ip = 0; ip < ringPts; ip++) {
      const a = iy * stride + ip;
      const b = a + 1;
      const c = b + stride;
      const d = a + stride;
      // Verify CCW: along +ip goes -X -> +Z -> +X -> -Z (CCW looking from +Y? Wait:
      // front-left edge (-hw, 0) to frontSpine (0, +ridgeZ) is (+X, +Z).
      // Cross with +Y (d-a): (+X,+Z) x (+Y) = (-Z, 0, +X) -> outward front-left! Wait:
      // (+1,0,+1) x (0,1,0) = (-1, 0, +1) -> (-X, +Z), which IS outward normal of front-left bevel!
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createShoulderPetalsMesh(
  material: THREE.MeshStandardMaterial,
  quality: 'high' | 'low'
): THREE.InstancedMesh {
  const baseGeo = createSinglePetalGeometry(quality);

  // 5 cascading seraph-wing shards per side (mirrored cleanly via rotation, never negative scale)
  interface TierSpec {
    x: number;
    y: number;
    z: number;
    rotZ: number; // angle for right side (+1); mirrored as -rotZ on left (-1)
    rotY: number;
    rotX: number;
    scale: [number, number, number];
    bloomSpread: number;
  }

  const tiers: readonly TierSpec[] = [
    // Tier 0: Upper sweeping wing crest
    { x: 0.56, y: 0.34, z: -0.09, rotZ: -0.92, rotY: -0.34, rotX: 0.14, scale: [0.95, 1.02, 1.0], bloomSpread: 1.15 },
    // Tier 1: Primary bold architectural shoulder pauldron (reaches x ≈ ±1.06)
    { x: 0.63, y: 0.19, z: -0.02, rotZ: -1.30, rotY: -0.22, rotX: 0.06, scale: [1.14, 1.08, 1.08], bloomSpread: 1.25 },
    // Tier 2: Mid cascading wing feather
    { x: 0.61, y: 0.01, z: -0.06, rotZ: -1.66, rotY: -0.28, rotX: -0.05, scale: [0.96, 0.98, 0.96], bloomSpread: 1.0 },
    // Tier 3: Lower slender tail-feather shard
    { x: 0.53, y: -0.17, z: -0.11, rotZ: -2.02, rotY: -0.38, rotX: -0.10, scale: [0.82, 0.84, 0.86], bloomSpread: 0.85 },
    // Tier 4: Elevated rear collar plume (adds rich 3D profile silhouette depth)
    { x: 0.44, y: 0.45, z: -0.21, rotZ: -0.58, rotY: -0.58, rotX: 0.24, scale: [0.80, 0.88, 0.88], bloomSpread: 1.05 },
  ];

  const totalInstances = tiers.length * 2;
  const petalData = new Float32Array(totalInstances * 4);
  const mesh = new THREE.InstancedMesh(baseGeo, material, totalInstances);
  mesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  let idx = 0;
  for (const side of [-1, 1] as const) {
    for (let t = 0; t < tiers.length; t++) {
      const spec = tiers[t];
      dummy.position.set(spec.x * side, spec.y, spec.z);
      dummy.rotation.set(spec.rotX, spec.rotY * side, spec.rotZ * side);
      dummy.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);

      petalData[idx * 4] = side;
      petalData[idx * 4 + 1] = t / (tiers.length - 1);
      petalData[idx * 4 + 2] = t * 0.85 + (side > 0 ? 0.0 : 1.55);
      petalData[idx * 4 + 3] = spec.bloomSpread;
      idx++;
    }
  }

  mesh.instanceMatrix.needsUpdate = true;
  baseGeo.setAttribute('aPetalData', new THREE.InstancedBufferAttribute(petalData, 4));
  return mesh;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 10. FLOWING SPECTRAL RIBBON-WISPS (6 Asymmetric Ethereal Silk Tendrils)
 * ────────────────────────────────────────────────────────────────────────── */

function createSpectralWispsGeometry(quality: 'high' | 'low'): THREE.BufferGeometry {
  const segsLen = quality === 'high' ? 18 : 12;
  const parts: THREE.BufferGeometry[] = [];

  interface WispSpec {
    angle: number;
    rootV: number;
    length: number;
    baseWidth: number;
    twist: number;
    phase: number;
    amp: number;
  }

  // 6 sculpted asymmetric ribbons framing flanks & trailing back train cleanly above GROUND_Y (-1.28)
  const specs: readonly WispSpec[] = [
    { angle: -0.62, rootV: 0.82, length: 0.56, baseWidth: 0.088, twist: 0.85, phase: 0.2, amp: 1.05 },
    { angle: 0.58, rootV: 0.83, length: 0.54, baseWidth: 0.084, twist: -0.80, phase: 1.4, amp: 0.95 },
    { angle: -1.52, rootV: 0.80, length: 0.62, baseWidth: 0.098, twist: 1.05, phase: 2.5, amp: 1.15 },
    { angle: 1.48, rootV: 0.81, length: 0.60, baseWidth: 0.094, twist: -1.00, phase: 3.7, amp: 1.10 },
    { angle: -2.42, rootV: 0.84, length: 0.58, baseWidth: 0.105, twist: 0.65, phase: 4.9, amp: 0.90 },
    { angle: 2.48, rootV: 0.85, length: 0.55, baseWidth: 0.102, twist: -0.70, phase: 5.8, amp: 0.88 },
  ];

  for (const w of specs) {
    // Map azimuth angle to mantle u in [0..1] (at rootV >= 0.80, mantle is closed so u = theta / 2PI)
    const thetaNorm = ((w.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const root = evalMantleSurface(thetaNorm / (Math.PI * 2), w.rootV);

    // 3 vertices across width (left, V-cambered center spine, right) for rich 3D specular twist
    const stride = 3;
    const vertCount = (segsLen + 1) * stride;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const meta = new Float32Array(vertCount * 4);

    const radX = Math.sin(w.angle);
    const radZ = Math.cos(w.angle);
    const tanX = Math.cos(w.angle);
    const tanZ = -Math.sin(w.angle);

    let vi = 0;
    for (let i = 0; i <= segsLen; i++) {
      const t = i / segsLen;
      // Taper gracefully to a gossamer needle tip
      const halfW = w.baseWidth * 0.5 * Math.pow(1 - t, 1.15) + 0.004;
      const twistAng = t * w.twist;
      const ct = Math.cos(twistAng);
      const st = Math.sin(twistAng);

      // Gentle trailing backward S-sweep
      const cx = root.x + radX * (0.04 * Math.sin(t * Math.PI * 0.85) - 0.05 * t * t);
      const cy = root.y - t * w.length;
      const cz = root.z + radZ * (0.04 * Math.sin(t * Math.PI * 0.85)) - 0.085 * t * t;

      // Local ribbon cross axis rotated by twist
      const wx = tanX * ct + radX * st;
      const wz = tanZ * ct + radZ * st;
      const nx = radX * ct - tanX * st;
      const nz = radZ * ct - tanZ * st;
      const camber = halfW * 0.24;

      const rowPts: readonly [number, number, number, number][] = [
        [cx - wx * halfW, cy, cz - wz * halfW, 0.0],
        [cx + nx * camber, cy, cz + nz * camber, 0.5],
        [cx + wx * halfW, cy, cz + wz * halfW, 1.0],
      ];

      for (let j = 0; j < 3; j++) {
        positions[vi * 3] = rowPts[j][0];
        positions[vi * 3 + 1] = rowPts[j][1];
        positions[vi * 3 + 2] = rowPts[j][2];
        uvs[vi * 2] = rowPts[j][3];
        uvs[vi * 2 + 1] = t;

        meta[vi * 4] = t;
        meta[vi * 4 + 1] = w.phase;
        meta[vi * 4 + 2] = w.angle;
        meta[vi * 4 + 3] = w.amp;
        vi++;
      }
    }

    const indices: number[] = [];
    for (let i = 0; i < segsLen; i++) {
      for (let j = 0; j < 2; j++) {
        const a = i * stride + j;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aWispMeta', new THREE.BufferAttribute(meta, 4));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    parts.push(geo);
  }

  return mergeIndexedGeometries(parts);
}

/* ──────────────────────────────────────────────────────────────────────────
 * RIG BUILDER & CLEANUP
 * ────────────────────────────────────────────────────────────────────────── */

function countTriangles(geo: THREE.BufferGeometry, instances = 1): number {
  const count = geo.index ? geo.index.count : geo.attributes.position.count;
  return Math.floor(count / 3) * instances;
}

/**
 * Builds the complete "Astral Phantom" 3D Ghost Rig with GPU-driven shaders,
 * zero external asset downloads, strict draw-call & triangle budgets,
 * and guaranteed leak-free disposal.
 */
export function buildGhostRig(options: GhostRigOptions = {}): GhostRig {
  const quality = options.quality ?? 'high';
  const envMap = options.envMap ?? null;
  const uniforms = createGhostUniforms();

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Root & semantic rig hierarchy
  const root = new THREE.Group();
  root.name = 'astral-phantom-root';

  const body = new THREE.Group();
  body.name = 'phantom-body';
  body.position.set(0, BODY_PIVOT_Y, 0);
  root.add(body);

  const head = new THREE.Group();
  head.name = 'phantom-head';
  head.position.copy(HEAD_CENTER);
  root.add(head);

  const halo = new THREE.Group();
  halo.name = 'phantom-halo';
  halo.position.copy(HALO_CENTER);
  root.add(halo);

  const soulCore = new THREE.Group();
  soulCore.name = 'phantom-soul-core';
  soulCore.position.set(CORE_CENTER.x, CORE_CENTER.y - BODY_PIVOT_Y, CORE_CENTER.z);
  body.add(soulCore);

  // 1. Inner Void Shroud (opaque deep obsidian hood interior & core backing)
  const innerShroudGeo = trackGeo(createInnerShroudGeometry(quality));
  const innerShroudMat = trackMat(createInnerShroudMaterial(uniforms));
  const innerShroudMesh = new THREE.Mesh(innerShroudGeo, innerShroudMat);
  innerShroudMesh.renderOrder = 1;
  body.add(innerShroudMesh);

  // 2. Sculpted Porcelain-Obsidian Phantom Visage Mask
  const maskGeo = trackGeo(createMaskGeometry(quality));
  const maskMat = trackMat(createMaskMaterial(uniforms, envMap));
  const maskMesh = new THREE.Mesh(maskGeo, maskMat);
  maskMesh.renderOrder = 2;
  head.add(maskMesh);

  // 3. Expressive Bioluminescent Eyes (analytical SDF curved optical lenses)
  const eyesGeo = trackGeo(createEyesGeometry(quality));
  const eyesMat = trackMat(createEyesMaterial(uniforms));
  const eyes = new THREE.Mesh(eyesGeo, eyesMat);
  eyes.renderOrder = 6;
  head.add(eyes);

  // 4. Suspended Soul Core Crystal (faceted astral diamond + nested fire core)
  const coreCrystalGeo = trackGeo(createCoreCrystalGeometry());
  const coreCrystalMat = trackMat(createCoreCrystalMaterial(uniforms));
  const coreCrystal = new THREE.Mesh(coreCrystalGeo, coreCrystalMat);
  coreCrystal.renderOrder = 3;
  soulCore.add(coreCrystal);

  // 5. Twin Counter-Rotating Gyroscopic Micro-Rings (GPU-rotated via aRingId)
  const gyroRingsGeo = trackGeo(createGyroRingsGeometry(quality));
  const gyroRingsMat = trackMat(createGyroRingsMaterial(uniforms, envMap));
  const gyroRingsMesh = new THREE.Mesh(gyroRingsGeo, gyroRingsMat);
  gyroRingsMesh.renderOrder = 4;
  soulCore.add(gyroRingsMesh);

  // 6. Volumetric GPU-Billboarded Soul Core Plasma Aura
  const coreAuraGeo = trackGeo(new THREE.PlaneGeometry(0.76, 0.76));
  const coreAuraMat = trackMat(createCoreAuraMaterial(uniforms));
  const coreAuraMesh = new THREE.Mesh(coreAuraGeo, coreAuraMat);
  coreAuraMesh.renderOrder = 5;
  soulCore.add(coreAuraMesh);

  // 7 & 8. Outer Spectral Mantle (shared geometry: BackSide depth interior + FrontSide pearl glass)
  const mantleGeo = trackGeo(createMantleGeometry(quality));
  const mantleBackMat = trackMat(createMantleMaterial(uniforms, true));
  const mantleFrontMat = trackMat(createMantleMaterial(uniforms, false));

  const mantleBackMesh = new THREE.Mesh(mantleGeo, mantleBackMat);
  mantleBackMesh.renderOrder = 7;
  body.add(mantleBackMesh);

  const mantleFrontMesh = new THREE.Mesh(mantleGeo, mantleFrontMat);
  mantleFrontMesh.renderOrder = 8;
  body.add(mantleFrontMesh);

  // 9. Welded Couture Metallic Cowl & Keyhole Trim Piping + Clasp Jewels
  const mantleTrimGeo = trackGeo(createMantleTrimGeometry(quality));
  const mantleTrimMat = trackMat(createMantleTrimMaterial(uniforms, envMap));
  const mantleTrimMesh = new THREE.Mesh(mantleTrimGeo, mantleTrimMat);
  mantleTrimMesh.renderOrder = 9;
  body.add(mantleTrimMesh);

  // 10. Flowing Spectral Ribbon-Wisps (6 asymmetric gossamer tendrils)
  const wispsGeo = trackGeo(createSpectralWispsGeometry(quality));
  const wispsMat = trackMat(createWispsMaterial(uniforms));
  const wispsMesh = new THREE.Mesh(wispsGeo, wispsMat);
  wispsMesh.renderOrder = 10;
  body.add(wispsMesh);

  // 11. Architectural Brushed-Titanium Chrono-Astrolabe Halo Crown
  const haloMetalGeo = trackGeo(createHaloMetalGeometry(quality));
  const haloMetalMat = trackMat(createHaloMetalMaterial(uniforms, envMap));
  const haloMetalMesh = new THREE.Mesh(haloMetalGeo, haloMetalMat);
  haloMetalMesh.renderOrder = 2;
  halo.add(haloMetalMesh);

  // 12. Orbiting Luminous Halo Energy Filament
  const haloEnergyGeo = trackGeo(createHaloEnergyGeometry(quality));
  const haloEnergyMat = trackMat(createHaloEnergyMaterial(uniforms));
  const haloEnergyMesh = new THREE.Mesh(haloEnergyGeo, haloEnergyMat);
  haloEnergyMesh.renderOrder = 11;
  halo.add(haloEnergyMesh);

  // 13. Articulated Floating Spectral Shoulder Petals (InstancedMesh, 10 wing shards)
  const petalsMat = trackMat(createShoulderPetalsMaterial(uniforms, envMap));
  const shoulders = createShoulderPetalsMesh(petalsMat, quality);
  trackGeo(shoulders.geometry);
  shoulders.renderOrder = 4;
  root.add(shoulders);

  // Accurate triangle & draw-call accounting (mantle renders 2 passes over shared geometry)
  const triangles =
    countTriangles(innerShroudGeo) +
    countTriangles(maskGeo) +
    countTriangles(eyesGeo) +
    countTriangles(coreCrystalGeo) +
    countTriangles(gyroRingsGeo) +
    countTriangles(coreAuraGeo) +
    countTriangles(mantleGeo) * 2 +
    countTriangles(mantleTrimGeo) +
    countTriangles(wispsGeo) +
    countTriangles(haloMetalGeo) +
    countTriangles(haloEnergyGeo) +
    countTriangles(shoulders.geometry, shoulders.count);

  const drawCalls = 13;

  const anchors: GhostAnchors = {
    headCenter: HEAD_CENTER.clone(),
    eyeCenter: EYE_CENTER.clone(),
    coreCenter: CORE_CENTER.clone(),
    haloCenter: HALO_CENTER.clone(),
    hemY: -0.98,
    shoulderHalfWidth: 1.06,
  };

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    geometries.length = 0;
    materials.length = 0;
  };

  return {
    root,
    body,
    head,
    halo,
    soulCore,
    eyes,
    coreCrystal,
    shoulders,
    uniforms,
    anchors,
    stats: { triangles, drawCalls },
    dispose,
  };
}

/** Disposes every geometry and material created by `buildGhostRig` (not the envMap). */
export function disposeGhostRig(rig: GhostRig): void {
  rig.dispose();
}
