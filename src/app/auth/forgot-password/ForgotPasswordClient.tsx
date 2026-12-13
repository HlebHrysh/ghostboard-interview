'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { LangDropdown } from '@/components/ui/LangDropdown';
import { MonochromeStripesCanvas } from '@/components/ui/MonochromeStripesCanvas';
import { useLocale } from '@/contexts/LocaleContext';
import type { SupportedLocale } from '@/lib/i18n';
import type { AuthForgotPasswordTranslations } from '@/lib/authEn';
import { hydrateI18n, type SerializedI18n } from '@/lib/hydrateI18n';

interface ForgotPasswordClientProps {
  initialLocale: SupportedLocale;
  initialCopy: SerializedI18n<AuthForgotPasswordTranslations>;
}

function ForgotPasswordForm({ initialLocale, initialCopy }: ForgotPasswordClientProps) {
  const searchParams = useSearchParams();
  const { locale } = useLocale();
  const hydratedInitial = useMemo(() => hydrateI18n(initialCopy), [initialCopy]);
  const [fp, setFp] = useState<AuthForgotPasswordTranslations>(hydratedInitial);

  useEffect(() => {
    if (locale === initialLocale) {
      setFp(hydratedInitial);
      return;
    }
    let cancelled = false;
    void import('@/lib/authI18n').then((m) => {
      if (!cancelled) setFp(m.getAuthTranslations(locale).forgotPassword);
    });
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, hydratedInitial]);

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    const initialEmail = searchParams.get('email');
    if (initialEmail) setEmail(initialEmail);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      toast.error(fp.invalidEmail);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleaned }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error || fp.errorFallback);
        return;
      }

      setSentTo(cleaned);
    } catch {
      toast.error(fp.errorFallback);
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
              <span>{fp.badge}</span>
            </div>
            <h1 className="text-2xl font-bold gb-display-heading">{fp.title}</h1>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{fp.subtitle}</p>
          </div>

          {sentTo ? (
            <div className="p-5 rounded-2xl bg-emerald-500/[0.07] border border-emerald-400/30 space-y-3 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
              <div className="text-sm font-bold text-[#FAFAFA]">{fp.successTitle}</div>
              <p className="text-xs text-zinc-300 leading-relaxed">{fp.successDesc(sentTo)}</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-mono text-zinc-400 mb-2">
                  {fp.emailLabel}
                </label>
                <div className="relative">
                  <input
                    id="forgot-email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={fp.emailPlaceholder}
                    className="input-obsidian font-mono pr-10"
                  />
                  <Mail className="w-4 h-4 text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full btn-resend-primary !py-2.5 !rounded-xl font-mono text-xs md:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{loading ? fp.sendingBtn : fp.submitBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-white/[0.08] text-center">
            <Link
              href="/auth/login"
              className="text-xs font-mono text-zinc-400 hover:text-white transition-colors"
            >
              {fp.backToLogin}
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

export default function ForgotPasswordClient(props: ForgotPasswordClientProps) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <ForgotPasswordForm {...props} />
    </Suspense>
  );
}
