"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Radio, Terminal, Play, ArrowLeft, Settings } from "lucide-react";
import { SubpageStripesContainer } from "@/components/ui/SubpageStripesContainer";
import { SpacetimeRift } from "@/components/singularity/SpacetimeRift";
import { BlackHoleButton } from "@/components/singularity/BlackHoleButton";
import { GhostDetectiveLogo } from "@/components/ui/GhostDetectiveLogo";
import { useLocale } from "@/contexts/LocaleContext";
import type { SystemPagesDictionary } from "@/lib/systemPagesI18n";

const DEFAULT_NOT_FOUND_COPY: SystemPagesDictionary["notFoundPage"] = {
  statusText: "STATUS: SIGNAL_LOST (404)",
  badgeText: "DISCONNECTED_ROUTE_DETECTOR",
  title: "Signal lost: Route does not exist",
  description:
    "This URL has been moved or removed. Your workspace profile, audio settings, and session history remain intact.",
  teleportBtn: "Teleport to teleprompter [Enter]",
  goBack: "Go back",
  platformSettings: "Platform settings",
  guideLink: "Guide",
  pricingLink: "Pricing",
  profileLink: "Profile",
  footer: "© 2026 Ghostboard · Autonomous In-Flight Resilience",
};

export default function NotFound() {
  const router = useRouter();
  const { locale } = useLocale();
  const [copy, setCopy] = useState<SystemPagesDictionary["notFoundPage"]>(DEFAULT_NOT_FOUND_COPY);

  useEffect(() => {
    if (locale === "en") {
      setCopy(DEFAULT_NOT_FOUND_COPY);
      return;
    }
    let cancelled = false;
    void import("@/lib/systemPagesI18n").then((m) => {
      if (!cancelled) setCopy(m.getSystemPagesI18n(locale).notFoundPage);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  // Listen for [Enter] key on bare page to teleport back to /interview
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          target.closest('input, textarea, select, button, a[href], [role="dialog"], [role="combobox"], [role="option"]'))
      ) {
        return;
      }
      router.push("/interview");
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router]);

  return (
    <SubpageStripesContainer pattern="fracture" className="flex flex-col justify-between py-10 sm:py-12 px-4 sm:px-6">
      {/* Top micro-bar */}
      <div className="max-w-4xl mx-auto w-full flex items-center justify-between border-b border-[rgba(176,199,217,0.14)] pb-4">
        <Link href="/" className="inline-flex items-center gap-2.5 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/85">
          <GhostDetectiveLogo size="mini" />
          <span className="font-mono text-xs font-bold tracking-widest text-zinc-200 uppercase">
            GHOSTBOARD
          </span>
        </Link>
        <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400 uppercase">
          <Radio className="w-3 h-3 text-[#38bdf8] animate-pulse motion-reduce:animate-none" aria-hidden="true" />
          <span>{copy.statusText}</span>
        </div>
      </div>

      {/* Main error block */}
      <main className="max-w-xl mx-auto w-full my-auto py-10">
        <div className="gb-iridescent-card gb-iridescent-beam rounded-3xl p-7 sm:p-10 overflow-hidden">
          <SpacetimeRift>
            <div className="text-center space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-[rgba(176,199,217,0.18)] text-xs font-mono text-zinc-300">
                <Terminal className="w-3.5 h-3.5 text-[#38bdf8]" aria-hidden="true" />
                <span>{copy.badgeText}</span>
              </div>

              <h1 className="text-6xl sm:text-8xl font-black font-mono tracking-tighter gb-display-heading">
                404
              </h1>

              <div className="space-y-2">
                <h2 className="text-xl sm:text-2xl font-bold font-sans text-[#FAFAFA]">
                  {copy.title}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-sans max-w-md mx-auto">
                  {copy.description}
                </p>
              </div>

              {/* Primary Rescue Action */}
              <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
                <BlackHoleButton href="/interview" size="lg">
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>{copy.teleportBtn}</span>
                </BlackHoleButton>
                <button
                  type="button"
                  onClick={() => router.back()}
                  className="gb-apple-pill rounded-xl py-2.5 px-5 min-h-[44px] text-xs font-mono w-full sm:w-auto flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  <span>{copy.goBack}</span>
                </button>
                <Link
                  href="/settings"
                  className="gb-apple-pill rounded-xl py-2.5 px-5 min-h-[44px] text-xs font-mono w-full sm:w-auto flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  <span>{copy.platformSettings}</span>
                </Link>
              </div>

              {/* Quick destinations */}
              <div className="pt-6 border-t border-[rgba(176,199,217,0.14)] flex flex-wrap items-center justify-center gap-2.5 text-xs font-mono">
                <Link href="/guide" className="gb-apple-pill rounded-full px-3.5 py-2 min-h-[36px] text-zinc-300 hover:text-white cursor-pointer">
                  {copy.guideLink}
                </Link>
                <Link href="/pricing" className="gb-apple-pill rounded-full px-3.5 py-2 min-h-[36px] text-zinc-300 hover:text-white cursor-pointer">
                  {copy.pricingLink}
                </Link>
                <Link href="/profile" className="gb-apple-pill rounded-full px-3.5 py-2 min-h-[36px] text-zinc-300 hover:text-white cursor-pointer">
                  {copy.profileLink}
                </Link>
              </div>
            </div>
          </SpacetimeRift>
        </div>
      </main>

      {/* Bottom status */}
      <footer className="max-w-4xl mx-auto w-full text-center text-[11px] font-mono text-zinc-500 border-t border-[rgba(176,199,217,0.14)] pt-4">
        {copy.footer}
      </footer>
    </SubpageStripesContainer>
  );
}
