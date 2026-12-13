'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  UserPlus,
  AlertTriangle,
  Laptop,
} from 'lucide-react';
import { toast } from 'sonner';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { LangDropdown } from '@/components/ui/LangDropdown';
import { MonochromeStripesCanvas } from '@/components/ui/MonochromeStripesCanvas';
import { useLocale } from '@/contexts/LocaleContext';
import { AUTH_EN_TRANSLATIONS, type AuthLoginTranslations } from '@/lib/authEn';
import {
  sanitizeRelativePath,
  sanitizeDesktopRedirectUri,
  buildDesktopRedirect,
} from '@/lib/redirectSafety';

/**
 * Binds a desktop handshake to the current browser session ONLY after explicit user
 * consent. Auto-binding on page load let an attacker send a victim a link containing the
 * attacker's own handshake ID and harvest the victim's desktop session token.
 */
function promptDesktopHandshakeBind(handshake: string, locale: string) {
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';
  toast(
    isUa
      ? 'Авторизувати десктоп-застосунок Ghostboard?'
      : isPl
        ? 'Autoryzować aplikację desktopową Ghostboard?'
        : 'Authorize the Ghostboard desktop app?',
    {
      description: isUa
        ? 'Підтверджуйте лише якщо ви щойно відкрили вхід із власного десктоп-застосунку.'
        : isPl
          ? 'Potwierdź tylko, jeśli właśnie rozpoczęto logowanie z własnej aplikacji desktopowej.'
          : 'Only confirm if you just started sign-in from your own desktop app.',
      duration: 60000,
      action: {
        label: isUa ? 'Авторизувати' : isPl ? 'Autoryzuj' : 'Authorize',
        onClick: () => {
          fetch('/api/auth/desktop-bind', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ handshakeId: handshake }),
          })
            .then((r) => r.json())
            .then((bindData) => {
              if (bindData?.success && bindData?.token) {
                toast.success(
                  isUa
                    ? 'Десктоп успішно авторизовано! Можете повернутися до застосунку.'
                    : isPl
                      ? 'Aplikacja desktopowa autoryzowana! Możesz wrócić do aplikacji.'
                      : 'Desktop app authorized! You can return to the application.'
                );
                setTimeout(() => {
                  window.location.href = `ghostboard://auth?token=${encodeURIComponent(bindData.token)}&handshake=${encodeURIComponent(handshake)}`;
                }, 500);
              }
            })
            .catch(() => {});
        },
      },
    }
  );
}

/** Requests a single-use exchange code for the desktop app (never put raw tokens in URLs). */
async function fetchDesktopExchangeCode(): Promise<string | null> {
  try {
    const res = await fetch('/api/auth/desktop-token?mode=code', { method: 'POST' });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.code === 'string' ? data.code : null;
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { locale } = useLocale();
  const [t, setT] = useState<AuthLoginTranslations>(AUTH_EN_TRANSLATIONS.login);

  useEffect(() => {
    if (locale === 'en') {
      setT(AUTH_EN_TRANSLATIONS.login);
      return;
    }
    let cancelled = false;
    void import('@/lib/authI18n').then((m) => {
      if (!cancelled) setT(m.getAuthTranslations(locale).login);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [userNotFound, setUserNotFound] = useState(false);
  const [notFoundEmail, setNotFoundEmail] = useState('');
  const [isDesktopClient, setIsDesktopClient] = useState(false);
  const [preservedQuerySuffix, setPreservedQuerySuffix] = useState('');

  const getDestination = () => {
    if (typeof window !== 'undefined') {
      return sanitizeRelativePath(new URLSearchParams(window.location.search).get('from'));
    }
    return '/profile';
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const search = new URLSearchParams(window.location.search);
      const keepKeys = ['from', 'client', 'handshake', 'redirect_uri', 'state'] as const;
      const forward = new URLSearchParams();
      for (const key of keepKeys) {
        const val = search.get(key);
        if (val) forward.set(key, val);
      }
      const qs = forward.toString();
      if (qs) setPreservedQuerySuffix(`?${qs}`);

      const from = search.get('from');
      const error = search.get('error');
      const provider = search.get('provider') || 'OAuth';
      const client = search.get('client');
      const redirectUri = sanitizeDesktopRedirectUri(search.get('redirect_uri'));
      const stateParam = search.get('state');
      const handshake = search.get('handshake');

      if (client === 'desktop' || handshake) {
        setIsDesktopClient(true);
      }

      if (handshake) {
        fetch('/api/auth/me')
          .then((r) => r.json())
          .then((meData) => {
            if (meData?.authenticated && meData.user) {
              promptDesktopHandshakeBind(handshake, locale);
            }
          })
          .catch(() => {});
      }

      if (client === 'desktop' && redirectUri && stateParam) {
        fetchDesktopExchangeCode().then((code) => {
          const target = code
            ? buildDesktopRedirect(redirectUri, { code, state: stateParam })
            : null;
          if (target) window.location.href = target;
        });
      }

      if (error === 'missing_credentials') {
        toast.error(t.oauthConfigError(provider), { duration: 6000 });
      } else if (error === 'access_denied') {
        toast.info(t.authCancelled);
      } else if (error) {
        toast.error(t.authError(provider));
      } else if (from && from.includes('interview')) {
        toast.info(t.copilotSignInPrompt);
      }
    }
  }, [locale, t]);

  const handleOAuthLogin = (provider: 'google' | 'github') => {
    setLoading(true);
    toast.success(provider === 'google' ? t.authorizingGoogle : t.authorizingGithub);
    const destination = getDestination();
    const search = new URLSearchParams(window.location.search);
    const client = search.get('client');
    const redirectUri = sanitizeDesktopRedirectUri(search.get('redirect_uri'));
    const stateParam = search.get('state');
    const handshake = search.get('handshake');

    const oauthUrl = new URL(`/api/auth/oauth/${provider}`, window.location.origin);
    oauthUrl.searchParams.set('from', destination);
    if (client === 'desktop' || handshake) {
      oauthUrl.searchParams.set('client', 'desktop');
      if (redirectUri) oauthUrl.searchParams.set('redirect_uri', redirectUri);
      if (stateParam) oauthUrl.searchParams.set('state', stateParam);
      if (handshake) oauthUrl.searchParams.set('handshake', handshake);
    }
    window.location.href = oauthUrl.toString();
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserNotFound(false);

    if (!email || !email.includes('@')) {
      toast.error(t.invalidEmail);
      return;
    }
    if (!password) {
      toast.error(t.passwordRequired);
      return;
    }

    setLoading(true);
    try {
      const search = new URLSearchParams(window.location.search);
      const client = search.get('client') === 'desktop' ? 'desktop' : 'web';

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password, client }),
      });
      const data = await res.json();

      if (res.status === 404 || data?.code === 'USER_NOT_FOUND') {
        setUserNotFound(true);
        setNotFoundEmail(email.trim().toLowerCase());
        toast.error(t.userNotFoundTitle);
        return;
      }

      if (res.status === 401 || data?.code === 'INVALID_CREDENTIALS') {
        toast.error(
          isUa
            ? 'Невірний email або пароль'
            : isPl
              ? 'Nieprawidłowy e-mail lub hasło'
              : 'Invalid email or password'
        );
        return;
      }

      if (data?.code === 'WRONG_PASSWORD') {
        toast.error(t.wrongPassword);
        return;
      }

      if (data?.code === 'PASSWORD_NOT_SET') {
        toast.error(t.passwordNotSet);
        return;
      }

      if (data?.code === 'RATE_LIMITED') {
        toast.error(t.rateLimited);
        return;
      }

      if (!res.ok || !data?.success) {
        toast.error(data?.error || 'Login failed');
        return;
      }

      if (data?.user) {
        localStorage.setItem('ghostboard_auth_user', JSON.stringify(data.user));
      }
      const handshake = search.get('handshake');
      if (handshake) {
        await fetch('/api/auth/desktop-bind', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ handshakeId: handshake, token: data.token }),
        }).catch(() => {});
        toast.success(
          isUa
            ? 'Десктоп авторизовано! Можете повернутися до програми.'
            : isPl
              ? 'Aplikacja desktopowa autoryzowana! Możesz wrócić do programu.'
              : 'Desktop authorized! You can return to the app.'
        );
        setTimeout(() => {
          window.location.href = `ghostboard://auth?handshake=${encodeURIComponent(handshake)}`;
        }, 500);
      }

      if (search.get('client') === 'desktop' && data?.token) {
        const code = await fetchDesktopExchangeCode();
        const target = code
          ? buildDesktopRedirect(search.get('redirect_uri'), { code, state: search.get('state') })
          : null;
        if (target) {
          window.location.href = target;
          return;
        }
      }

      router.push(getDestination());
    } catch {
      toast.error(t.wrongPassword);
    } finally {
      setLoading(false);
    }
  };

  const forgotPasswordHref = email.trim()
    ? `/auth/forgot-password?email=${encodeURIComponent(email.trim())}`
    : '/auth/forgot-password';

  return (
    <div className="min-h-screen bg-[#050507] text-[#FAFAFA] flex flex-col md:flex-row selection:bg-sky-500/25 selection:text-white">
      {/* ── Left Showcase Panel (Obsidian + Iridescent Prism) ── */}
      <div className="md:w-7/12 bg-gradient-to-b from-[#0A0C10] via-[#050507] to-[#050507] p-8 md:p-14 flex flex-col justify-between relative overflow-hidden border-b md:border-b-0 md:border-r border-white/[0.08]">
        <div
          className="absolute -top-40 -left-40 w-[560px] h-[560px] rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(56, 189, 248, 0.12) 0%, rgba(141, 84, 255, 0.06) 40%, transparent 72%)',
          }}
        />
        <div
          className="absolute bottom-0 right-0 w-[480px] h-[480px] rounded-full pointer-events-none"
          style={{
            background: 'radial-gradient(circle, rgba(0, 210, 148, 0.06) 0%, transparent 70%)',
          }}
        />

        {/* Blueprint background grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-3 group">
            <GhostDetectiveLogo size="md" className="group-hover:scale-105 transition-transform" />
            <div className="flex flex-col">
              <span className="text-lg font-black font-mono tracking-widest gb-display-heading">
                GHOSTBOARD
              </span>
              <span className="text-[11px] font-mono text-zinc-400 tracking-wider">
                STEALTH INTERVIEW TELEPROMPTER
              </span>
            </div>
          </Link>
          <LangDropdown />
        </div>

        {/* Hero Quote */}
        <div className="my-12 md:my-auto max-w-xl relative z-10">
          <div className="mb-6 inline-flex items-center gap-3 p-2.5 pr-4 rounded-2xl spatial-glass border border-white/[0.12]">
            <GhostDetectiveLogo size="sm" />
            <div className="text-left">
              <div className="text-xs font-mono text-white font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(0,210,148,0.85)] animate-pulse" />
                <span>{t.statEngineers}</span>
              </div>
              <div className="text-xs text-zinc-400">Obsidian Eyeline HUD · 16kHz PCM</div>
            </div>
          </div>
          <h2 className="display-xl gb-display-heading mb-6 leading-tight font-display">
            {t.heroQuote} <br />
            <span className="italic text-zinc-300">{t.heroAccent}</span>
          </h2>
          <p className="text-zinc-400 text-sm md:text-base leading-relaxed">{t.heroDesc}</p>

          <div className="grid grid-cols-3 gap-4 mt-8 pt-8 border-t border-white/10">
            <div>
              <div className="text-xl sm:text-2xl font-mono font-black text-sky-200">
                {t.statLatency}
              </div>
              <div className="text-xs text-zinc-500 mt-0.5 font-mono">{t.statLatencyLabel}</div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-mono font-black text-emerald-300">
                {t.statShield}
              </div>
              <div className="text-xs text-zinc-500 mt-0.5 font-mono">{t.statShieldLabel}</div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-mono font-black text-white">
                {t.statKeys}
              </div>
              <div className="text-xs text-zinc-500 mt-0.5 font-mono">{t.statKeysLabel}</div>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="text-xs text-zinc-600 font-mono relative z-10 flex items-center justify-between">
          <span>© 2026 Ghostboard Studio</span>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-zinc-400 transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-zinc-400 transition-colors">
              Terms
            </Link>
          </div>
        </div>
      </div>

      {/* ── Right Auth Form ── */}
      <MonochromeStripesCanvas
        direction="horizontal"
        density="tight"
        glowIntensity={0.06}
        className="md:w-5/12 p-8 md:p-14 flex flex-col justify-center"
      >
        <div className="max-w-md w-full mx-auto space-y-7 surface-specular rounded-3xl p-6 sm:p-8 shadow-[0_24px_60px_rgba(0,0,0,0.88)]">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="status-dot !w-1.5 !h-1.5" />
              <span className="text-xs font-mono tracking-widest text-sky-300 uppercase">
                {t.badge}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight gb-display-heading">
              {t.portalTitle}
            </h1>
            <p className="text-xs md:text-sm text-zinc-400 mt-2">{t.portalDesc}</p>
          </div>

          {isDesktopClient && (
            <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-400/25 text-xs font-mono space-y-1 text-sky-200">
              <div className="flex items-center gap-2 font-bold text-white">
                <Laptop className="w-4 h-4 text-sky-400" />
                <span>
                  {isUa
                    ? 'Вхід для Ghostboard Desktop'
                    : isPl
                      ? 'Logowanie do Ghostboard Desktop'
                      : 'Sign In for Ghostboard Desktop'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-300 font-sans leading-relaxed">
                {isUa
                  ? 'Після авторизації токен автоматично передасться в десктопний додаток.'
                  : isPl
                    ? 'Po zalogowaniu sesja zostanie bezpiecznie przekazana do aplikacji desktopowej.'
                    : 'After signing in, your session token will automatically transfer to the desktop app.'}
              </p>
            </div>
          )}

          {userNotFound && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs font-mono space-y-3 animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="flex items-start gap-2.5 text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <div className="font-bold text-sm text-white">{t.userNotFoundTitle}</div>
                  <p className="text-zinc-300 text-xs mt-1 font-sans">
                    {t.userNotFoundDesc(notFoundEmail)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Link
                  href={`/auth/signup?email=${encodeURIComponent(notFoundEmail)}`}
                  className="flex-1 btn-resend-primary text-center font-mono text-xs py-2 px-3 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{t.registerNowBtn}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setUserNotFound(false)}
                  className="text-xs text-zinc-400 hover:text-white px-3 py-2 rounded-xl bg-white/5 border border-white/10 transition-colors cursor-pointer"
                >
                  {t.tryAgainBtn}
                </button>
              </div>
            </div>
          )}

          {/* 1-Click OAuth Buttons */}
          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleOAuthLogin('google')}
              className="gb-apple-pill w-full py-3 px-4 rounded-xl gap-3 font-medium text-xs md:text-sm text-white"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>{t.googleBtn}</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleOAuthLogin('github')}
              className="gb-apple-pill w-full py-3 px-4 rounded-xl gap-3 font-medium text-xs md:text-sm text-white"
            >
              <svg className="w-4 h-4 shrink-0 fill-white" viewBox="0 0 24 24">
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                />
              </svg>
              <span>{t.githubBtn}</span>
            </button>
          </div>

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-[1px] bg-white/[0.08]" />
            <span className="text-xs font-mono text-zinc-400 uppercase tracking-widest">
              {t.orEmail}
            </span>
            <div className="flex-1 h-[1px] bg-white/[0.08]" />
          </div>

          {/* Email + Password form */}
          <form onSubmit={handleEmailLogin} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-mono text-zinc-400 mb-2">
                {t.emailLabel}
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (userNotFound) setUserNotFound(false);
                }}
                placeholder={t.emailPlaceholder}
                className="input-obsidian font-mono"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label htmlFor="login-password" className="block text-xs font-mono text-zinc-400">
                  {t.passwordLabel}
                </label>
                <Link
                  href={forgotPasswordHref}
                  className="text-xs font-mono text-sky-300 hover:text-white underline underline-offset-4 decoration-sky-400/40 transition-colors"
                >
                  {t.forgotPasswordLink}
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="input-obsidian font-mono pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 transition-colors p-1 cursor-pointer"
                  aria-label="Toggle password visibility"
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
              <span>{t.signInBtn}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="p-4 rounded-2xl bg-emerald-500/[0.04] border border-emerald-400/20 text-xs text-zinc-400 space-y-1 font-mono">
            <div className="flex items-center gap-2 text-white font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>{t.privacyTitle}</span>
            </div>
            <p className="text-[11px] text-zinc-400">{t.privacyDesc}</p>
          </div>

          <p className="text-center text-xs text-zinc-400 font-mono">
            {t.noAccount}{' '}
            <Link
              href={`/auth/signup${preservedQuerySuffix}`}
              className="text-sky-300 hover:text-white underline font-bold transition-colors"
            >
              {t.signUpLink}
            </Link>
          </p>
        </div>
      </MonochromeStripesCanvas>
    </div>
  );
}
