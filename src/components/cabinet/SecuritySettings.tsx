"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Eye, EyeOff, Check, ShieldCheck, BellOff, Trash2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

interface SecuritySettingsProps {
  locale: string;
  userEmail?: string;
  onPasswordChange: (currentPassword: string, newPassword: string) => Promise<boolean>;
}

export function SecuritySettings({
  locale,
  userEmail,
  onPasswordChange,
}: SecuritySettingsProps) {
  const isUa = locale === "ua";
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [marketingOptOut, setMarketingOptOut] = useState(false);
  const [savingNotifications, setSavingNotifications] = useState(false);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ghostboard_marketing_opt_out");
      if (saved === "true") setMarketingOptOut(true);
    } catch {}
  }, []);

  const handleToggleMarketingOptOut = async () => {
    const nextValue = !marketingOptOut;
    setMarketingOptOut(nextValue);
    setSavingNotifications(true);
    try {
      const res = await fetch("/api/profile/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketingOptOut: nextValue }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to update notification preferences");
      }
      try {
        localStorage.setItem("ghostboard_marketing_opt_out", String(nextValue));
      } catch {}
      toast.success(
        nextValue
          ? isUa
            ? "Ви відписалися від маркетингових листів"
            : "Unsubscribed from marketing emails"
          : isUa
          ? "Підписку на оновлення продукту відновлено"
          : "Product update emails enabled"
      );
    } catch (err: unknown) {
      setMarketingOptOut(!nextValue);
      toast.error(
        (err as { message?: string })?.message ||
          (isUa ? "Не вдалося оновити налаштування розсилки" : "Failed to update email preferences")
      );
    } finally {
      setSavingNotifications(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") return;
    setDeletingAccount(true);
    try {
      const res = await fetch("/api/auth/account", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to delete account");
      }
      try {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith("ghostboard_")) localStorage.removeItem(k);
        });
      } catch {}
      toast.success(isUa ? "Акаунт видалено назавжди" : "Account permanently deleted");
      window.location.href = "/";
    } catch (err: unknown) {
      toast.error(
        (err as { message?: string })?.message ||
          (isUa ? "Не вдалося видалити акаунт" : "Failed to delete account")
      );
      setDeletingAccount(false);
    }
  };

  // Live Password Strength Checklist
  const hasMinLength = newPassword.length >= 8;
  const hasNumber = /\d/.test(newPassword);
  const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(newPassword);
  const isFormValid = currentPassword.length > 0 && hasMinLength && hasNumber && hasSpecial;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) {
      if (!hasMinLength) {
        toast.error(
          locale === "ua"
            ? "Новий пароль має бути не менше 8 символів"
            : "Password must be at least 8 characters"
        );
      } else if (!hasNumber) {
        toast.error(
          locale === "ua"
            ? "Пароль повинен містити принаймні 1 цифру"
            : "Password must include at least 1 number"
        );
      } else if (!hasSpecial) {
        toast.error(
          locale === "ua"
            ? "Пароль повинен містити принаймні 1 спецсимвол (!@#$%)"
            : "Password must include at least 1 special character"
        );
      }
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onPasswordChange(currentPassword, newPassword);
      if (ok) {
        setCurrentPassword("");
        setNewPassword("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative overflow-hidden rounded-3xl surface-specular bg-[#0A0A0D]/85 p-6 sm:p-8 backdrop-blur-md shadow-[0_24px_48px_-12px_rgba(0,0,0,0.8)] space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold gb-crimson-display tracking-tight">
              {locale === "ua" ? "Безпека та пароль" : "Security & Credentials"}
            </h2>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {locale === "ua"
              ? "Оновлення пароля для доступу до веб-кабінету та десктопного додатку"
              : "Update your password to authorize access to web cabinet and desktop app"}
          </p>
        </div>

        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-300 border border-white/[0.08]">
          <KeyRound className="h-4 w-4 text-zinc-300" />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Current Password Field */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">
              {locale === "ua" ? "Поточний пароль" : "Current Password"}
            </label>
            <div className="relative">
              <input
                type={showCurrent ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-white/10 bg-zinc-900/60 px-4 py-2.5 pr-11 text-sm text-white placeholder-zinc-500 transition-all focus:border-white/30 focus:outline-none focus:ring-0"
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                tabIndex={-1}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
                title={showCurrent ? "Hide password" : "Show password"}
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* New Password Field */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-300">
              {locale === "ua" ? "Новий пароль" : "New Password"}
            </label>
            <div className="relative">
              <input
                type={showNew ? "text" : "password"}
                required
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-white/10 bg-zinc-900/60 px-4 py-2.5 pr-11 text-sm text-white placeholder-zinc-500 transition-all focus:border-white/30 focus:outline-none focus:ring-0"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                tabIndex={-1}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
                title={showNew ? "Hide password" : "Show password"}
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Live Password Checklist Requirements */}
        <div className="rounded-2xl border border-white/[0.06] bg-zinc-900/40 p-4">
          <div className="text-[11px] font-medium text-zinc-400 mb-2">
            {locale === "ua" ? "Вимоги до надійності пароля:" : "Password Strength Requirements:"}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="flex items-center gap-2 text-xs">
              {hasMinLength ? (
                <Check className="h-3.5 w-3.5 text-red-400 shrink-0" />
              ) : (
                <div className="h-1.5 w-1.5 rounded-full bg-zinc-600 shrink-0 mx-1" />
              )}
              <span className={hasMinLength ? "text-zinc-200" : "text-zinc-500"}>
                {locale === "ua" ? "Від 8 символів" : "8+ characters"}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {hasNumber ? (
                <Check className="h-3.5 w-3.5 text-red-400 shrink-0" />
              ) : (
                <div className="h-1.5 w-1.5 rounded-full bg-zinc-600 shrink-0 mx-1" />
              )}
              <span className={hasNumber ? "text-zinc-200" : "text-zinc-500"}>
                {locale === "ua" ? "Принаймні 1 цифра" : "At least 1 number"}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {hasSpecial ? (
                <Check className="h-3.5 w-3.5 text-red-400 shrink-0" />
              ) : (
                <div className="h-1.5 w-1.5 rounded-full bg-zinc-600 shrink-0 mx-1" />
              )}
              <span className={hasSpecial ? "text-zinc-200" : "text-zinc-500"}>
                {locale === "ua" ? "1 спецсимвол (!@#$)" : "1 special character"}
              </span>
            </div>
          </div>
        </div>

        {/* Ergonomic Submit Button */}
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={submitting || !isFormValid}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-zinc-950 transition-all hover:bg-zinc-200 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {submitting
                ? isUa
                  ? "Оновлення..."
                  : "Updating..."
                : isUa
                ? "Оновити пароль"
                : "Update Password"}
            </span>
          </button>
        </div>
      </form>

      {/* Email Notifications Opt-Out Section */}
      <div className="border-t border-white/[0.08] pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-zinc-900/40 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-300">
              <BellOff className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-white">
                {isUa ? "Маркетингові листи та сповіщення" : "Email & Marketing Notifications"}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-400">
                {isUa
                  ? "Відпишіться від продуктових анонсів та листів нагадувань (сервісні чеки та безпека залишаться)."
                  : "Opt out of product updates and marketing emails (transactional security & billing receipts stay active)."}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={marketingOptOut}
            disabled={savingNotifications}
            onClick={() => void handleToggleMarketingOptOut()}
            className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-mono font-medium transition-colors cursor-pointer disabled:opacity-50 ${
              marketingOptOut
                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                : "border-white/15 bg-white/[0.05] text-zinc-200 hover:bg-white/10"
            }`}
          >
            {marketingOptOut
              ? isUa
                ? "Відписано ✓"
                : "Opted Out ✓"
              : isUa
              ? "Відписатися від листів"
              : "Unsubscribe Emails"}
          </button>
        </div>
      </div>

      {/* Danger Zone: Account Deletion */}
      <div className="border-t border-white/[0.08] pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-rose-500/25 bg-rose-950/20 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
              <Trash2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-rose-200">
                {isUa ? "Небезпечна зона · Видалення акаунту" : "Danger Zone · Delete Account"}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-400">
                {isUa
                  ? "Безповоротно видаляє профіль, резюме, історію співбесід і привʼязані пристрої."
                  : "Permanently deletes your profile, resume context, session history, and paired devices."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setDeleteConfirmText("");
              setShowDeleteModal(true);
            }}
            className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-600/20 px-4 py-2 text-xs font-mono font-semibold text-rose-200 hover:bg-rose-600/35 transition-colors cursor-pointer"
          >
            {isUa ? "Видалити акаунт" : "Delete Account"}
          </button>
        </div>
      </div>

      {/* Explicit Confirmation Modal for Account Deletion */}
      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isUa ? "Підтвердження видалення акаунту" : "Confirm Account Deletion"}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-3xl border border-rose-500/35 bg-[#09090d] p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-rose-500/35 bg-rose-500/15 text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">
                  {isUa ? "Видалити акаунт назавжди?" : "Delete your account permanently?"}
                </h4>
                <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                  {isUa
                    ? `Цю дію неможливо скасувати.${userEmail ? ` Акаунт ${userEmail} буде знищено.` : ""} Введіть DELETE для підтвердження.`
                    : `This action cannot be undone.${userEmail ? ` Account ${userEmail} will be permanently erased.` : ""} Type DELETE to confirm.`}
                </p>
              </div>
            </div>

            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              autoFocus
              className="w-full rounded-xl border border-rose-500/30 bg-black px-3.5 py-2.5 text-sm font-mono text-white placeholder-zinc-600 focus:border-rose-400 focus:outline-none"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setShowDeleteModal(false)}
                className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
              >
                {isUa ? "Скасувати" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={deletingAccount || deleteConfirmText.trim().toUpperCase() !== "DELETE"}
                onClick={() => void handleDeleteAccount()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {deletingAccount
                  ? isUa
                    ? "Видалення..."
                    : "Deleting..."
                  : isUa
                  ? "Підтвердити видалення"
                  : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
