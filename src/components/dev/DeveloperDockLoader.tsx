'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

const DeveloperDock = dynamic(
  () => import('@/components/dev/DeveloperDock').then((mod) => mod.DeveloperDock),
  { ssr: false }
);

export interface DeveloperDockLoaderProps {
  initialRole?: string | null;
  initialEffectivePlan?: string | null;
}

interface ResolvedDevSession {
  role: string;
  effectivePlan: string;
}

function isDevRole(role: unknown): role is 'developer' | 'admin' {
  return role === 'developer' || role === 'admin';
}

function isAuthOrAdminPath(path: string | null): boolean {
  if (!path) return false;
  return (
    path === '/auth' ||
    path.startsWith('/auth/') ||
    path === '/admin' ||
    path.startsWith('/admin/')
  );
}

function isCompanionPath(path: string | null): boolean {
  if (!path) return false;
  return path === '/companion' || path.startsWith('/companion/');
}

export function DeveloperDockLoader({
  initialRole,
  initialEffectivePlan,
}: DeveloperDockLoaderProps) {
  const pathname = usePathname();
  const hasExplicitDevRole = isDevRole(initialRole);

  const [devSession, setDevSession] = useState<ResolvedDevSession | null>(() =>
    hasExplicitDevRole
      ? {
          role: initialRole,
          effectivePlan: initialEffectivePlan ?? 'lifetime',
        }
      : null
  );

  const hasProbedOnceRef = useRef<boolean>(hasExplicitDevRole);
  const prevPathnameRef = useRef<string | null>(pathname ?? null);

  useEffect(() => {
    if (isCompanionPath(pathname)) {
      prevPathnameRef.current = pathname;
      return;
    }

    const prevPath = prevPathnameRef.current;
    prevPathnameRef.current = pathname;

    const navigatedAwayFromAuthOrAdmin =
      isAuthOrAdminPath(prevPath) && !isAuthOrAdminPath(pathname);

    if (hasProbedOnceRef.current && !navigatedAwayFromAuthOrAdmin) {
      return;
    }

    hasProbedOnceRef.current = true;
    let cancelled = false;
    const controller = new AbortController();

    const probeSession = async () => {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json().catch(() => null)) as {
          authenticated?: boolean;
          user?: { role?: string | null } | null;
        } | null;
        if (cancelled) return;

        if (data?.authenticated && isDevRole(data.user?.role)) {
          const resolvedRole = data.user.role;
          setDevSession((prev) => ({
            role: resolvedRole,
            effectivePlan: prev?.effectivePlan ?? initialEffectivePlan ?? 'lifetime',
          }));
        } else {
          setDevSession(null);
        }
      } catch {
        // Non-fatal in root layout loader; keep null on abort/network error
      }
    };

    let idleTimer: number | null = null;
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) {
      idleTimer = ric(() => {
        if (!cancelled) void probeSession();
      }, { timeout: 600 });
    } else {
      idleTimer = window.setTimeout(() => {
        if (!cancelled) void probeSession();
      }, 200);
    }

    return () => {
      cancelled = true;
      if (idleTimer !== null) {
        const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
        if (cic) cic(idleTimer);
        else clearTimeout(idleTimer);
      }
      controller.abort();
    };
  }, [pathname, initialEffectivePlan]);

  useEffect(() => {
    if (isCompanionPath(pathname)) return;

    let activeController: AbortController | null = null;
    const onPlanChanged = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      try {
        const res = await fetch('/api/auth/session', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          authenticated?: boolean;
          user?: { role?: string | null } | null;
        } | null;
        if (data?.authenticated && isDevRole(data.user?.role)) {
          const resolvedRole = data.user.role;
          setDevSession((prev) => ({
            role: resolvedRole,
            effectivePlan: prev?.effectivePlan ?? initialEffectivePlan ?? 'lifetime',
          }));
        } else {
          setDevSession(null);
        }
      } catch {
        // Ignore aborted or transient errors
      }
    };

    window.addEventListener('ghostboard:dev-plan-changed', onPlanChanged);
    return () => {
      activeController?.abort();
      window.removeEventListener('ghostboard:dev-plan-changed', onPlanChanged);
    };
  }, [pathname, initialEffectivePlan]);

  if (!devSession || isCompanionPath(pathname)) {
    return null;
  }

  return (
    <DeveloperDock
      initialRole={devSession.role}
      initialEffectivePlan={devSession.effectivePlan}
    />
  );
}
