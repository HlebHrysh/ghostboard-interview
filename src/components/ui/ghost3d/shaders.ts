import * as THREE from 'three';
import type { GhostUniforms } from './types';

/* ──────────────────────────────────────────────────────────────────────────
 * Shared Uniform Factory (single source of truth bound to every material)
 * ────────────────────────────────────────────────────────────────────────── */

export function createGhostUniforms(): GhostUniforms {
  return {
    uTime: { value: 0 },
    uHover: { value: 0 },
    uReactionPulse: { value: 0 },
    uScanProgress: { value: 0 },
    uBloom: { value: 0 },
    uPhase: { value: 0 },
    uCoreEnergy: { value: 1 },
    uBlink: { value: 0 },
    uGaze: { value: new THREE.Vector2(0, 0) },
    uEyeColor: { value: new THREE.Color(0x67e8f9) },
    uEyeMood: { value: 0 },
    uMotion: { value: 1 },
    uFade: { value: 1 },
  };
}

/* ──────────────────────────────────────────────────────────────────────────
 * Reusable GLSL Building Blocks (fast gyroid noise, scan band, dissolve)
 * ────────────────────────────────────────────────────────────────────────── */

const GLSL_GHOST_UNIFORMS = /* glsl */ `
uniform float uTime;
uniform float uHover;
uniform float uReactionPulse;
uniform float uScanProgress;
uniform float uBloom;
uniform float uPhase;
uniform float uCoreEnergy;
uniform float uBlink;
uniform vec2 uGaze;
uniform vec3 uEyeColor;
uniform float uEyeMood;
uniform float uMotion;
uniform float uFade;
`;

const GLSL_SPECTRAL_HELPERS = /* glsl */ `
float ghostGyroid(vec3 p) {
  float g1 = dot(sin(p), cos(p.yzx));
  float g2 = dot(sin(p * 2.17 + vec3(1.7, 3.1, 0.9)), cos(p.zxy * 2.17 - vec3(0.8, 2.2, 1.4)));
  return clamp(0.5 + 0.34 * (g1 * 0.33333) + 0.16 * (g2 * 0.33333), 0.0, 1.0);
}

/**
 * Evaluates holographic intro-materialize (uFade) & phase-shift (uPhase) dissolve.
 * Returns vec2(keepFactor [0..1], edgeFire [0..1]).
 * For opaque meshes: discard when keepFactor < 0.5, emit edgeFire along the boundary.
 */
vec2 evalGhostDissolve(vec3 worldPos) {
  float edgeFire = 0.0;

  if (uFade < 0.998) {
    if (uFade <= 0.002) return vec2(0.0, 0.0);
    float hNorm = clamp((worldPos.y + 1.38) / 2.92, 0.0, 1.0);
    float n = ghostGyroid(worldPos * 4.2 + vec3(0.0, -uTime * 1.4, 0.0));
    float field = hNorm * 0.66 + n * 0.34;
    float thresh = uFade * 1.22 - 0.11;
    if (field > thresh) return vec2(0.0, 0.0);
    edgeFire = max(edgeFire, smoothstep(0.14, 0.0, thresh - field));
  }

  if (uPhase > 0.004) {
    float nPhase = ghostGyroid(worldPos * 4.9 + vec3(uTime * 0.7, -uTime * 2.8, uTime * 1.1));
    float cut = uPhase * 0.86;
    if (nPhase < cut) return vec2(0.0, 0.0);
    edgeFire = max(edgeFire, smoothstep(0.14, 0.0, nPhase - cut) * smoothstep(0.0, 0.15, uPhase));
  }

  return vec2(1.0, edgeFire);
}

/**
 * Unified top->bottom volumetric astral scan ring across the entire sculpture.
 * Returns vec2(leadingBand, trailingTelemetry).
 */
vec2 evalAstralScan(vec3 worldPos) {
  if (uScanProgress <= 0.002 || uScanProgress >= 0.998) return vec2(0.0);
  float env = smoothstep(0.0, 0.07, uScanProgress) * smoothstep(1.0, 0.91, uScanProgress);
  float scanY = mix(1.52, -1.36, uScanProgress);
  float dy = worldPos.y - scanY;
  float band = exp(-pow(dy / 0.052, 2.0)) * env;
  float trailMask = smoothstep(0.0, 0.03, dy) * smoothstep(0.38, 0.04, dy) * env;
  float grid = 0.5 + 0.5 * sin(worldPos.y * 58.0 - uTime * 9.0) * cos(worldPos.x * 34.0);
  float trail = trailMask * (0.28 + 0.72 * smoothstep(0.35, 0.9, grid));
  return vec2(band, trail);
}

mat3 ghostAxisAngleMat(vec3 axis, float angle) {
  vec3 a = normalize(axis);
  float s = sin(angle);
  float c = cos(angle);
  float oc = 1.0 - c;
  return mat3(
    oc * a.x * a.x + c,       oc * a.x * a.y - a.z * s, oc * a.z * a.x + a.y * s,
    oc * a.x * a.y + a.z * s, oc * a.y * a.y + c,       oc * a.y * a.z - a.x * s,
    oc * a.z * a.x - a.y * s, oc * a.y * a.z + a.x * s, oc * a.z * a.z + c
  );
}
`;

/* ──────────────────────────────────────────────────────────────────────────
 * 1. OUTER SPECTRAL MANTLE (Liquid-Pearl / Frosted Glass Hooded Cloak)
 * ────────────────────────────────────────────────────────────────────────── */

const MANTLE_VERTEX = /* glsl */ `
${GLSL_GHOST_UNIFORMS}

// x: v [0 hood apex .. 1 hem], y: edgeDist [0 opening rim .. 1 back],
// z: hemWeight [0..1], w: theta [-PI..PI]
attribute vec4 aMantleMeta;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;
varying vec4 vMeta;

void main() {
  vMeta = aMantleMeta;
  vec3 pos = position;
  vec3 nrm = normal;

  float v = aMantleMeta.x;
  float edgeDist = aMantleMeta.y;
  float hemW = aMantleMeta.z;
  float theta = aMantleMeta.w;
  float t = uTime;
  float mot = uMotion;

  // Multi-harmonic fluid silk flutter propagating down the lower cloak
  float w1 = sin(theta * 3.0 - t * 2.15 + v * 4.8);
  float w2 = cos(theta * 5.0 + t * 1.55 - v * 6.4);
  float w3 = sin(theta * 2.0 + t * 0.92 + v * 3.1);

  float radialWave = (w1 * 0.036 + w2 * 0.018 + w3 * 0.014) * hemW * mot;
  float verticalWave = (cos(theta * 4.0 - t * 1.85 + v * 3.5) * 0.022 + w1 * 0.012) * hemW * mot;

  // Radial outward direction in XZ
  float xzLen = max(length(pos.xz), 0.0001);
  vec2 radDir = pos.xz / xzLen;

  // Veil-bloom reaction: skirt billows gracefully outward & floats upward,
  // while front cheek/chest lapels unfurl open slightly.
  float bloomFlare = uBloom * (0.19 * hemW + 0.055 * (1.0 - edgeDist) * smoothstep(0.08, 0.55, v));
  float bloomLift = uBloom * 0.095 * hemW;

  // Subtle breathing pulse on torso & shoulders
  float breathe = sin(t * 1.65 - v * 2.4) * 0.010 * smoothstep(0.15, 0.75, v) * mot;

  pos.xz += radDir * (radialWave + bloomFlare + breathe);
  pos.y += verticalWave + bloomLift;
  // Subtle trailing drift backward at the very bottom hem
  pos.z -= hemW * (0.028 * sin(t * 1.3 + theta) * mot + 0.04 * uBloom);

  // Perturb normal smoothly so specular highlights ripple across live silk waves
  float dWave = (cos(theta * 3.0 - t * 2.15 + v * 4.8) * 0.14 - sin(theta * 5.0 + t * 1.55 - v * 6.4) * 0.09) * hemW * mot;
  vec3 tangXZ = vec3(-radDir.y, 0.0, radDir.x);
  nrm = normalize(nrm + tangXZ * dWave + vec3(0.0, radialWave * 1.1, 0.0));

  vLocalPos = pos;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * nrm);

  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

function buildMantleFragment(isBackSide: boolean): string {
  return /* glsl */ `
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;
varying vec4 vMeta;

void main() {
  float v = vMeta.x;
  float edgeDist = vMeta.y;
  float hemW = vMeta.z;
  float theta = vMeta.w;

  // Smooth intro materialize & phase-shift alpha modulation (translucent mist instead of harsh holes)
  float dissolveAlpha = 1.0;
  float dissolveGlow = 0.0;

  if (uFade < 0.998) {
    float hNorm = clamp((vWorldPos.y + 1.38) / 2.92, 0.0, 1.0);
    float nFade = ghostGyroid(vWorldPos * 4.0 + vec3(0.0, -uTime * 1.2, 0.0));
    float field = hNorm * 0.65 + nFade * 0.35;
    float thresh = uFade * 1.26 - 0.13;
    dissolveAlpha *= smoothstep(thresh + 0.08, thresh - 0.08, field);
    dissolveGlow = max(dissolveGlow, smoothstep(0.14, 0.0, abs(field - thresh)) * smoothstep(0.02, 0.15, uFade));
  }

  float phaseShimmer = 0.0;
  if (uPhase > 0.004) {
    float nP = ghostGyroid(vWorldPos * 5.2 + vec3(uTime * 0.6, -uTime * 2.9, uTime * 1.1));
    float keep = smoothstep(uPhase * 0.72 - 0.12, uPhase * 0.72 + 0.18, nP);
    dissolveAlpha *= mix(1.0, 0.16 + 0.72 * keep, uPhase);
    phaseShimmer = smoothstep(0.14, 0.0, abs(nP - uPhase * 0.72)) * uPhase;
  }

  if (dissolveAlpha <= 0.005) discard;

  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Fresnel curves: sharp icy edge + broad pearl translucency veil
  float fresnelSharp = pow(1.0 - NdotV, 2.65);
  float fresnelBroad = pow(1.0 - NdotV, 1.35);

  // Studio light rig matching GhostSceneEngine's key + cyan/violet dual rim
  vec3 Lkey = normalize(vec3(-0.42, 0.68, 0.60));
  vec3 Lcyan = normalize(vec3(0.74, 0.36, -0.56));
  vec3 Lviolet = normalize(vec3(-0.74, 0.22, -0.63));
  vec3 Ltop = normalize(vec3(0.0, 0.94, 0.34));

  float keyDiff = max(dot(N, Lkey), 0.0);
  float topDiff = max(dot(N, Ltop), 0.0);
  float cyanRim = pow(max(dot(N, Lcyan), 0.0), 1.65) * (0.4 + 0.6 * fresnelBroad);
  float violetRim = pow(max(dot(N, Lviolet), 0.0), 1.75) * (0.4 + 0.6 * fresnelBroad);

  // Dual-lobe liquid-pearl specular highlights (crisp glass coat + satin silk sheen)
  vec3 Hkey = normalize(Lkey + V);
  vec3 Htop = normalize(Ltop + V);
  vec3 Hcyan = normalize(Lcyan + V);
  float specKey = pow(max(dot(N, Hkey), 0.0), 46.0) * 0.85 + pow(max(dot(N, Hkey), 0.0), 10.0) * 0.24;
  float specTop = pow(max(dot(N, Htop), 0.0), 28.0) * 0.52;
  float specCyan = pow(max(dot(N, Hcyan), 0.0), 26.0) * 0.65;

  // Palette (linear space)
  vec3 colVoid = vec3(0.025, 0.036, 0.068);       // deep midnight obsidian silk
  vec3 colSlatePearl = vec3(0.16, 0.22, 0.34);    // smoked lunar quartz body
  vec3 colSilverPearl = vec3(0.76, 0.86, 0.98);   // liquid silver-pearl highlight
  vec3 colIceCyan = vec3(0.075, 0.56, 0.96);      // luminous #38bdf8 ice-cyan
  vec3 colViolet = vec3(0.32, 0.14, 0.92);        // astral #8b5cf6 violet

  // Iridescent shift driven by view angle & azimuth
  float iridMix = clamp(0.5 + 0.5 * sin(NdotV * 5.2 + theta * 1.4 + uTime * 0.35), 0.0, 1.0);
  vec3 iridColor = mix(colIceCyan, colViolet, iridMix * 0.72);

  // Subtle flowing energy silk caustics drifting down the drapery folds
  float cField = ghostGyroid(vec3(vLocalPos.x * 5.8, vLocalPos.y * 4.4 + uTime * 0.55 * uMotion, vLocalPos.z * 5.8));
  float caustics = smoothstep(0.64, 0.90, cField) * (0.14 + 0.22 * hemW + 0.24 * uHover + 0.35 * uBloom);

  // Localized subsurface glow from the suspended Soul Core (at local y≈-0.27, z≈0.09 in body space)
  vec3 coreLocal = vec3(0.0, -0.27, 0.09);
  float coreDist = length(vLocalPos - coreLocal);
  float coreScatter = exp(-coreDist * 3.1) * (0.45 + 0.55 * (1.0 - edgeDist)) * (0.42 * uCoreEnergy);

  // Cowl/keyhole rim catchlight right along the physical fabric opening edge
  float lapelEdge = smoothstep(0.16, 0.0, edgeDist) * smoothstep(0.68, 0.12, v);

  vec3 color;
  float alpha;

  ${
    isBackSide
      ? `
  // BACK PASS (inside walls of lower cloak & hood recess): moody translucent indigo-violet depth
  color = mix(colVoid, colSlatePearl * 0.55, 0.35 + 0.45 * topDiff);
  color += mix(colViolet, colIceCyan, 0.45) * fresnelBroad * 0.48;
  color += mix(colIceCyan, uEyeColor, 0.5) * coreScatter * 0.85;
  color += iridColor * caustics * 0.45;
  color += colIceCyan * lapelEdge * 0.32;

  float hemFade = 1.0 - smoothstep(0.62, 1.0, v) * 0.72;
  alpha = clamp((0.30 + 0.36 * fresnelBroad + 0.15 * caustics) * hemFade, 0.06, 0.72);
  `
      : `
  // FRONT PASS (outer couture liquid-pearl glass silk): rich sculpted volume + razor Fresnel
  float upperPearl = smoothstep(0.88, 0.06, v);
  vec3 baseSurface = mix(colVoid, colSlatePearl, 0.38 + 0.48 * upperPearl);
  color = baseSurface * (0.52 + 0.78 * keyDiff + 0.45 * topDiff);

  // Pearlescent broad sheen across curved hood & shoulder drapery
  color += colSilverPearl * (fresnelBroad * 0.34 + specKey * 0.72 + specTop * 0.55);

  // Razor-sharp cyan/violet iridescence on grazing rims & drapery pleat crests
  color += mix(colSilverPearl, iridColor, 0.62) * fresnelSharp * (1.15 + 0.35 * uHover + 0.42 * uBloom + 0.45 * uReactionPulse);
  color += colIceCyan * (cyanRim * 0.85 + specCyan * 0.55);
  color += colViolet * violetRim * 0.78;

  // Caustic energy silk + Soul Core subsurface scatter + hood opening edge glow
  color += mix(colIceCyan, colSilverPearl, 0.4) * caustics;
  color += mix(colIceCyan, uEyeColor, 0.45) * coreScatter;
  color += mix(colSilverPearl, colIceCyan, 0.55) * lapelEdge * (0.48 + 0.35 * uHover + 0.45 * uReactionPulse);

  // Translucent glass-silk alpha: dense frosted pearl on hood/shoulders, airy gossamer at scalloped hem
  float hemFade = 1.0 - smoothstep(0.56, 1.0, v) * 0.68;
  float baseAlpha = mix(0.62, 0.86, upperPearl);
  alpha = clamp((baseAlpha * hemFade) + fresnelSharp * 0.38 + lapelEdge * 0.14 + caustics * 0.18, 0.12, 0.96);
  `
  }

  // Unified Astral Scan ring
  vec2 scan = evalAstralScan(vWorldPos);
  color += mix(colIceCyan, vec3(0.95, 0.99, 1.0), 0.55) * scan.x * 1.9;
  color += colIceCyan * scan.y * 0.55;
  alpha = clamp(alpha + scan.x * 0.25, 0.0, 1.0);

  // Phase-shift & intro materialize glowing astral fire edge
  color += mix(colIceCyan, colViolet, 0.38) * (dissolveGlow * 1.85 + phaseShimmer * 2.1);

  gl_FragColor = vec4(color, alpha * dissolveAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
}

export function createMantleMaterial(
  uniforms: GhostUniforms,
  isBackSide: boolean
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: MANTLE_VERTEX,
    fragmentShader: buildMantleFragment(isBackSide),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: isBackSide ? THREE.BackSide : THREE.FrontSide,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 2. INNER VOID SHROUD (Deep Obsidian Hood Alcove & Core Cavity Backing)
 * ────────────────────────────────────────────────────────────────────────── */

const INNER_SHROUD_VERTEX = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

void main() {
  vLocalPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const INNER_SHROUD_FRAGMENT = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;

void main() {
  vec2 d = evalGhostDissolve(vWorldPos);
  if (d.x < 0.5) discard;

  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);

  // Ultra-deep obsidian cathedral shadow so porcelain mask, eyes & soul core radiate like jewels
  vec3 base = vec3(0.008, 0.011, 0.024);

  // Soft cyan/violet radial back-glow cast by the floating Soul Core onto the dark chest lining
  float coreDist = length(vLocalPos - vec3(0.0, -0.27, 0.10));
  float coreGlow = exp(-coreDist * 4.4) * (0.28 * uCoreEnergy);
  vec3 col = base + mix(vec3(0.075, 0.56, 0.96), uEyeColor, 0.45) * coreGlow;
  col += vec3(0.10, 0.14, 0.34) * fresnel * 0.25;

  // Scan band + dissolve fire
  vec2 scan = evalAstralScan(vWorldPos);
  col += vec3(0.075, 0.56, 0.96) * (scan.x * 1.1 + scan.y * 0.25);
  col += vec3(0.18, 0.72, 1.0) * d.y * 2.2;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createInnerShroudMaterial(uniforms: GhostUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: INNER_SHROUD_VERTEX,
    fragmentShader: INNER_SHROUD_FRAGMENT,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 3. SHARED PBR INJECTION HELPER (for Mask, Trim, Halo, GyroRings, Petals)
 * ────────────────────────────────────────────────────────────────────────── */

interface PbrPatchOptions {
  cacheKey: string;
  uniforms: GhostUniforms;
  vertexDecl?: string;
  vertexNormalCode?: string;
  vertexPosCode?: string;
  fragmentDecl?: string;
  fragmentEmissiveCode: string;
  fresnelColor?: [number, number, number];
  fresnelStrength?: number;
}

function patchStandardMaterial(
  mat: THREE.MeshStandardMaterial,
  opts: PbrPatchOptions
): THREE.MeshStandardMaterial {
  const fCol = opts.fresnelColor ?? [0.09, 0.62, 1.0];
  const fStr = opts.fresnelStrength ?? 0.55;

  mat.customProgramCacheKey = () => opts.cacheKey;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, opts.uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
#include <common>
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}
varying vec3 vGhostWorldPos;
varying vec3 vGhostLocalPos;
varying vec2 vGhostUv;
${opts.vertexDecl ?? ''}
`
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
#include <beginnormal_vertex>
${opts.vertexNormalCode ?? ''}
`
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
#include <begin_vertex>
${opts.vertexPosCode ?? ''}
vGhostLocalPos = transformed;
vGhostUv = uv;
`
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
#include <project_vertex>
vec4 ghostWPos = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  ghostWPos = instanceMatrix * ghostWPos;
#endif
ghostWPos = modelMatrix * ghostWPos;
vGhostWorldPos = ghostWPos.xyz;
`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
#include <common>
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}
varying vec3 vGhostWorldPos;
varying vec3 vGhostLocalPos;
varying vec2 vGhostUv;
${opts.fragmentDecl ?? ''}
`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `
#include <clipping_planes_fragment>
vec2 ghostDissolve = evalGhostDissolve(vGhostWorldPos);
if (ghostDissolve.x < 0.5) discard;
`
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 gViewDir = normalize(vViewPosition);
  float gFresnel = pow(1.0 - clamp(dot(normalize(normal), gViewDir), 0.0, 1.0), 2.8);
  vec2 gScan = evalAstralScan(vGhostWorldPos);

  totalEmissiveRadiance += vec3(${fCol[0].toFixed(3)}, ${fCol[1].toFixed(3)}, ${fCol[2].toFixed(3)}) * gFresnel * (${fStr.toFixed(3)} + 0.25 * uHover + 0.35 * uReactionPulse);
  totalEmissiveRadiance += mix(vec3(0.075, 0.56, 0.96), vec3(0.95, 0.99, 1.0), 0.5) * gScan.x * 1.9;
  totalEmissiveRadiance += vec3(0.075, 0.56, 0.96) * gScan.y * 0.45;
  totalEmissiveRadiance += mix(vec3(0.075, 0.56, 0.96), vec3(0.45, 0.20, 1.0), 0.35) * ghostDissolve.y * 2.6;
  ${opts.fragmentEmissiveCode}
}
`
      );
  };
  return mat;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 4. PORCELAIN-OBSIDIAN PHANTOM MASK (Sculpted Visage + Luminous Filigree)
 * ────────────────────────────────────────────────────────────────────────── */

export function createMaskMaterial(
  uniforms: GhostUniforms,
  envMap?: THREE.Texture | null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x161b2a),
    roughness: 0.17,
    metalness: 0.34,
    envMap: envMap ?? null,
    envMapIntensity: 1.75,
  });

  return patchStandardMaterial(mat, {
    cacheKey: 'ghost-mask-v1',
    uniforms,
    fresnelColor: [0.38, 0.62, 0.98],
    fresnelStrength: 0.42,
    fragmentEmissiveCode: /* glsl */ `
      // Procedural razor-sharp luminous micro-rune & telemetry filigree on mask surface
      // vGhostUv: x in [0..1] (0.5 = nose centerline), y in [0..1] (0 = chin, 1 = forehead)
      float cx = abs(vGhostUv.x - 0.5) * 2.0; // 0 at center, 1 at outer edge
      float cy = vGhostUv.y;

      // 1. Forehead precision AI diamond chevron crown sigil (centered around y ≈ 0.79)
      float fhDx = cx;
      float fhDy = (cy - 0.785) * 1.35;
      float diamondDist = abs(fhDx * 1.55) + abs(fhDy);
      float diamondRing = smoothstep(0.013, 0.003, abs(diamondDist - 0.052));
      float diamondCore = smoothstep(0.022, 0.005, diamondDist);
      // Tiny flanking temple wing ticks beside forehead diamond
      float wingLine = smoothstep(0.007, 0.0015, abs(cy - (0.785 - fhDx * 0.14)))
                     * smoothstep(0.075, 0.095, fhDx) * smoothstep(0.24, 0.21, fhDx);

      // 2. Sculpted cheekbone telemetry sweep lines (curving cleanly below eye sockets)
      float cheekCurveY = 0.445 - pow(cx - 0.34, 2.0) * 0.42;
      float cheekLine = smoothstep(0.0065, 0.0015, abs(cy - cheekCurveY))
                      * smoothstep(0.20, 0.24, cx) * smoothstep(0.68, 0.62, cx);
      // Second parallel micro-accent below outer cheek
      float cheekLine2 = smoothstep(0.0055, 0.0015, abs(cy - (cheekCurveY - 0.036)))
                       * smoothstep(0.32, 0.36, cx) * smoothstep(0.60, 0.56, cx);

      // 3. Delicate chin centerline vertical trace
      float chinLine = smoothstep(0.006, 0.0015, cx)
                     * smoothstep(0.11, 0.15, cy) * smoothstep(0.29, 0.25, cy);

      float runeMask = clamp(diamondRing + diamondCore * 0.7 + wingLine * 0.8 + cheekLine * 0.75 + cheekLine2 * 0.5 + chinLine * 0.65, 0.0, 1.0);
      // Gentle living telemetry wave traveling up the mask
      float pulse = 0.42 + 0.18 * sin(uTime * 2.2 - cy * 6.0) + 0.55 * uHover + 1.15 * uReactionPulse + 0.45 * (uCoreEnergy - 1.0);
      vec3 runeColor = mix(vec3(0.075, 0.56, 0.96), uEyeColor, 0.55);
      totalEmissiveRadiance += runeColor * runeMask * pulse;

      // Subtle underglow on chin/jaw from the glowing Soul Core below
      float chinUnderglow = smoothstep(0.45, 0.02, cy) * smoothstep(0.65, 0.0, cx);
      totalEmissiveRadiance += mix(vec3(0.075, 0.56, 0.96), uEyeColor, 0.45) * chinUnderglow * 0.14 * uCoreEnergy;
    `,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 5. BIOLUMINESCENT EXPRESSIVE EYES (Analytical SDF Curved Optical Lenses)
 * ────────────────────────────────────────────────────────────────────────── */

const EYES_VERTEX = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
attribute float aEyeSide; // -1 left eye, +1 right eye
varying vec2 vUv;
varying float vSide;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vSide = aEyeSide;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EYES_FRAGMENT = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}

varying vec2 vUv;
varying float vSide;
varying vec3 vWorldPos;

void main() {
  vec2 d = evalGhostDissolve(vWorldPos);
  if (d.x < 0.5) discard;

  // Map uv [0..1] to centered [-1..1]
  vec2 p = vUv * 2.0 - 1.0;

  // Subtle aristocratic outer-corner catseye tilt (outer side = +vSide)
  float slant = -0.15 * vSide;
  float cs = cos(slant);
  float sn = sin(slant);
  vec2 q = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);

  // Taper inner/outer corners horizontally for sleek almond proportion
  float xAbs = abs(q.x);
  // Slight organic arch: outer corner slightly sharper than inner
  float archBase = max(0.0, 1.0 - pow(xAbs / 0.84, 1.85));

  // Mood shaping:
  //   uEyeMood =  0 -> sleek mysterious AI almond
  //   uEyeMood = +1 -> alert, tall wide aperture
  //   uEyeMood = -1 -> serene joyful smile-arc crescent (^ ^)
  float alertFactor = max(0.0, uEyeMood);
  float smileFactor = max(0.0, -uEyeMood);

  float openHeight = mix(0.46, 0.64, alertFactor) * (1.0 - 0.94 * uBlink);
  // Upper lid curve
  float upperY = archBase * openHeight + 0.04 * smileFactor * archBase;
  // Lower lid lifts upward during serene smile OR gently meets upper lid on blink
  float lowerSmileLift = smileFactor * 0.44 * pow(archBase, 0.82);
  float lowerBlinkLift = uBlink * 0.10 * archBase;
  float lowerY = -archBase * mix(0.32, 0.48, alertFactor) * (1.0 - 0.82 * uBlink) + lowerSmileLift + lowerBlinkLift;

  // Signed distance inside the curved almond eye opening (negative inside)
  float dTop = q.y - upperY;
  float dBot = lowerY - q.y;
  float dEnds = (xAbs - 0.84) * 0.95;
  float eyeSdf = max(max(dTop, dBot), dEnds);

  // Crisp luminous aperture mask + soft bioluminescent outer orbital halo
  float aperture = smoothstep(0.032, -0.028, eyeSdf);
  float outerHalo = exp(-max(eyeSdf, 0.0) * 6.8) * (0.42 + 0.25 * uHover + 0.22 * uReactionPulse) * (1.0 - 0.65 * uBlink);

  // Razor-thin closed-eyelash cyan glint right when blink peaks
  float lidLineY = mix(lowerY, upperY, 0.5);
  float lashGlint = exp(-pow((q.y - lidLineY) / 0.038, 2.0)) * smoothstep(0.84, 0.2, xAbs) * smoothstep(0.65, 0.98, uBlink);

  // Gaze-tracked holographic optical iris
  vec2 gazeShift = vec2(uGaze.x * 0.26, uGaze.y * 0.16);
  vec2 ip = q - gazeShift;
  // Aspect compensate so iris is a clean optical circle inside the almond window
  vec2 irisVec = vec2(ip.x * 1.38, ip.y * 1.0);
  float irisR = length(irisVec);
  float irisAng = atan(irisVec.y, irisVec.x);

  // Layered iris anatomy:
  // 1. Soft saturated orbital luminescence
  float scleraGlow = 0.38 + 0.35 * (1.0 - smoothstep(0.15, 0.72, irisR));
  // 2. Precision luminous outer iris ring
  float irisOuterRing = smoothstep(0.055, 0.012, abs(irisR - 0.34));
  // 3. Rotating holographic micro-telemetry ticks inside the iris
  float rotSpeed = uTime * (0.65 + 2.6 * step(0.01, uScanProgress) * step(uScanProgress, 0.99));
  float ticks = smoothstep(0.45, 0.92, cos(irisAng * 12.0 + rotSpeed * vSide));
  float tickRing = smoothstep(0.06, 0.015, abs(irisR - 0.255)) * ticks * 0.65;
  // 4. Crisp luminous diamond/vertical-slit inner core (subtle AI sentinel signature)
  float diamondCore = smoothstep(0.145, 0.035, abs(irisVec.x) * 1.25 + abs(irisVec.y) * 0.85);
  // 5. Crisp white corneal catchlight (brings instant soul & life!)
  float catchlight = smoothstep(0.075, 0.015, length(irisVec - vec2(-0.10, 0.11)));

  vec3 baseHue = uEyeColor;
  vec3 whiteHot = vec3(0.98, 0.995, 1.0);

  vec3 insideCol = baseHue * (scleraGlow * 1.25 + irisOuterRing * 1.35 + tickRing * 1.1);
  insideCol += mix(baseHue, whiteHot, 0.82) * diamondCore * 1.95;
  insideCol += whiteHot * catchlight * 1.45;
  // Subtle boost on hover / scan / reaction
  float intensityBoost = 1.0 + 0.28 * uHover + 0.45 * uReactionPulse + 0.22 * (uCoreEnergy - 1.0);
  insideCol *= intensityBoost;

  // Fade outer patch perimeter smoothly to 0 so the quad boundary is 100% invisible
  float edgeFeather = smoothstep(1.0, 0.78, max(abs(p.x), abs(p.y)));

  vec3 col = insideCol * aperture + baseHue * outerHalo * 1.05 + mix(baseHue, whiteHot, 0.5) * lashGlint * 1.3;
  // Add scan ring flash across eyes
  vec2 scan = evalAstralScan(vWorldPos);
  col += whiteHot * scan.x * 1.1 * (aperture + outerHalo);
  col += baseHue * d.y * 1.8;

  float alpha = clamp((aperture + outerHalo * 0.85 + lashGlint * 0.9) * edgeFeather * uFade, 0.0, 1.0);
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createEyesMaterial(uniforms: GhostUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: EYES_VERTEX,
    fragmentShader: EYES_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 6. SUSPENDED SOUL CORE CRYSTAL (Prismatic Faceted Astral Diamond)
 * ────────────────────────────────────────────────────────────────────────── */

const CORE_CRYSTAL_VERTEX = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
attribute float aLayer; // 0 = inner glowing fire core, 1 = outer faceted crystal shell
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;
varying float vLayer;

void main() {
  vLayer = aLayer;
  vec3 pos = position;
  // Subtle energetic heartbeat expansion during soul-flare
  float beat = 1.0 + 0.045 * sin(uTime * 3.4) * uMotion + 0.095 * (uCoreEnergy - 1.0);
  pos *= beat;

  vLocalPos = pos;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CORE_CRYSTAL_FRAGMENT = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocalPos;
varying float vLayer;

void main() {
  vec2 d = evalGhostDissolve(vWorldPos);
  if (d.x < 0.5) discard;

  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 2.2);

  // Swirling internal astral refraction caustics
  float caustic = ghostGyroid(vLocalPos * 16.0 + vec3(0.0, -uTime * 2.2, uTime * 1.4));
  float causticHi = smoothstep(0.55, 0.92, caustic);

  // Faceted crystal specular flashes
  vec3 L1 = normalize(vec3(-0.4, 0.7, 0.6));
  vec3 L2 = normalize(vec3(0.7, 0.3, -0.5));
  float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 40.0) * 1.35
             + pow(max(dot(N, normalize(L2 + V)), 0.0), 28.0) * 0.85;

  vec3 colCyan = vec3(0.12, 0.72, 1.0);
  vec3 colViolet = vec3(0.52, 0.24, 1.0);
  vec3 colWhite = vec3(0.97, 0.99, 1.0);

  // Blend core hue smoothly with active reaction eyeColor
  vec3 primary = mix(colCyan, uEyeColor, 0.45);
  vec3 outerTint = mix(primary, colViolet, clamp(0.32 + 0.45 * fresnel + 0.2 * sin(uTime * 1.4), 0.0, 1.0));

  // Inner heart burns brilliant white-cyan; outer faceted shell refracts deep violet-cyan with blazing rims
  vec3 innerCol = mix(primary, colWhite, 0.55 + 0.35 * causticHi) * (1.25 + 0.65 * uCoreEnergy);
  vec3 outerCol = mix(vec3(0.06, 0.14, 0.28), outerTint, 0.48 + 0.52 * causticHi);
  outerCol += mix(primary, colWhite, 0.52) * fresnel * (1.35 + 0.55 * uCoreEnergy);
  outerCol += colWhite * spec;
  outerCol *= (0.95 + 0.45 * (uCoreEnergy - 1.0) + 0.2 * uHover);

  vec3 col = mix(innerCol, outerCol, vLayer);

  vec2 scan = evalAstralScan(vWorldPos);
  col += colWhite * scan.x * 1.4;
  col += colCyan * d.y * 2.0;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createCoreCrystalMaterial(uniforms: GhostUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: CORE_CRYSTAL_VERTEX,
    fragmentShader: CORE_CRYSTAL_FRAGMENT,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 7. SOUL CORE GYROSCOPIC MICRO-RINGS (2 Counter-Rotating Rings, 1 Draw Call)
 * ────────────────────────────────────────────────────────────────────────── */

export function createGyroRingsMaterial(
  uniforms: GhostUniforms,
  envMap?: THREE.Texture | null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xd0e2ff),
    metalness: 0.94,
    roughness: 0.15,
    envMap: envMap ?? null,
    envMapIntensity: 1.9,
  });

  return patchStandardMaterial(mat, {
    cacheKey: 'ghost-gyro-v1',
    uniforms,
    fresnelColor: [0.16, 0.72, 1.0],
    fresnelStrength: 0.7,
    vertexDecl: /* glsl */ `
      attribute float aRingId; // 0 = inner tilted gyro ring, 1 = outer counter-tilted ring
      varying float vRingId;
    `,
    vertexNormalCode: /* glsl */ `
      vRingId = aRingId;
      // Monotonic forward spin + energetic phase kick during soul-flare (never rewinds)
      float gSpin0 = uTime * 0.95 * uMotion + (uCoreEnergy - 1.0) * 1.55;
      float gSpin1 = -uTime * 0.68 * uMotion - (uCoreEnergy - 1.0) * 1.25;
      mat3 gRot = aRingId < 0.5
        ? ghostAxisAngleMat(vec3(0.54, 0.80, 0.25), gSpin0)
        : ghostAxisAngleMat(vec3(-0.48, 0.70, -0.52), gSpin1);
      objectNormal = gRot * objectNormal;
    `,
    vertexPosCode: /* glsl */ `
      float gSpinP0 = uTime * 0.95 * uMotion + (uCoreEnergy - 1.0) * 1.55;
      float gSpinP1 = -uTime * 0.68 * uMotion - (uCoreEnergy - 1.0) * 1.25;
      mat3 gRotP = aRingId < 0.5
        ? ghostAxisAngleMat(vec3(0.54, 0.80, 0.25), gSpinP0)
        : ghostAxisAngleMat(vec3(-0.48, 0.70, -0.52), gSpinP1);
      float gExpand = 1.0 + (uCoreEnergy - 1.0) * (aRingId < 0.5 ? 0.08 : 0.14) + uBloom * 0.07;
      transformed = (gRotP * transformed) * gExpand;
    `,
    fragmentDecl: `varying float vRingId;`,
    fragmentEmissiveCode: /* glsl */ `
      vec3 ringHue = vRingId < 0.5 ? mix(vec3(0.10, 0.68, 1.0), uEyeColor, 0.5) : vec3(0.42, 0.24, 1.0);
      totalEmissiveRadiance += ringHue * (0.28 + 0.42 * (uCoreEnergy - 1.0) + 0.22 * uHover);
    `,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 8. SOUL CORE VOLUMETRIC BILLBOARD AURA (1 Additive Quad, GPU Billboarded)
 * ────────────────────────────────────────────────────────────────────────── */

const CORE_AURA_VERTEX = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
varying vec2 vUv;

void main() {
  vUv = uv;
  float scale = 1.0 + 0.12 * sin(uTime * 2.5) * uMotion + 0.34 * (uCoreEnergy - 1.0) + 0.14 * uHover;
  // Spherical GPU billboard using modelView center + camera-aligned XY offsets
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mvCenter.xy += position.xy * scale;
  gl_Position = projectionMatrix * mvCenter;
}
`;

const CORE_AURA_FRAGMENT = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  // Soft exponential plasma glow
  float softGlow = exp(-r * r * 5.2) * 0.62;
  float hotCore = exp(-r * r * 24.0) * 0.72;

  // Delicate rotating 4-point astral star flare
  float ang = uTime * 0.35 * uMotion;
  float ca = cos(ang);
  float sa = sin(ang);
  vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  float spikeH = exp(-abs(rp.y) * 26.0) * exp(-abs(rp.x) * 3.6);
  float spikeV = exp(-abs(rp.x) * 26.0) * exp(-abs(rp.y) * 3.6);
  float starFlare = (spikeH + spikeV) * (0.28 + 0.32 * (uCoreEnergy - 1.0) + 0.18 * uReactionPulse);

  // Faint expanding concentric energy pulse ring during soul-flare
  float pulseR = fract(uTime * 0.55);
  float ring = exp(-pow((r - pulseR * 0.92) / 0.055, 2.0)) * (1.0 - pulseR) * (0.14 + 0.45 * clamp(uCoreEnergy - 1.0, 0.0, 2.0));

  float edgeFade = smoothstep(1.0, 0.62, r);
  vec3 cCyan = mix(vec3(0.075, 0.56, 0.96), uEyeColor, 0.45);
  vec3 cViolet = vec3(0.45, 0.20, 1.0);
  vec3 cWhite = vec3(0.95, 0.99, 1.0);

  vec3 col = mix(cViolet, cCyan, smoothstep(0.85, 0.15, r)) * (softGlow + ring);
  col += mix(cCyan, cWhite, 0.65) * (hotCore + starFlare);

  float energy = (0.58 + 0.48 * (uCoreEnergy - 1.0) + 0.18 * uHover) * (1.0 - 0.55 * uPhase) * uFade;
  float mask = energy * edgeFade;
  if (mask < 0.002) discard;

  gl_FragColor = vec4(col * mask, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = clamp(max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)), 0.0, 1.0);
}
`;

export function createCoreAuraMaterial(uniforms: GhostUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: CORE_AURA_VERTEX,
    fragmentShader: CORE_AURA_FRAGMENT,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 9. MANTLE METALLIC TRIM & FILIGREE PIPING (Cowl Brow + Keyhole Edging)
 * ────────────────────────────────────────────────────────────────────────── */

export function createMantleTrimMaterial(
  uniforms: GhostUniforms,
  envMap?: THREE.Texture | null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xcbd8ef),
    metalness: 0.94,
    roughness: 0.18,
    envMap: envMap ?? null,
    envMapIntensity: 1.85,
  });

  return patchStandardMaterial(mat, {
    cacheKey: 'ghost-trim-v1',
    uniforms,
    fresnelColor: [0.14, 0.68, 1.0],
    fresnelStrength: 0.65,
    vertexDecl: /* glsl */ `
      // Exact same mantle meta (v, edgeDist, hemWeight, theta) so trim stays welded 0.000mm flush
      attribute vec4 aMantleMeta;
    `,
    vertexPosCode: /* glsl */ `
      float tmV = aMantleMeta.x;
      float tmEdge = aMantleMeta.y;
      float tmHem = aMantleMeta.z;
      float tmTheta = aMantleMeta.w;
      float tmW1 = sin(tmTheta * 3.0 - uTime * 2.15 + tmV * 4.8);
      float tmW2 = cos(tmTheta * 5.0 + uTime * 1.55 - tmV * 6.4);
      float tmW3 = sin(tmTheta * 2.0 + uTime * 0.92 + tmV * 3.1);
      float tmRadWave = (tmW1 * 0.036 + tmW2 * 0.018 + tmW3 * 0.014) * tmHem * uMotion;
      float tmVertWave = (cos(tmTheta * 4.0 - uTime * 1.85 + tmV * 3.5) * 0.022 + tmW1 * 0.012) * tmHem * uMotion;

      float xzL = max(length(transformed.xz), 0.0001);
      vec2 rDir = transformed.xz / xzL;
      float tmBloom = uBloom * (0.19 * tmHem + 0.055 * (1.0 - tmEdge) * smoothstep(0.08, 0.55, tmV));
      float tmBreathe = sin(uTime * 1.65 - tmV * 2.4) * 0.010 * smoothstep(0.15, 0.75, tmV) * uMotion;
      transformed.xz += rDir * (tmRadWave + tmBloom + tmBreathe);
      transformed.y += tmVertWave + uBloom * 0.095 * tmHem;
      transformed.z -= tmHem * (0.028 * sin(uTime * 1.3 + tmTheta) * uMotion + 0.04 * uBloom);
    `,
    fragmentEmissiveCode: /* glsl */ `
      // Subtle luminous cyan edge trace pulsing along the couture collar filigree
      float trace = 0.20 + 0.14 * sin(uTime * 2.4 - vGhostLocalPos.y * 5.0) + 0.35 * uHover + 0.55 * uReactionPulse;
      totalEmissiveRadiance += mix(vec3(0.075, 0.56, 0.96), uEyeColor, 0.4) * trace;
    `,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 10. FLOWING SPECTRAL RIBBON-WISPS (6 Asymmetric Ethereal Silk Tendrils)
 * ────────────────────────────────────────────────────────────────────────── */

const WISPS_VERTEX = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
// x: t [0 root .. 1 tip], y: phase, z: azimuth angle, w: sway amp
attribute vec4 aWispMeta;

varying vec2 vUv;
varying vec4 vMeta;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vUv = uv;
  vMeta = aWispMeta;
  vec3 pos = position;
  vec3 nrm = normal;

  float t = aWispMeta.x;
  float phase = aWispMeta.y;
  float ang = aWispMeta.z;
  float amp = aWispMeta.w;

  // Traveling multi-harmonic silk waves amplifying gracefully toward the free tip
  float tPow = t * t;
  float waveA = sin(t * 5.4 - uTime * 2.5 + phase) * 0.085 * amp;
  float waveB = cos(t * 8.6 - uTime * 3.4 + phase * 1.7) * 0.032 * amp;
  float sway = (waveA + waveB) * tPow * uMotion;

  vec2 radDir = vec2(sin(ang), cos(ang));
  vec2 tanDir = vec2(cos(ang), -sin(ang));

  // Outward radial billow + lift during veil-bloom
  float bloomOut = uBloom * 0.24 * tPow;
  float bloomUp = uBloom * 0.11 * t;

  pos.xz += radDir * (sway + bloomOut) + tanDir * (waveB * 1.5 * tPow * uMotion);
  pos.y += bloomUp + sin(t * 3.6 - uTime * 2.0 + phase) * 0.025 * t * uMotion;

  // Approximate normal wave twist for silky shimmering highlights
  nrm = normalize(nrm + vec3(tanDir.x, 0.0, tanDir.y) * (waveA * 2.4 * t));

  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * nrm);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WISPS_FRAGMENT = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}

varying vec2 vUv;
varying vec4 vMeta;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  float t = vMeta.x;
  float phase = vMeta.y;

  // Smooth fade-in at attachment inside mantle, gossamer dissolve toward tip
  float rootFade = smoothstep(0.0, 0.16, t);
  float tipFade = smoothstep(1.0, 0.28, t);
  // Soft feather across ribbon width (uv.x in [0..1])
  float centerDist = abs(vUv.x - 0.5) * 2.0;
  float widthFeather = smoothstep(1.0, 0.12, centerDist);

  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 1.8);

  // Traveling luminous plasma vein running along the silk center spine
  float spine = exp(-pow(centerDist / 0.28, 2.0));
  float comet = smoothstep(0.35, 0.95, sin(t * 7.0 - uTime * 3.2 + phase) * 0.5 + 0.5);

  vec3 colPearl = vec3(0.74, 0.88, 1.0);
  vec3 colCyan = vec3(0.075, 0.56, 0.96);
  vec3 colViolet = vec3(0.42, 0.18, 0.96);

  vec3 hue = mix(colCyan, colViolet, clamp(0.25 + 0.65 * t + 0.2 * sin(phase), 0.0, 1.0));
  vec3 col = mix(hue, colPearl, 0.35 + 0.45 * spine * comet);
  col += mix(colPearl, colCyan, 0.5) * fresnel * (0.85 + 0.45 * uBloom + 0.35 * uHover);

  // Scan band
  vec2 scan = evalAstralScan(vWorldPos);
  col += vec3(0.92, 0.98, 1.0) * scan.x * 1.5;

  // Phase-shift mist boost & intro materialize
  float fadeFactor = smoothstep(0.0, 0.55, uFade);
  float phaseBoost = 1.0 + 0.5 * uPhase;
  float alpha = rootFade * tipFade * widthFeather * (0.42 + 0.34 * fresnel + 0.22 * spine * comet) * fadeFactor * (1.0 - 0.35 * uPhase);
  alpha = clamp(alpha, 0.0, 0.88);
  if (alpha < 0.005) discard;

  gl_FragColor = vec4(col * phaseBoost, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createWispsMaterial(uniforms: GhostUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: WISPS_VERTEX,
    fragmentShader: WISPS_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 11. CHRONO-ASTROLABE HALO CROWN (Brushed Titanium Metal + Energy Arc)
 * ────────────────────────────────────────────────────────────────────────── */

export function createHaloMetalMaterial(
  uniforms: GhostUniforms,
  envMap?: THREE.Texture | null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x8899b5),
    metalness: 0.93,
    roughness: 0.20,
    envMap: envMap ?? null,
    envMapIntensity: 1.9,
  });

  return patchStandardMaterial(mat, {
    cacheKey: 'ghost-halo-metal-v1',
    uniforms,
    fresnelColor: [0.16, 0.64, 1.0],
    fresnelStrength: 0.52,
    fragmentEmissiveCode: /* glsl */ `
      // Subtle azimuthal cyan-to-violet metallic shimmer along the astrolabe spires
      float ang = atan(vGhostLocalPos.y, vGhostLocalPos.x);
      float glint = smoothstep(0.55, 1.0, cos(ang * 4.0 - uTime * 1.4));
      vec3 accent = mix(vec3(0.075, 0.56, 0.96), vec3(0.45, 0.20, 1.0), 0.5 + 0.5 * sin(ang + uTime * 0.5));
      totalEmissiveRadiance += accent * (0.10 + 0.24 * glint + 0.32 * uHover + 0.45 * uReactionPulse);
    `,
  });
}

const HALO_ENERGY_VERTEX = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
varying vec3 vWorldPos;
varying vec3 vLocalPos;

void main() {
  vLocalPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const HALO_ENERGY_FRAGMENT = /* glsl */ `
${GLSL_GHOST_UNIFORMS}
${GLSL_SPECTRAL_HELPERS}

varying vec3 vWorldPos;
varying vec3 vLocalPos;

void main() {
  float ang = atan(vLocalPos.y, vLocalPos.x);

  // Two opposing luminous orbital light-comets gliding smoothly around the astrolabe ring
  float p1 = fract((ang + 3.14159265) / 6.2831853 - uTime * 0.22 * uMotion);
  float p2 = fract(p1 + 0.5);
  float comet1 = pow(smoothstep(0.35, 1.0, p1), 3.0);
  float comet2 = pow(smoothstep(0.35, 1.0, p2), 3.0);

  float baseLine = 0.22 + 0.18 * uHover + 0.32 * uBloom + 0.28 * (uCoreEnergy - 1.0);
  float intensity = baseLine + (comet1 + comet2) * (0.85 + 0.45 * uHover + 0.75 * uReactionPulse);

  vec3 cCyan = vec3(0.10, 0.68, 1.0);
  vec3 cViolet = vec3(0.50, 0.24, 1.0);
  vec3 cWhite = vec3(0.95, 0.99, 1.0);

  vec3 col = mix(cViolet, cCyan, comet1 / max(comet1 + comet2, 0.001));
  col = mix(col, cWhite, clamp((comet1 + comet2) * 0.55, 0.0, 0.75));

  vec2 scan = evalAstralScan(vWorldPos);
  col += cWhite * scan.x * 1.4;

  float vis = smoothstep(0.25, 0.95, uFade) * (1.0 - 0.55 * uPhase);
  if (vis < 0.002) discard;

  gl_FragColor = vec4(col * intensity * vis, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = clamp(max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)), 0.0, 1.0);
}
`;

export function createHaloEnergyMaterial(uniforms: GhostUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: HALO_ENERGY_VERTEX,
    fragmentShader: HALO_ENERGY_FRAGMENT,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 12. ARTICULATED SPECTRAL SHOULDER PETALS (InstancedMesh, GPU Animated)
 * ────────────────────────────────────────────────────────────────────────── */

export function createShoulderPetalsMaterial(
  uniforms: GhostUniforms,
  envMap?: THREE.Texture | null
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x475569),
    metalness: 0.84,
    roughness: 0.19,
    envMap: envMap ?? null,
    envMapIntensity: 1.85,
  });

  return patchStandardMaterial(mat, {
    cacheKey: 'ghost-petals-v1',
    uniforms,
    fresnelColor: [0.16, 0.68, 1.0],
    fresnelStrength: 0.65,
    vertexDecl: /* glsl */ `
      // x: side (-1/+1), y: tierNorm [0..1], z: phaseOffset, w: bloomSpread
      attribute vec4 aPetalData;
      varying float vPetalTip;
      varying float vPetalSide;
    `,
    vertexNormalCode: /* glsl */ `
      vPetalSide = aPetalData.x;
      // Symmetric seraph-wing splay & staggered breathing around each petal's local root
      float pSplay = uBloom * (0.24 + 0.16 * aPetalData.w) * aPetalData.x;
      float pBreath = sin(uTime * 1.9 + aPetalData.z) * 0.055 * uMotion * aPetalData.x;
      float pAng = pSplay + pBreath;
      float pC = cos(pAng);
      float pS = sin(pAng);
      objectNormal.xy = mat2(pC, -pS, pS, pC) * objectNormal.xy;
    `,
    vertexPosCode: /* glsl */ `
      vPetalTip = clamp(uv.y, 0.0, 1.0);
      float pSplay2 = uBloom * (0.24 + 0.16 * aPetalData.w) * aPetalData.x;
      float pBreath2 = sin(uTime * 1.9 + aPetalData.z) * 0.055 * uMotion * aPetalData.x;
      float pAng2 = pSplay2 + pBreath2;
      float pC2 = cos(pAng2);
      float pS2 = sin(pAng2);
      transformed.xy = mat2(pC2, -pS2, pS2, pC2) * transformed.xy;

      // Glide radially outward along each blade's +Y length axis during veil-bloom + staggered hover
      float pHover = sin(uTime * 1.65 + aPetalData.z) * 0.018 * uMotion;
      transformed.y += pHover + uBloom * (0.075 + 0.065 * aPetalData.w);
      transformed.z += uBloom * 0.025 * (0.5 - aPetalData.y);
    `,
    fragmentDecl: /* glsl */ `
      varying float vPetalTip;
      varying float vPetalSide;
    `,
    fragmentEmissiveCode: /* glsl */ `
      // Luminous iridescent crystalline tip fade (cyan on right wing, violet-cyan blend on left)
      float tipGlow = smoothstep(0.42, 1.0, vPetalTip);
      vec3 tipHue = vPetalSide > 0.0
        ? mix(vec3(0.075, 0.56, 0.96), vec3(0.75, 0.94, 1.0), 0.35)
        : mix(vec3(0.45, 0.22, 1.0), vec3(0.14, 0.68, 1.0), 0.5);
      totalEmissiveRadiance += tipHue * tipGlow * (0.34 + 0.42 * uHover + 0.72 * uBloom + 0.45 * uReactionPulse);
    `,
  });
}

/* ──────────────────────────────────────────────────────────────────────────
 * 13. PROCEDURAL LUXURY STUDIO PMREM ENVIRONMENT MAP (Zero External HDRIs)
 * ────────────────────────────────────────────────────────────────────────── */

/**
 * Generates an HDR-boosted dark-luxury studio light-box PMREM environment map
 * entirely in GPU memory, then disposes every temporary studio asset immediately.
 * Gives brushed titanium, obsidian porcelain, and shoulder petals crisp luxury highlights.
 */
export function createStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x05070d);

  const addLightPanel = (
    w: number,
    h: number,
    color: THREE.Color,
    pos: [number, number, number]
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // Overhead cool-pearl master softbox
  addLightPanel(8.5, 8.5, new THREE.Color(1.45, 1.60, 1.85), [0, 5.2, 1.2]);
  // Left high-contrast silver-white key ribbon (razor metallic gleam)
  addLightPanel(3.4, 7.5, new THREE.Color(1.9, 2.0, 2.2), [-5.6, 1.8, 3.2]);
  // Right HDR ice-cyan kicker strip (#38bdf8 boosted for jewel-like reflections)
  addLightPanel(3.2, 7.2, new THREE.Color(0.28, 1.45, 2.35), [5.4, 1.3, -1.2]);
  // Back-left HDR astral-violet rim strip (#8b5cf6)
  addLightPanel(4.2, 6.4, new THREE.Color(0.85, 0.42, 2.15), [-4.4, 0.8, -4.8]);
  // Subtle front-low cool bounce fill so under-bevels stay readable
  addLightPanel(5.0, 2.6, new THREE.Color(0.32, 0.44, 0.65), [0.8, -4.4, 3.5]);

  // Delicate cool horizon specular ring so horizontal titanium facets catch crisp glints
  const horizonRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.2, 0.14, 8, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.72, 0.95) })
  );
  horizonRing.rotation.x = Math.PI * 0.5;
  horizonRing.position.y = 0.6;
  envScene.add(horizonRing);

  const renderTarget = pmrem.fromScene(envScene, 0.035);

  // Immediately dispose temporary light-box geometries, materials, and PMREM generator
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) {
        obj.material.dispose();
      }
    }
  });
  pmrem.dispose();

  return renderTarget;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 14. PROCEDURAL RADIAL GLOW TEXTURE (for engine ground halo / optional sprites)
 * ────────────────────────────────────────────────────────────────────────── */

export function createRadialGlowTexture(
  size = 64,
  innerColor = 'rgba(255, 255, 255, 1)',
  midColor = 'rgba(186, 230, 253, 0.45)',
  outerColor = 'rgba(56, 189, 248, 0)'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.35, midColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
