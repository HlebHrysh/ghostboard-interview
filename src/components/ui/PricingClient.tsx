'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  ExternalLink,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { UnifiedNavbar } from '@/components/ui/UnifiedNavbar';
import { UnifiedFooter } from '@/components/ui/UnifiedFooter';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';
import { GravitationalCard } from '@/components/singularity/GravitationalCard';
import { MonochromeStripesCanvas } from '@/components/ui/MonochromeStripesCanvas';
import { LuminousBorderCard } from '@/components/ui/LuminousBorderCard';
import { SpatialSquircleBadge } from '@/components/ui/SpatialSquircleBadge';
import {
  detectInitialLang,
  detectGeoCountryLang,
  type SupportedLocale,
} from '@/lib/geoLang';
import { useLocale } from '@/contexts/LocaleContext';
import type { PricingPageI18n } from '@/lib/pricingI18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';
import {
  formatMoney,
  type BillingPlanDefinition,
  type FreeTierQuotaSpec,
} from '@/lib/billing/plans';

interface PricingClientProps {
  initialPlans: Record<string, BillingPlanDefinition | undefined>;
  initialFreeQuotas: FreeTierQuotaSpec;
  initialLocale?: SupportedLocale;
  initialTranslations?: PricingPageI18n;
}

const PRICING_TOASTS: Record<SupportedLocale, { activated: string; error: string }> = {
  ua: {
    activated: 'Тариф успішно активовано!',
    error: "Помилка зв'язку з сервером оплати",
  },
  en: {
    activated: 'Plan successfully activated!',
    error: 'Payment server connection error',
  },
  pl: {
    activated: 'Plan pomyślnie aktywowany!',
    error: 'Błąd połączenia z serwerem płatności',
  },
  de: {
    activated: 'Tarif erfolgreich aktiviert!',
    error: 'Fehler bei der Verbindung zum Zahlungsserver',
  },
  fr: {
    activated: 'Forfait activé avec succès !',
    error: 'Erreur de connexion au serveur de paiement',
  },
  es: {
    activated: '¡Plan activado con éxito!',
    error: 'Error de conexión con el servidor de pagos',
  },
  pt: {
    activated: 'Plano ativado com sucesso!',
    error: 'Erro de conexão com o servidor de pagamento',
  },
  it: {
    activated: 'Piano attivato con successo!',
    error: 'Errore di connessione al server di pagamento',
  },
  cs: {
    activated: 'Tarif byl úspěšně aktivován!',
    error: 'Chyba připojení k platebnímu serveru',
  },
  nl: {
    activated: 'Abonnement succesvol geactiveerd!',
    error: 'Fout bij verbinding met betalingsserver',
  },
};

const PRICING_ROI: Record<SupportedLocale, string> = {
  ua: '1 успішний оффер окупає інструмент на роки вперед. Прозора оплата, жодних прихованих умов.',
  en: '1 successful offer pays for your prep stack for years ahead. Zero lock-in, cancel anytime.',
  pl: '1 udany offer zwraca koszt narzędzia na lata. Bez zobowiązań, anulujesz w 1 kliknięciu.',
  de: '1 erfolgreiches Angebot amortisiert das Tool für Jahre. Null Risiko, jederzeit kündbar.',
  fr: "1 offre réussie rentabilise l'outil pour des années. Sans engagement.",
  es: '1 oferta exitosa amortiza la herramienta por años. Sin riesgo.',
  pt: '1 oferta bem-sucedida paga esta ferramenta por anos. Sem risco.',
  it: '1 offerta superata ripaga lo strumento per anni. Senza rischi.',
  cs: '1 úspěšná nabídka zaplatí tento nástroj na roky dopředu. Bez rizika.',
  nl: '1 geslaagd aanbod betaalt deze tool voor jaren terug. Zonder risico.',
};

interface SandboxChallengeState {
  invoiceId: string;
  challengeToken: string;
  planName: string;
  amountLabel: string;
  currency: 'UAH' | 'USD';
  redirectUrl: string;
}

interface BillingUserSummary {
  authenticated: boolean;
  plan: string;
  planExpiresAt: string | null;
  provider: string | null;
  billingCycle: string | null;
}

function getProviderLabel(
  provider: string | null,
  currency: 'UAH' | 'USD',
  locale: SupportedLocale
): string {
  if (provider === 'stripe') {
    return 'Encrypted Checkout · Stripe (Apple Pay · Google Pay · Cards)';
  }
  if (provider === 'lemonsqueezy') {
    return 'Encrypted Checkout · Lemon Squeezy Global';
  }
  if (provider === 'monobank' && (currency === 'UAH' || locale === 'ua')) {
    return 'Encrypted Checkout · plata by mono (Apple Pay / Google Pay / UAH)';
  }
  if (provider === 'sandbox' && process.env.NODE_ENV !== 'production') {
    return 'Dev Sandbox 3DS Gateway';
  }
  if (currency === 'UAH' || locale === 'ua') {
    return 'Encrypted Checkout (Stripe · Apple Pay · Google Pay · Monobank)';
  }
  return 'Encrypted Checkout (Stripe · Apple Pay · Google Pay · Visa / Mastercard)';
}

export function PricingClient({
  initialPlans,
  initialFreeQuotas,
  initialLocale = 'en',
  initialTranslations,
}: PricingClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useLocale();
  const [pState, setPState] = useState<PricingPageI18n | null>(initialTranslations ?? null);

  useEffect(() => {
    if (initialTranslations && locale === initialLocale) {
      setPState(initialTranslations);
      return;
    }
    let cancelled = false;
    import('@/lib/pricingI18n')
      .then((mod) => {
        if (!cancelled) {
          setPState(mod.getPricingTranslations(locale));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, initialTranslations]);

  const p: PricingPageI18n = pState ?? {
    plans: {
      free: { badge: 'Starter Coach', name: 'Free Trial', subtitle: 'Starter preview', period: '/ 15 min demo', features: [] },
      sprint: { badge: '7-Day Sprint', name: 'Interview Sprint', subtitle: 'Intensive', period: '/ 7 days', features: [] },
      pro: { badge: 'Unlimited', name: 'Ghostboard Pro', subtitle: 'PRO', period: '/ month', features: [] },
      life: { badge: 'One-Time', name: 'Lifetime Founder', subtitle: 'LIFETIME', popular: 'Founder Pass', features: [] },
    },
    matrix: { title: 'Plan Comparison', headers: { feature: 'Feature', free: 'Free', pro: 'Pro', life: 'Lifetime' }, rows: [] },
    faq: { title: 'FAQ', items: [] },
    guarantee: { badge: '7-Day Guarantee', title: 'Risk-Free Guarantee', subtitle: '', items: [], refundLinkLabel: 'Refund Policy' },
    manage: {
      badge: 'Active Subscription',
      title: 'Manage Subscription',
      currentPlanLabel: 'Current Plan',
      expiresLabel: 'Expires',
      providerLabel: 'Provider',
      openPortalBtn: 'Open Billing Portal',
      cancelBtn: 'Cancel',
      cancelConfirmToast: '',
      settingsLinkLabel: 'Settings',
      supportHint: '',
    },
    ctaBottom: { title: 'Ready to start?', desc: '', btn: 'Start Free' },
  };
  const toasts = PRICING_TOASTS[locale] || PRICING_TOASTS.en;
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';

  const planParam = searchParams.get('plan')?.trim().toLowerCase() || '';
  const intervalParam = searchParams.get('interval')?.trim().toLowerCase() || '';
  const currencyParam = searchParams.get('currency')?.trim().toUpperCase() || '';
  const manageMode = searchParams.get('manage') === 'subscription';

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>(() =>
    intervalParam === 'annual' || planParam === 'pro_annual' ? 'annual' : 'monthly'
  );
  const [currency, setCurrency] = useState<'UAH' | 'USD'>(() =>
    currencyParam === 'UAH' ? 'UAH' : currencyParam === 'USD' ? 'USD' : isUa ? 'UAH' : 'USD'
  );
  const [livePlans, setLivePlans] = useState<Record<string, BillingPlanDefinition | undefined>>(
    initialPlans
  );
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [activeGateway, setActiveGateway] = useState<string | null>(null);
  const [freeQuotas, setFreeQuotas] = useState<FreeTierQuotaSpec>(initialFreeQuotas);
  const [userBilling, setUserBilling] = useState<BillingUserSummary | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);

  const [highlightedTarget, setHighlightedTarget] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const sandboxDialogRef = useRef<HTMLDialogElement | null>(null);
  const [sandboxChallenge, setSandboxChallenge] = useState<SandboxChallengeState | null>(null);
  const [confirming3ds, setConfirming3ds] = useState(false);

  // Sync URL search params (`?plan=`, `?interval=`, `?currency=`)
  useEffect(() => {
    if (intervalParam === 'annual' || planParam === 'pro_annual') {
      setBillingCycle('annual');
    } else if (intervalParam === 'monthly' || planParam === 'pro_monthly') {
      setBillingCycle('monthly');
    }

    if (currencyParam === 'UAH') {
      setCurrency('UAH');
    } else if (currencyParam === 'USD') {
      setCurrency('USD');
    }

    if (planParam) {
      const normalizedCard =
        planParam === 'pro_annual' || planParam === 'pro_monthly' || planParam === 'pro'
          ? 'pro'
          : planParam === 'sprint' || planParam === 'sprint_7d'
            ? 'sprint_7d'
            : planParam === 'lifetime'
              ? 'lifetime'
              : null;

      if (normalizedCard) {
        setHighlightedTarget(normalizedCard);
        const timer = setTimeout(() => {
          cardRefs.current[normalizedCard]?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }, 120);
        return () => clearTimeout(timer);
      }
    }
  }, [planParam, intervalParam, currencyParam]);

  // Geo-currency + dynamic billing status hydration
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    if (currencyParam !== 'UAH' && currencyParam !== 'USD') {
      const initial = detectInitialLang();
      setCurrency(initial === 'ua' ? 'UAH' : 'USD');

      detectGeoCountryLang((lang) => {
        if (active) {
          setCurrency(lang === 'ua' ? 'UAH' : 'USD');
        }
      });
    }

    fetch('/api/billing/status', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.freeQuotas) {
          setFreeQuotas(data.freeQuotas);
        }
        if (data.plans && typeof data.plans === 'object') {
          setLivePlans(data.plans as Record<string, BillingPlanDefinition | undefined>);
        }
        if (data.capabilities?.activeProvider) {
          setActiveGateway(data.capabilities.activeProvider);
        }
        setUserBilling({
          authenticated: Boolean(data.authenticated),
          plan: typeof data.plan === 'string' ? data.plan : 'free',
          planExpiresAt: data.planExpiresAt || null,
          provider: data.provider || null,
          billingCycle: data.billingCycle || null,
        });
      })
      .catch(() => {});

    return () => {
      active = false;
      controller.abort();
    };
  }, [currencyParam]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const dlg = sandboxDialogRef.current;
    if (!dlg) return;
    if (sandboxChallenge && !dlg.open) {
      dlg.showModal();
    } else if (!sandboxChallenge && dlg.open) {
      dlg.close();
    }
  }, [sandboxChallenge]);

  const handleCheckout = async (planId: string) => {
    const cycle =
      planId === 'lifetime' || planId === 'sprint_7d'
        ? 'one_time'
        : billingCycle === 'annual'
          ? 'annual'
          : 'monthly';

    trackFunnelEvent('checkout_started', {
      locale,
      planId,
      billingCycle: cycle,
      currency,
    });

    setLoadingPlan(planId);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId,
          billingCycle: cycle,
          currency,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 || data?.code === 'AUTH_REQUIRED') {
        try {
          sessionStorage.setItem(
            'gb_pending_checkout',
            JSON.stringify({ planId, billingCycle: cycle, currency, ts: Date.now() })
          );
        } catch {}
        trackFunnelEvent('checkout_auth_redirect', {
          locale,
          planId,
          currency,
        });
        const returnTo = `/pricing?plan=${encodeURIComponent(planId)}&interval=${encodeURIComponent(cycle)}&currency=${encodeURIComponent(currency)}`;
        router.push(`/auth/signup?from=${encodeURIComponent(returnTo)}`);
        return;
      }

      if (!res.ok) {
        toast.error(data.error || toasts.error);
        return;
      }

      if (data.mode === 'redirect' && data.url) {
        window.location.href = data.url;
        return;
      }

      if (
        process.env.NODE_ENV !== 'production' &&
        data.mode === 'sandbox' &&
        data.invoiceId &&
        data.challengeToken
      ) {
        const amtLabel = formatMoney(data.amountMinor || 0, data.currency === 'UAH' ? 'UAH' : 'USD');

        setSandboxChallenge({
          invoiceId: data.invoiceId,
          challengeToken: data.challengeToken,
          planName: data.plan?.name || 'Ghostboard Pro',
          amountLabel: amtLabel,
          currency: data.currency || currency,
          redirectUrl: data.redirectUrl || '/interview?upgrade=success',
        });
        return;
      }

      toast.success(toasts.activated);
    } catch {
      toast.error(toasts.error);
    } finally {
      setLoadingPlan(null);
    }
  };

  const handleConfirmSandbox3ds = async () => {
    if (!sandboxChallenge || process.env.NODE_ENV === 'production') return;
    setConfirming3ds(true);
    try {
      const res = await fetch('/api/billing/sandbox/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: sandboxChallenge.invoiceId,
          challengeToken: sandboxChallenge.challengeToken,
          outcome: 'paid',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(data.error || toasts.error);
        return;
      }

      try {
        if (data.plan) {
          localStorage.setItem('ghostboard_plan', data.plan);
        }
      } catch {}

      toast.success(toasts.activated);
      const targetUrl = data.redirectUrl || sandboxChallenge.redirectUrl;
      setSandboxChallenge(null);
      window.location.href = targetUrl;
    } catch {
      toast.error(toasts.error);
    } finally {
      setConfirming3ds(false);
    }
  };

  const handleOpenBillingPortal = async () => {
    setPortalBusy(true);
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (
        res.ok &&
        data?.url &&
        !String(data.url).includes('/pricing?manage=subscription')
      ) {
        window.location.href = data.url;
        return;
      }
      router.push('/settings');
    } catch {
      router.push('/settings');
    } finally {
      setPortalBusy(false);
    }
  };

  const sprintPlan = livePlans.sprint_7d;
  const proMonthlyPlan = livePlans.pro_monthly;
  const proAnnualPlan = livePlans.pro_annual;
  const lifetimePlan = livePlans.lifetime;

  const proDiscount = proAnnualPlan?.discountPercent ?? 43;
  const proPrimaryMinor =
    billingCycle === 'annual'
      ? (proAnnualPlan?.monthlyEquivalentMinor[currency] ?? 0)
      : (proMonthlyPlan?.amountsMinor[currency] ?? 0);
  const proAnnualTotalMinor = proAnnualPlan?.amountsMinor[currency] ?? 0;
  const sprintMinor = sprintPlan?.amountsMinor[currency] ?? 0;
  const lifetimeMinor = lifetimePlan?.amountsMinor[currency] ?? 0;

  const proPrimary = formatMoney(proPrimaryMinor, currency);
  const proAnnualTotal = formatMoney(proAnnualTotalMinor, currency);
  const sprintPrimary = formatMoney(sprintMinor, currency);
  const lifePrimary = formatMoney(lifetimeMinor, currency);

  const proSecondaryNote =
    billingCycle === 'annual'
      ? isUa
        ? `Списання ${proAnnualTotal}/рік · економія ${proDiscount}%`
        : isPl
          ? `Rozliczenie ${proAnnualTotal}/rok · oszczędność ${proDiscount}%`
          : `Billed ${proAnnualTotal}/yr · Save ${proDiscount}%`
      : isUa
        ? `${formatMoney(proAnnualPlan?.monthlyEquivalentMinor[currency] ?? 0, currency)}/міс при річному плані (-${proDiscount}%)`
        : isPl
          ? `${formatMoney(proAnnualPlan?.monthlyEquivalentMinor[currency] ?? 0, currency)}/mies. w planie rocznym (-${proDiscount}%)`
          : `${formatMoney(proAnnualPlan?.monthlyEquivalentMinor[currency] ?? 0, currency)}/mo when billed annually (-${proDiscount}%)`;

  const gatewayDisplay = getProviderLabel(activeGateway, currency, locale);
  const paymentMethodsFooter =
    currency === 'UAH' || isUa
      ? 'Apple Pay · Google Pay · Monobank · Visa / Mastercard'
      : 'Apple Pay · Google Pay · Visa / Mastercard · Stripe';

  const freeTierBanner = (
    <div className="mb-10 gb-iridescent-card rounded-2xl p-5 sm:p-6 border border-white/[0.1]">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.12] text-zinc-200">
              {p.plans.free.badge}
            </span>
            <span className="text-xs font-mono text-sky-300">
              {formatMoney(0, currency)} · {p.plans.free.period}
            </span>
          </div>
          <h3 className="text-lg font-bold text-[#FAFAFA] font-mono">
            {p.plans.free.name} — {freeQuotas.sessionMinutes} {isUa ? 'хв / сесія' : isPl ? 'min / sesja' : 'min / session'} ·{' '}
            {freeQuotas.aiAnswers} {isUa ? 'AI-відповідей' : isPl ? 'odpowiedzi AI' : 'AI answers'} ·{' '}
            {freeQuotas.dailySessionsLimit} {isUa ? 'сесії / день' : isPl ? 'sesje / dzień' : 'sessions / day'}
          </h3>
          <p className="text-xs text-zinc-400">
            {isUa
              ? 'Протестуйте перехоплення аудіо та телесуфлер без прив’язки банківської картки.'
              : isPl
                ? 'Przetestuj przechwytywanie dźwięku oraz sufler AI bez podawania karty płatniczej.'
                : 'Test browser soundcheck, live STT, and HUD teleprompter prompts with zero credit card required.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            href="/guide"
            className="gb-apple-pill px-4 py-2.5 rounded-xl text-xs font-mono"
          >
            <span>{isUa ? '10с тест звуку' : isPl ? 'Test audio 10s' : '10s Audio Check'}</span>
          </Link>
          <Link
            href="/auth/signup"
            className="gb-apple-primary px-5 py-2.5 rounded-xl text-xs font-mono"
          >
            <span>{t.pricing.freeCta}</span>
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="gb-page-canvas min-h-screen bg-[#050507] text-[#FAFAFA] selection:bg-sky-500/25 selection:text-white">
      <UnifiedNavbar />

      <MonochromeStripesCanvas
        direction="diagonal"
        density="tight"
        glowIntensity={0.07}
        className="py-16"
      >
        <main className="max-w-6xl mx-auto px-4 sm:px-6">
          {/* Subscription Management Banner when ?manage=subscription or paid session */}
          {(manageMode || (userBilling?.authenticated && userBilling.plan !== 'free')) && (
            <section className="mb-10 gb-iridescent-card rounded-3xl p-6 sm:p-7 border border-sky-400/30">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-sky-200 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-400/30">
                    <ShieldCheck className="w-3.5 h-3.5 text-sky-300" />
                    <span>{p.manage.badge}</span>
                  </div>
                  <h2 className="text-xl font-bold gb-display-heading">{p.manage.title}</h2>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-zinc-300">
                    <span>
                      {p.manage.currentPlanLabel}:{' '}
                      <strong className="text-emerald-300 uppercase">{userBilling?.plan || 'pro'}</strong>
                    </span>
                    {userBilling?.planExpiresAt && (
                      <span>
                        {p.manage.expiresLabel}:{' '}
                        <strong className="text-white">
                          {new Date(userBilling.planExpiresAt).toLocaleDateString()}
                        </strong>
                      </span>
                    )}
                    {userBilling?.provider && (
                      <span>
                        {p.manage.providerLabel}:{' '}
                        <strong className="text-sky-200">{userBilling.provider}</strong>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">{p.manage.supportHint}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={portalBusy}
                    onClick={handleOpenBillingPortal}
                    className="gb-apple-primary px-4 py-2.5 rounded-xl text-xs font-mono gap-2 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{p.manage.openPortalBtn}</span>
                  </button>
                  <Link
                    href="/settings"
                    className="gb-apple-pill px-4 py-2.5 rounded-xl text-xs font-mono"
                  >
                    <span>{p.manage.settingsLinkLabel}</span>
                  </Link>
                </div>
              </div>
            </section>
          )}

          {/* Title */}
          <div className="text-center max-w-2xl mx-auto mb-12">
            <SpatialSquircleBadge
              src="/videos/money.mp4"
              accent="cyan"
              size="hero"
              centered
              className="mb-6"
            />

            <span className="text-[11px] font-mono text-sky-200 uppercase tracking-widest bg-sky-500/[0.08] px-3.5 py-1 rounded-full border border-sky-400/25 inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {t.pricing.label}
            </span>
            <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-[-0.035em] mt-6 gb-display-heading leading-[1.05]">
              {t.pricing.title}
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 mt-4 leading-relaxed font-normal">
              {t.pricing.subtitle}
            </p>

            {/* ROI Banner */}
            <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-2xl surface-specular border border-sky-400/25 text-xs text-zinc-200">
              <span>{PRICING_ROI[locale] || PRICING_ROI.en}</span>
            </div>

            {/* Switchers Row: Billing Cycle + Currency */}
            <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
              <div
                role="group"
                aria-label={isUa ? 'Цикл оплати' : isPl ? 'Okres rozliczeniowy' : 'Billing cycle'}
                className="relative inline-flex items-center p-1 rounded-full bg-[#0A0A0D] border border-white/[0.11] font-mono text-xs"
              >
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  aria-pressed={billingCycle === 'monthly'}
                  className={`relative z-10 px-5 py-2 rounded-full transition-all cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                    billingCycle === 'monthly'
                      ? 'bg-[#FAFAFA] text-[#050507] font-bold shadow-[0_2px_12px_rgba(255,255,255,0.2)]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {t.pricing.monthly}
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  aria-pressed={billingCycle === 'annual'}
                  className={`relative z-10 px-5 py-2 rounded-full transition-all cursor-pointer font-medium flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                    billingCycle === 'annual'
                      ? 'bg-[#FAFAFA] text-[#050507] font-bold shadow-[0_2px_12px_rgba(255,255,255,0.2)]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <span>{t.pricing.annual}</span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-bold uppercase ${
                      billingCycle === 'annual'
                        ? 'bg-emerald-500/20 text-emerald-700 border border-emerald-500/30'
                        : 'bg-sky-500/15 text-sky-200 border border-sky-400/35'
                    }`}
                  >
                    -{proDiscount}%
                  </span>
                </button>
              </div>

              {/* Currency Switcher */}
              <div
                role="group"
                aria-label={isUa ? 'Валюта оплати' : isPl ? 'Waluta płatności' : 'Checkout currency'}
                className="gb-apple-dock inline-flex items-center gap-1 p-1 rounded-full font-mono text-xs"
              >
                <button
                  type="button"
                  onClick={() => setCurrency('UAH')}
                  aria-pressed={currency === 'UAH'}
                  className={`px-3.5 py-1.5 rounded-full flex items-center gap-1.5 ${
                    currency === 'UAH'
                      ? 'gb-apple-primary'
                      : 'text-zinc-400 hover:text-zinc-200 cursor-pointer'
                  }`}
                >
                  <span>🇺🇦 UAH (₴)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency('USD')}
                  aria-pressed={currency === 'USD'}
                  className={`px-3.5 py-1.5 rounded-full flex items-center gap-1.5 ${
                    currency === 'USD'
                      ? 'gb-apple-primary'
                      : 'text-zinc-400 hover:text-zinc-200 cursor-pointer'
                  }`}
                >
                  <span>🌐 USD ($)</span>
                </button>
              </div>
            </div>

            {/* Active Gateway Security Pill */}
            <div className="mt-4 flex items-center justify-center gap-2 text-xs font-mono text-zinc-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{gatewayDisplay}</span>
            </div>
          </div>

          {/* 3 Paid Focus Cards (7-Day Sprint · Pro Monthly/Annual · Lifetime Founder) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-6 mb-10 items-stretch">
            {/* Card 1: 7-Day Interview Sprint (or Free Trial fallback if backend lacks sprint_7d) */}
            {sprintPlan ? (
              <div
                ref={(el) => {
                  cardRefs.current['sprint_7d'] = el;
                }}
                data-plan-card="sprint_7d"
                className="h-full"
              >
                <GravitationalCard
                  className={`p-6 sm:p-8 h-full ${
                    highlightedTarget === 'sprint_7d'
                      ? 'ring-2 ring-sky-400/70 shadow-[0_0_32px_rgba(56,189,248,0.22)]'
                      : ''
                  }`}
                  contentClassName="flex h-full flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <span className="text-xs font-mono text-sky-300 uppercase tracking-wider font-semibold">
                        {p.plans.sprint.subtitle}
                      </span>
                      <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/30 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{p.plans.sprint.badge}</span>
                      </span>
                    </div>
                    <h3 className="text-2xl font-bold gb-display-heading font-mono mt-1">
                      {p.plans.sprint.name}
                    </h3>
                    <div className="flex items-baseline gap-2 my-5">
                      <span className="text-4xl font-extrabold gb-display-heading font-mono tabular-nums">
                        {sprintPrimary}
                      </span>
                      <span className="text-xs text-zinc-400 font-mono">
                        {p.plans.sprint.period}
                      </span>
                    </div>

                    <ul className="space-y-3 text-xs text-zinc-300 font-sans mb-8">
                      {p.plans.sprint.features.map((feat, i) => (
                        <li key={i} className="flex items-center gap-2.5 text-zinc-200">
                          <span className="chrome-check border-sky-400/30">
                            <Check className="w-3 h-3 text-sky-300" />
                          </span>
                          <span>{feat.replace(/^([✓✕]|\u2713|\u2715)\s*/, '')}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCheckout('sprint_7d')}
                    disabled={loadingPlan === 'sprint_7d'}
                    className="btn-resend-glass text-xs font-mono py-3.5 w-full justify-center border-sky-400/30 hover:border-sky-300/60 hover:bg-sky-500/10 cursor-pointer disabled:opacity-60"
                  >
                    {loadingPlan === 'sprint_7d'
                      ? isUa
                        ? 'Створення рахунку...'
                        : isPl
                          ? 'Tworzenie płatności...'
                          : 'Initializing...'
                      : isUa
                        ? `Активувати на 7 днів (${sprintPrimary})`
                        : isPl
                          ? `Aktywuj 7 dni (${sprintPrimary})`
                          : `Get 7-Day Sprint (${sprintPrimary})`}
                  </button>
                </GravitationalCard>
              </div>
            ) : (
              <GravitationalCard
                className="p-6 sm:p-8"
                contentClassName="flex h-full flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono text-zinc-400 uppercase tracking-wider font-semibold">
                      {p.plans.free.subtitle}
                    </span>
                    <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-white/5 text-zinc-300 border border-white/10">
                      {p.plans.free.badge}
                    </span>
                  </div>
                  <h3 className="text-2xl font-bold gb-display-heading font-mono mt-1">
                    {p.plans.free.name}
                  </h3>
                  <div className="flex items-baseline gap-2 my-5">
                    <span className="text-4xl font-extrabold gb-display-heading font-mono tabular-nums">
                      {formatMoney(0, currency)}
                    </span>
                    <span className="text-xs text-zinc-400 font-mono">{p.plans.free.period}</span>
                  </div>
                </div>
                <Link
                  href="/auth/signup"
                  className="btn-resend-glass text-xs font-mono py-3 w-full justify-center flex items-center gap-1.5"
                >
                  <span>{t.pricing.freeCta}</span>
                </Link>
              </GravitationalCard>
            )}

            {/* Card 2: Pro Pass (Popular / Best Seller) */}
            <div
              ref={(el) => {
                cardRefs.current['pro'] = el;
              }}
              data-plan-card="pro"
              className="h-full"
            >
              <LuminousBorderCard
                animated={true}
                badge={
                  billingCycle === 'annual'
                    ? `${t.pricing.proBadge} · -${proDiscount}%`
                    : t.pricing.proBadge
                }
                className={`h-full ${
                  highlightedTarget === 'pro'
                    ? 'ring-2 ring-sky-400/75 shadow-[0_0_40px_rgba(56,189,248,0.28)]'
                    : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono text-zinc-400 uppercase tracking-wider font-semibold">
                      PRO
                    </span>
                    <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/35">
                      {billingCycle === 'annual'
                        ? isUa
                          ? `Річний (-${proDiscount}%)`
                          : isPl
                            ? `Roczny (-${proDiscount}%)`
                            : `Annual (-${proDiscount}%)`
                        : p.plans.pro.badge}
                    </span>
                  </div>
                  <h3 className="text-2xl font-bold gb-display-heading font-mono mt-1">
                    {p.plans.pro.name}
                  </h3>
                  <div className="my-5 space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-4xl font-extrabold gb-display-heading font-mono tabular-nums">
                        {proPrimary}
                      </span>
                      <span className="text-xs text-zinc-400 font-mono">
                        {t.pricing.perMonth}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-sky-300 flex items-center gap-2">
                      <span>{proSecondaryNote}</span>
                    </div>
                  </div>

                  <ul className="space-y-3 text-xs text-zinc-200 font-sans mb-8">
                    {p.plans.pro.features.map((feat, i) => (
                      <li key={i} className="flex items-center gap-2.5 text-white">
                        <span className="chrome-check border-emerald-400/35">
                          <Check className="w-3 h-3 text-emerald-400" />
                        </span>
                        <span>{feat.replace(/^([✓✕]|\u2713|\u2715)\s*/, '')}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleCheckout(billingCycle === 'annual' ? 'pro_annual' : 'pro_monthly')
                    }
                    disabled={loadingPlan?.startsWith('pro')}
                    className="btn-resend-primary text-xs font-mono py-3.5 w-full justify-center shadow-[0_0_28px_rgba(56,189,248,0.22)] cursor-pointer disabled:opacity-60"
                  >
                    {loadingPlan?.startsWith('pro')
                      ? isUa
                        ? 'Створення рахунку...'
                        : isPl
                          ? 'Tworzenie płatności...'
                          : 'Initializing checkout...'
                      : t.pricing.proCta}
                  </button>
                  <div className="text-center text-xs font-mono text-zinc-400">
                    {paymentMethodsFooter}
                  </div>
                </div>
              </LuminousBorderCard>
            </div>

            {/* Card 3: Lifetime Founder Pass */}
            <div
              ref={(el) => {
                cardRefs.current['lifetime'] = el;
              }}
              data-plan-card="lifetime"
              className="h-full"
            >
              <GravitationalCard
                className={`p-6 sm:p-8 !overflow-visible h-full ${
                  highlightedTarget === 'lifetime'
                    ? 'ring-2 ring-violet-400/75 shadow-[0_0_32px_rgba(141,84,255,0.26)]'
                    : ''
                }`}
                ignited={true}
                contentClassName="flex h-full flex-col justify-between"
              >
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#FAFAFA] text-[#050507] text-xs font-mono font-bold px-3 py-1 rounded-full uppercase tracking-wider shadow-[0_0_20px_rgba(56,189,248,0.28)] border border-sky-400/35">
                  {p.plans.life.popular || 'Founder Pass'}
                </div>
                <div className="pt-2">
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <span className="text-xs font-mono text-zinc-400 uppercase tracking-wider font-semibold">
                      LIFETIME
                    </span>
                    <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-white/10 text-zinc-200 border border-white/20">
                      {p.plans.life.badge}
                    </span>
                  </div>
                  <h3 className="text-2xl font-bold gb-display-heading font-mono mt-1">
                    {p.plans.life.name}
                  </h3>
                  <div className="my-5 space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-4xl font-extrabold gb-display-heading font-mono tabular-nums">
                        {lifePrimary}
                      </span>
                      <span className="text-xs text-zinc-400 font-mono">
                        {t.pricing.oneTime}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-zinc-400">
                      {isUa
                        ? 'без щомісячних списань'
                        : isPl
                          ? 'bez miesięcznych opłat'
                          : 'no recurring fees · permanent access'}
                    </div>
                  </div>
                  <ul className="space-y-3 text-xs text-zinc-300 font-sans mb-8">
                    {p.plans.life.features.map((feat, i) => (
                      <li key={i} className="flex items-center gap-2.5 text-white">
                        <span className="chrome-check">
                          <Check className="w-3 h-3 text-white" />
                        </span>
                        <span>{feat.replace(/^([✓✕]|\u2713|\u2715)\s*/, '')}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleCheckout('lifetime')}
                  disabled={loadingPlan === 'lifetime'}
                  className="btn-resend-glass text-xs font-mono py-3 w-full justify-center border-white/20 hover:border-white/40 hover:bg-white/10 cursor-pointer disabled:opacity-60"
                >
                  {loadingPlan === 'lifetime'
                    ? isUa
                      ? 'Створення рахунку...'
                      : isPl
                        ? 'Tworzenie płatności...'
                        : 'Initializing...'
                    : t.pricing.lifeCta}
                </button>
              </GravitationalCard>
            </div>
          </div>

          {/* Free Tier Starter Strip */}
          {sprintPlan && freeTierBanner}

          {/* Risk-Free Guarantee & Cancel Anytime Section */}
          <section className="gb-deferred-section mb-20 gb-iridescent-card rounded-3xl p-6 sm:p-8 border border-emerald-400/20">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
              <div className="space-y-1.5 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-emerald-200 px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/25">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{p.guarantee.badge}</span>
                </div>
                <h2 className="text-2xl font-bold gb-display-heading tracking-tight">
                  {p.guarantee.title}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  {p.guarantee.subtitle}
                </p>
              </div>
              <Link
                href="/terms#refunds"
                className="gb-apple-pill px-4 py-2 rounded-xl text-xs font-mono shrink-0"
              >
                {p.guarantee.refundLinkLabel}
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-6">
              {p.guarantee.items.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl bg-[#050507] border border-white/[0.08] space-y-1.5"
                >
                  <div className="text-sm font-bold text-[#FAFAFA] flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>{item.title}</span>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Feature Matrix */}
          <div className="gb-deferred-section mb-24">
            <h2 className="text-2xl sm:text-3xl font-extrabold font-display gb-display-heading text-center mb-8 tracking-tight">
              {p.matrix.title}
            </h2>
            <div
              tabIndex={0}
              role="region"
              aria-label={p.matrix.title}
              className="surface-specular overflow-x-auto rounded-3xl focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <table className="w-full text-xs font-mono">
                <caption className="sr-only">{p.matrix.title}</caption>
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.02]">
                    <th scope="col" className="text-left p-4 text-zinc-400 font-bold">
                      {p.matrix.headers.feature}
                    </th>
                    <th scope="col" className="text-center p-4 text-zinc-400 font-bold">
                      {p.matrix.headers.free}
                    </th>
                    <th scope="col" className="text-center p-4 text-sky-200 font-bold">
                      {p.matrix.headers.pro}
                    </th>
                    <th scope="col" className="text-center p-4 text-zinc-300 font-bold">
                      {p.matrix.headers.life}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {p.matrix.rows.map((row, idx) => (
                    <tr key={idx} className="border-b border-white/5 hover:bg-white/[0.02]">
                      <td className="p-4 text-zinc-300 font-medium">{row.feat}</td>
                      <td className="p-4 text-center text-zinc-400">{row.free}</td>
                      <td className="p-4 text-center text-white font-bold">{row.pro}</td>
                      <td className="p-4 text-center text-zinc-300">{row.life}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* FAQ Accordion */}
          <div className="gb-deferred-section max-w-3xl mx-auto mb-20">
            <h2 className="text-2xl sm:text-3xl font-extrabold font-display gb-display-heading text-center mb-8 tracking-tight">
              {p.faq.title}
            </h2>
            <div className="border-y border-white/10 divide-y divide-white/10">
              {p.faq.items.map((faq, i) => (
                <details key={i} className="gb-accordion group py-5 transition-colors">
                  <summary className="flex items-center justify-between font-bold text-sm text-zinc-100 font-mono cursor-pointer list-none">
                    <span>{faq.q}</span>
                    <ChevronDown className="w-4 h-4 text-zinc-500 group-open:rotate-180 group-open:text-sky-400 transition-transform" />
                  </summary>
                  <p className="mt-3 text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed pt-2">
                    {faq.a}
                  </p>
                </details>
              ))}
            </div>
          </div>

          {/* Bottom CTA */}
          <div className="surface-specular p-8 sm:p-12 rounded-3xl text-center max-w-4xl mx-auto">
            <div className="flex justify-center mb-4">
              <GhostDetectiveLogo size="lg" animated={true} />
            </div>
            <h3 className="text-2xl font-bold font-display gb-display-heading mb-2">
              {p.ctaBottom.title}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto mb-6">
              {p.ctaBottom.desc}
            </p>
            <Link
              href="/auth/signup"
              className="btn-resend-primary text-xs font-mono !py-3.5 !px-8 shadow-[0_0_28px_rgba(56,189,248,0.22)]"
            >
              <span>{p.ctaBottom.btn}</span>
            </Link>
          </div>
        </main>
      </MonochromeStripesCanvas>

      {/* Native <dialog> for Dev Sandbox 3DS Flow (strictly non-production) */}
      {process.env.NODE_ENV !== 'production' && (
        <dialog
          ref={sandboxDialogRef}
          onCancel={(e) => {
            e.preventDefault();
            if (!confirming3ds) setSandboxChallenge(null);
          }}
          className="m-auto w-[min(92vw,440px)] rounded-3xl border border-sky-400/25 bg-[#0A0A0D] p-6 text-zinc-100 shadow-[0_30px_90px_rgba(0,0,0,0.9)] backdrop:bg-black/80 backdrop:backdrop-blur-md overscroll-contain"
        >
          {sandboxChallenge && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase text-sky-200">
                    <Lock className="w-3 h-3 text-sky-400" />
                    Sandbox 3DS Verification
                  </span>
                  <h2 className="mt-2 text-lg font-bold tracking-tight gb-display-heading">
                    {sandboxChallenge.planName}
                  </h2>
                </div>
                <CreditCard className="w-5 h-5 text-zinc-400" />
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-black/50 p-4 space-y-2 text-xs font-mono">
                <div className="flex justify-between text-zinc-400">
                  <span>{isUa ? 'Сума до списання' : 'Test Authorization'}</span>
                  <span className="text-white font-bold">
                    {sandboxChallenge.amountLabel} ({sandboxChallenge.currency})
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>{isUa ? 'Вартість (Sandbox)' : 'Real Charge'}</span>
                  <span className="text-emerald-300 font-bold">$0.00 / Free Test</span>
                </div>
                <div className="flex justify-between text-zinc-500 text-[11px]">
                  <span>Invoice</span>
                  <span>{sandboxChallenge.invoiceId}</span>
                </div>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed">
                {isUa
                  ? 'Підтвердьте тестову 3D-Secure транзакцію — сервер згенерує підписаний HMAC webhook і активує ваш план.'
                  : 'Confirm this test 3-D Secure challenge to dispatch an HMAC-signed webhook and activate your plan.'}
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  autoFocus
                  disabled={confirming3ds}
                  onClick={() => setSandboxChallenge(null)}
                  className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-mono text-zinc-300 hover:bg-white/[0.08] cursor-pointer disabled:opacity-50"
                >
                  {isUa ? 'Скасувати' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={confirming3ds}
                  onClick={handleConfirmSandbox3ds}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-mono font-bold text-black hover:bg-zinc-200 cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {confirming3ds
                      ? isUa
                        ? 'Верифікація 3DS...'
                        : 'Verifying 3DS...'
                      : isUa
                        ? 'Підтвердити 3DS (Безкоштовно)'
                        : 'Confirm 3DS (Free Test)'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </dialog>
      )}

      <UnifiedFooter />
    </div>
  );
}
export default PricingClient;
