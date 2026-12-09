import * as THREE from 'three';

export interface GhostBodyGeometryData {
  geometry: THREE.BufferGeometry;
  basePositions: Float32Array;
  hemWeights: Float32Array;
  angles: Float32Array;
}

/**
 * Procedural liquid-pearl ghost body matching GhostDetectiveLogo.tsx:
 * Smooth organic dome head, gently contoured torso, and a 5-lobe wavy scalloped bottom hem.
 * Precomputes base positions, per-vertex hem weights, and azimuthal angles for zero-allocation
 * real-time vertex animation in the render loop.
 */
export function createGhostBodyGeometry(
  radialSegments = 48,
  heightSegments = 32
): GhostBodyGeometryData {
  const vertexCount = (radialSegments + 1) * (heightSegments + 1);
  const positions = new Float32Array(vertexCount * 3);
  const basePositions = new Float32Array(vertexCount * 3);
  const hemWeights = new Float32Array(vertexCount);
  const angles = new Float32Array(vertexCount);
  const uvs = new Float32Array(vertexCount * 2);

  // Ghost body spans roughly y in [-0.95, 0.72]
  const topY = 0.72;
  const bodyHeight = 1.66;
  const maxRadiusX = 0.72;
  const maxRadiusZ = 0.64; // Slightly flatter front-to-back like the sleek logo silhouette

  let vIdx = 0;
  for (let iy = 0; iy <= heightSegments; iy++) {
    // t = 0 at very top crown, t = 1 at bottom scalloped hem
    const t = iy / heightSegments;

    // Profile radius curve: smooth dome from t=0..0.38, fullness through torso, gentle flare at hem
    let profileR: number;
    if (t < 0.36) {
      const domeT = t / 0.36;
      profileR = Math.sin(domeT * Math.PI * 0.5);
      // Soften top apex slightly
      profileR = Math.pow(profileR, 0.88);
    } else {
      const torsoT = (t - 0.36) / 0.64;
      // Subtle organic waist and slight graceful bell flare near bottom
      profileR = 1.0 + 0.06 * Math.sin(torsoT * Math.PI * 0.85) + 0.07 * torsoT * torsoT;
    }

    // Weight for hem ripple animation (0 on head, smoothly ramping to 1 at bottom hem)
    const hemW = t > 0.35 ? Math.pow((t - 0.35) / 0.65, 1.85) : 0;

    // Vertical coordinate with slightly slower dome descent at the very top
    const baseY =
      t < 0.36
        ? topY - 0.52 * (1 - Math.cos((t / 0.36) * Math.PI * 0.5))
        : topY - 0.52 - ((t - 0.36) / 0.64) * (bodyHeight - 0.52);

    for (let ix = 0; ix <= radialSegments; ix++) {
      const u = ix / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // 5-lobe scalloped wave around the bottom hem, matching the logo's wavy base
      const lobeWave = Math.cos(theta * 5 + Math.PI * 0.1) * 0.085;
      const secondaryWave = Math.sin(theta * 10) * 0.015;
      const yOffset = (lobeWave + secondaryWave) * hemW;

      // Subtle radial fluting on the lower hem so it catches studio highlights like liquid silk
      const radialFlute = 1 + Math.cos(theta * 5 + Math.PI * 0.1) * 0.045 * hemW;

      const x = sinT * profileR * maxRadiusX * radialFlute;
      const z = cosT * profileR * maxRadiusZ * radialFlute;
      const y = baseY + yOffset;

      const p3 = vIdx * 3;
      positions[p3] = x;
      positions[p3 + 1] = y;
      positions[p3 + 2] = z;

      basePositions[p3] = x;
      basePositions[p3 + 1] = y;
      basePositions[p3 + 2] = z;

      hemWeights[vIdx] = hemW;
      angles[vIdx] = theta;

      const p2 = vIdx * 2;
      uvs[p2] = u;
      uvs[p2 + 1] = 1 - t;

      vIdx++;
    }
  }

  const indices: number[] = [];
  const stride = radialSegments + 1;
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < radialSegments; ix++) {
      const a = iy * stride + ix;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return { geometry, basePositions, hemWeights, angles };
}

/**
 * Classic detective Fedora brim: wide elliptical disk with signature front dip,
 * gentle back upturn, and subtle beveled thickness.
 */
export function createFedoraBrimGeometry(
  radialSegments = 56,
  ringSegments = 8
): THREE.BufferGeometry {
  const innerRx = 0.56;
  const innerRz = 0.54;
  const outerRx = 1.18;
  const outerRz = 0.98;
  const thickness = 0.048;

  // Build closed top + bottom + outer edge surface via a profile around the cross-section
  // Profile parameter s in [0, 1] goes: inner-top -> outer-top -> outer-rim -> outer-bottom -> inner-bottom
  const profilePoints = ringSegments * 2 + 2;
  const vertexCount = (radialSegments + 1) * profilePoints;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  let idx = 0;
  for (let ip = 0; ip < profilePoints; ip++) {
    let rFrac: number;
    let yHalf: number;

    if (ip <= ringSegments) {
      // Top surface: inner -> outer
      rFrac = ip / ringSegments;
      yHalf = thickness * 0.5 * (1 - 0.35 * rFrac);
    } else {
      // Bottom surface: outer -> inner
      const bt = (ip - ringSegments - 1) / ringSegments;
      rFrac = 1 - bt;
      yHalf = -thickness * 0.5 * (1 - 0.35 * rFrac);
    }

    const rx = THREE.MathUtils.lerp(innerRx, outerRx, rFrac);
    const rz = THREE.MathUtils.lerp(innerRz, outerRz, rFrac);

    for (let ir = 0; ir <= radialSegments; ir++) {
      const u = ir / radialSegments;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // +1 is front (+Z), -1 is back (-Z)

      const x = sinT * rx;
      const z = cosT * rz;

      // Classic fedora saddle curve: dips gracefully in front (+Z), curls up slightly at back (-Z),
      // and arches gently downward at the outer side edges.
      const frontDip = -0.13 * Math.max(0, cosT) * rFrac * rFrac;
      const backCurl = 0.11 * Math.max(0, -cosT) * rFrac * rFrac;
      const sideArch = -0.04 * sinT * sinT * rFrac;
      const y = yHalf + frontDip + backCurl + sideArch;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = rFrac;
      idx++;
    }
  }

  const indices: number[] = [];
  const stride = radialSegments + 1;
  for (let ip = 0; ip < profilePoints - 1; ip++) {
    for (let ir = 0; ir < radialSegments; ir++) {
      const a = ip * stride + ir;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Classic Fedora crown with longitudinal center crease (dent) and subtle front pinch,
 * matching the iconic silhouette in GhostDetectiveLogo.tsx.
 */
export function createFedoraCrownGeometry(
  radialSegments = 48,
  heightSegments = 20
): THREE.BufferGeometry {
  const vertexCount = (radialSegments + 1) * (heightSegments + 1);
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  const baseRx = 0.65;
  const baseRz = 0.64;
  const crownHeight = 0.58;

  let idx = 0;
  for (let iy = 0; iy <= heightSegments; iy++) {
    // t = 0 at base (meets brim), t = 1 at top center
    const t = iy / heightSegments;

    // Taper smoothly upward, then close across the top
    const radiusScale =
      t < 0.72
        ? 1.0 - 0.18 * (t / 0.72)
        : 0.82 * Math.cos(((t - 0.72) / 0.28) * Math.PI * 0.5);

    const baseY =
      t < 0.72
        ? (t / 0.72) * crownHeight * 0.86
        : crownHeight * 0.86 + Math.sin(((t - 0.72) / 0.28) * Math.PI * 0.5) * crownHeight * 0.14;

    for (let ix = 0; ix <= radialSegments; ix++) {
      const u = ix / radialSegments;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Front pinch on the upper sides (classic detective fedora)
      const pinchZone = Math.exp(-Math.pow((t - 0.55) / 0.22, 2));
      const frontSideFactor = Math.max(0, cosT) * Math.abs(sinT);
      const pinch = 1.0 - 0.15 * pinchZone * frontSideFactor;

      const x = sinT * baseRx * radiusScale * pinch;
      const z = cosT * baseRz * radiusScale;

      // Iconic top longitudinal center crease/dent (deepest along x ≈ 0 on top)
      const topFactor = Math.max(0, (t - 0.62) / 0.38);
      const centerLine = Math.exp(-Math.pow(x / 0.22, 2));
      const creaseDepth = -0.115 * topFactor * topFactor * centerLine;

      const y = baseY + creaseDepth;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = t;
      idx++;
    }
  }

  const indices: number[] = [];
  const stride = radialSegments + 1;
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < radialSegments; ix++) {
      const a = iy * stride + ix;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Tapered silver-titanium hatband ribbon wrapping cleanly around the base of the fedora crown.
 */
export function createHatbandGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.635, 0.662, 0.115, 48, 1, true);
  // Match slight front-back proportion of crown
  geo.scale(1.0, 1.0, 0.985);
  return geo;
}

/**
 * Sculpted detective trenchcoat lapel wing (left or right side) curved to hug the ghost's chest.
 */
export function createLapelWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Crisp tailored trenchcoat notch lapel silhouette
  shape.moveTo(0, 0);
  shape.lineTo(0.28 * side, 0.24);
  shape.lineTo(0.46 * side, 0.14);
  shape.lineTo(0.36 * side, -0.02);
  shape.lineTo(0.44 * side, -0.07);
  shape.lineTo(0.11 * side, -0.34);
  shape.lineTo(0.02 * side, -0.11);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 6,
  });

  // Gently wrap the lapel around the ghost's cylindrical chest curvature
  const pos = extrudeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wrapAngle = x * 1.15;
    const radius = 0.67 + z;
    const nx = Math.sin(wrapAngle) * radius;
    const nz = Math.cos(wrapAngle) * radius;
    pos.setXYZ(i, nx, y, nz);
  }
  extrudeGeo.computeVertexNormals();
  return extrudeGeo;
}

/**
 * Creates a soft procedural radial glow CanvasTexture (used for spectral particles,
 * monocle aura, and ground halo without any network requests).
 */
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

/**
 * Lightweight procedural studio environment map via PMREMGenerator.
 * Gives the liquid-pearl ghost body and brushed-titanium fedora crisp luxury studio reflections
 * with zero external HDRI downloads.
 */
export function createStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x090b10);

  // Overhead softbox
  const topBox = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.MeshBasicMaterial({ color: 0xeaf4ff, side: THREE.DoubleSide })
  );
  topBox.position.set(0, 5, 1);
  topBox.rotation.x = Math.PI * 0.5;
  envScene.add(topBox);

  // Left cool-white key strip
  const leftStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 7),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  leftStrip.position.set(-5.5, 1.5, 3);
  leftStrip.lookAt(0, 0, 0);
  envScene.add(leftStrip);

  // Right cyan rim strip
  const rightStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 7),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
  );
  rightStrip.position.set(5.5, 1, -1.5);
  rightStrip.lookAt(0, 0, 0);
  envScene.add(rightStrip);

  // Back-left violet accent strip
  const backStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 6),
    new THREE.MeshBasicMaterial({ color: 0x818cf8, side: THREE.DoubleSide })
  );
  backStrip.position.set(-4, 0.5, -5);
  backStrip.lookAt(0, 0, 0);
  envScene.add(backStrip);

  const renderTarget = pmrem.fromScene(envScene, 0.04);

  // Clean up temporary studio scene resources immediately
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
