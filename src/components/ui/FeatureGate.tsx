"use client";

import { useEffect, useState, type ReactNode } from "react";
import { can, type Feature } from "@/lib/plans";
import { PaywallCard } from "@/components/ui/PaywallCard";

/** Renders children ONLY if the signed-in user's plan includes `feature`, otherwise renders a strict PaywallCard (zero paid DOM leakage). */
export function FeatureGate({ feature, children, label }: { feature: Feature; children: ReactNode; label?: string }) {
  const [plan, setPlan] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setPlan(d?.authenticated ? d.user.plan : null))
      .catch(() => setPlan(null));
  }, []);

  if (plan === undefined) {
    return (
      <div className="h-44 rounded-3xl border border-white/[0.08] bg-white/[0.02] animate-pulse" />
    );
  }

  if (plan !== null && can(plan, feature)) {
    return <>{children}</>;
  }

  return (
    <PaywallCard
      fullPage={false}
      isAuthenticated={plan !== null}
      title={label ?? "Доступно на Pro"}
      description={
        plan === null
          ? "Войдите в аккаунт, чтобы получить доступ к этой функции."
          : "Улучшите тариф до Pro или Lifetime, чтобы разблокировать эту функцию."
      }
    />
  );
}
