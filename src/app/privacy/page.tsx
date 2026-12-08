import type { Metadata } from 'next';
import React from 'react';
import { LegalDocumentView } from '@/components/ui/LegalDocumentView';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'Ghostboard Privacy Policy: RAM-only 16kHz audio streaming, encrypted account & profile sync, enterprise Zero-Data Retention AI providers, PCI-DSS Level 1 billing, and 1-click GDPR deletion.',
  alternates: {
    canonical: '/privacy',
  },
};

export default function PrivacyPage() {
  return <LegalDocumentView kind="privacy" />;
}
