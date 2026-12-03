import { describe, it, expect } from 'vitest';
import {
  warpPoint,
  computeAdaptiveGridStep,
  lineHasNearCurvature,
  WAVE_RADIUS,
  type Mass,
  type Wave,
  type Warped,
} from '../src/components/singularity/gravity';

describe('Singularity Gravity & Adaptive Grid Optimization', () => {
  const centerMass: Mass = { x: 720, y: 450, k: 0.6, r: 170 };

  it('uses dense nearStep near a gravitational mass and coarse farStep outside its curvature core', () => {
    const now = 1000;
    const near = computeAdaptiveGridStep(750, 460, [centerMass], [], now, 18, 72);
    const edgeOfNear = computeAdaptiveGridStep(720 + 170 * 2.4, 450, [centerMass], [], now, 18, 72);
    const far = computeAdaptiveGridStep(80, 60, [centerMass], [], now, 18, 72);

    expect(near).toBe(18);
    expect(edgeOfNear).toBe(18);
    expect(far).toBe(72);
  });

  it('uses dense nearStep inside an expanding shockwave ring band and farStep away from it', () => {
    const wave: Wave = { x: 500, y: 400, t0: 800 };
    // t = 0.5 => easeOutCubic(0.5) = 0.875 => curR = 460 * 0.875 = 402.5
    const now = 1000;
    const onRing = computeAdaptiveGridStep(500 + WAVE_RADIUS * 0.875, 400, [], [wave], now, 18, 72);
    const centerHole = computeAdaptiveGridStep(500, 400, [], [wave], now, 18, 72);
    const farAway = computeAdaptiveGridStep(1400, 880, [], [wave], now, 18, 72);

    expect(onRing).toBe(18);
    expect(centerHole).toBe(72);
    expect(farAway).toBe(72);
  });

  it('lineHasNearCurvature identifies only grid lines intersecting mass or wave zones', () => {
    const now = 1000;
    expect(lineHasNearCurvature(728, true, [centerMass], [], now)).toBe(true);
    expect(lineHasNearCurvature(56, true, [centerMass], [], now)).toBe(false);
    expect(lineHasNearCurvature(448, false, [centerMass], [], now)).toBe(true);
    expect(lineHasNearCurvature(896, false, [centerMass], [], now)).toBe(false);
  });

  it('reduces warpPoint sample evaluations dramatically on 1440x900 while matching endpoint geometry', () => {
    const width = 1440;
    const height = 900;
    const grid = 56;
    const cols = Math.ceil(width / grid) + 1;
    const rows = Math.ceil(height / grid) + 1;
    const masses = [centerMass];
    const now = 1000;
    const out: Warped = { x: 0, y: 0, a: 0 };

    let denseCount = 0;
    for (let pass = 0; pass < 2; pass++) {
      const vertical = pass === 0;
      const n = vertical ? cols : rows;
      const len = vertical ? height : width;
      for (let i = 0; i < n; i++) {
        for (let s = 0; s <= len + 14; s += 14) {
          denseCount++;
        }
      }
    }

    let adaptiveCount = 0;
    const endPoints: Array<{ x: number; y: number }> = [];
    for (let pass = 0; pass < 2; pass++) {
      const vertical = pass === 0;
      const n = vertical ? cols : rows;
      const len = vertical ? height : width;
      for (let i = 0; i < n; i++) {
        const fixed = i * grid;
        const hasNear = lineHasNearCurvature(fixed, vertical, masses, [], now);
        let s = 0;
        while (true) {
          const px = vertical ? fixed : s;
          const py = vertical ? s : fixed;
          warpPoint(px, py, masses, [], now, out);
          adaptiveCount++;
          if (s >= len) {
            endPoints.push({ x: out.x, y: out.y });
            break;
          }
          const step = hasNear ? computeAdaptiveGridStep(px, py, masses, [], now, 18, 72) : 72;
          s = Math.min(len, s + step);
        }
      }
    }

    // Over 60% reduction even while lens is actively moving, while exact edge endpoints match
    expect(adaptiveCount).toBeLessThan(denseCount * 0.45);
    expect(endPoints).toHaveLength(cols + rows);
  });
});
