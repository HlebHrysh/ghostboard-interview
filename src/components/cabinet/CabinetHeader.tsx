"use client";

import React from "react";
import Link from "next/link";
import { Mail, Award, Zap, Clock, Sparkles, ArrowRight, LogOut } from "lucide-react";

interface UserAccount {
  id: string;
  email: string;
  name?: string | null;
  plan: "free" | "pro" | "lifetime";
  role?: string | null;
}

interface CabinetHeaderProps {
  user: UserAccount | null;
  locale: string;
  isLoggingOut: boolean;
  onLogout: () => void;
}

export function CabinetHeader({
  user,
  locale,
  isLoggingOut,
  onLogout,
}: CabinetHeaderProps) {
  const activePlan = user?.plan || "free";
  const userInitial = user?.name
    ? user.name.charAt(0).toUpperCase()
    : user?.email
    ? user.email.charAt(0).toUpperCase()
    : "C";

  const maskedId = user?.id ? `${user.id.slice(0, 6)}...${user.id.slice(-4)}` : "usr_live";

  return (
    <header className="relative w-full overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/75 p-6 sm:p-8 backdrop-blur-md shadow-[0_24px_48px_-12px_rgba(0,0,0,0.8)]">
      {/* Ambient background glows (radial-gradient, zero CSS filter blur) */}
      <div className="pointer-events-none absolute -right-24 -top-24 h-88 w-88 rounded-full bg-[radial-gradient(circle,rgba(239,68,68,0.08)_0%,transparent_70%)]" />
      <div className="pointer-events-none absolute -left-24 -bottom-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.025)_0%,transparent_70%)]" />

      <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        {/* Left: Avatar & Identity Block */}
        <div className="flex items-center gap-4 sm:gap-5">
          {/* Avatar with Ambient Glow Ring */}
          <div className="relative shrink-0">
            <div className="absolute -inset-1 rounded-2xl bg-gradient-to-tr from-red-500/25 via-white/15 to-transparent blur-sm opacity-75" />
            <div className="relative flex h-16 w-16 sm:h-18 sm:w-18 items-center justify-center rounded-2xl border border-red-500/25 bg-[#0A0A0D] text-2xl font-bold tracking-tight text-white shadow-inner">
              {userInitial}
              {/* Online indicator */}
              <span
                className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-[#050507] bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.85)]"
                title="Active Session"
              />
            </div>
          </div>

          {/* User Details */}
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight gb-crimson-display truncate">
                {user?.name || user?.email?.split("@")[0] || "Candidate"}
              </h1>

              {/* Plan Pill Badge */}
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide transition-all ${
                  activePlan === "lifetime"
                    ? "bg-white/[0.1] text-white border border-red-400/50 shadow-[0_0_24px_rgba(239,68,68,0.28)]"
                    : activePlan === "pro"
                    ? "bg-red-500/15 text-red-200 border border-red-500/35 shadow-[0_0_18px_rgba(239,68,68,0.2)]"
                    : "bg-zinc-900/80 text-zinc-300 border border-white/10"
                }`}
              >
                {activePlan === "lifetime" ? (
                  <>
                    <Award className="h-3.5 w-3.5 text-red-400" />
                    <span>LIFETIME VIP</span>
                  </>
                ) : activePlan === "pro" ? (
                  <>
                    <Zap className="h-3.5 w-3.5 fill-white text-white" />
                    <span>PRO PASS</span>
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5 text-zinc-400" />
                    <span>FREE TIER</span>
                  </>
                )}
              </div>
            </div>

            {/* Email & ID Metadata */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-zinc-400">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <Mail className="h-3.5 w-3.5 text-zinc-500" />
                <span className="truncate max-w-[200px] sm:max-w-none">{user?.email}</span>
              </span>
              <span className="text-zinc-600">•</span>
              <span className="font-mono text-[11px] text-zinc-500">ID: {maskedId}</span>
            </div>
          </div>
        </div>

        {/* Right: Primary Actions */}
        <div className="flex items-center gap-3 self-stretch sm:self-auto justify-end">
          <Link
            href="/interview"
            className="group relative inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-zinc-950 shadow-[0_1px_3px_rgba(0,0,0,0.5),0_0_24px_rgba(255,255,255,0.2)] transition-all hover:bg-zinc-100 hover:shadow-[0_0_30px_rgba(255,255,255,0.3)] active:scale-[0.98]"
          >
            <Sparkles className="h-3.5 w-3.5 fill-black" />
            <span>{locale === "ua" ? "Запустити Копілот" : "Launch Copilot"}</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>

          <button
            type="button"
            onClick={onLogout}
            disabled={isLoggingOut}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-zinc-400 transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            title={locale === "ua" ? "Вийти з облікового запису" : "Sign out of account"}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {isLoggingOut
                ? locale === "ua"
                  ? "Вихід..."
                  : "Signing out..."
                : locale === "ua"
                ? "Вийти"
                : "Sign Out"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
