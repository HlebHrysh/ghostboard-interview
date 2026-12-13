import type { Metadata } from 'next';
import React from 'react';
import { LegalDocumentView } from '@/components/ui/LegalDocumentView';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getLegalTranslations } from '@/lib/legalI18n';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'Ghostboard Privacy Policy: RAM-only 16kHz audio streaming, encrypted account & profile sync, enterprise Zero-Data Retention AI providers, PCI-DSS Level 1 billing, and 1-click GDPR deletion.',
  alternates: {
    canonical: '/privacy',
  },
};

export default async function PrivacyPage() {
  const { locale } = await resolveServerLocale();
  const initialPrivacy = getLegalTranslations(locale).privacy;
  return (
    <LegalDocumentView
      kind="privacy"
      initialLocale={locale}
      initialPrivacy={initialPrivacy}
    />
  );
}
