'use client';

import React, { useRef, useCallback, useEffect } from 'react';

interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  glowColor?: string;
  enableTilt?: boolean;
}

export const SpotlightCard: React.FC<SpotlightCardProps> = React.memo(function SpotlightCard({
  children,
  className = '',
  glowColor = 'rgba(48, 128, 255, 0.22)',
  enableTilt = true,
  ...props
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rectDirtyRef = useRef(true);
  const rafRef = useRef<number>(0);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const coarseRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const narrowRef = useRef(false);

  useEffect(() => {
    const card = cardRef.current;
    const mqCoarse = window.matchMedia('(pointer: coarse)');
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncFlags = () => {
      coarseRef.current = mqCoarse.matches;
      reducedMotionRef.current = mqReduce.matches;
      narrowRef.current = window.innerWidth < 768;
    };
    syncFlags();

    const markDirty = () => {
      rectDirtyRef.current = true;
    };
    const onResize = () => {
      rectDirtyRef.current = true;
      narrowRef.current = window.innerWidth < 768;
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(markDirty) : null;
    if (card) ro?.observe(card);

    mqCoarse.addEventListener('change', syncFlags);
    mqReduce.addEventListener('change', syncFlags);
    window.addEventListener('scroll', markDirty, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      mqCoarse.removeEventListener('change', syncFlags);
      mqReduce.removeEventListener('change', syncFlags);
      window.removeEventListener('scroll', markDirty);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const handleMouseEnter = useCallback(() => {
    rectDirtyRef.current = true;
  }, []);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (coarseRef.current) return;
      lastPosRef.current = { x: e.clientX, y: e.clientY };
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const card = cardRef.current;
        const pos = lastPosRef.current;
        if (!card || !pos) return;

        if (rectDirtyRef.current || !rectRef.current) {
          rectRef.current = card.getBoundingClientRect();
          rectDirtyRef.current = false;
        }
        const rect = rectRef.current;
        if (!rect || rect.width <= 0 || rect.height <= 0) return;
        const x = pos.x - rect.left;
        const y = pos.y - rect.top;

        card.style.setProperty('--mouse-x', `${x}px`);
        card.style.setProperty('--mouse-y', `${y}px`);
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);

        if (enableTilt && !narrowRef.current && !reducedMotionRef.current) {
          const centerX = rect.width / 2;
          const centerY = rect.height / 2;
          const rotateX = ((y - centerY) / centerY) * -4;
          const rotateY = ((x - centerX) / centerX) * 4;

          card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
        }
      });
    },
    [enableTilt]
  );

  const handleMouseLeave = useCallback(() => {
    lastPosRef.current = null;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    rectDirtyRef.current = true;
    const card = cardRef.current;
    if (!card) return;
    if (enableTilt) {
      card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
    }
  }, [enableTilt]);

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`spotlight-card-wrapper gb-iridescent-card transition-transform duration-200 ease-out ${className}`}
      style={
        {
          '--spotlight-color': glowColor,
        } as React.CSSProperties
      }
      {...props}
    >
      {children}
    </div>
  );
});
