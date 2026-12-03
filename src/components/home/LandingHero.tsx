'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Apple,
  Monitor,
  Terminal,
  Play,
  Zap,
  Check,
} from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import { useLocale } from '@/contexts/LocaleContext';
import { GhostDetective3D } from '@/components/ui/GhostDetective3D';

interface Props {
  t: HomeTranslations;
}

type ClientPlatform = 'mac-arm' | 'mac-intel' | 'windows' | 'linux';

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

export function LandingHero({ t }: Props) {
  const { locale } = useLocale();
  const isUa = locale === 'ua';

  const [platform, setPlatform] = useState<ClientPlatform>('windows');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const dropdownContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const ua = window.navigator.userAgent.toLowerCase();
    if (ua.includes('mac')) {
      setPlatform('mac-arm');
    } else if (ua.includes('linux')) {
      setPlatform('linux');
    } else {
      setPlatform('windows');
    }
  }, []);

  // Close OS dropdown on outside click or Escape
  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        dropdownContainerRef.current &&
        !dropdownContainerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dropdownOpen]);

  const getPlatformLabel = (plat: ClientPlatform = platform) => {
    switch (plat) {
      case 'mac-arm':
        return t.downloadCta.osNames.macArm;
      case 'mac-intel':
        return t.downloadCta.osNames.macIntel;
      case 'linux':
        return t.downloadCta.osNames.linux;
      default:
        return t.downloadCta.osNames.windows;
    }
  };

  const getPlatformDownloadUrl = (plat: ClientPlatform) => {
    switch (plat) {
      case 'mac-arm':
        return '/api/download?os=mac-arm64';
      case 'mac-intel':
        return '/api/download?os=mac-intel';
      case 'linux':
        return '/api/download?os=linux';
      default:
        return '/api/download?os=win';
    }
  };

  const handleDownloadClick = (plat: ClientPlatform) => {
    trackFunnelEvent('hero_cta_download_clicked', {
      locale,
      os: plat,
      target: getPlatformDownloadUrl(plat),
    });
  };

  const cleanBadge = t.hero.badge.replace(/^[●•]\s*/, '');
  const cleanLaunchLabel = t.ctaLaunch.replace(/\s*→\s*$/, '');

  const metrics = [
    {
      val: t.hero.proofCounters.metric1Value,
      label: t.hero.proofCounters.metric1Label,
      sub: t.hero.proofCounters.metric1Sub,
    },
    {
      val: t.hero.proofCounters.metric2Value,
      label: t.hero.proofCounters.metric2Label,
      sub: t.hero.proofCounters.metric2Sub,
    },
    {
      val: t.hero.proofCounters.metric3Value,
      label: t.hero.proofCounters.metric3Label,
      sub: t.hero.proofCounters.metric3Sub,
    },
    {
      val: t.hero.proofCounters.metric4Value,
      label: t.hero.proofCounters.metric4Label,
      sub: t.hero.proofCounters.metric4Sub,
    },
  ];

  return (
    <section className="relative pt-14 sm:pt-20 pb-16 sm:pb-24 px-4 sm:px-6 overflow-x-clip">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* LEFT COLUMN: Precision Editorial Copy & Immediate LCP Actions */}
          <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left">
            {/* Stealth Status Pill */}
            <div className="gb-apple-pill px-3.5 py-1.5 rounded-full text-[11px] text-zinc-200 mb-6 gap-2.5">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="font-mono tracking-wide font-medium">{cleanBadge}</span>
            </div>

            {/* Tight Editorial Display H1 — Crisp Platinum & Iridescent Shimmer */}
            <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.75rem] font-extrabold tracking-[-0.035em] gb-display-heading leading-[1.05]">
              {t.hero.title} {t.hero.titleAccent}
            </h1>

            {/* High-Contrast 2-Line Value Prop */}
            <p className="mt-5 text-base sm:text-[17px] text-zinc-300 max-w-xl leading-[1.62]">
              {t.hero.subtitle}
            </p>

            {/* Primary Actions — Immediate First Paint at Opacity 1 */}
            <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
              {/* Action 1: Smart OS-Aware Download Split CTA */}
              <div className="relative" ref={dropdownContainerRef}>
                <div className="gb-apple-primary flex items-center rounded-2xl">
                  <a
                    href={getPlatformDownloadUrl(platform)}
                    onClick={() => handleDownloadClick(platform)}
                    className="flex-1 flex items-center justify-center sm:justify-start gap-3 px-5 py-3 font-semibold text-sm cursor-pointer"
                  >
                    {platform.startsWith('mac') ? (
                      <Apple className="w-5 h-5 shrink-0" />
                    ) : platform === 'linux' ? (
                      <Terminal className="w-5 h-5 shrink-0" />
                    ) : (
                      <Monitor className="w-5 h-5 shrink-0" />
                    )}
                    <div className="text-left">
                      <span className="block text-[10px] uppercase tracking-wider opacity-70 font-mono leading-none mb-0.5">
                        {t.downloadCta.detectedOsPrefix}
                      </span>
                      <span className="font-display text-sm sm:text-[15px] font-bold leading-tight">
                        {mounted ? getPlatformLabel() : t.hero.ctaPrimary}
                      </span>
                    </div>
                  </a>

                  <button
                    type="button"
                    onClick={() => setDropdownOpen((v) => !v)}
                    aria-expanded={dropdownOpen}
                    className="px-3.5 py-3.5 border-l border-black/15 hover:opacity-80 rounded-r-2xl transition-opacity cursor-pointer"
                    aria-label="Select alternative platform"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>

                <AnimatePresence>
                  {dropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={SPRING_SNAPPY}
                      className="gb-apple-dock absolute top-full left-0 right-0 sm:right-auto sm:w-72 mt-2 py-2 rounded-2xl z-50 text-left"
                    >
                      <div className="px-3.5 py-1.5 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                        {t.downloadCta.secondaryDownloadsLabel}
                      </div>
                      {(['mac-arm', 'mac-intel', 'windows', 'linux'] as ClientPlatform[]).map((p) => {
                        const active = platform === p;
                        return (
                          <a
                            key={p}
                            href={getPlatformDownloadUrl(p)}
                            onClick={() => {
                              setPlatform(p);
                              setDropdownOpen(false);
                              handleDownloadClick(p);
                            }}
                            className={`flex items-center justify-between gap-2.5 px-3.5 py-2 text-xs hover:bg-white/[0.06] transition-colors cursor-pointer ${
                              active ? 'text-sky-300 font-semibold' : 'text-zinc-200'
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              {p.startsWith('mac') ? (
                                <Apple className="w-4 h-4 shrink-0" />
                              ) : p === 'linux' ? (
                                <Terminal className="w-4 h-4 shrink-0" />
                              ) : (
                                <Monitor className="w-4 h-4 shrink-0" />
                              )}
                              <span>{getPlatformLabel(p)}</span>
                            </span>
                            {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          </a>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Action 2: Crisp Specular Glass Launch Copilot CTA */}
              <Link
                href="/interview"
                className="gb-apple-pill group w-full sm:w-auto gap-2.5 px-5 py-3.5 rounded-2xl text-sm font-semibold whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(0,210,148,0.85)] shrink-0" aria-hidden="true" />
                <span>{cleanLaunchLabel}</span>
                <ChevronRight className="w-4 h-4 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </div>

            {/* Quiet Single-Line Meta + Demo Anchor */}
            <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-x-3.5 gap-y-2 text-xs text-zinc-400">
              <span className="font-mono text-zinc-300">{t.downloadCta.versionInfo}</span>
              <span className="text-zinc-600 hidden sm:inline" aria-hidden="true">·</span>
              <a
                href="#demo-video"
                className="inline-flex items-center gap-1.5 text-zinc-200 hover:text-sky-300 font-mono transition-colors cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current text-sky-400" />
                <span>{isUa ? 'Дивитись відео-демо' : 'Watch Walkthrough'}</span>
              </a>
            </div>

            {/* Borderless Horizontal Telemetry Strip — Immediate Visibility & Zero Ellipsis Truncation */}
            <div className="mt-9 pt-6 border-t border-white/[0.1] w-full grid grid-cols-2 sm:grid-cols-4 gap-y-5 gap-x-4 sm:gap-x-0 sm:divide-x sm:divide-white/[0.08]">
              {metrics.map((metric, idx) => (
                <div
                  key={idx}
                  className="sm:px-4 first:sm:pl-0 last:sm:pr-0 text-center lg:text-left"
                >
                  <div className="font-mono tabular-nums text-xl sm:text-[1.375rem] font-bold tracking-tight gb-display-heading">
                    {metric.val}
                  </div>
                  <div className="text-xs font-semibold text-zinc-200 mt-1 leading-snug">
                    {metric.label}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400 mt-0.5 leading-snug">
                    {metric.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT COLUMN: Spacious 3D Ghost + Iridescent Halo + Max 2 HUD Pills */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <div
              title={
                isUa
                  ? 'Клікніть по призраку для перемикання аури стелсу'
                  : 'Click the ghost for stealth pulse'
              }
              className="relative w-full max-w-[500px] h-[360px] sm:h-[450px] lg:h-[520px] flex items-center justify-center"
            >
              {/* Layered Radial Iridescent Backlight */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_center,rgba(48,128,255,0.20)_0%,rgba(141,84,255,0.10)_38%,rgba(0,210,148,0.04)_58%,transparent_74%)]"
              />

              {/* Outer & Inner Concentric Orbital Hairline Rings */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-7 sm:inset-9 rounded-full border border-white/[0.08]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-16 sm:inset-20 rounded-full border border-sky-400/[0.16]"
              />

              <GhostDetective3D className="relative w-full h-full flex items-center justify-center cursor-pointer select-none pointer-events-auto" />

              {/* HUD Pill 1: Active Kernel Stealth Flag (GPU translateY float) */}
              <div className="gb-float-y pointer-events-none hidden sm:flex items-center gap-2 absolute top-7 left-2 px-3 py-1.5 rounded-full bg-[#09090b]/92 border border-emerald-400/35 shadow-[0_12px_28px_rgba(0,0,0,0.65)] text-[11px] font-mono text-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Screen Share Stealth: ON</span>
              </div>

              {/* HUD Pill 2: Unified Latency Metric (GPU translateY float) */}
              <div className="gb-float-y-delayed pointer-events-none hidden sm:flex items-center gap-2 absolute bottom-10 right-2 px-3 py-1.5 rounded-full bg-[#09090b]/92 border border-white/[0.14] shadow-[0_12px_28px_rgba(0,0,0,0.65)] text-[11px] font-mono text-zinc-200">
                <Zap className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>~180ms Edge TTFT</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
