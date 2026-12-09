'use client';

import React, { useEffect, useState } from 'react';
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
import { EngineeringBentoGrid } from '@/components/home/EngineeringBentoGrid';
import { SetupStepsSection } from '@/components/home/SetupStepsSection';
import { NoBsFaqSection } from '@/components/home/NoBsFaqSection';
import { TransparentPricingSection } from '@/components/home/TransparentPricingSection';
import { FooterSmartCta } from '@/components/home/FooterSmartCta';

function ShowcaseSkeleton() {
  return (
    <section
      id="demo-video"
      aria-busy="true"
      className="py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06]"
    >
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="space-y-3 max-w-xl">
          <div className="h-6 w-44 rounded-full bg-white/[0.05]" />
          <div className="h-10 w-96 max-w-full rounded-xl bg-white/[0.06]" />
          <div className="h-5 w-80 max-w-full rounded-lg bg-white/[0.04]" />
        </div>
        <div className="rounded-3xl border border-white/[0.08] bg-[#0A0C10]/85 h-[460px] sm:h-[540px]" />
      </div>
    </section>
  );
}

function SimulatorSkeleton() {
  return (
    <section
      id="simulator"
      aria-busy="true"
      className="py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06]"
    >
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="mx-auto max-w-xl space-y-3 text-center">
          <div className="mx-auto h-6 w-48 rounded-full bg-white/[0.05]" />
          <div className="mx-auto h-10 w-80 max-w-full rounded-xl bg-white/[0.06]" />
        </div>
        <div className="rounded-3xl border border-white/[0.08] bg-[#0A0C10]/85 h-[580px]" />
      </div>
    </section>
  );
}

const ProductVideoShowcase = dynamic(
  () => import('@/components/home/ProductVideoShowcase'),
  { loading: () => <ShowcaseSkeleton /> }
);

const InteractiveHudSimulator = dynamic(
  () => import('@/components/home/InteractiveHudSimulator'),
  { loading: () => <SimulatorSkeleton /> }
);

interface HomePageClientProps {
  initialLocale: SupportedLocale;
  initialTranslations: HomeTranslations;
}

export function HomePageClient({
  initialLocale,
  initialTranslations,
}: HomePageClientProps) {
  const { locale } = useLocale();
  const [activeTranslations, setActiveTranslations] = useState<HomeTranslations>(initialTranslations);

  useEffect(() => {
    if (locale === initialLocale) {
      setActiveTranslations(initialTranslations);
      return;
    }
    let cancelled = false;
    import('@/lib/homeI18n')
      .then((mod) => {
        if (!cancelled) {
          setActiveTranslations(mod.getHomeTranslations(locale));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, initialTranslations]);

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

  const t = activeTranslations;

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

            {/* Screen 2: Lazy-Loaded Product Showcase & Chapter Rail */}
            <div className="gb-deferred-section">
              <ProductVideoShowcase />
            </div>

            {/* Screen 3: Lazy-Loaded Interactive Eyeline & X-Ray Split Curtain Simulator */}
            <div className="gb-deferred-section">
              <InteractiveHudSimulator t={t} />
            </div>

            {/* Screen 4: Asymmetric 12-Column Engineering Proof Bento Grid */}
            <div className="gb-deferred-section">
              <EngineeringBentoGrid t={t} />
            </div>

            {/* Screen 5: Connected Horizontal 3-Step Onboarding Pipeline */}
            <div className="gb-deferred-section">
              <SetupStepsSection t={t} />
            </div>

            {/* Screen 6: 2-Column Sticky Technical FAQ */}
            <NoBsFaqSection t={t} />

            {/* Screen 7: Transparent Pricing Tiers */}
            <div className="gb-deferred-section">
              <TransparentPricingSection t={t} />
            </div>

            {/* Screen 8: Final Closing CTA */}
            <div className="gb-deferred-section">
              <FooterSmartCta t={t} />
            </div>
          </main>

          <UnifiedFooter />
        </SubpageStripesContainer>
      </div>
    </MotionConfig>
  );
}
export default HomePageClient;
