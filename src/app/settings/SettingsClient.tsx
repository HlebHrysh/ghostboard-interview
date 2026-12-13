"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import {
  Check,
  ArrowLeft,
  Monitor,
  Apple,
  Server,
  Sliders,
  Zap,
  ArrowRight,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  User,
  Cpu,
  Volume2,
} from "lucide-react";
import { CandidateProfile, getStoredCandidateProfile } from "@/lib/candidateProfile";
import { UnifiedNavbar } from "@/components/ui/UnifiedNavbar";
import { UnifiedFooter } from "@/components/ui/UnifiedFooter";
import { GhostDetectiveLogo } from "@/components/ui/GhostDetectiveLogo";
import { SubpageStripesContainer } from "@/components/ui/SubpageStripesContainer";
import { SpatialSquircleBadge } from "@/components/ui/SpatialSquircleBadge";
import { useLocale } from "@/contexts/LocaleContext";
import { LOCALE_META, SUPPORTED_LOCALES, type SupportedLocale } from "@/lib/i18n";
import type { SettingsI18n, Platform } from "@/lib/settingsI18n";
import { hydrateI18n, type SerializedI18n } from "@/lib/hydrateI18n";

const SubscriptionStatusCard = dynamic(
  () => import("@/app/profile/SubscriptionStatusCard").then((m) => m.SubscriptionStatusCard),
  { ssr: false }
);

function Section({
  title,
  deferred = false,
  children,
}: {
  title: string;
  deferred?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={deferred ? "mb-8 gb-deferred-section" : "mb-8"}>
      <h2 className="text-xs font-bold gb-crimson-display font-mono tracking-widest uppercase mb-3 flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
        {title}
      </h2>
      <div className="surface-specular spatial-glass-window rounded-3xl p-6 sm:p-7 space-y-4">
        {children}
      </div>
    </div>
  );
}

const PLATFORM_ICONS: Record<Platform, React.ReactNode> = {
  linux: <Server className="w-4 h-4 text-red-400" />,
  windows: <Monitor className="w-4 h-4 text-red-300" />,
  macos: <Apple className="w-4 h-4 text-white" />,
};

interface SettingsClientProps {
  initialLocale: SupportedLocale;
  initialSettings: SerializedI18n<SettingsI18n>;
}

export default function SettingsClient({ initialLocale, initialSettings }: SettingsClientProps) {
  const { locale, setLocale, t } = useLocale();
  const hydratedInitial = useMemo(() => hydrateI18n(initialSettings), [initialSettings]);
  const [s, setS] = useState<SettingsI18n>(hydratedInitial);

  useEffect(() => {
    if (locale === initialLocale) {
      setS(hydratedInitial);
      return;
    }
    let cancelled = false;
    void import("@/lib/settingsI18n").then((m) => {
      if (!cancelled) setS(m.getSettingsTranslations(locale));
    });
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, hydratedInitial]);

  const isUa = locale === "ua";

  const [platform, setPlatform] = useState<Platform>("linux");
  const [speechLang, setSpeechLang] = useState<string>("uk");
  const [outputLang, setOutputLang] = useState<string>("uk");
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [userPlan, setUserPlan] = useState<string>("free");
  const [showAudioGuide, setShowAudioGuide] = useState(false);

  // AI Copilot Technical Modes
  const [aiMode, setAiMode] = useState<"fast" | "deep">("fast");
  const [conciseMode, setConciseMode] = useState<boolean>(true);

  const syncProfileAndSettingsToServer = (
    nextProfile: CandidateProfile | null,
    nextPrefs: {
      aiMode: "fast" | "deep";
      conciseMode: boolean;
      speechLanguage: string;
      outputLanguage: string;
    }
  ) => {
    try {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("ghostboard:settings-changed", { detail: nextPrefs }));
      }
    } catch {}

    const baseProfile = nextProfile || getStoredCandidateProfile();
    fetch("/api/profile/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        candidateProfile: {
          ...baseProfile,
          copilotSettings: nextPrefs,
        },
        ...(baseProfile?.cvContext ? { resumeContext: baseProfile.cvContext } : {}),
      }),
    }).catch(() => {});
  };

  useEffect(() => {
    // OS detection
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes("win")) setPlatform("windows");
    else if (ua.includes("mac")) setPlatform("macos");
    else setPlatform("linux");

    let localSl = "uk";
    let localOl = "uk";
    let localAiMode: "fast" | "deep" = "fast";
    let localConcise = true;
    let localProfile: CandidateProfile | null = null;

    try {
      const sl = localStorage.getItem("ghostboard_speech_language");
      const ol = localStorage.getItem("ghostboard_output_language");
      const storedAiMode = localStorage.getItem("ghostboard_ai_mode") === "deep" ? "deep" : "fast";
      const storedConcise = localStorage.getItem("ghostboard_concise_mode") !== "false";

      if (sl) {
        localSl = sl;
        setSpeechLang(sl);
      }
      if (ol) {
        localOl = ol;
        setOutputLang(ol);
      }
      localAiMode = storedAiMode;
      localConcise = storedConcise;
      setAiMode(storedAiMode);
      setConciseMode(storedConcise);
      localProfile = getStoredCandidateProfile();
      setProfile(localProfile);
    } catch {}

    fetch("/api/sessions/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated && data?.user?.plan) {
          setUserPlan(data.user.plan);
        }
      })
      .catch(() => {});

    // Hydrate unified CandidateProfile & Copilot settings from /api/profile/context (matching Desktop)
    fetch("/api/profile/context", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const serverProf =
          data.candidateProfile && typeof data.candidateProfile === "object"
            ? (data.candidateProfile as CandidateProfile & {
                copilotSettings?: {
                  aiMode?: "fast" | "deep";
                  conciseMode?: boolean;
                  speechLanguage?: string;
                  outputLanguage?: string;
                };
              })
            : null;

        if (serverProf) {
          const mergedProfile: CandidateProfile = {
            ...(localProfile || {
              role: "Software Engineer",
              techStack: [],
              petProjects: [],
              customContext: "",
            }),
            ...serverProf,
            ...(typeof data.resumeContext === "string" && data.resumeContext.trim() && !serverProf.cvContext
              ? { cvContext: data.resumeContext }
              : {}),
          };
          setProfile(mergedProfile);
          try {
            localStorage.setItem("ghostboard_candidate_profile", JSON.stringify(mergedProfile));
          } catch {}

          const cs = serverProf.copilotSettings;
          if (cs) {
            if (cs.aiMode === "fast" || cs.aiMode === "deep") {
              setAiMode(cs.aiMode);
              try {
                localStorage.setItem("ghostboard_ai_mode", cs.aiMode);
              } catch {}
            }
            if (typeof cs.conciseMode === "boolean") {
              setConciseMode(cs.conciseMode);
              try {
                localStorage.setItem("ghostboard_concise_mode", String(cs.conciseMode));
              } catch {}
            }
            if (typeof cs.speechLanguage === "string" && cs.speechLanguage) {
              setSpeechLang(cs.speechLanguage);
              try {
                localStorage.setItem("ghostboard_speech_language", cs.speechLanguage);
              } catch {}
            }
            if (typeof cs.outputLanguage === "string" && cs.outputLanguage) {
              setOutputLang(cs.outputLanguage);
              try {
                localStorage.setItem("ghostboard_output_language", cs.outputLanguage);
              } catch {}
            }
          }
        } else if (localProfile) {
          // Server has no saved profile yet — push local profile to server for Desktop sync
          fetch("/api/profile/context", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              candidateProfile: {
                ...localProfile,
                copilotSettings: {
                  aiMode: localAiMode,
                  conciseMode: localConcise,
                  speechLanguage: localSl,
                  outputLanguage: localOl,
                },
              },
              ...(localProfile.cvContext ? { resumeContext: localProfile.cvContext } : {}),
            }),
          }).catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  const handleSetAiMode = (mode: "fast" | "deep") => {
    setAiMode(mode);
    try {
      localStorage.setItem("ghostboard_ai_mode", mode);
    } catch {}
    syncProfileAndSettingsToServer(profile, {
      aiMode: mode,
      conciseMode,
      speechLanguage: speechLang,
      outputLanguage: outputLang,
    });
    toast.success(
      isUa
        ? mode === "fast"
          ? "Увімкнено Fast Mode (швидкі відповіді)"
          : "Увімкнено Deep Mode (поглиблений Staff-дизайн)"
        : mode === "fast"
          ? "Fast Mode active (rapid answers)"
          : "Deep Mode active (Staff-level architecture)"
    );
  };

  const handleToggleConcise = (val: boolean) => {
    setConciseMode(val);
    try {
      localStorage.setItem("ghostboard_concise_mode", String(val));
    } catch {}
    syncProfileAndSettingsToServer(profile, {
      aiMode,
      conciseMode: val,
      speechLanguage: speechLang,
      outputLanguage: outputLang,
    });
    toast.success(
      isUa
        ? val
          ? "Concise Mode увімкнено (короткі буллети STAR)"
          : "Детальний режим увімкнено"
        : val
          ? "Concise Mode enabled (bullet points)"
          : "Detailed explanation mode enabled"
    );
  };

  const saveLangPrefs = () => {
    try {
      localStorage.setItem("ghostboard_speech_language", speechLang);
      localStorage.setItem("ghostboard_output_language", outputLang);
      syncProfileAndSettingsToServer(profile, {
        aiMode,
        conciseMode,
        speechLanguage: speechLang,
        outputLanguage: outputLang,
      });
      toast.success(s.toastLangSaved);
    } catch {
      toast.error(t.common.error);
    }
  };

  const guide = s.guides[platform];

  return (
    <div className="min-h-screen gb-page-canvas text-[#F7EFF1] flex flex-col justify-between selection:bg-red-500/30 selection:text-white">
      <UnifiedNavbar />

      <SubpageStripesContainer pattern="blueprint" className="flex-1 py-10 px-4 sm:px-6">
        <main className="max-w-3xl mx-auto w-full">
          {/* Sub-header navigation strip */}
          <div className="flex items-center justify-between mb-8 pb-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-3">
              <Link
                href="/interview"
                className="p-2 rounded-xl bg-[#0A0A0D]/90 border border-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer hover:border-red-500/35"
                title="Назад до суфлера"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div>
                <div className="flex items-center gap-2">
                  <GhostDetectiveLogo size="mini" />
                  <h1 className="text-base font-black gb-crimson-display font-mono tracking-wider uppercase flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-red-400" />
                    {s.title}
                  </h1>
                </div>
                <p className="text-xs text-zinc-400 font-mono mt-0.5">
                  {isUa
                    ? "Технічні параметри ШІ, налаштування мов та loopback аудіо"
                    : "Copilot AI parameters, language models & audio routing"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/profile"
                className="p-2 sm:px-3 sm:py-2 rounded-xl bg-[#0A0A0D]/90 hover:bg-red-500/[0.08] border border-white/10 hover:border-red-500/35 text-xs font-mono text-zinc-300 hover:text-white transition-all cursor-pointer flex items-center gap-1.5"
                title="Перейти в профіль / Profile"
              >
                <User className="w-3.5 h-3.5 text-red-400" />
                <span className="hidden sm:inline">{isUa ? "Профіль" : "Profile"}</span>
              </Link>

              <Link
                href="/interview"
                className="hidden sm:inline-flex btn-resend-primary text-xs font-mono font-bold !px-4 !py-2 !rounded-xl items-center gap-1.5"
              >
                <span>{s.toCopilot}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* ── Section 1: Unified Subscription & Billing Status Card ── */}
          <Section title={isUa ? "Підписка та оплата" : "Subscription & Billing"}>
            <SubscriptionStatusCard
              plan={userPlan}
              locale={locale}
              compact={true}
              showManageProfileLink={true}
            />
          </Section>

          {/* ── Section 2: AI Copilot Operation Modes ── */}
          <Section title={isUa ? "Режими роботи ШІ (Copilot Engine)" : "AI Copilot Engine & Modes"}>
            <div className="space-y-4">
              {/* Fast vs Deep Mode Toggle */}
              <div>
                <label className="text-xs font-mono text-zinc-300 block font-bold mb-2">
                  {isUa ? "Швидкість генерації та глибина (Latency vs Depth):" : "Generation Latency & Architecture Depth:"}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleSetAiMode("fast")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      aiMode === "fast"
                        ? "bg-red-500/[0.08] border-red-500/35 shadow-[0_0_24px_rgba(239,68,68,0.14)]"
                        : "bg-[#0A0A0D]/70 border-white/[0.06] hover:border-red-500/25 text-zinc-400"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Zap className={`w-4 h-4 ${aiMode === "fast" ? "text-red-400 fill-red-400" : "text-zinc-500"}`} />
                        <span className={`text-xs font-mono font-bold ${aiMode === "fast" ? "text-white" : "text-zinc-400"}`}>
                          Fast Mode (Sub-1.2s)
                        </span>
                      </div>
                      {aiMode === "fast" && <Check className="w-3.5 h-3.5 text-red-400" />}
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed font-sans">
                      {isUa
                        ? "Миттєва генерація через Gemini 3.8 Flash. Оптимально для live-інтерв'ю без пауз."
                        : "Sub-1.2s lightning response via Gemini 3.8 Flash. Ideal for fast-paced live technical rounds."}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSetAiMode("deep")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      aiMode === "deep"
                        ? "bg-red-500/[0.08] border-red-500/35 shadow-[0_0_24px_rgba(239,68,68,0.14)]"
                        : "bg-[#0A0A0D]/70 border-white/[0.06] hover:border-red-500/25 text-zinc-400"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Cpu className={`w-4 h-4 ${aiMode === "deep" ? "text-red-300" : "text-zinc-500"}`} />
                        <span className={`text-xs font-mono font-bold ${aiMode === "deep" ? "text-white" : "text-zinc-400"}`}>
                          Deep Reasoning (Staff-Level)
                        </span>
                      </div>
                      {aiMode === "deep" && <Check className="w-3.5 h-3.5 text-red-400" />}
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed font-sans">
                      {isUa
                        ? "Глибоке системне проектування, аналіз компромісів (Trade-offs) та високонавантажених кейсів."
                        : "Architectural deep-dive, distributed trade-offs, and high-load edge case scenarios."}
                    </p>
                  </button>
                </div>
              </div>

              {/* Concise Mode Switcher */}
              <div className="p-4 rounded-2xl bg-black/40 border border-white/[0.06] flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <span className="text-xs font-mono font-bold text-white block">
                    {isUa ? "Concise Mode (Телесуфлер-буллети)" : "Concise Mode (Teleprompter Bullets)"}
                  </span>
                  <p className="text-[11px] text-zinc-400 leading-relaxed font-sans">
                    {isUa
                      ? "Форматує відповідь у короткі тези та опорні ключові фрази, які легко зачитувати без відведення очей від камери."
                      : "Structures output into short bullet points and speaking triggers for natural eye contact."}
                  </p>
                </div>

                  <button
                    type="button"
                    onClick={() => handleToggleConcise(!conciseMode)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      conciseMode
                        ? "bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#FFFFFF] shadow-[0_0_16px_rgba(239,68,68,0.35)]"
                        : "bg-white/15"
                    }`}
                  >
                  <span
                    className={`block w-4 h-4 rounded-full transition-transform bg-black absolute top-1 ${
                      conciseMode ? "right-1" : "left-1"
                    }`}
                  />
                </button>
              </div>

              {/* Hotkeys Quick Reference */}
              <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-2">
                <span className="text-[11px] font-mono font-bold text-zinc-400 uppercase block">
                  {isUa ? "Швидкі комбінації клавіш:" : "Global Hotkeys Reference:"}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono text-zinc-300">
                  <div className="flex items-center gap-2">
                    <kbd className="kbd-obsidian">Space</kbd>
                    <span className="text-[11px] text-zinc-400">{isUa ? "Заморозка екрану" : "Freeze HUD"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <kbd className="kbd-obsidian">Tab</kbd>
                    <span className="text-[11px] text-zinc-400">{isUa ? "Фокус-режим 100%" : "Focus Mode"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <kbd className="kbd-obsidian">Alt + G</kbd>
                    <span className="text-[11px] text-zinc-400">{isUa ? "Розпізнати LeetCode" : "LeetCode Solve"}</span>
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* ── Section 3: Audio Routing & Loopback ── */}
          <Section title={s.audioSectionTitle} deferred>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-2">
              <SpatialSquircleBadge
                src="/videos/headphones.mp4"
                accent="crimson"
                size="sm"
                className="shrink-0"
              />
              <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                {locale === "ua"
                  ? "Налаштуйте системне перехоплення звуку без віртуальних кабелів — ШІ слухає лише голос інтервʼюера."
                  : "Zero-cable system audio routing isolates the interviewer's voice cleanly with 16kHz PCM streaming."}
              </p>
            </div>
            {/* OS Switcher */}
            <div className="gb-apple-dock flex gap-1.5 p-1 rounded-xl">
              {(["linux", "windows", "macos"] as Platform[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatform(p)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-mono font-bold ${
                    platform === p ? "gb-apple-primary" : "text-zinc-400 hover:text-white cursor-pointer"
                  }`}
                >
                  {p === "linux" ? "🐧 Linux" : p === "windows" ? "🪟 Windows" : "🍎 macOS"}
                </button>
              ))}
            </div>

            {/* Collapsible guide */}
            <button
              type="button"
              onClick={() => setShowAudioGuide((p) => !p)}
              className="w-full flex items-center justify-between text-left mt-1 p-3 rounded-xl bg-black/30 border border-white/5 hover:border-white/15 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2">
                {PLATFORM_ICONS[platform]}
                <span className="text-xs font-bold text-white font-mono">{guide.title}</span>
              </div>
              {showAudioGuide ? <ChevronUp className="w-3.5 h-3.5 text-zinc-500" /> : <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />}
            </button>

            {showAudioGuide && (
              <div className="animate-in fade-in duration-200">
                <ol className="space-y-2.5 mt-3">
                  {guide.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-3 text-xs text-zinc-300 font-sans leading-relaxed">
                      <span className="flex-shrink-0 w-5 h-5 rounded-full bg-white/10 border border-white/20 text-zinc-200 text-xs font-bold font-mono flex items-center justify-center mt-0.5">
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>

                {guide.link && (
                  <a
                    href={guide.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-1.5 text-xs font-mono text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {guide.linkText}
                  </a>
                )}
              </div>
            )}

            {/* Quick Sound Check Diagnostic Button */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-white/5">
              <span className="text-xs text-zinc-400 font-sans">
                {isUa
                  ? "Перевірте рівень вхідного сигналу та роботу мікрофона в один клік:"
                  : "Verify microphone input level and latency test:"}
              </span>

              <Link
                href="/interview?modal=soundcheck"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-xs font-mono text-white transition-all cursor-pointer shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                <span>{isUa ? "Запустити Sound Check" : "Open Sound Check"}</span>
              </Link>
            </div>
          </Section>

          {/* ── Section 4: Language Preferences ── */}
          <Section title={s.langSectionTitle} deferred>
            {/* Interface / site language */}
            <div>
              <label className="text-xs font-mono text-zinc-400 mb-3 block font-bold">
                {s.interfaceLangLabel}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SUPPORTED_LOCALES.map((loc) => {
                  const meta = LOCALE_META[loc];
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => {
                        setLocale(loc as SupportedLocale);
                        toast.success(t.settings.interfaceLangSaved);
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-mono font-bold flex items-center gap-2 ${
                        locale === loc ? "gb-apple-primary" : "gb-apple-pill text-zinc-300"
                      }`}
                    >
                      <span>{meta.flag}</span>
                      <span>{meta.nativeName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* STT Language */}
            <div>
              <label className="text-xs font-mono text-zinc-400 mb-2.5 block font-bold">{s.speechLangLabel}</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {[
                  { val: "uk", label: "🇺🇦 Українська" },
                  { val: "en", label: "🇬🇧 English" },
                  { val: "pl", label: "🇵🇱 Polski" },
                  { val: "de", label: "🇩🇪 Deutsch" },
                  { val: "fr", label: "🇫🇷 Français" },
                  { val: "es", label: "🇪🇸 Español" },
                  { val: "pt", label: "🇵🇹 Português" },
                  { val: "it", label: "🇮🇹 Italiano" },
                  { val: "cs", label: "🇨🇿 Čeština" },
                  { val: "nl", label: "🇳🇱 Nederlands" },
                  { val: "ru", label: "🇷🇺 Русский" },
                  { val: "auto", label: `🌐 ${t.common.auto}` },
                ].map((o) => (
                  <button
                    key={o.val}
                    type="button"
                    onClick={() => setSpeechLang(o.val)}
                    className={`py-2 px-3 rounded-xl text-xs font-mono font-bold ${
                      speechLang === o.val ? "gb-apple-primary" : "gb-apple-pill text-zinc-300"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            {/* AI Output Language */}
            <div>
              <label className="text-xs font-mono text-zinc-400 mb-2.5 block font-bold">{s.outputLangLabel}</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { val: "uk", label: "🇺🇦 Українська" },
                  { val: "en", label: "🇬🇧 English" },
                  { val: "pl", label: "🇵🇱 Polski" },
                  { val: "de", label: "🇩🇪 Deutsch" },
                  { val: "fr", label: "🇫🇷 Français" },
                  { val: "es", label: "🇪🇸 Español" },
                  { val: "pt", label: "🇵🇹 Português" },
                  { val: "it", label: "🇮🇹 Italiano" },
                  { val: "cs", label: "🇨🇿 Čeština" },
                  { val: "nl", label: "🇳🇱 Nederlands" },
                  { val: "auto", label: `🌐 ${t.common.auto}` },
                ].map((o) => (
                  <button
                    key={o.val}
                    type="button"
                    onClick={() => setOutputLang(o.val)}
                    className={`py-2 px-3 rounded-xl text-xs font-mono font-bold ${
                      outputLang === o.val ? "gb-apple-primary" : "gb-apple-pill text-zinc-300"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={saveLangPrefs}
              className="btn-resend-primary font-mono text-xs !py-2.5 !px-5 cursor-pointer"
            >
              {s.saveLangBtn}
            </button>
          </Section>

          {/* ── Section 5: Candidate Profile Preview ── */}
          <Section title={s.profileTitle} deferred>
            <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-3">
              <div>
                <span className="text-[11px] font-mono text-zinc-500 uppercase">{s.roleLabel}:</span>
                <div className="text-sm font-bold text-white font-mono mt-0.5">
                  {profile?.role || "Software Engineer"}
                </div>
              </div>

              {profile?.techStack && profile.techStack.length > 0 && (
                <div>
                  <span className="text-[11px] font-mono text-zinc-500 uppercase block mb-1.5">{s.stackLabel}:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.techStack.slice(0, 10).map((tech) => (
                      <span key={tech} className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-xs font-mono text-zinc-300">
                        {tech}
                      </span>
                    ))}
                    {profile.techStack.length > 10 && (
                      <span className="text-xs font-mono text-zinc-500 self-center">
                        +{profile.techStack.length - 10} {s.moreTech(profile.techStack.length - 10)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-white/5 flex justify-between items-center">
                <span className="text-xs text-zinc-500 font-mono">
                  {s.profileAiHint}
                </span>
                <Link
                  href="/profile?tab=specialization"
                  className="text-xs font-mono text-zinc-300 hover:text-white hover:underline flex items-center gap-1"
                >
                  <span>{s.editCvBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </Section>

          {/* ── Section 6: System & Diagnostic ── */}
          <Section title={s.systemTitle} deferred>
            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">{s.systemVersion}</span>
                <span className="text-zinc-300">2.5.0 Commercial Release</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">{s.systemAiCore}</span>
                <span className="text-zinc-200">Gemini 3.8 Flash / 3.x Hybrid Fallback</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">{s.systemStt}</span>
                <span className="text-white">Deepgram Nova-3 (16kHz PCM)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">{s.systemPhonetics}</span>
                <span className="text-zinc-300">{s.phoneticsRuleCount}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-white/5 flex flex-wrap gap-4 text-xs font-mono">
              <Link href="/" className="text-zinc-500 hover:text-zinc-300 transition-colors">
                {s.navHome}
              </Link>
              <Link href="/privacy" className="text-zinc-500 hover:text-zinc-300 transition-colors">
                Privacy Policy
              </Link>
              <Link href="/terms" className="text-zinc-500 hover:text-zinc-300 transition-colors">
                Terms of Service
              </Link>
              <Link href="/mock-interview" className="text-zinc-400 hover:text-white transition-colors">
                {s.navMock}
              </Link>
              <Link href="/interview" className="text-zinc-200 hover:text-white hover:underline transition-colors">
                {s.navCopilot}
              </Link>
            </div>
          </Section>
        </main>
      </SubpageStripesContainer>
      <UnifiedFooter />
    </div>
  );
}
