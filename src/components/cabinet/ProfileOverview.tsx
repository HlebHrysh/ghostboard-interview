"use client";

import React from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Circle, Rocket } from "lucide-react";
import type { CandidateProfile } from "@/components/CandidateProfileModal";
import { TelemetryBento } from "@/components/cabinet/TelemetryBento";
import { LiveCopilotMonitor } from "@/components/cabinet/LiveCopilotMonitor";

interface Step {
  id: string;
  done: boolean;
  title: string;
  desc: string;
  target: string;
}

interface ProfileOverviewProps {
  candidateProfile: CandidateProfile | null;
  resumeContext: string;
  sessionCount: number;
  totalQuestions: number;
  plan: "free" | "pro" | "lifetime";
  userEmail?: string;
  locale: string;
  onNavigate: (tabId: string) => void;
}

const SPRING = { type: "spring", stiffness: 350, damping: 28, mass: 0.6 } as const;

export function ProfileOverview({
  candidateProfile,
  resumeContext,
  sessionCount,
  totalQuestions,
  plan,
  userEmail,
  locale,
  onNavigate,
}: ProfileOverviewProps) {
  const ua = locale === "ua";

  const steps: Step[] = [
    {
      id: "role",
      done: Boolean(candidateProfile?.role && candidateProfile.role.trim()),
      title: ua ? "Обрати роль" : "Pick your role",
      desc: ua ? "Пресет налаштує тон і термінологію відповідей" : "A preset tunes tone and terminology",
      target: "specialization",
    },
    {
      id: "stack",
      done: (candidateProfile?.techStack?.length ?? 0) >= 3,
      title: ua ? "Додати стек (3+)" : "Add tech stack (3+)",
      desc: ua ? "Копілот говорить вашими технологіями" : "Copilot speaks in your technologies",
      target: "specialization",
    },
    {
      id: "cv",
      done: Boolean(resumeContext.trim() || candidateProfile?.cvContext?.trim()),
      title: ua ? "Завантажити резюме" : "Add your resume",
      desc: ua ? "Відповіді спираються на ваш реальний досвід" : "Answers grounded in your real projects",
      target: "specialization",
    },
    {
      id: "jd",
      done: Boolean(candidateProfile?.jobDescription?.trim()),
      title: ua ? "Вставити опис вакансії" : "Paste job description",
      desc: ua ? "Підсвітимо те, що хоче почути рекрутер" : "We surface what the recruiter wants",
      target: "specialization",
    },
    {
      id: "session",
      done: sessionCount > 0,
      title: ua ? "Пройти першу сесію" : "Run your first session",
      desc: ua ? "Mock-інтерв'ю або Копілот" : "Mock interview or Copilot",
      target: "sessions",
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const pct = Math.round((doneCount / steps.length) * 100);
  const next = steps.find((s) => !s.done);

  const R = 42;
  const C = 2 * Math.PI * R;

  return (
    <div className="space-y-6">
      {/* Readiness hero */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/75 p-6 backdrop-blur-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] sm:p-8">
        <div className="pointer-events-none absolute -left-20 -top-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(239,68,68,0.12)_0%,transparent_70%)]" />
        <div className="pointer-events-none absolute -bottom-24 right-0 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(48,128,255,0.07)_0%,transparent_70%)]" />

        <div className="relative grid gap-8 md:grid-cols-[auto_1fr] md:items-center">
          <div className="relative mx-auto h-36 w-36">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="6" />
              <motion.circle
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke="url(#readyGrad)"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={C}
                initial={{ strokeDashoffset: C }}
                animate={{ strokeDashoffset: C * (1 - pct / 100) }}
                transition={{ type: "spring", stiffness: 60, damping: 18 }}
              />
              <defs>
                <linearGradient id="readyGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#ff5959" />
                  <stop offset="100%" stopColor="#ffb347" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-semibold tracking-tight text-white tabular-nums">{pct}%</span>
              <span className="text-[10px] uppercase tracking-widest text-zinc-500">{ua ? "готовність" : "ready"}</span>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                {pct === 100
                  ? ua
                    ? "Ви повністю готові до співбесіди"
                    : "You're fully interview-ready"
                  : ua
                  ? "Ще кілька кроків до ідеального Копілота"
                  : "A few steps to a perfectly tuned Copilot"}
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                {doneCount}/{steps.length} {ua ? "кроків виконано" : "steps complete"}
              </p>
            </div>

            {next ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={SPRING}
                onClick={() => onNavigate(next.target)}
                className="group inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.15)]"
              >
                {next.title}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </motion.button>
            ) : (
              <a
                href="/interview"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-zinc-950"
              >
                <Rocket className="h-3.5 w-3.5" />
                {ua ? "Запустити Копілот" : "Launch Copilot"}
              </a>
            )}
          </div>
        </div>

        {/* Checklist */}
        <motion.ul
          className="relative mt-8 grid gap-2 sm:grid-cols-2"
          initial="hidden"
          animate="show"
          variants={{ show: { transition: { staggerChildren: 0.04, delayChildren: 0.1 } } }}
        >
          {steps.map((s) => (
            <motion.li
              key={s.id}
              variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
              transition={SPRING}
            >
              <button
                type="button"
                onClick={() => onNavigate(s.target)}
                className={`flex w-full cursor-pointer items-start gap-3 rounded-2xl border p-3 text-left transition-colors ${
                  s.done
                    ? "border-[#00d294]/20 bg-[#00d294]/[0.04]"
                    : "border-white/[0.08] bg-white/[0.03] hover:border-red-500/30 hover:bg-red-500/[0.05]"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                    s.done ? "bg-[#00d294] text-black" : "border border-white/20 text-zinc-600"
                  }`}
                >
                  {s.done ? <Check className="h-3 w-3" strokeWidth={3} /> : <Circle className="h-2 w-2" />}
                </span>
                <span className="min-w-0">
                  <span className={`block text-[13px] font-medium ${s.done ? "text-zinc-400 line-through decoration-white/20" : "text-white"}`}>
                    {s.title}
                  </span>
                  <span className="block text-[11px] text-zinc-500">{s.desc}</span>
                </span>
              </button>
            </motion.li>
          ))}
        </motion.ul>
      </section>

      <TelemetryBento sessionCount={sessionCount} totalQuestions={totalQuestions} locale={locale} />

      <LiveCopilotMonitor locale={locale} userEmail={userEmail} />

      {plan === "free" && (
        <button
          type="button"
          onClick={() => onNavigate("security_billing")}
          className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-red-500/20 bg-red-500/[0.05] px-5 py-4 text-left transition-colors hover:bg-red-500/[0.09]"
        >
          <span>
            <span className="block text-sm font-semibold text-white">{ua ? "Розблокуйте Pro" : "Unlock Pro"}</span>
            <span className="block text-xs text-zinc-400">
              {ua ? "Необмежені сесії та шпаргалки" : "Unlimited sessions & cheat-sheets"}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 text-red-400" />
        </button>
      )}
    </div>
  );
}
