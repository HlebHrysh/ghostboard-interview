import type { Metadata } from 'next';
import React from 'react';
import { LegalDocumentView } from '@/components/ui/LegalDocumentView';

export const metadata: Metadata = {
  title: 'Terms of Service & Refund Policy',
  description:
    'Ghostboard Terms of Service, transparent subscription cancellation, 7-day Refund Policy, and Ghostboard Studio operator contact details.',
  alternates: {
    canonical: '/terms',
  },
};

export default function TermsPage() {
  return <LegalDocumentView kind="terms" />;
}
