'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

const CommandPalette = dynamic(
  () => import('@/components/singularity/CommandPalette').then((m) => m.CommandPalette),
  { ssr: false }
);

const FloatingThemeToggle = dynamic(
  () => import('@/components/singularity/FloatingThemeToggle').then((m) => m.FloatingThemeToggle),
  { ssr: false }
);

const GhostFx = dynamic(
  () => import('@/components/ui/GhostFx').then((m) => m.GhostFx),
  { ssr: false }
);

const ThemedToaster = dynamic(
  () => import('@/components/ui/ThemedToaster').then((m) => m.ThemedToaster),
  { ssr: false }
);

const ServiceWorkerRegister = dynamic(
  () => import('@/components/pwa/ServiceWorkerRegister').then((m) => m.ServiceWorkerRegister),
  { ssr: false }
);

function isPerfRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === '/interview' ||
    pathname.startsWith('/interview/') ||
    pathname === '/companion' ||
    pathname.startsWith('/companion/')
  );
}

export function GlobalOverlaysLoader() {
  const pathname = usePathname();
  const skipFx = isPerfRoute(pathname);
  const [idleReady, setIdleReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const markReady = () => {
      if (!cancelled) setIdleReady(true);
    };
    const ric = (
      window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;

    if (ric) {
      const id = ric(markReady, { timeout: 900 });
      return () => {
        cancelled = true;
        (
          window as unknown as { cancelIdleCallback?: (handle: number) => void }
        ).cancelIdleCallback?.(id);
      };
    }

    const timer = window.setTimeout(markReady, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <>
      {!skipFx && idleReady && (
        <>
          <CommandPalette />
          <FloatingThemeToggle />
          <GhostFx />
        </>
      )}
      {idleReady && <ThemedToaster />}
      {process.env.NODE_ENV === 'production' && idleReady && <ServiceWorkerRegister />}
    </>
  );
}
