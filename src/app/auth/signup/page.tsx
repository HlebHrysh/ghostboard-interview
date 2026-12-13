'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  AlertCircle,
  Laptop,
  SlidersHorizontal,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROLE_PRESETS } from '@/lib/candidateProfile';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { LangDropdown } from '@/components/ui/LangDropdown';
import { MonochromeStripesCanvas } from '@/components/ui/MonochromeStripesCanvas';
import { useLocale } from '@/contexts/LocaleContext';
import { AUTH_EN_TRANSLATIONS, type AuthSignupTranslations } from '@/lib/authEn';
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

export default function SignupPage() {
  const router = useRouter();
  const { locale } = useLocale();
  const [t, setT] = useState<AuthSignupTranslations>(AUTH_EN_TRANSLATIONS.signup);

  useEffect(() => {
    if (locale === 'en') {
      setT(AUTH_EN_TRANSLATIONS.signup);
      return;
    }
    let cancelled = false;
    void import('@/lib/authI18n').then((m) => {
      if (!cancelled) setT(m.getAuthTranslations(locale).signup);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';

  const [selectedRole, setSelectedRole] = useState('python_backend');
  const [isCustomRole, setIsCustomRole] = useState(false);
  const [customRoleText, setCustomRoleText] = useState('');
  const [selectedLevel, setSelectedLevel] = useState('middle');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailTakenError, setEmailTakenError] = useState(false);
  const [isDesktopClient, setIsDesktopClient] = useState(false);
  const [preservedQuerySuffix, setPreservedQuerySuffix] = useState('');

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

      if (search.get('client') === 'desktop') {
        setIsDesktopClient(true);
      }
      const emailParam = search.get('email');
      if (emailParam) {
        setEmail(emailParam);
      }
      const error = search.get('error');
      const provider = search.get('provider') || 'OAuth';
      if (error === 'missing_credentials') {
        toast.error(t.missingCredentials(provider), { duration: 6000 });
      } else if (error === 'access_denied') {
        toast.info(t.regCancelled);
      }
      const handshake = search.get('handshake');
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
    }
  }, [locale, t]);

  const handleFinish = async (provider = 'Email') => {
    const getDestination = () => {
      if (typeof window !== 'undefined') {
        return sanitizeRelativePath(new URLSearchParams(window.location.search).get('from'));
      }
      return '/profile';
    };

    const effectiveRoleName =
      isCustomRole && customRoleText.trim()
        ? customRoleText.trim()
        : ROLE_PRESETS[selectedRole]?.role || 'Software Engineer';

    const effectiveTechStack = isCustomRole
      ? customRoleText.toLowerCase().includes('python')
        ? ROLE_PRESETS.python_backend?.techStack || []
        : customRoleText.toLowerCase().includes('react') ||
            customRoleText.toLowerCase().includes('front')
          ? ROLE_PRESETS.frontend?.techStack || []
          : customRoleText.toLowerCase().includes('go')
            ? ROLE_PRESETS.golang_backend?.techStack || []
            : customRoleText.toLowerCase().includes('node')
              ? ROLE_PRESETS.nodejs_backend?.techStack || []
              : ROLE_PRESETS.fullstack?.techStack || []
      : ROLE_PRESETS[selectedRole]?.techStack || [];

    const customContext = `Candidate Level: ${selectedLevel}. Target Interview Vacancy: ${effectiveRoleName}`;
    const profile = {
      age:
        selectedLevel === 'junior'
          ? 21
          : selectedLevel === 'middle'
            ? 24
            : selectedLevel === 'senior'
              ? 28
              : 33,
      level: selectedLevel,
      role: effectiveRoleName,
      techStack: effectiveTechStack,
      petProjects: [],
      customContext,
    };
    try {
      localStorage.setItem('ghostboard_candidate_profile', JSON.stringify(profile));
    } catch {}

    if (provider === 'Google' || provider === 'GitHub') {
      const provLower = provider.toLowerCase();
      const search = new URLSearchParams(window.location.search);
      const client = search.get('client');
      const redirectUri = sanitizeDesktopRedirectUri(search.get('redirect_uri'));
      const stateParam = search.get('state');
      const handshake = search.get('handshake');

      const oauthUrl = new URL(`/api/auth/oauth/${provLower}`, window.location.origin);
      oauthUrl.searchParams.set('from', getDestination());
      oauthUrl.searchParams.set('role', selectedRole);
      oauthUrl.searchParams.set('level', selectedLevel);
      if (isCustomRole && customRoleText.trim()) {
        oauthUrl.searchParams.set('customRole', customRoleText.trim());
      }
      if (client === 'desktop' || handshake) {
        oauthUrl.searchParams.set('client', 'desktop');
        if (redirectUri) oauthUrl.searchParams.set('redirect_uri', redirectUri);
        if (stateParam) oauthUrl.searchParams.set('state', stateParam);
        if (handshake) oauthUrl.searchParams.set('handshake', handshake);
      }
      window.location.href = oauthUrl.toString();
      return;
    }

    const userEmail = email.trim().toLowerCase();
    if (!userEmail || !userEmail.includes('@')) {
      toast.error(t.emailPlaceholder);
      return;
    }

    if (password.length < 8) {
      toast.error(t.passwordMinLength);
      return;
    }

    setLoading(true);
    setEmailTakenError(false);

    try {
      const search = new URLSearchParams(window.location.search);
      const client = search.get('client') === 'desktop' ? 'desktop' : 'web';

      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: userEmail,
          password,
          role: isCustomRole && customRoleText.trim() ? customRoleText.trim() : selectedRole,
          level: selectedLevel,
          client,
        }),
      });
      const data = await res.json();

      if (res.status === 409 || data?.code === 'EMAIL_TAKEN') {
        setEmailTakenError(true);
        toast.error(t.emailTaken);
        return;
      }

      if (!res.ok || !data?.success) {
        toast.error(data?.error || 'Registration failed');
        return;
      }

      if (data?.user) {
        localStorage.setItem('ghostboard_auth_user', JSON.stringify(data.user));
      }
      toast.success(t.toastSuccess(effectiveRoleName));

      const handshake = search.get('handshake');
      if (handshake) {
        await fetch('/api/auth/desktop-bind', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ handshakeId: handshake, token: data.token }),
        }).catch(() => {});
        toast.success(
          isUa
            ? 'Десктоп успішно авторизовано! Можете повернутися до застосунку.'
            : isPl
              ? 'Aplikacja desktopowa autoryzowana! Możesz wrócić do programu.'
              : 'Desktop authorized! You can return to the app.'
        );
        setTimeout(() => {
          window.location.href = `ghostboard://auth?handshake=${encodeURIComponent(handshake)}`;
        }, 500);
      }

      if (client === 'desktop' && data?.token) {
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
      toast.error('Registration error, please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-[#FAFAFA] flex flex-col md:flex-row selection:bg-sky-500/25 selection:text-white">
      {/* ── Left Editorial Panel (Obsidian + Iridescent Prism) ── */}
      <div className="md:w-5/12 bg-gradient-to-b from-[#0A0C10] via-[#050507] to-[#050507] p-8 md:p-12 flex flex-col justify-between relative overflow-hidden border-b md:border-b-0 md:border-r border-white/[0.08]">
        <div
          className="absolute -top-28 -right-28 w-[540px] h-[540px] rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(56, 189, 248, 0.12) 0%, rgba(141, 84, 255, 0.06) 40%, transparent 72%)',
          }}
        />
        <div
          className="absolute -bottom-16 -left-16 w-[440px] h-[440px] rounded-full pointer-events-none"
          style={{
            background: 'radial-gradient(circle, rgba(0, 210, 148, 0.05) 0%, transparent 70%)',
          }}
        />

        <div className="relative z-10">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="inline-flex items-center gap-3 group">
              <GhostDetectiveLogo size="md" className="group-hover:scale-105 transition-transform" />
              <div className="flex flex-col">
                <span className="text-lg font-black font-mono tracking-widest gb-display-heading">
                  GHOSTBOARD
                </span>
                <span className="text-xs font-mono text-zinc-400 tracking-wider">{t.subHeader}</span>
              </div>
            </Link>
            <LangDropdown />
          </div>

          <div className="mt-8">
            <div className="mb-5 inline-flex items-center gap-3 p-2.5 pr-4 rounded-2xl spatial-glass border border-white/[0.12]">
              <GhostDetectiveLogo size="sm" />
              <div>
                <span className="text-xs font-mono tracking-widest uppercase text-sky-200 font-semibold block">
                  {t.badge}
                </span>
                <span className="text-xs text-zinc-400">Stealth & ~300ms–1.2s AI Copilot</span>
              </div>
            </div>
            <h2 className="text-2xl md:text-3xl font-black gb-display-heading font-display">
              {t.title}
            </h2>
            <p className="text-xs md:text-sm text-zinc-400 mt-2 leading-relaxed">{t.desc}</p>
          </div>

          <div className="mt-8 space-y-3.5">
            <div className="flex items-center gap-3 text-xs text-zinc-300 font-mono">
              <div className="w-5 h-5 rounded-full bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
                <Check className="w-3 h-3" />
              </div>
              <span>
                {isUa
                  ? 'Миттєве розпізнавання мови співрозмовника'
                  : isPl
                    ? 'Natychmiastowa transkrypcja mowy rozmówcy'
                    : 'Instant real-time speech-to-text'}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-zinc-300 font-mono">
              <div className="w-5 h-5 rounded-full bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
                <Check className="w-3 h-3" />
              </div>
              <span>
                {isUa
                  ? 'Телесуфлер зі швидкістю першого токена ~300ms–1.2s'
                  : isPl
                    ? 'Sufler Eyeline z czasem reakcji ~300ms–1.2s'
                    : 'Eyeline HUD with ~300ms–1.2s answer latency'}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-zinc-300 font-mono">
              <div className="w-5 h-5 rounded-full bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-300 shrink-0">
                <Check className="w-3 h-3" />
              </div>
              <span>
                {isUa
                  ? 'Жодних власних API-ключів чи налаштувань'
                  : isPl
                    ? 'Zero własnych kluczy API, działa od razu'
                    : 'Zero API keys required, works out of the box'}
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-8 text-[11px] text-zinc-500 font-mono border-t border-white/[0.06] pt-4">
          {t.includedNotice}
        </div>
      </div>

      {/* ── Right Registration Form ── */}
      <MonochromeStripesCanvas
        direction="horizontal"
        density="tight"
        glowIntensity={0.07}
        className="md:w-7/12 p-6 md:p-12 flex flex-col justify-center"
      >
        <div className="max-w-xl w-full mx-auto surface-specular spatial-glass-window p-6 sm:p-8 bg-[#0A0A0D]/92 backdrop-blur-md rounded-3xl shadow-[0_24px_60px_rgba(0,0,0,0.88)]">
          {isDesktopClient && (
            <div className="mb-5 p-3.5 rounded-2xl bg-sky-500/10 border border-sky-400/25 text-xs font-mono space-y-1 text-sky-200">
              <div className="flex items-center gap-2 font-bold text-white">
                <Laptop className="w-4 h-4 text-sky-400" />
                <span>
                  {isUa
                    ? 'Реєстрація для Ghostboard Desktop'
                    : isPl
                      ? 'Rejestracja do Ghostboard Desktop'
                      : 'Sign Up for Ghostboard Desktop'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-300 font-sans leading-relaxed">
                {isUa
                  ? 'Після створення акаунта токен автоматично передасться в десктопний додаток.'
                  : isPl
                    ? 'Po utworzeniu konta sesja zostanie bezpiecznie przekazana do aplikacji.'
                    : 'After creating an account, your session token will automatically transfer to the desktop app.'}
              </p>
            </div>
          )}

          <div className="space-y-5 animate-in fade-in duration-300">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white">{t.finalStepTitle}</h1>
              <p className="text-xs text-zinc-400 mt-1">{t.finalStepDesc}</p>
            </div>

            {/* 1-Click OAuth Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleFinish('Google')}
                className="flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:border-white/25 active:scale-[0.98] transition-all cursor-pointer font-medium text-xs md:text-sm text-white"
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
                <span className="truncate">{t.btnGoogle}</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleFinish('GitHub')}
                className="flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:border-white/25 active:scale-[0.98] transition-all cursor-pointer font-medium text-xs md:text-sm text-white"
              >
                <svg className="w-4 h-4 fill-white shrink-0" viewBox="0 0 24 24">
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                  />
                </svg>
                <span className="truncate">{t.btnGithub}</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-[1px] bg-white/[0.08]" />
              <span className="text-xs font-mono text-zinc-400 uppercase tracking-widest">
                {t.orEmail}
              </span>
              <div className="flex-1 h-[1px] bg-white/[0.08]" />
            </div>

            {emailTakenError && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-xs font-mono text-amber-200">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{t.emailTaken}</span>
                </div>
                <Link
                  href={`/auth/login?email=${encodeURIComponent(email)}`}
                  className="text-white underline font-bold hover:text-zinc-300"
                >
                  {t.loginLink}
                </Link>
              </div>
            )}

            {/* Semantic Email + Password Signup Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleFinish('Email');
              }}
              className="space-y-3.5"
            >
              <div>
                <label htmlFor="signup-email" className="block text-[11px] font-mono text-zinc-400 mb-1">
                  Email
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailTakenError) setEmailTakenError(false);
                  }}
                  placeholder={t.emailPlaceholder}
                  className="input-obsidian font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block text-[11px] font-mono text-zinc-400 mb-1"
                >
                  {t.passwordLabel}
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t.passwordPlaceholder}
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

              {/* Optional Role & Seniority Disclosure (keeps primary signup crisp above the fold) */}
              <details className="group/prefs rounded-2xl bg-[#09090b] border border-white/[0.08] p-3.5">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-300 hover:text-white transition-colors">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                    <span>
                      {isUa
                        ? 'Роль та рівень інтервʼю (опційно)'
                        : isPl
                          ? 'Rola i poziom rozmowy (opcjonalnie)'
                          : 'Personalize Role & Level (Optional)'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sky-300">
                    <span>
                      {isCustomRole && customRoleText.trim()
                        ? customRoleText.trim()
                        : `${t.roles.find((r) => r.key === selectedRole)?.label || selectedRole} · ${selectedLevel}`}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 transition-transform group-open/prefs:rotate-180" />
                  </span>
                </summary>

                <div className="mt-3 pt-3 border-t border-white/[0.07] space-y-3">
                  <div>
                    <span className="text-[11px] font-mono text-zinc-300 font-bold uppercase tracking-wider block mb-2">
                      {t.roleStepTitle}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {t.roles.map((r) => (
                        <button
                          key={r.key}
                          type="button"
                          onClick={() => {
                            setIsCustomRole(false);
                            setSelectedRole(r.key);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono flex items-center gap-1.5 ${
                            !isCustomRole && selectedRole === r.key
                              ? 'gb-apple-primary'
                              : 'gb-apple-pill text-zinc-300'
                          }`}
                        >
                          <span>{r.icon}</span>
                          <span>{r.label}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setIsCustomRole(true)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono flex items-center gap-1 ${
                          isCustomRole ? 'gb-apple-primary' : 'gb-apple-pill text-zinc-300'
                        }`}
                      >
                        <span>🎯</span>
                        <span>{isUa ? 'Власна роль' : isPl ? 'Własna rola' : 'Custom'}</span>
                      </button>
                    </div>
                    {isCustomRole && (
                      <input
                        type="text"
                        value={customRoleText}
                        onChange={(e) => setCustomRoleText(e.target.value)}
                        placeholder={t.customRolePlaceholder}
                        className="mt-2 w-full bg-[#050507] border border-white/15 focus:border-sky-400/50 focus:ring-1 focus:ring-sky-400/25 rounded-xl px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none font-mono"
                      />
                    )}
                  </div>

                  <div>
                    <span className="block text-[11px] font-mono text-zinc-300 font-bold uppercase tracking-wider mb-2">
                      {t.levelStepTitle}
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {t.levels.map((l) => (
                        <button
                          key={l.key}
                          type="button"
                          onClick={() => setSelectedLevel(l.key)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-mono text-center ${
                            selectedLevel === l.key
                              ? 'gb-apple-primary'
                              : 'gb-apple-pill text-zinc-300'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </details>

              <button
                type="submit"
                disabled={loading}
                className="w-full btn-resend-primary font-mono text-xs md:text-sm py-3 flex items-center justify-center gap-2 mt-2 cursor-pointer"
              >
                <span>{t.btnStartTrial}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="flex justify-center pt-2">
              <Link
                href={`/auth/login${preservedQuerySuffix}`}
                className="text-xs text-zinc-400 hover:text-white font-mono py-1"
              >
                {t.haveAccount}{' '}
                <span className="text-sky-300 underline hover:text-white transition-colors">
                  {t.loginLink}
                </span>
              </Link>
            </div>
          </div>
        </div>
      </MonochromeStripesCanvas>
    </div>
  );
}
