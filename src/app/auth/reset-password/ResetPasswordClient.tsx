'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { LangDropdown } from '@/components/ui/LangDropdown';
import { MonochromeStripesCanvas } from '@/components/ui/MonochromeStripesCanvas';
import { useLocale } from '@/contexts/LocaleContext';
import type { SupportedLocale } from '@/lib/i18n';
import type { AuthResetPasswordTranslations } from '@/lib/authEn';
import { hydrateI18n, type SerializedI18n } from '@/lib/hydrateI18n';

interface ResetPasswordClientProps {
  initialLocale: SupportedLocale;
  initialCopy: SerializedI18n<AuthResetPasswordTranslations>;
}

function ResetPasswordForm({ initialLocale, initialCopy }: ResetPasswordClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';

  const { locale } = useLocale();
  const hydratedInitial = useMemo(() => hydrateI18n(initialCopy), [initialCopy]);
  const [rp, setRp] = useState<AuthResetPasswordTranslations>(hydratedInitial);

  useEffect(() => {
    if (locale === initialLocale) {
      setRp(hydratedInitial);
      return;
    }
    let cancelled = false;
    void import('@/lib/authI18n').then((m) => {
      if (!cancelled) setRp(m.getAuthTranslations(locale).resetPassword);
    });
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, hydratedInitial]);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast.error(rp.passwordMinLength);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || rp.errorFallback);
        return;
      }

      setCompleted(true);
      toast.success(rp.successTitle);
      setTimeout(() => {
        router.push('/auth/login');
      }, 1800);
    } catch {
      toast.error(rp.errorFallback);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-[#FAFAFA] selection:bg-sky-500/25 selection:text-white flex flex-col">
      <MonochromeStripesCanvas
        direction="diagonal"
        density="tight"
        glowIntensity={0.07}
        className="flex-1 flex flex-col justify-between p-6 sm:p-10"
      >
        <div className="max-w-md w-full mx-auto flex items-center justify-between pt-2">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <GhostDetectiveLogo size="sm" />
            <span className="font-mono font-bold tracking-widest text-sm gb-display-heading">
              GHOSTBOARD
            </span>
          </Link>
          <LangDropdown />
        </div>

        <div className="max-w-md w-full mx-auto my-10 surface-specular rounded-3xl p-6 sm:p-8 shadow-[0_24px_60px_rgba(0,0,0,0.88)] space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-sky-300">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
              <span>{rp.badge}</span>
            </div>
            <h1 className="text-2xl font-bold gb-display-heading">{rp.title}</h1>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{rp.subtitle}</p>
          </div>

          {!token ? (
            <div className="p-5 rounded-2xl bg-amber-500/[0.08] border border-amber-400/30 space-y-3 text-center">
              <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
              <div className="text-sm font-bold text-[#FAFAFA]">{rp.missingTokenTitle}</div>
              <p className="text-xs text-zinc-300 leading-relaxed">{rp.missingTokenDesc}</p>
              <Link
                href="/auth/forgot-password"
                className="inline-flex items-center gap-2 btn-resend-primary !py-2 !px-4 text-xs font-mono mt-1"
              >
                <span>{rp.requestNewLinkBtn}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : completed ? (
            <div className="p-5 rounded-2xl bg-emerald-500/[0.07] border border-emerald-400/30 space-y-3 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
              <div className="text-sm font-bold text-[#FAFAFA]">{rp.successTitle}</div>
              <p className="text-xs text-zinc-300 leading-relaxed">{rp.successDesc}</p>
              <Link
                href="/auth/login"
                className="inline-flex items-center gap-2 btn-resend-primary !py-2 !px-4 text-xs font-mono mt-1"
              >
                <span>{rp.backToLogin}</span>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="reset-password"
                  className="block text-xs font-mono text-zinc-400 mb-2"
                >
                  {rp.passwordLabel}
                </label>
                <div className="relative">
                  <input
                    id="reset-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={rp.passwordPlaceholder}
                    className="input-obsidian font-mono pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full btn-resend-primary !py-2.5 !rounded-xl font-mono text-xs md:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{loading ? rp.savingBtn : rp.submitBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-white/[0.08] text-center">
            <Link
              href="/auth/login"
              className="text-xs font-mono text-zinc-400 hover:text-white transition-colors"
            >
              {rp.backToLogin}
            </Link>
          </div>
        </div>

        <div className="text-center text-xs font-mono text-zinc-600 pb-2">
          © 2026 Ghostboard Studio
        </div>
      </MonochromeStripesCanvas>
    </div>
  );
}

export default function ResetPasswordClient(props: ResetPasswordClientProps) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <ResetPasswordForm {...props} />
    </Suspense>
  );
}
