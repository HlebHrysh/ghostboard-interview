'use client';

import { useEffect } from 'react';

export const ServiceWorkerRegister: React.FC = () => {
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      process.env.NODE_ENV !== 'production'
    ) {
      return;
    }

    let cancelled = false;
    const register = () => {
      if (cancelled) return;
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          reg.onupdatefound = () => {
            const installingWorker = reg.installing;
            if (installingWorker) {
              installingWorker.onstatechange = () => {
                if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  console.log('[Ghostboard PWA] New content is available; please refresh.');
                }
              };
            }
          };
        })
        .catch((err) => {
          console.warn('[Ghostboard PWA] Service Worker registration failed:', err);
        });
    };

    if (document.readyState === 'complete') {
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) {
        const id = ric(register, { timeout: 2000 });
        return () => {
          cancelled = true;
          (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
        };
      }
      const timer = window.setTimeout(register, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    window.addEventListener('load', register, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', register);
    };
  }, []);

  return null;
};
