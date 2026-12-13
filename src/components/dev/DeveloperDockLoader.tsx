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

const DEV_SESSION_CACHE_KEY = 'gb_dev_dock_session_v1';
const DEV_SESSION_CACHE_TTL_MS = 10 * 60 * 1000;

function readCachedDevSession(): { role: string | null; fresh: boolean } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(DEV_SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { role?: string | null; checkedAt?: number };
    const checkedAt = typeof parsed.checkedAt === 'number' ? parsed.checkedAt : 0;
    return {
      role: typeof parsed.role === 'string' ? parsed.role : null,
      fresh: Date.now() - checkedAt < DEV_SESSION_CACHE_TTL_MS,
    };
  } catch {
    return null;
  }
}

function writeCachedDevSession(role: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      DEV_SESSION_CACHE_KEY,
      JSON.stringify({ role, checkedAt: Date.now() })
    );
  } catch {}
}

function clearCachedDevSession(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(DEV_SESSION_CACHE_KEY);
  } catch {}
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

function hasClientSessionHint(path: string | null): boolean {
  if (isAuthOrAdminPath(path)) return true;
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem('ghostboard_auth_user') || localStorage.getItem('ghostboard_session')) {
      return true;
    }
    if (typeof document !== 'undefined' && /\bghostboard_session=/.test(document.cookie)) {
      return true;
    }
    const cached = readCachedDevSession();
    if (cached && isDevRole(cached.role)) {
      return true;
    }
  } catch {}
  return false;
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

  const [devSession, setDevSession] = useState<ResolvedDevSession | null>(() => {
    if (hasExplicitDevRole) {
      return {
        role: initialRole,
        effectivePlan: initialEffectivePlan ?? 'lifetime',
      };
    }
    return null;
  });

  useEffect(() => {
    if (hasExplicitDevRole || isCompanionPath(pathname)) return;
    const cached = readCachedDevSession();
    if (cached && cached.fresh && isDevRole(cached.role)) {
      setDevSession({
        role: cached.role,
        effectivePlan: initialEffectivePlan ?? 'lifetime',
      });
    }
  }, [hasExplicitDevRole, initialEffectivePlan, pathname]);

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

    if (navigatedAwayFromAuthOrAdmin) {
      clearCachedDevSession();
    }

    if (hasProbedOnceRef.current && !navigatedAwayFromAuthOrAdmin) {
      return;
    }

    const cached = readCachedDevSession();
    if (!navigatedAwayFromAuthOrAdmin) {
      if (cached?.fresh && !isDevRole(cached.role)) {
        hasProbedOnceRef.current = true;
        return;
      }
      if (!hasExplicitDevRole && !hasClientSessionHint(pathname)) {
        hasProbedOnceRef.current = true;
        return;
      }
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
          writeCachedDevSession(resolvedRole);
          setDevSession((prev) => ({
            role: resolvedRole,
            effectivePlan: prev?.effectivePlan ?? initialEffectivePlan ?? 'lifetime',
          }));
        } else {
          writeCachedDevSession(null);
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
  }, [pathname, initialEffectivePlan, hasExplicitDevRole]);

  useEffect(() => {
    if (isCompanionPath(pathname)) return;

    let activeController: AbortController | null = null;
    const onPlanChanged = async () => {
      clearCachedDevSession();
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
          writeCachedDevSession(resolvedRole);
          setDevSession((prev) => ({
            role: resolvedRole,
            effectivePlan: prev?.effectivePlan ?? initialEffectivePlan ?? 'lifetime',
          }));
        } else {
          writeCachedDevSession(null);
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
