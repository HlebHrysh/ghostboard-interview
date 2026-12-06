"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Award, Zap, Clock, LogOut, Sparkles, Mail } from "lucide-react";

export interface ProfileNavItem {
  id: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number | null;
}

interface ProfileSidebarProps {
  user: { id: string; email: string; name?: string | null; plan: "free" | "pro" | "lifetime" } | null;
  locale: string;
  items: ProfileNavItem[];
  active: string;
  onSelect: (id: string) => void;
  isLoggingOut: boolean;
  onLogout: () => void;
}

const SPRING = { type: "spring", stiffness: 350, damping: 28, mass: 0.6 } as const;

export function ProfileSidebar({ user, locale, items, active, onSelect, isLoggingOut, onLogout }: ProfileSidebarProps) {
  const ua = locale === "ua";
  const plan = user?.plan || "free";
  const displayName = user?.name || user?.email?.split("@")[0] || "Candidate";
  const initial = displayName.charAt(0).toUpperCase();

  const planMeta =
    plan === "lifetime"
      ? { label: "LIFETIME VIP", Icon: Award, cls: "border-red-400/50 bg-white/[0.08] text-white" }
      : plan === "pro"
      ? { label: "PRO PASS", Icon: Zap, cls: "border-red-500/35 bg-red-500/15 text-red-200" }
      : { label: "FREE", Icon: Clock, cls: "border-white/10 bg-white/[0.04] text-zinc-300" };

  return (
    <>
      {/* ── Desktop sidebar ── */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-3">
          <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/75 p-5 backdrop-blur-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
            <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(239,68,68,0.14)_0%,transparent_70%)]" />
            <div className="relative flex items-center gap-3">
              <div className="relative shrink-0">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-[#0A0A0D] text-lg font-bold text-white">
                  {initial}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#050507] bg-[#00d294] shadow-[0_0_10px_rgba(0,210,148,0.8)]" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-white">{displayName}</p>
                <p className="flex items-center gap-1 truncate text-[11px] text-zinc-500">
                  <Mail className="h-3 w-3 shrink-0" />
                  <span className="truncate">{user?.email}</span>
                </p>
              </div>
            </div>
            <div className="relative mt-4 flex items-center justify-between">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wider ${planMeta.cls}`}>
                <planMeta.Icon className="h-3 w-3" />
                {planMeta.label}
              </span>
              {plan === "free" && (
                <Link href="/pricing" className="text-[11px] font-medium text-red-300 hover:text-white transition-colors">
                  {ua ? "Оновити →" : "Upgrade →"}
                </Link>
              )}
            </div>
          </div>

          <nav
            aria-label={ua ? "Розділи профілю" : "Profile sections"}
            className="rounded-3xl border border-white/[0.08] bg-zinc-950/75 p-2 backdrop-blur-xl"
          >
            {items.map((item, i) => {
              const Icon = item.icon;
              const isActive = active === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`group relative flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                    isActive ? "text-white" : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="profileNavPill"
                      transition={SPRING}
                      className="absolute inset-0 rounded-2xl border border-red-500/30 bg-red-500/[0.12] shadow-[0_2px_16px_rgba(239,68,68,0.15)]"
                    />
                  )}
                  <Icon className={`relative z-10 h-4 w-4 shrink-0 ${isActive ? "text-red-400" : ""}`} />
                  <span className="relative z-10 min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{item.label}</span>
                    <span className="block truncate text-[11px] text-zinc-500">{item.hint}</span>
                  </span>
                  {item.badge != null && item.badge !== "" && (
                    <span className="relative z-10 rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                      {item.badge}
                    </span>
                  )}
                  <kbd className="relative z-10 hidden rounded border border-white/10 px-1.5 font-mono text-[10px] text-zinc-600 group-hover:text-zinc-400 xl:block">
                    {i + 1}
                  </kbd>
                </button>
              );
            })}
          </nav>

          <div className="space-y-2">
            <Link
              href="/interview"
              className="group flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3 text-xs font-semibold text-zinc-950 shadow-[0_0_28px_rgba(255,255,255,0.15)] transition-all hover:bg-zinc-100 active:scale-[0.98]"
            >
              <Sparkles className="h-3.5 w-3.5 fill-black" />
              {ua ? "Запустити Копілот" : "Launch Copilot"}
            </Link>
            <button
              type="button"
              onClick={onLogout}
              disabled={isLoggingOut}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs font-medium text-zinc-400 transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {isLoggingOut ? (ua ? "Вихід…" : "Signing out…") : ua ? "Вийти" : "Sign out"}
            </button>
          </div>
        </div>
      </aside>

      {/* ── Mobile: compact identity + bottom tab bar ── */}
      <div className="lg:hidden">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-zinc-950/75 p-3 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-500/30 bg-[#0A0A0D] font-bold text-white">
              {initial}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{displayName}</p>
              <span className={`mt-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider ${planMeta.cls}`}>
                <planMeta.Icon className="h-3 w-3" />
                {planMeta.label}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/interview" className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-zinc-950 active:scale-95">
              {ua ? "Копілот" : "Copilot"}
            </Link>
            <button
              type="button"
              onClick={onLogout}
              disabled={isLoggingOut}
              aria-label={ua ? "Вийти" : "Sign out"}
              className="cursor-pointer rounded-xl border border-white/10 p-2 text-zinc-400 hover:text-red-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <nav
        aria-label={ua ? "Розділи профілю" : "Profile sections"}
        className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-2xl border border-white/[0.1] bg-zinc-950/90 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.7)] backdrop-blur-xl lg:hidden"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-xl py-2 text-[10px] font-medium transition-colors ${
                isActive ? "text-white" : "text-zinc-500"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="profileNavPillMobile"
                  transition={SPRING}
                  className="absolute inset-0 rounded-xl border border-red-500/30 bg-red-500/[0.14]"
                />
              )}
              <Icon className={`relative z-10 h-4 w-4 ${isActive ? "text-red-400" : ""}`} />
              <span className="relative z-10 max-w-full truncate px-1">{item.label.split(" ")[0]}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
