'use client';

import React, { useState, useEffect, useRef } from 'react';

const GLYPHS = '!<>-_\\/[]{}—=+*^?#01';

interface ScrambleTextProps {
  text: string;
  className?: string;
  speed?: number; // ms per tick
  scrambleDuration?: number; // total duration in ms
  as?: React.ElementType;
}

export const ScrambleText: React.FC<ScrambleTextProps> = React.memo(function ScrambleText({
  text,
  className = '',
  speed = 25,
  scrambleDuration = 400,
  as: Component = 'span',
}) {
  const [displayText, setDisplayText] = useState(text);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (!text) {
      rafRef.current = window.requestAnimationFrame(() => setDisplayText(''));
      return () => {
        if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      };
    }

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      rafRef.current = window.requestAnimationFrame(() => setDisplayText(text));
      return () => {
        if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      };
    }

    const chars = Array.from(text);
    const len = chars.length;
    const out = new Array<string>(len);
    const totalSteps = Math.max(10, Math.floor(scrambleDuration / speed));
    let currentStep = 0;
    let lastTick = performance.now();

    const frame = (now: number) => {
      if (document.hidden) {
        rafRef.current = window.requestAnimationFrame(frame);
        return;
      }
      if (now - lastTick < speed) {
        rafRef.current = window.requestAnimationFrame(frame);
        return;
      }
      lastTick = now;
      currentStep++;
      const revealedCount = Math.floor((currentStep / totalSteps) * len);

      for (let i = 0; i < len; i++) {
        const ch = chars[i];
        if (ch === ' ' || ch === '\n' || ch === '\t' || i < revealedCount) {
          out[i] = ch;
        } else {
          out[i] = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
      }

      if (currentStep >= totalSteps) {
        rafRef.current = 0;
        setDisplayText(text);
        return;
      }

      setDisplayText(out.join(''));
      rafRef.current = window.requestAnimationFrame(frame);
    };

    rafRef.current = window.requestAnimationFrame(frame);

    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [text, speed, scrambleDuration]);

  return <Component className={className}>{displayText}</Component>;
});
