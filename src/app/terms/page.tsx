import type { Metadata } from 'next';
import React from 'react';
import { LegalDocumentView } from '@/components/ui/LegalDocumentView';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getLegalTranslations } from '@/lib/legalI18n';

export const metadata: Metadata = {
  title: 'Terms of Service & Refund Policy',
  description:
    'Ghostboard Terms of Service, transparent subscription cancellation, 7-day Refund Policy, and Ghostboard Studio operator contact details.',
  alternates: {
    canonical: '/terms',
  },
};

export default async function TermsPage() {
  const { locale } = await resolveServerLocale();
  const initialTerms = getLegalTranslations(locale).terms;
  return (
    <LegalDocumentView
      kind="terms"
      initialLocale={locale}
      initialTerms={initialTerms}
    />
  );
}
