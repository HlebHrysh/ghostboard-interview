'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { MotionConfig } from 'framer-motion';
import { UnifiedNavbar } from '@/components/ui/UnifiedNavbar';
import { UnifiedFooter } from '@/components/ui/UnifiedFooter';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { BlackHoleCanvas } from '@/components/singularity/BlackHoleCanvas';
import { ReadingSpine } from '@/components/singularity/ReadingSpine';
import { useLocale } from '@/contexts/LocaleContext';
import type { SupportedLocale } from '@/lib/geoLang';
import type { HomeTranslations } from '@/lib/homeI18n';
import { LandingHero } from '@/components/home/LandingHero';
import { NoBsFaqSection } from '@/components/home/NoBsFaqSection';

function ShowcaseSeoFallback({ locale }: { locale: SupportedLocale }) {
  const isUa = locale === 'ua';
  const isPl = locale === 'pl';
  return (
    <section
      id="demo-video"
      aria-busy="true"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto space-y-9">
        <div className="max-w-2xl">
          <div className="gb-apple-pill px-3 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span>
              {isUa
                ? 'ЯК ПРАЦЮЄ GHOSTBOARD · DESKTOP & WEB'
                : isPl
                  ? 'JAK DZIAŁA GHOSTBOARD · DESKTOP & WEB'
                  : 'HOW GHOSTBOARD WORKS · DESKTOP & WEB'}
            </span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {isUa
              ? 'Зрозуміло з першого погляду'
              : isPl
                ? 'Zobacz Ghostboard w działaniu'
                : 'See Ghostboard in Real Action'}
          </h2>
          <p className="mt-3.5 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {isUa
              ? 'Перемикайтеся між інтерактивними сценаріями Desktop та Web: побачте, як додаток слухає запитання, формує впевнену відповідь і лишається невидимим на дзвінку.'
              : isPl
                ? 'Przełączaj się między interaktywnymi scenariuszami Desktop i Web, aby zobaczyć, jak aplikacja słucha pytań, układa konkretne tezy i pozostaje niewidoczna.'
                : 'Switch between interactive Desktop and Web scenarios to see how Ghostboard isolates interviewer audio, structures clear answers, and stays invisible.'}
          </p>
        </div>
        <div className="rounded-3xl border border-white/[0.08] bg-[#0A0C10]/85 h-[460px] sm:h-[540px]" />
      </div>
    </section>
  );
}

function SimulatorSeoFallback({ t }: { t: HomeTranslations }) {
  return (
    <section
      id="simulator"
      aria-busy="true"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="text-center max-w-3xl mx-auto">
          <div className="gb-apple-pill px-3.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{t.simulator.badge.replace(/^[●•]\s*/, '')}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.simulator.title}
          </h2>
          <p className="mt-3.5 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.simulator.subtitle}
          </p>
        </div>
        <div className="rounded-3xl border border-white/[0.08] bg-[#0A0C10]/85 h-[580px]" />
      </div>
    </section>
  );
}

function BentoSeoFallback({ t }: { t: HomeTranslations }) {
  const cards = [t.bento.cardKernel, t.bento.cardEyeline, t.bento.cardTranslation, t.bento.cardClickthrough];
  return (
    <section
      id="features"
      aria-busy="true"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        <div className="max-w-2xl mb-12">
          <div className="gb-apple-pill px-3 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span>{t.bento.badge}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.bento.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.bento.subtitle}
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {cards.map((card, i) => (
            <div
              key={card.tag}
              className={`gb-iridescent-card rounded-3xl p-6 sm:p-7 min-h-[280px] flex flex-col justify-between ${
                i === 0 || i === 3 ? 'lg:col-span-7' : 'lg:col-span-5'
              }`}
            >
              <div>
                <h3 className="font-display text-xl font-bold gb-display-heading">{card.title}</h3>
                <p className="mt-2 text-sm text-zinc-400">{card.desc}</p>
              </div>
              <span className="text-xs font-mono text-zinc-400">{card.metric}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function SetupSeoFallback({ t }: { t: HomeTranslations }) {
  const steps = [t.setup.step1, t.setup.step2, t.setup.step3];
  return (
    <section
      id="setup"
      aria-busy="true"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
          <div className="gb-apple-pill px-3.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span>{t.setup.badge.replace(/^[●•]\s*/, '')}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.setup.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.setup.subtitle}
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {steps.map((step) => (
            <div key={step.number} className="gb-iridescent-card rounded-3xl p-6 min-h-[220px]">
              <h3 className="font-display text-lg font-bold gb-display-heading mb-2">{step.title}</h3>
              <p className="text-xs sm:text-sm text-zinc-400">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PricingSeoFallback({ t }: { t: HomeTranslations }) {
  const plans = [t.pricing.sandbox, t.pricing.offerPack, t.pricing.unlimited];
  return (
    <section
      id="pricing"
      aria-busy="true"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <div className="gb-apple-pill px-3.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 mb-4 gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{t.pricing.badge.replace(/^[●•]\s*/, '')}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.05] gb-display-heading">
            {t.pricing.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {t.pricing.subtitle}
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {plans.map((p) => (
            <div key={p.name} className="gb-iridescent-card rounded-3xl p-7 sm:p-8 min-h-[380px]">
              <h3 className="font-display text-xl font-bold gb-display-heading">{p.name}</h3>
              <div className="mt-3 text-3xl font-extrabold gb-display-heading">{p.price}</div>
              <p className="mt-3 text-xs sm:text-sm text-zinc-400">{p.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FooterCtaSeoFallback({ t }: { t: HomeTranslations }) {
  return (
    <section className="relative py-20 sm:py-28 px-4 sm:px-6 overflow-x-clip border-t border-white/[0.06]">
      <div className="gb-iridescent-card-static max-w-4xl mx-auto text-center rounded-3xl p-8 sm:p-14">
        <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.06] gb-display-heading max-w-3xl mx-auto">
          {t.footerCta.title}
        </h2>
        <p className="mt-5 text-sm sm:text-base text-zinc-300 max-w-2xl mx-auto leading-relaxed">
          {t.footerCta.subtitle}
        </p>
      </div>
    </section>
  );
}

function DynamicChunkPlaceholder({ heightClass }: { heightClass: string }) {
  return (
    <section
      aria-busy="true"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06]"
    >
      <div className="max-w-6xl mx-auto">
        <div
          className={`rounded-3xl border border-white/[0.08] bg-[#0A0C10]/85 ${heightClass}`}
        />
      </div>
    </section>
  );
}

const ProductVideoShowcase = dynamic(
  () => import('@/components/home/ProductVideoShowcase'),
  { ssr: false, loading: () => <DynamicChunkPlaceholder heightClass="h-[580px]" /> }
);

const InteractiveHudSimulator = dynamic(
  () => import('@/components/home/InteractiveHudSimulator'),
  { ssr: false, loading: () => <DynamicChunkPlaceholder heightClass="h-[680px]" /> }
);

const EngineeringBentoGrid = dynamic(
  () => import('@/components/home/EngineeringBentoGrid'),
  { ssr: false, loading: () => <DynamicChunkPlaceholder heightClass="h-[680px]" /> }
);

const SetupStepsSection = dynamic(
  () => import('@/components/home/SetupStepsSection'),
  { ssr: false, loading: () => <DynamicChunkPlaceholder heightClass="h-[520px]" /> }
);

const TransparentPricingSection = dynamic(
  () => import('@/components/home/TransparentPricingSection'),
  { ssr: false, loading: () => <DynamicChunkPlaceholder heightClass="h-[560px]" /> }
);

const FooterSmartCta = dynamic(
  () => import('@/components/home/FooterSmartCta'),
  { ssr: false, loading: () => <DynamicChunkPlaceholder heightClass="h-[340px]" /> }
);

function NearViewportSection({
  anchorId,
  fallback,
  children,
}: {
  anchorId?: string;
  fallback: React.ReactNode;
  children: React.ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [shouldMount, setShouldMount] = useState(false);

  useEffect(() => {
    if (shouldMount) return;

    const unlockIfAnchored = () => {
      if (anchorId && window.location.hash === `#${anchorId}`) {
        setShouldMount(true);
      }
    };
    unlockIfAnchored();

    const onAnchorClick = (e: MouseEvent) => {
      if (!anchorId) return;
      const link = (e.target as Element | null)?.closest?.(`a[href="#${anchorId}"]`);
      if (link) setShouldMount(true);
    };

    window.addEventListener('hashchange', unlockIfAnchored);
    document.addEventListener('click', onAnchorClick, { passive: true });

    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      const raf = window.requestAnimationFrame(() => setShouldMount(true));
      return () => {
        window.cancelAnimationFrame(raf);
        window.removeEventListener('hashchange', unlockIfAnchored);
        document.removeEventListener('click', onAnchorClick);
      };
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShouldMount(true);
            io.disconnect();
            break;
          }
        }
      },
      { rootMargin: '550px 0px' }
    );
    io.observe(el);

    return () => {
      io.disconnect();
      window.removeEventListener('hashchange', unlockIfAnchored);
      document.removeEventListener('click', onAnchorClick);
    };
  }, [anchorId, shouldMount]);

  return (
    <div ref={hostRef} className="gb-deferred-section">
      {shouldMount ? children : fallback}
    </div>
  );
}

interface HomePageClientProps {
  initialLocale: SupportedLocale;
  initialTranslations: HomeTranslations;
}

export function HomePageClient({
  initialLocale,
  initialTranslations,
}: HomePageClientProps) {
  const { locale } = useLocale();
  const [loadedLocaleTranslations, setLoadedLocaleTranslations] = useState<{
    locale: SupportedLocale;
    translations: HomeTranslations;
  } | null>(null);

  useEffect(() => {
    if (locale === initialLocale) return;
    let cancelled = false;
    import('@/lib/homeI18n')
      .then((mod) => {
        if (!cancelled) {
          setLoadedLocaleTranslations({
            locale,
            translations: mod.getHomeTranslations(locale),
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale]);

  useEffect(() => {
    const onCvChange = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target || !target.classList?.contains('gb-deferred-section')) return;
      const skipped = (e as Event & { skipped?: boolean }).skipped;
      if (skipped) target.setAttribute('data-paused', 'true');
      else target.removeAttribute('data-paused');
    };
    document.addEventListener('contentvisibilityautostatechange', onCvChange, { capture: true });
    return () =>
      document.removeEventListener('contentvisibilityautostatechange', onCvChange, { capture: true });
  }, []);

  const t =
    locale !== initialLocale && loadedLocaleTranslations?.locale === locale
      ? loadedLocaleTranslations.translations
      : initialTranslations;

  return (
    <MotionConfig reducedMotion="user">
      <BlackHoleCanvas />
      <div className="gb-home-canvas relative min-h-screen text-[#FAFAFA] selection:bg-sky-500/25 selection:text-white font-sans flex flex-col justify-between overflow-x-clip">
        <ReadingSpine />
        <UnifiedNavbar />

        <SubpageStripesContainer
          pattern="blueprint"
          glowIntensity={0.032}
          interactive={true}
          className="flex-1 flex flex-col justify-between"
        >
          <main className="relative z-10 flex-1 flex flex-col">
            {/* Screen 1: Resend Obsidian & Iridescent Prism Hero */}
            <LandingHero t={t} />

            {/* Screen 2: Viewport-Deferred Product Showcase & Chapter Rail */}
            <NearViewportSection
              anchorId="demo-video"
              fallback={<ShowcaseSeoFallback locale={locale} />}
            >
              <ProductVideoShowcase />
            </NearViewportSection>

            {/* Screen 3: Viewport-Deferred Interactive Eyeline & X-Ray Split Curtain Simulator */}
            <NearViewportSection
              anchorId="simulator"
              fallback={<SimulatorSeoFallback t={t} />}
            >
              <InteractiveHudSimulator t={t} />
            </NearViewportSection>

            {/* Screen 4: Viewport-Deferred 12-Column Engineering Proof Bento Grid */}
            <NearViewportSection
              anchorId="features"
              fallback={<BentoSeoFallback t={t} />}
            >
              <EngineeringBentoGrid t={t} />
            </NearViewportSection>

            {/* Screen 5: Viewport-Deferred 3-Step Onboarding Pipeline */}
            <NearViewportSection
              anchorId="setup"
              fallback={<SetupSeoFallback t={t} />}
            >
              <SetupStepsSection t={t} />
            </NearViewportSection>

            {/* Screen 6: 2-Column Sticky Technical FAQ (SSR Immediate for FAQ SEO) */}
            <NoBsFaqSection t={t} />

            {/* Screen 7: Viewport-Deferred Transparent Pricing Tiers */}
            <NearViewportSection
              anchorId="pricing"
              fallback={<PricingSeoFallback t={t} />}
            >
              <TransparentPricingSection t={t} />
            </NearViewportSection>

            {/* Screen 8: Viewport-Deferred Final Closing CTA */}
            <NearViewportSection fallback={<FooterCtaSeoFallback t={t} />}>
              <FooterSmartCta t={t} />
            </NearViewportSection>
          </main>

          <UnifiedFooter />
        </SubpageStripesContainer>
      </div>
    </MotionConfig>
  );
}
export default HomePageClient;
