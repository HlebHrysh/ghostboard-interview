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

export function ResendMegaMenu() {
  const pathname = usePathname();
  const { locale, t } = useLocale();
  const isUa = locale === "ua";
  const prefersReducedMotion = useReducedMotion();

  const [isOpen, setIsOpen] = useState(false);
  const [targetX, setTargetX] = useState<number>(0);
  const [caretLeft, setCaretLeft] = useState<number | null>(null);

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hoverOpenedAtRef = useRef<number>(0);
  const navContainerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const navLabels = {
    features: isUa ? "Можливості" : t.nav.features || "Features",
    arena: t.nav.arena || "Arena",
    download: isUa ? "Завантажити" : "Download",
    pricing: t.nav.pricing || "Pricing",
    guide: t.nav.guide || "Guide",
  };

  const directLinks = [
    { href: "/mock-interview", label: navLabels.arena },
    { href: "/download", label: navLabels.download },
    { href: "/pricing", label: navLabels.pricing },
    { href: "/guide", label: navLabels.guide },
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
        {/* Features Disclosure Trigger */}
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
          <span>{navLabels.features}</span>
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
              <div className="absolute top-0 left-1/4 right-1/4 h-[1px] bg-gradient-to-r from-transparent via-[#3080ff]/60 via-[#00d294]/60 via-[#8d54ff]/60 to-transparent pointer-events-none" />

              {/* Routes Grid */}
              <div className="grid grid-cols-12 gap-5 items-stretch">
                {/* Left: All Platform Routes */}
                <div className="col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {[
                    {
                      title: isUa ? "Live Телесуфлер" : "Live Teleprompter",
                      sub: isUa ? "STAR-відповіді наживо" : "Real-time AI HUD",
                      href: "/interview",
                      icon: Sparkles,
                      color: "text-sky-400",
                    },
                    {
                      title: isUa ? "Mock Арена" : "Mock Arena",
                      sub: isUa ? "Симулятор співбесіди + 3D" : "AI Interview + Scorecard",
                      href: "/mock-interview",
                      icon: Swords,
                      color: "text-zinc-200",
                    },
                    {
                      title: isUa ? "Десктоп додаток" : "Desktop Overlay",
                      sub: isUa ? "Невидимий оверлей OS" : "Capture-excluded HUD",
                      href: "/download",
                      icon: Laptop,
                      color: "text-emerald-400",
                    },
                    {
                      title: "Chrome Extension",
                      sub: isUa ? "Авто-зчитування LeetCode" : "Auto-solve browser tasks",
                      href: "/download#extension",
                      icon: Zap,
                      color: "text-violet-400",
                      badge: "EXT",
                    },
                    {
                      title: isUa ? "Мобільний Eyeline" : "Mobile Eyeline",
                      sub: isUa ? "QR-суфлер під камеру" : "Phone webcam sync",
                      href: "/companion",
                      icon: Eye,
                      color: "text-zinc-200",
                    },
                    {
                      title: isUa ? "Звуковий тест" : "Sound Check",
                      sub: isUa ? "Перевірка 16kHz PCM" : "16kHz audio test",
                      href: "/interview?modal=soundcheck",
                      icon: Mic,
                      color: "text-emerald-400",
                    },
                    {
                      title: isUa ? "Профіль і Резюме" : "Profile & CV",
                      sub: isUa ? "Калібрування досвіду" : "CV & battle cards",
                      href: "/profile",
                      icon: ShieldCheck,
                      color: "text-zinc-200",
                    },
                    {
                      title: isUa ? "Налаштування" : "Copilot Settings",
                      sub: isUa ? "Режими ШІ та аудіо" : "AI modes & shortcuts",
                      href: "/settings",
                      icon: Sliders,
                      color: "text-sky-400",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    const isItemActive = pathname === item.href;
                    return (
                      <Link
                        key={item.title}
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
                      <span>~180ms EDGE TTFT</span>
                    </div>
                    <h4 className="font-bold text-sm gb-display-heading leading-tight">
                      {isUa ? "Live AI Телесуфлер" : "Live Eyeline HUD"}
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed font-normal">
                      {isUa
                        ? "Миттєво структурує відповіді за методом STAR під час реальної розмови."
                        : "Structures winning technical answers into STAR format on the fly."}
                    </p>
                    <div className="space-y-1 text-[11px] text-zinc-400 font-mono pt-1">
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00d294]" aria-hidden="true" />
                        <span>~180ms Deepgram Nova-3</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#3080ff]" aria-hidden="true" />
                        <span>Gemini 3.8 Flash Reasoning</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" aria-hidden="true" />
                        <span>16kHz PCM Loopback</span>
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 mt-4 pt-3 border-t border-[var(--gb-border-subtle)] flex items-center justify-between gap-2">
                    <Link
                      href="/interview"
                      onClick={() => setIsOpen(false)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors cursor-pointer"
                    >
                      <span>{isUa ? "Запустити Copilot" : "Launch Copilot"}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    </Link>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400">
                      <Link href="/privacy" onClick={() => setIsOpen(false)} className="hover:text-white cursor-pointer">
                        Privacy
                      </Link>
                      <span aria-hidden="true">·</span>
                      <Link href="/terms" onClick={() => setIsOpen(false)} className="hover:text-white cursor-pointer">
                        Terms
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
