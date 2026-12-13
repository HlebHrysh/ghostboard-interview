'use client';

import React, { useMemo } from 'react';

interface InterviewerVoiceWaveProps {
  isSpeaking: boolean;
  color?: string;
  className?: string;
  barsCount?: number;
}

export const InterviewerVoiceWave: React.FC<InterviewerVoiceWaveProps> = React.memo(
  function InterviewerVoiceWave({
    isSpeaking,
    color = 'bg-white',
    className = '',
    barsCount = 14,
  }) {
    const bars = useMemo(
      () =>
        Array.from({ length: barsCount }, (_, i) => ({
          delay: `${(i * 0.08).toFixed(2)}s`,
          duration: `${(0.5 + (i % 5) * 0.12).toFixed(2)}s`,
          scaleY: ((16 + (i % 3) * 4) / 24).toFixed(3),
        })),
      [barsCount]
    );

    return (
      <div
        className={`flex items-center gap-[3px] h-6 px-2 py-1 rounded-full bg-black/40 border border-white/10 backdrop-blur-md ${className}`}
      >
        {bars.map((bar, i) => (
          <span
            key={i}
            className={`w-[2.5px] h-6 origin-center rounded-full transition-transform duration-150 ${
              isSpeaking
                ? `${color} animate-pulse will-change-transform shadow-[0_0_8px_rgba(255,255,255,0.6)]`
                : 'bg-zinc-600'
            }`}
            style={{
              transform: isSpeaking ? `scaleY(${bar.scaleY})` : 'scaleY(0.167)',
              animationDelay: bar.delay,
              animationDuration: bar.duration,
            }}
          />
        ))}
      </div>
    );
  }
);
