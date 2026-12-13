'use client';

import React, { useMemo } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { getModalsTranslations } from '@/lib/modalsI18n';

export interface ArenaCriteriaScores {
  thinkingSpeed: number;     // Швидкість мислення (0 - 100)
  technicalAccuracy: number; // Технічна точність (0 - 100)
  architecturalVision: number; // Архітектурний зір (0 - 100)
  communication: number;     // Комунікація (0 - 100)
  stressResilience: number;  // Стійкість до стресу (0 - 100)
}

interface SpiderRadarChartProps {
  scores: ArenaCriteriaScores;
  size?: number;
  className?: string;
}

const GRID_LEVELS = [0.25, 0.5, 0.75, 1.0] as const;
const VERTEX_COUNT = 5;
const ANGLE_STEP = (2 * Math.PI) / VERTEX_COUNT;
const START_ANGLE = -Math.PI / 2;

function getCoordinates(center: number, radius: number, index: number, ratio: number) {
  const angle = START_ANGLE + index * ANGLE_STEP;
  return {
    x: center + radius * ratio * Math.cos(angle),
    y: center + radius * ratio * Math.sin(angle),
  };
}

export const SpiderRadarChart: React.FC<SpiderRadarChartProps> = React.memo(function SpiderRadarChart({
  scores,
  size = 320,
  className = '',
}) {
  const { locale } = useLocale();
  const sc = getModalsTranslations(locale).scorecard;

  const center = size / 2;
  const radius = size * 0.36;

  const { gridPolygons, outerSpokes } = useMemo(() => {
    const polys = GRID_LEVELS.map((lvl) => ({
      lvl,
      points: Array.from({ length: VERTEX_COUNT }, (_, i) => {
        const { x, y } = getCoordinates(center, radius, i, lvl);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' '),
    }));
    const spokes = Array.from({ length: VERTEX_COUNT }, (_, i) =>
      getCoordinates(center, radius, i, 1.0)
    );
    return { gridPolygons: polys, outerSpokes: spokes };
  }, [center, radius]);

  const { scorePoints, vertices } = useMemo(() => {
    const metrics: Array<{ key: keyof ArenaCriteriaScores; label: string; icon: string }> = [
      { key: 'technicalAccuracy', label: sc.accuracy, icon: '🎯' },
      { key: 'architecturalVision', label: sc.architecture, icon: '🏛️' },
      { key: 'stressResilience', label: sc.stress, icon: '⚡' },
      { key: 'communication', label: sc.communication, icon: '💬' },
      { key: 'thinkingSpeed', label: sc.speed, icon: '⏱️' },
    ];

    const verts = metrics.map((metric, i) => {
      const rawVal = scores[metric.key] ?? 70;
      const clampedVal = Math.max(15, Math.min(100, rawVal));
      const v = getCoordinates(center, radius, i, clampedVal / 100);
      const l = getCoordinates(center, radius, i, 1.28);
      return {
        key: metric.key,
        label: metric.label,
        icon: metric.icon,
        rawVal,
        vx: v.x,
        vy: v.y,
        lx: l.x,
        ly: l.y,
      };
    });

    const pts = verts.map((v) => `${v.vx.toFixed(1)},${v.vy.toFixed(1)}`).join(' ');
    return { scorePoints: pts, vertices: verts };
  }, [center, radius, sc, scores]);

  return (
    <div className={`relative flex flex-col items-center justify-center ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible select-none drop-shadow-[0_0_15px_rgba(255,255,255,0.15)]"
      >
        <defs>
          {/* Radial gradient for score polygon fill */}
          <radialGradient id="radarFillGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="70%" stopColor="#71717a" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#18181b" stopOpacity="0.05" />
          </radialGradient>

          {/* Glow filter */}
          <filter id="radarGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Concentric Guide Webs */}
        {gridPolygons.map(({ lvl, points }) => (
          <polygon
            key={lvl}
            points={points}
            fill="none"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth="1"
            strokeDasharray={lvl < 1.0 ? '2,3' : 'none'}
          />
        ))}

        {/* Axis Spokes from center to outer ring */}
        {outerSpokes.map(({ x, y }, i) => (
          <line
            key={i}
            x1={center}
            y1={center}
            x2={x}
            y2={y}
            stroke="rgba(255, 255, 255, 0.12)"
            strokeWidth="1"
          />
        ))}

        {/* Candidate Skill Polygon Area */}
        <polygon
          points={scorePoints}
          fill="url(#radarFillGrad)"
          stroke="#ffffff"
          strokeWidth="2"
          filter="url(#radarGlow)"
          className="transition-all duration-700 ease-out"
        />

        {/* Vertex Markers and Labels */}
        {vertices.map((v) => (
          <g key={v.key}>
            <circle
              cx={v.vx}
              cy={v.vy}
              r="4.5"
              fill="#ffffff"
              stroke="#000"
              strokeWidth="1.5"
              className="transition-all duration-700 ease-out"
            />
            <text
              x={v.lx}
              y={v.ly}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-zinc-300 font-mono text-[10px] tracking-tight font-medium"
            >
              {v.icon} {v.label}
            </text>
            <text
              x={v.lx}
              y={v.ly + 12}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-zinc-200 font-mono text-[9px] font-bold"
            >
              {v.rawVal}%
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
});
