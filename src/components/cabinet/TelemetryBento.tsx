"use client";

import React from "react";
import Link from "next/link";
import { GravitationalCard } from "@/components/singularity/GravitationalCard";
import { Activity, MessageSquareCode, Zap, ArrowUpRight } from "lucide-react";

interface TelemetryBentoProps {
  sessionCount: number;
  totalQuestions: number;
  locale: string;
  avgLatencyMs?: number | null;
}

export function TelemetryBento({
  sessionCount,
  totalQuestions,
  locale,
  avgLatencyMs = null,
}: TelemetryBentoProps) {
  const isUa = locale === "ua";
  const hasMeasuredLatency =
    typeof avgLatencyMs === "number" && Number.isFinite(avgLatencyMs) && avgLatencyMs > 0;
  const formattedSeconds = hasMeasuredLatency ? (avgLatencyMs / 1000).toFixed(2) : null;

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {/* ── Metric Card 1: Active Sessions ── */}
      <GravitationalCard tilt={4} className="p-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">
            {isUa ? "Активні сесії" : "Active Sessions"}
          </span>
          <div className="flex items-center gap-1.5 rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-medium text-red-300 border border-red-500/25">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse shadow-[0_0_6px_rgba(239,68,68,0.9)]" />
            <span>{isUa ? "Синхронізовано" : "Live Sync"}</span>
          </div>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          <div className="text-3xl font-semibold tracking-tight gb-crimson-display">
            {sessionCount}
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/10 text-red-300 border border-red-500/25 group-hover:scale-105 transition-transform">
            <Activity className="h-4 w-4 text-red-400" />
          </div>
        </div>

        <p className="mt-2 text-[11px] text-zinc-500">
          {isUa
            ? "Пройдених тренувань та реальних співбесід"
            : "Recorded mock and real live interview sessions"}
        </p>
      </GravitationalCard>

      {/* ── Metric Card 2: Total Questions with Honest Sparkline ── */}
      <GravitationalCard tilt={4} className="p-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">
            {isUa ? "Опрацьовано питань" : "Questions Handled"}
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/10 text-red-300 border border-red-500/25 group-hover:scale-105 transition-transform">
            <MessageSquareCode className="h-4 w-4 text-red-400" />
          </div>
        </div>

        <div className="mt-4 flex items-end justify-between gap-4">
          <div>
            <div className="text-3xl font-semibold tracking-tight gb-crimson-display">
              {totalQuestions}
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              {isUa ? "Розпізнано STT та синтезовано ШІ" : "STT speech parsed & AI synthesized"}
            </p>
          </div>

          <div className="h-9 w-20 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
            <svg viewBox="0 0 80 36" className="h-full w-full overflow-visible">
              <defs>
                <linearGradient id="crimsonSparkline" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {totalQuestions > 0 ? (
                <>
                  <path
                    d="M 0 28 Q 15 26, 25 18 T 50 14 T 70 6 L 80 4"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 0 28 Q 15 26, 25 18 T 50 14 T 70 6 L 80 4 L 80 36 L 0 36 Z"
                    fill="url(#crimsonSparkline)"
                  />
                  <circle cx="80" cy="4" r="2.5" fill="#f87171" />
                </>
              ) : (
                <path
                  d="M 0 30 L 80 30"
                  fill="none"
                  stroke="#52525b"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  strokeLinecap="round"
                />
              )}
            </svg>
          </div>
        </div>
      </GravitationalCard>

      {/* ── Metric Card 3: Measured AI Inference Latency HUD ── */}
      <GravitationalCard tilt={4} className="p-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">
            {isUa ? "Затримка ШІ Копілота" : "Copilot AI Latency"}
          </span>
          <Link
            href="/scorecard"
            className="flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-white transition-colors"
            title={isUa ? "Перейти до звітів" : "View performance scorecards"}
          >
            <span>{isUa ? "Звіти" : "Scorecard"}</span>
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          {hasMeasuredLatency && formattedSeconds ? (
            <>
              <div className="text-3xl font-semibold tracking-tight gb-crimson-display flex items-baseline gap-1">
                <span>{formattedSeconds}</span>
                <span className="text-sm font-normal text-zinc-400">s</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300 border border-red-500/25">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.85)]" />
                <span>{Math.round(avgLatencyMs)}ms avg</span>
              </div>
            </>
          ) : (
            <>
              <div className="text-2xl font-semibold tracking-tight text-zinc-400">
                —
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-400 border border-white/10">
                <span>{isUa ? "Немає вимірів" : "No data yet"}</span>
              </div>
            </>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
          <span>
            {hasMeasuredLatency
              ? "Deepgram Nova-3 + Gemini Flash"
              : isUa
                ? "Зʼявиться після першої live-сесії"
                : "Measured on your first live session"}
          </span>
          <Zap className={`h-3.5 w-3.5 ${hasMeasuredLatency ? "text-red-400" : "text-zinc-600"}`} />
        </div>
      </GravitationalCard>
    </section>
  );
}
