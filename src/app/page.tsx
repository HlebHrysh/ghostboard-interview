import type { Metadata } from 'next';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getHomeTranslations } from '@/lib/homeI18n';
import { HomePageClient } from '@/components/home/HomePageClient';
import { BILLING_PLANS, type BillingPlanDefinition } from '@/lib/billing/plans';

export const metadata: Metadata = {
  title: 'Ghostboard — Stealth AI Teleprompter & Live Interview Copilot',
  description:
    'Hardware-excluded AI teleprompter & real-time interview copilot. Capture interviewer audio via 16kHz Deepgram Nova-3, stream Senior recall bullets in ~300ms–1.2s, and stay 100% hidden from Zoom/Meet screen sharing.',
  alternates: {
    canonical: '/',
  },
};

export default async function HomePage() {
  const { locale } = await resolveServerLocale();
  const initialTranslations = getHomeTranslations(locale);

  const plansList = Object.values(BILLING_PLANS as Record<string, BillingPlanDefinition | undefined>).filter(
    (plan): plan is BillingPlanDefinition => Boolean(plan)
  );

  const softwareAppSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Ghostboard',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'macOS, Windows, Linux, Web',
    description:
      'Stealth AI interview teleprompter with hardware screen-capture exclusion (WDA_EXCLUDEFROMCAPTURE / NSWindowSharingNone) and real-time 16kHz speech recognition.',
    offers: [
      {
        '@type': 'Offer',
        name: 'Free Trial',
        price: '0',
        priceCurrency: 'USD',
      },
      ...plansList.map((plan) => ({
        '@type': 'Offer',
        name: plan.name,
        price: (plan.amountsMinor.USD / 100).toFixed(2),
        priceCurrency: 'USD',
      })),
    ],
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: initialTranslations.faq.q1,
        acceptedAnswer: { '@type': 'Answer', text: initialTranslations.faq.a1 },
      },
      {
        '@type': 'Question',
        name: initialTranslations.faq.q2,
        acceptedAnswer: { '@type': 'Answer', text: initialTranslations.faq.a2 },
      },
      {
        '@type': 'Question',
        name: initialTranslations.faq.q3,
        acceptedAnswer: { '@type': 'Answer', text: initialTranslations.faq.a3 },
      },
      {
        '@type': 'Question',
        name: initialTranslations.faq.q4,
        acceptedAnswer: { '@type': 'Answer', text: initialTranslations.faq.a4 },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareAppSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <HomePageClient initialLocale={locale} initialTranslations={initialTranslations} />
    </>
  );
}
