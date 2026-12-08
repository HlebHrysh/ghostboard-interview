"use client";

import React, { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Clock, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/contexts/LocaleContext";
import { getModalsTranslations } from "@/lib/modalsI18n";
import { BILLING_PLANS, FREE_TIER_QUOTAS, formatMoney } from "@/lib/billing/plans";

export type TrialLimitReason = "questions" | "time";

interface TrialLimitModalProps {
  isOpen: boolean;
  reason?: TrialLimitReason;
  onClose: () => void;
  onUpgradeToPro: () => void;
  onActivateDemoPro: () => void;
  onPlanUpgraded?: (plan: "pro" | "lifetime") => void;
}

/**
 * Trial-limit notice. Intentionally NON-BLOCKING: a compact banner pinned above the cards,
 * so the candidate can finish reading the current answer even when the limit is reached.
 * (Export name kept for API compatibility; `TrialLimitBanner` is the preferred alias.)
 */
export const TrialLimitModal: React.FC<TrialLimitModalProps> = ({
  isOpen,
  reason = "questions",
  onClose,
  onUpgradeToPro,
  onActivateDemoPro,
  onPlanUpgraded,
}) => {
  const { locale } = useLocale();
  const isUa = locale === "ua";
  const tr = getModalsTranslations(locale).trial;
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState(false);

  const currency = isUa ? "UAH" : "USD";
  const proPrice = formatMoney(BILLING_PLANS.pro_monthly.amountsMinor[currency], currency);
  const lifetimePrice = formatMoney(BILLING_PLANS.lifetime.amountsMinor[currency], currency);

  const refreshBillingStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/billing/status", { cache: "no-store" });
      if (!res.ok) return false;
      const data = (await res.json().catch(() => null)) as {
        authenticated?: boolean;
        plan?: string;
      } | null;
      const nextPlan = data?.plan?.toLowerCase();
      if (data?.authenticated && (nextPlan === "pro" || nextPlan === "lifetime")) {
        setCheckoutPending(false);
        try {
          localStorage.setItem("ghostboard_plan", nextPlan);
        } catch {}
        onPlanUpgraded?.(nextPlan);
        toast.success(
          isUa
            ? `Підписку ${nextPlan.toUpperCase()} активовано! Продовжуйте інтервʼю без обмежень.`
            : `${nextPlan.toUpperCase()} plan active! Continue your interview uninterrupted.`
        );
        onClose();
        return true;
      }
    } catch {
      // Ignore transient polling failure while user is checking out
    }
    return false;
  }, [isUa, onClose, onPlanUpgraded]);

  useEffect(() => {
    if (!isOpen || !checkoutPending) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === "hidden") return;
      void refreshBillingStatus();
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [isOpen, checkoutPending, refreshBillingStatus]);

  useEffect(() => {
    if (!isOpen) setCheckoutPending(false);
  }, [isOpen]);

  const checkout = async (planId: "pro_monthly" | "lifetime") => {
    setIsProcessing(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId,
          billingCycle: planId === "lifetime" ? "one_time" : "monthly",
          currency,
        }),
      });
      if (res.status === 401) {
        toast.info(
          isUa
            ? "Увійдіть в акаунт у новій вкладці, щоб завершити оплату — поточна сесія збережеться."
            : "Sign in in the new tab to complete checkout — your active session stays open."
        );
        window.open("/auth/login?from=/pricing", "_blank", "noopener,noreferrer");
        setCheckoutPending(true);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && data.url) {
        const popup = window.open(data.url, "_blank", "noopener,noreferrer");
        setCheckoutPending(true);
        if (!popup) {
          toast.info(
            isUa
              ? "Дозвольте спливаючі вікна, щоб відкрити оплату в новій вкладці, не перериваючи сесію."
              : "Allow popups to open checkout in a new tab without interrupting your session."
          );
        } else {
          toast.info(
            isUa
              ? "Оплата відкрита в новій вкладці — активний мікрофон і сокет збережено."
              : "Checkout opened in a new tab — your live audio and socket stay active."
          );
        }
      } else {
        toast.error(
          data?.error ||
            (isUa
              ? "Не вдалося відкрити оплату. Оберіть тариф на сторінці Pricing."
              : "Unable to launch checkout. Choose a plan on the Pricing page.")
        );
        onUpgradeToPro();
      }
    } catch {
      toast.error(
        isUa
          ? "Помилка з'єднання з платіжним шлюзом. Відкриваємо сторінку тарифів."
          : "Payment gateway connection error. Opening Pricing."
      );
      window.open("/pricing", "_blank", "noopener,noreferrer");
    } finally {
      setIsProcessing(false);
    }
  };

  const titleText =
    reason === "time"
      ? `${isUa ? "Час демо-сесії вичерпано" : "Trial session time reached"} (${FREE_TIER_QUOTAS.sessionMinutes}/${FREE_TIER_QUOTAS.sessionMinutes} ${isUa ? "хв" : "min"})`
      : `${tr.title} (${FREE_TIER_QUOTAS.aiAnswers}/${FREE_TIER_QUOTAS.aiAnswers})`;

  const descText =
    reason === "time"
      ? isUa
        ? `Безкоштовне вікно ${FREE_TIER_QUOTAS.sessionMinutes} хвилин завершено. Оновіть тариф у новій вкладці, щоб продовжити без лімітів.`
        : `Your ${FREE_TIER_QUOTAS.sessionMinutes}-minute free window ended. Upgrade in a new tab to keep going unlimited.`
      : tr.desc;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="pointer-events-none fixed inset-x-0 top-14 z-[60] flex justify-center px-3 sm:top-16">
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ type: "spring", stiffness: 350, damping: 28, mass: 0.6 }}
            className="pointer-events-auto gb-apple-dock gb-iridescent-beam flex w-full max-w-[760px] flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-3.5 py-2.5"
          >
            <Clock className="h-4 w-4 shrink-0 text-sky-400" aria-hidden />
            <div className="min-w-0 flex-1 basis-[200px]">
              <div className="text-sm font-semibold leading-tight text-white">
                {titleText}
              </div>
              <div className="line-clamp-2 text-xs text-zinc-400 sm:line-clamp-1">{descText}</div>
            </div>

            <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:shrink-0 sm:flex-nowrap">
              <button
                type="button"
                onClick={() => checkout("pro_monthly")}
                disabled={isProcessing}
                className="gb-apple-primary h-9 min-w-0 flex-1 rounded-xl px-3 sm:h-8 sm:flex-none text-xs"
              >
                {isProcessing ? "…" : `Pro · ${proPrice}/${isUa ? "міс" : "mo"}`}
              </button>
              <button
                type="button"
                onClick={() => checkout("lifetime")}
                disabled={isProcessing}
                className="gb-apple-pill h-9 min-w-0 flex-1 truncate rounded-xl px-3 sm:h-8 sm:flex-none text-xs font-semibold"
              >
                Lifetime <span className="hidden min-[420px]:inline">· {lifetimePrice}</span>
              </button>
              {checkoutPending && (
                <button
                  type="button"
                  onClick={() => void refreshBillingStatus()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-2.5 text-xs text-emerald-200 hover:bg-emerald-500/25"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{isUa ? "Перевірити статус" : "Verify"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => window.open("/pricing", "_blank", "noopener,noreferrer")}
                className="hidden h-8 cursor-pointer px-2 text-xs text-zinc-400 underline-offset-2 hover:text-white hover:underline sm:inline-block"
              >
                {isUa ? "Тарифи" : "Plans"}
              </button>
              {process.env.NODE_ENV === "development" && (
                <button
                  type="button"
                  onClick={onActivateDemoPro}
                  title="Visible in local development environment only"
                  className="h-8 cursor-pointer px-2 text-xs text-zinc-500 hover:text-white"
                >
                  [Dev] {tr.demoBtn}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={tr.stayFree}
                title={tr.stayFree}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center sm:h-8 sm:w-8 justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-2 focus-visible:outline-white/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export const TrialLimitBanner = TrialLimitModal;
