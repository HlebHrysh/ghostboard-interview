'use client';

import React, { useRef, useEffect } from 'react';
import { useLocale } from '@/contexts/LocaleContext';

interface FluidAudioWaveformProps {
  isCapturing: boolean;
  className?: string;
  width?: number;
  height?: number;
}

const WAVE_TITLES: Record<string, { active: string; idle: string }> = {
  ua: { active: 'Аудіопотік активний', idle: 'Аудіопотік неактивний' },
  en: { active: 'Audio stream active', idle: 'Audio stream idle' },
  pl: { active: 'Strumień audio aktywny', idle: 'Strumień audio nieaktywny' },
  de: { active: 'Audiostream aktiv', idle: 'Audiostream inaktiv' },
  fr: { active: 'Flux audio actif', idle: 'Flux audio inactif' },
  es: { active: 'Flujo de audio activo', idle: 'Flujo de audio inactivo' },
  pt: { active: 'Fluxo de áudio ativo', idle: 'Flujo de áudio inativo' },
  it: { active: 'Flusso audio attivo', idle: 'Flusso audio inattivo' },
  cs: { active: 'Zvukový stream aktivní', idle: 'Zvukový stream neaktivní' },
  nl: { active: 'Audiostream actief', idle: 'Audiostream inactief' },
};

export const FluidAudioWaveform: React.FC<FluidAudioWaveformProps> = React.memo(({
  isCapturing,
  className = '',
  width = 160,
  height = 28,
}) => {
  const { locale } = useLocale();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetVolRef = useRef<number>(0);
  const currentVolRef = useRef<number>(0);
  const phaseRef = useRef<number>(0);

  useEffect(() => {
    const handleVolume = (e: Event) => {
      if (isCapturing) {
        const detail = (e as CustomEvent<number | { volume?: number; interviewer?: number }>).detail;
        const vol = typeof detail === 'number'
          ? detail
          : Number(detail?.volume ?? detail?.interviewer ?? 0);
        targetVolRef.current = Number.isFinite(vol) ? Math.max(vol, 4) : 4;
      } else {
        targetVolRef.current = 0;
      }
    };
    window.addEventListener('ghostboard:audio_volume', handleVolume);
    return () => window.removeEventListener('ghostboard:audio_volume', handleVolume);
  }, [isCapturing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let inView = true;
    let lastDraw = 0;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const waves = [
      {
        freq: 0.045,
        speed: 1,
        phaseOffset: 0,
        lineWidth: 2,
      },
      {
        freq: 0.035,
        speed: 1.3,
        phaseOffset: Math.PI / 3,
        lineWidth: 1.5,
      },
    ];

    const drawFrame = (now: number) => {
      animId = 0;
      if (document.hidden || !inView) return;

      // Throttle idle waves to ~24fps; run active capture at 60fps
      const minInterval = isCapturing ? 15 : 42;
      if (lastDraw > 0 && now - lastDraw < minInterval) {
        if (!reduce) animId = requestAnimationFrame(drawFrame);
        return;
      }
      lastDraw = now;

      // Smooth lerp volume transition
      currentVolRef.current += (targetVolRef.current - currentVolRef.current) * 0.14;
      phaseRef.current += (isCapturing ? 0.05 : 0.08) + (currentVolRef.current / 100) * 0.08;

      ctx.clearRect(0, 0, width, height);

      const midY = height / 2;
      const normalizedVol = currentVolRef.current / 100;
      const maxAmplitude = Math.min(height / 2 - 2, 4 + normalizedVol * (height / 2 - 4));

      const primaryColor = isCapturing
        ? normalizedVol > 0.4
          ? 'rgba(56, 189, 248, 0.95)'
          : 'rgba(167, 139, 250, 0.9)'
        : 'rgba(113, 113, 122, 0.25)';
      const secondaryColor = isCapturing
        ? 'rgba(0, 210, 148, 0.7)'
        : 'rgba(82, 82, 91, 0.15)';

      ctx.lineCap = 'round';

      waves.forEach((w, idx) => {
        const strokeColor = idx === 0 ? primaryColor : secondaryColor;
        ctx.beginPath();
        for (let x = 0; x < width; x += 2) {
          const env = Math.sin((x / width) * Math.PI);
          const y =
            midY +
            Math.sin(x * w.freq + phaseRef.current * w.speed + w.phaseOffset) *
              maxAmplitude *
              env;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        // Fast two-pass glow instead of expensive canvas shadowBlur
        if (isCapturing && idx === 0) {
          ctx.lineWidth = w.lineWidth + 3;
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
          ctx.stroke();
        }
        ctx.lineWidth = w.lineWidth;
        ctx.strokeStyle = strokeColor;
        ctx.stroke();
      });

      if (!reduce && !document.hidden && inView) {
        animId = requestAnimationFrame(drawFrame);
      }
    };

    const wake = () => {
      if (!animId && !document.hidden && inView && !reduce) {
        animId = requestAnimationFrame(drawFrame);
      }
    };

    const onVis = () => {
      if (document.hidden && animId) {
        cancelAnimationFrame(animId);
        animId = 0;
      } else {
        wake();
      }
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          inView = entry.isIntersecting;
          if (inView) wake();
          else if (animId) {
            cancelAnimationFrame(animId);
            animId = 0;
          }
        }
      });
      io.observe(canvas);
    }

    document.addEventListener('visibilitychange', onVis);
    drawFrame(performance.now());

    return () => {
      if (animId) cancelAnimationFrame(animId);
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [width, height, isCapturing]);

  const waveTitle = WAVE_TITLES[locale] || WAVE_TITLES.en;

  return (
    <div
      className={`inline-flex items-center justify-center ${className}`}
      title={isCapturing ? waveTitle.active : waveTitle.idle}
    >
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="block"
        style={{ width: `${width}px`, height: `${height}px` }}
      />
    </div>
  );
});

FluidAudioWaveform.displayName = 'FluidAudioWaveform';
