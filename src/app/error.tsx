"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, RotateCcw, Home, ArrowLeft, Copy, Check } from "lucide-react";
import { SubpageStripesContainer } from "@/components/ui/SubpageStripesContainer";
import { GhostDetectiveLogo } from "@/components/ui/GhostDetectiveLogo";
import { useLocale } from "@/contexts/LocaleContext";
import type { SystemPagesDictionary } from "@/lib/systemPagesI18n";

const DEFAULT_ERROR_COPY: SystemPagesDictionary["errorPage"] = {
  statusText: "STATUS: FAILSAFE_QUARANTINE (500)",
  badgeText: "ENGINE_FAILSAFE_TRIGGERED",
  title: "Internal failure isolated",
  description:
    "An unexpected error occurred in the interface. Your local settings are preserved. Try restarting the process.",
  tryAgain: "Try again",
  goBack: "Go back",
  goHome: "Home",
  copyError: "Copy error",
  copied: "Copied",
  copiedToast: "Error details copied to clipboard",
  footer: "© 2026 Ghostboard · Autonomous In-Flight Resilience",
};

export default function ErrorPage({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  const router = useRouter();
  const { locale } = useLocale();
  const [copy, setCopy] = useState<SystemPagesDictionary["errorPage"]>(DEFAULT_ERROR_COPY);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (locale === "en") {
      setCopy(DEFAULT_ERROR_COPY);
      return;
    }
    let cancelled = false;
    void import("@/lib/systemPagesI18n").then((m) => {
      if (!cancelled) setCopy(m.getSystemPagesI18n(locale).errorPage);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  useEffect(() => {
    console.error("Ghostboard Application Error:", error);
  }, [error]);

  const handleRetry = () => {
    if (typeof retry === "function") {
      retry();
    } else {
      reset();
    }
  };

  const copyErrorDetails = async () => {
    const details = `Ghostboard Error: ${error.message}\nDigest: ${error.digest || "N/A"}\nTime: ${new Date().toISOString()}`;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(details);
        setCopied(true);
        const { toast } = await import("sonner");
        toast.success(copy.copiedToast);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Fallback safely when clipboard permissions are unavailable
    }
  };

  return (
    <SubpageStripesContainer pattern="fracture" className="flex flex-col justify-between py-10 sm:py-12 px-4 sm:px-6">
      {/* Top bar */}
      <div className="max-w-4xl mx-auto w-full flex items-center justify-between border-b border-[rgba(176,199,217,0.14)] pb-4">
        <Link href="/" className="inline-flex items-center gap-2.5 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/85">
          <GhostDetectiveLogo size="mini" />
          <span className="font-mono text-xs font-bold tracking-widest text-zinc-200 uppercase">
            GHOSTBOARD
          </span>
        </Link>
        <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400 uppercase">
          <span className="w-1.5 h-1.5 rounded-full bg-[#f99c00] shadow-[0_0_8px_rgba(249,156,0,0.65)]" aria-hidden="true" />
          <span>{copy.statusText}</span>
        </div>
      </div>

      {/* Main error block */}
      <main className="max-w-xl mx-auto w-full my-auto py-10">
        <div className="gb-iridescent-card gb-iridescent-beam rounded-3xl p-7 sm:p-10 text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-[rgba(176,199,217,0.18)] text-xs font-mono text-zinc-300">
            <AlertTriangle className="w-3.5 h-3.5 text-[#f99c00]" aria-hidden="true" />
            <span>{copy.badgeText}</span>
          </div>

          <h1 className="text-5xl sm:text-7xl font-black font-mono tracking-tighter gb-display-heading">
            500
          </h1>

          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold font-sans text-[#FAFAFA]">
              {copy.title}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-sans max-w-md mx-auto">
              {copy.description}
            </p>
          </div>

          {/* Action buttons */}
          <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleRetry}
              className="gb-apple-primary rounded-xl py-2.5 px-6 min-h-[44px] text-xs font-mono w-full sm:w-auto flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copy.tryAgain}</span>
            </button>
            <button
              type="button"
              onClick={() => router.back()}
              className="gb-apple-pill rounded-xl py-2.5 px-5 min-h-[44px] text-xs font-mono w-full sm:w-auto flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>{copy.goBack}</span>
            </button>
            <Link
              href="/"
              className="gb-apple-pill rounded-xl py-2.5 px-5 min-h-[44px] text-xs font-mono w-full sm:w-auto flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>{copy.goHome}</span>
            </Link>
            <button
              type="button"
              onClick={copyErrorDetails}
              className="gb-apple-pill rounded-xl py-2.5 px-5 min-h-[44px] text-xs font-mono w-full sm:w-auto flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#00d294]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              )}
              <span>{copied ? copy.copied : copy.copyError}</span>
            </button>
          </div>
        </div>
      </main>

      {/* Bottom footer */}
      <footer className="max-w-4xl mx-auto w-full text-center text-[11px] font-mono text-zinc-500 border-t border-[rgba(176,199,217,0.14)] pt-4">
        {copy.footer}
      </footer>
    </SubpageStripesContainer>
  );
}
