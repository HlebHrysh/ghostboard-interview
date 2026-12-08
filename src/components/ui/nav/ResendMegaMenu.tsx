"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ChevronDown,
  ArrowRight,
  ShieldCheck,
  Zap,
  Eye,
  Sparkles,
  Laptop,
  Mic,
  Swords,
  Sliders,
} from "lucide-react";
import { useLocale } from "@/contexts/LocaleContext";

const APPLE_SPRING = { type: "spring" as const, stiffness: 350, damping: 28, mass: 0.6 };

function pickMenuCopy<T>(locale: string, copy: { en: T; ua: T; pl: T }): T {
  if (locale === "ua") return copy.ua;
  if (locale === "pl") return copy.pl;
  return copy.en;
}

export function ResendMegaMenu() {
  const pathname = usePathname();
  const { locale, t } = useLocale();
  const prefersReducedMotion = useReducedMotion();

  const [isOpen, setIsOpen] = useState(false);
  const [targetX, setTargetX] = useState<number>(0);
  const [caretLeft, setCaretLeft] = useState<number | null>(null);

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hoverOpenedAtRef = useRef<number>(0);
  const navContainerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const copy = pickMenuCopy(locale, {
    en: {
      features: t.nav.features || "Features",
      arena: t.nav.arena || "Arena",
      download: "Download",
      pricing: t.nav.pricing || "Pricing",
      guide: t.nav.guide || "Guide",
      items: [
        { title: "Live Teleprompter", sub: "Real-time AI HUD", href: "/interview", icon: Sparkles, color: "text-sky-400" },
        { title: "Mock Arena", sub: "AI Interview + Scorecard", href: "/mock-interview", icon: Swords, color: "text-zinc-200" },
        { title: "Desktop Overlay", sub: "Capture-excluded HUD", href: "/download", icon: Laptop, color: "text-emerald-400" },
        { title: "Chrome Extension", sub: "Capture tasks (Alt+Shift+G)", href: "/download#extension", icon: Zap, color: "text-violet-400", badge: "EXT" },
        { title: "Mobile Eyeline", sub: "Phone webcam sync", href: "/companion", icon: Eye, color: "text-zinc-200" },
        { title: "Sound Check", sub: "16kHz & tab audio check", href: "/interview?modal=soundcheck", icon: Mic, color: "text-emerald-400" },
        { title: "Profile & CV", sub: "CV & battle cards", href: "/profile", icon: ShieldCheck, color: "text-zinc-200" },
        { title: "Copilot Settings", sub: "AI modes & shortcuts", href: "/settings", icon: Sliders, color: "text-sky-400" },
      ],
      ttftBadge: "~300ms–1.2s TTFT",
      hudTitle: "Live Eyeline HUD",
      hudDesc: "Structures winning technical answers into STAR format on the fly.",
      sttLine: "16kHz Deepgram Nova-3 STT",
      modelLine: "Gemini 3.8 Flash Streaming",
      loopbackLine: "Native PCM Audio Loopback",
      launchLabel: "Launch Copilot",
      privacy: "Privacy",
      terms: "Terms",
    },
    ua: {
      features: "Можливості",
      arena: t.nav.arena || "Арена",
      download: "Завантажити",
      pricing: t.nav.pricing || "Тарифи",
      guide: t.nav.guide || "Гайд",
      items: [
        { title: "Live Телесуфлер", sub: "STAR-відповіді наживо", href: "/interview", icon: Sparkles, color: "text-sky-400" },
        { title: "Mock Арена", sub: "Симулятор співбесіди + 3D", href: "/mock-interview", icon: Swords, color: "text-zinc-200" },
        { title: "Десктоп додаток", sub: "Невидимий оверлей OS", href: "/download", icon: Laptop, color: "text-emerald-400" },
        { title: "Chrome Extension", sub: "Зчитування задач (Alt+Shift+G)", href: "/download#extension", icon: Zap, color: "text-violet-400", badge: "EXT" },
        { title: "Мобільний Eyeline", sub: "QR-суфлер під камеру", href: "/companion", icon: Eye, color: "text-zinc-200" },
        { title: "Звуковий тест", sub: "Перевірка 16kHz та вкладки", href: "/interview?modal=soundcheck", icon: Mic, color: "text-emerald-400" },
        { title: "Профіль і Резюме", sub: "Калібрування досвіду", href: "/profile", icon: ShieldCheck, color: "text-zinc-200" },
        { title: "Налаштування", sub: "Режими ШІ та гарячі клавіші", href: "/settings", icon: Sliders, color: "text-sky-400" },
      ],
      ttftBadge: "~300ms–1.2s TTFT",
      hudTitle: "Live AI Телесуфлер",
      hudDesc: "Миттєво структурує відповіді за методом STAR під час реальної розмови.",
      sttLine: "16kHz Deepgram Nova-3 STT",
      modelLine: "Gemini 3.8 Flash Streaming",
      loopbackLine: "Нативний PCM Audio Loopback",
      launchLabel: "Запустити Copilot",
      privacy: "Приватність",
      terms: "Умови",
    },
    pl: {
      features: "Funkcje",
      arena: t.nav.arena || "Arena",
      download: "Pobierz",
      pricing: t.nav.pricing || "Cennik",
      guide: t.nav.guide || "Poradnik",
      items: [
        { title: "Live Teleprompter", sub: "Odpowiedzi STAR na żywo", href: "/interview", icon: Sparkles, color: "text-sky-400" },
        { title: "Mock Arena", sub: "Symulator rozmowy + 3D", href: "/mock-interview", icon: Swords, color: "text-zinc-200" },
        { title: "Aplikacja Desktop", sub: "Niewidoczna nakładka OS", href: "/download", icon: Laptop, color: "text-emerald-400" },
        { title: "Rozszerzenie Chrome", sub: "Zadania LeetCode (Alt+Shift+G)", href: "/download#extension", icon: Zap, color: "text-violet-400", badge: "EXT" },
        { title: "Mobilny Eyeline", sub: "Sufler QR pod kamerą", href: "/companion", icon: Eye, color: "text-zinc-200" },
        { title: "Test dźwięku", sub: "Kontrola 16kHz i karty", href: "/interview?modal=soundcheck", icon: Mic, color: "text-emerald-400" },
        { title: "Profil i CV", sub: "Kalibracja doświadczenia", href: "/profile", icon: ShieldCheck, color: "text-zinc-200" },
        { title: "Ustawienia Copilot", sub: "Tryby AI i skróty", href: "/settings", icon: Sliders, color: "text-sky-400" },
      ],
      ttftBadge: "~300ms–1.2s TTFT",
      hudTitle: "Live Eyeline HUD",
      hudDesc: "Strukturyzuje techniczne odpowiedzi w formacie STAR w czasie rzeczywistym.",
      sttLine: "16kHz Deepgram Nova-3 STT",
      modelLine: "Gemini 3.8 Flash Streaming",
      loopbackLine: "Natywny PCM Audio Loopback",
      launchLabel: "Uruchom Copilot",
      privacy: "Prywatność",
      terms: "Regulamin",
    },
  });

  const directLinks = [
    { href: "/mock-interview", label: copy.arena },
    { href: "/download", label: copy.download },
    { href: "/pricing", label: copy.pricing },
    { href: "/guide", label: copy.guide },
  ];

  const updateTargetX = useCallback(() => {
    const btnEl = buttonRef.current;
    const containerEl = navContainerRef.current;
    if (btnEl && containerEl) {
      const btnRect = btnEl.getBoundingClientRect();
      const containerRect = containerEl.getBoundingClientRect();
      const btnCenter = btnRect.left + btnRect.width / 2;
      const containerCenter = containerRect.left + containerRect.width / 2;

      const vw = document.documentElement.clientWidth || window.innerWidth;
      const menuWidth = Math.min(750, vw * 0.94);
      const minCenter = 16 + menuWidth / 2;
      const maxCenter = vw - 16 - menuWidth / 2;
      const clampedCenter = Math.max(minCenter, Math.min(maxCenter, btnCenter));

      setTargetX(clampedCenter - containerCenter);
      const menuLeft = clampedCenter - menuWidth / 2;
      setCaretLeft(Math.max(24, Math.min(menuWidth - 38, btnCenter - menuLeft - 7)));
    }
  }, []);

  const handleMouseEnter = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (!isOpen) {
      hoverOpenedAtRef.current = Date.now();
    }
    setIsOpen(true);
    updateTargetX();
  };

  const handleMouseLeave = () => {
    timeoutRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 150);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
        requestAnimationFrame(() => buttonRef.current?.focus());
      }
    };
    const handleResize = () => {
      if (isOpen) {
        updateTargetX();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [isOpen, updateTargetX]);

  return (
    <div
      ref={navContainerRef}
      className="relative flex items-center"
      onMouseLeave={handleMouseLeave}
      onBlur={(e) => {
        if (!navContainerRef.current?.contains(e.relatedTarget as Node | null)) {
          setIsOpen(false);
        }
      }}
    >
      {/* Top Nav Links Strip: Zero-Friction Route Switching */}
      <div className="flex items-center gap-1 text-xs sm:text-[13px] font-medium font-sans">
        <button
          ref={buttonRef}
          type="button"
          onMouseEnter={handleMouseEnter}
          onClick={() => {
            updateTargetX();
            if (isOpen && Date.now() - hoverOpenedAtRef.current < 450) {
              return;
            }
            setIsOpen((prev) => !prev);
          }}
          className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors z-10 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/85 ${
            isOpen ? "text-white bg-white/[0.08]" : "text-zinc-300 hover:text-white hover:bg-white/[0.05]"
          }`}
          aria-expanded={isOpen}
          aria-controls="gb-mega-menu"
        >
          {isOpen && (
            <motion.span
              layoutId="activeNavPill"
              className="absolute inset-0 rounded-full bg-white/[0.09] border border-[var(--gb-border-highlight)] -z-10"
              transition={prefersReducedMotion ? { duration: 0.01 } : APPLE_SPRING}
            />
          )}
          <span>{copy.features}</span>
          <ChevronDown
            aria-hidden="true"
            className={`w-3.5 h-3.5 opacity-70 transition-transform duration-200 ${
              isOpen ? "rotate-180 text-white opacity-100" : ""
            }`}
          />
        </button>

        {directLinks.map((link) => {
          const active = pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href));
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              onMouseEnter={() => setIsOpen(false)}
              className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/85 ${
                active
                  ? "gb-apple-pill text-white border-[var(--gb-border-highlight)] font-semibold"
                  : "text-zinc-300 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              {active && <span className="w-1.5 h-1.5 rounded-full bg-[#00d294] shrink-0" aria-hidden="true" />}
              <span>{link.label}</span>
            </Link>
          );
        })}
      </div>

      {/* Floating Mega Dropdown Container */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id="gb-mega-menu"
            initial={prefersReducedMotion ? { opacity: 0, x: targetX } : { opacity: 0, y: 10, scale: 0.98, x: targetX }}
            animate={{ opacity: 1, y: 0, scale: 1, x: targetX }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.01 }
                : {
                    x: APPLE_SPRING,
                    opacity: { duration: 0.18 },
                    scale: APPLE_SPRING,
                    y: APPLE_SPRING,
                  }
            }
            onMouseEnter={() => {
              if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
                timeoutRef.current = null;
              }
            }}
            onMouseLeave={handleMouseLeave}
            className="absolute top-full left-1/2 -translate-x-1/2 pt-3 z-50 pointer-events-auto"
          >
            {/* Obsidian Specular Glass MegaMenu */}
            <div className="spatial-glass-window surface-specular relative rounded-3xl bg-[#09090b]/96 backdrop-blur-lg border border-[var(--gb-border-subtle)] shadow-[0_30px_80px_rgba(0,0,0,0.92)] p-5 sm:p-6 text-left overflow-hidden w-[750px] max-w-[94vw]">
              {/* Pointing caret arrow */}
              <div
                aria-hidden="true"
                style={caretLeft !== null ? { left: `${caretLeft}px`, transform: "none" } : undefined}
                className={`absolute -top-[6px] w-3.5 h-3.5 rotate-45 bg-[#09090b] border-l border-t border-[var(--gb-border-subtle)] z-20 pointer-events-none ${
                  caretLeft === null ? "left-1/2 -translate-x-1/2" : ""
                }`}
              />

              {/* Top iridescent prism specular line */}
              <div aria-hidden="true" className="absolute top-0 left-1/4 right-1/4 h-[1px] gb-prism-hairline pointer-events-none" />

              {/* Routes Grid */}
              <div className="grid grid-cols-12 gap-5 items-stretch">
                {/* Left: All Platform Routes */}
                <div className="col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {copy.items.map((item) => {
                    const Icon = item.icon;
                    const isItemActive = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setIsOpen(false)}
                        className={`group flex items-start gap-2.5 p-2 rounded-xl transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/80 ${
                          isItemActive
                            ? "bg-white/[0.08] border border-[var(--gb-border-highlight)]"
                            : "hover:bg-white/[0.06] border border-transparent"
                        }`}
                      >
                        <div className="p-1.5 rounded-lg bg-white/[0.05] border border-[var(--gb-border-subtle)] group-hover:border-[var(--gb-border-highlight)] shrink-0 mt-0.5 transition-colors">
                          <Icon className={`w-3.5 h-3.5 ${item.color}`} aria-hidden="true" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-xs text-white flex items-center justify-between gap-1">
                            <span className="flex items-center gap-1.5 truncate">
                              <span className="truncate">{item.title}</span>
                              {item.badge && (
                                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/[0.08] text-zinc-100 border border-white/20 uppercase font-bold">
                                  {item.badge}
                                </span>
                              )}
                            </span>
                            <ArrowRight
                              aria-hidden="true"
                              className="w-3 h-3 text-zinc-400 opacity-0 group-hover:opacity-100 group-hover:text-white transition-opacity shrink-0"
                            />
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug font-normal truncate">
                            {item.sub}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>

                {/* Right: Focused Iridescent Obsidian HUD Showcase Card */}
                <div className="col-span-4 relative overflow-hidden flex flex-col justify-between p-4 rounded-2xl gb-iridescent-card bg-[#050507] border border-[var(--gb-border-subtle)] shadow-inner">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(48,128,255,0.12)_0%,rgba(0,210,148,0.08)_40%,rgba(141,84,255,0.06)_62%,transparent_75%)]"
                  />
                  <div className="relative z-10 space-y-2.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/30 text-[10px] font-mono font-bold text-emerald-200 uppercase tracking-wider">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00d294] animate-pulse motion-reduce:animate-none" aria-hidden="true" />
                      <span>{copy.ttftBadge}</span>
                    </div>
                    <h4 className="font-bold text-sm gb-display-heading leading-tight">
                      {copy.hudTitle}
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-normal">
                      {copy.hudDesc}
                    </p>
                    <div className="space-y-1 text-[11px] text-zinc-400 font-mono pt-1">
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00d294]" aria-hidden="true" />
                        <span>{copy.sttLine}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#3080ff]" aria-hidden="true" />
                        <span>{copy.modelLine}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" aria-hidden="true" />
                        <span>{copy.loopbackLine}</span>
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 mt-4 pt-3 border-t border-[var(--gb-border-subtle)] flex items-center justify-between gap-2">
                    <Link
                      href="/interview"
                      onClick={() => setIsOpen(false)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors cursor-pointer"
                    >
                      <span>{copy.launchLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    </Link>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400">
                      <Link href="/privacy" onClick={() => setIsOpen(false)} className="hover:text-white cursor-pointer">
                        {copy.privacy}
                      </Link>
                      <span aria-hidden="true">·</span>
                      <Link href="/terms" onClick={() => setIsOpen(false)} className="hover:text-white cursor-pointer">
                        {copy.terms}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
