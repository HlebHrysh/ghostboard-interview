'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Sparkles,
  Apple,
  Monitor,
  Terminal,
  Play,
  Layers,
  Zap,
} from 'lucide-react';
import type { HomeTranslations } from '@/lib/homeI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import { useLocale } from '@/contexts/LocaleContext';
import { GhostDetective3D } from '@/components/ui/GhostDetective3D';

interface Props {
  t: HomeTranslations;
}

type ClientPlatform = 'mac-arm' | 'mac-intel' | 'windows' | 'linux';

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 300, damping: 26 };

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

  const getPlatformLabel = () => {
    switch (platform) {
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
    <section className="relative pt-20 sm:pt-28 pb-16 sm:pb-24 px-4 sm:px-6 overflow-hidden">
      {/* Ambient Radial Aura keeping global BlackHoleCanvas background visible */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-36 left-1/2 -translate-x-1/2 w-[960px] h-[520px] bg-gradient-to-b from-violet-500/12 via-emerald-500/8 to-transparent blur-[130px] -z-10"
      />

      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* LEFT COLUMN: Precision Editorial Copy & Magnetic Actions */}
          <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left">
            {/* Stealth Status Pill */}
            <motion.div
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_SNAPPY}
              className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-white/[0.04] border border-white/12 backdrop-blur-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.14),0_8px_24px_rgba(0,0,0,0.45)] text-xs text-zinc-200 mb-6"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="font-mono tracking-tight font-medium">{cleanBadge}</span>
            </motion.div>

            {/* High-Contrast Typographic H1 */}
            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SNAPPY, delay: 0.05 }}
              className="font-display text-4xl sm:text-5xl xl:text-[3.75rem] font-extrabold tracking-[-0.035em] text-white leading-[1.04]"
            >
              {t.hero.title}{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-sky-300 bg-clip-text text-transparent">
                {t.hero.titleAccent}
              </span>
            </motion.h1>

            {/* Localized Clear Subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SNAPPY, delay: 0.1 }}
              className="mt-5 text-base sm:text-lg text-zinc-300 max-w-xl leading-relaxed"
            >
              {t.hero.subtitle}
            </motion.p>

            {/* Primary Magnetic Actions */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SNAPPY, delay: 0.15 }}
              className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 w-full sm:w-auto"
            >
              {/* Action 1: Smart OS-Aware Download Button with Dropdown */}
              <div className="relative" ref={dropdownContainerRef}>
                <motion.div
                  data-magnetic
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_SNAPPY}
                  className="flex items-center rounded-2xl bg-white text-zinc-950 shadow-[0_0_40px_rgba(255,255,255,0.2),inset_0_1px_0_rgba(255,255,255,0.9)] hover:shadow-[0_0_56px_rgba(255,255,255,0.3)] transition-shadow"
                >
                  <a
                    href={getPlatformDownloadUrl(platform)}
                    onClick={() => handleDownloadClick(platform)}
                    className="flex-1 flex items-center justify-center sm:justify-start gap-3 px-5 py-3.5 font-semibold text-sm cursor-pointer"
                  >
                    {platform.startsWith('mac') ? (
                      <Apple className="w-5 h-5 text-zinc-950 shrink-0" />
                    ) : platform === 'linux' ? (
                      <Terminal className="w-5 h-5 text-zinc-950 shrink-0" />
                    ) : (
                      <Monitor className="w-5 h-5 text-zinc-950 shrink-0" />
                    )}
                    <div className="text-left">
                      <span className="block text-[11px] uppercase tracking-wider text-zinc-600 font-mono leading-none">
                        {t.downloadCta.detectedOsPrefix}
                      </span>
                      <span className="font-display text-sm sm:text-base font-bold text-zinc-950 leading-tight">
                        {mounted ? getPlatformLabel() : t.hero.ctaPrimary}
                      </span>
                    </div>
                  </a>

                  <button
                    type="button"
                    onClick={() => setDropdownOpen((v) => !v)}
                    aria-expanded={dropdownOpen}
                    className="px-3.5 py-4 border-l border-zinc-200 hover:bg-zinc-100 rounded-r-2xl transition-colors cursor-pointer text-zinc-700"
                    aria-label="Select alternative platform"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                </motion.div>

                <AnimatePresence>
                  {dropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={SPRING_SNAPPY}
                      className="absolute top-full left-0 right-0 sm:right-auto sm:w-72 mt-2 py-2 bg-[#0b0d12]/95 border border-white/12 rounded-2xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_24px_60px_rgba(0,0,0,0.85)] backdrop-blur-2xl z-50 text-left"
                    >
                      <div className="px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                        {t.downloadCta.secondaryDownloadsLabel}
                      </div>
                      {(['mac-arm', 'mac-intel', 'windows', 'linux'] as ClientPlatform[]).map((p) => (
                        <a
                          key={p}
                          href={getPlatformDownloadUrl(p)}
                          onClick={() => {
                            setPlatform(p);
                            setDropdownOpen(false);
                            handleDownloadClick(p);
                          }}
                          className={`flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-white/[0.08] transition-colors ${
                            platform === p ? 'text-emerald-400 font-semibold' : 'text-zinc-200'
                          }`}
                        >
                          {p.startsWith('mac') ? (
                            <Apple className="w-4 h-4" />
                          ) : p === 'linux' ? (
                            <Terminal className="w-4 h-4" />
                          ) : (
                            <Monitor className="w-4 h-4" />
                          )}
                          <span>
                            {p === 'mac-arm'
                              ? t.downloadCta.osNames.macArm
                              : p === 'mac-intel'
                              ? t.downloadCta.osNames.macIntel
                              : p === 'linux'
                              ? t.downloadCta.osNames.linux
                              : t.downloadCta.osNames.windows}
                          </span>
                        </a>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Action 2: Launch Copilot in Browser */}
              <motion.div
                data-magnetic
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={SPRING_SNAPPY}
              >
                <Link
                  href="/interview"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/14 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16),0_12px_32px_rgba(0,0,0,0.45)] text-sm font-semibold text-white transition-colors backdrop-blur-xl cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span>{cleanLaunchLabel}</span>
                  <ChevronRight className="w-4 h-4 text-zinc-400" />
                </Link>
              </motion.div>
            </motion.div>

            {/* Micro-Action 3: Watch Desktop & Web Video Demo Anchor + Safety Subtext */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.22 }}
              className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-x-4 gap-y-2.5 text-xs text-zinc-400"
            >
              <a
                href="#demo-video"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400/25 text-emerald-300 font-mono font-semibold transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>
                  {isUa
                    ? 'Дивитись відео-демо (Desktop & Web)'
                    : 'Watch Desktop & Web Demo'}
                </span>
              </a>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                {t.hero.proofSafety}
              </span>
              <span className="text-zinc-600 hidden sm:inline">•</span>
              <span className="text-zinc-400 font-mono">{t.downloadCta.versionInfo}</span>
            </motion.div>

            {/* Unified Architectural Hairline Telemetry Strip */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SNAPPY, delay: 0.28 }}
              className="mt-8 w-full rounded-2xl border border-white/[0.1] bg-white/[0.025] backdrop-blur-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] overflow-hidden"
            >
              {metrics.map((metric, idx) => (
                <div
                  key={idx}
                  className="group p-3.5 sm:p-4 text-center lg:text-left hover:bg-white/[0.03] transition-colors"
                >
                  <div className="font-display tabular-nums text-lg sm:text-xl font-extrabold tracking-tight text-white">
                    {metric.val}
                  </div>
                  <div className="text-xs font-medium text-zinc-300 mt-0.5 leading-snug">
                    {metric.label}
                  </div>
                  <div className="hidden sm:block text-[11px] font-mono text-zinc-500 group-hover:text-zinc-400 mt-1 transition-colors truncate">
                    {metric.sub}
                  </div>
                </div>
              ))}
            </motion.div>
          </div>

          {/* RIGHT COLUMN: Spatial Telemetry Frame + Stealth Wraith */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <div
              title={
                isUa
                  ? 'Клікніть по призраку для перемикання аури стелсу'
                  : 'Click the ghost for stealth pulse'
              }
              className="relative w-full max-w-[480px] h-[380px] sm:h-[450px] lg:h-[510px] flex items-center justify-center"
            >
              {/* Delicate Orbital Hairline Frame */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-6 sm:inset-8 rounded-full border border-white/[0.08]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-12 sm:inset-16 rounded-full border border-dashed border-emerald-400/15"
              />

              <GhostDetective3D className="relative w-full h-full flex items-center justify-center cursor-pointer select-none pointer-events-auto" />

              {/* Restrained Floating Glass Telemetry Chips */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING_SNAPPY, delay: 0.25 }}
                className="pointer-events-none hidden sm:flex items-center gap-2 absolute top-6 left-2 px-3 py-1.5 rounded-full bg-[#0b0e16]/85 border border-emerald-400/25 backdrop-blur-xl shadow-xl text-[11px] font-mono text-emerald-300"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>WDA_EXCLUDEFROMCAPTURE · ACTIVE</span>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING_SNAPPY, delay: 0.35 }}
                className="pointer-events-none hidden sm:flex items-center gap-2 absolute top-1/2 -translate-y-1/2 right-0 px-3 py-1.5 rounded-full bg-[#0b0e16]/85 border border-white/12 backdrop-blur-xl shadow-xl text-[11px] font-mono text-zinc-200"
              >
                <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>&lt;0.6s TTFT</span>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING_SNAPPY, delay: 0.45 }}
                className="pointer-events-none hidden sm:flex items-center gap-2 absolute bottom-7 left-6 px-3 py-1.5 rounded-full bg-[#0b0e16]/85 border border-sky-400/25 backdrop-blur-xl shadow-xl text-[11px] font-mono text-sky-300"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Desktop + Web Sync</span>
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
