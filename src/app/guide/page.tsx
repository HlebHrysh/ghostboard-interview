import type { Metadata } from 'next';
import React from 'react';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getGuideTranslations } from '@/lib/guideI18n';
import { getSystemPagesI18n } from '@/lib/systemPagesI18n';
import { serializeI18n } from '@/lib/hydrateI18n';
import { GuideClient } from './GuideClient';

export const metadata: Metadata = {
  title: 'Setup Guide & Audio Diagnostics',
  description:
    'Complete OS audio routing setup, screen-share exclusion verification, pre-call hardware diagnostic, and live teleprompter delivery playbook.',
  alternates: {
    canonical: '/guide',
  },
};

export default async function GuidePage() {
  const { locale } = await resolveServerLocale();
  const initialSerializedGuide = serializeI18n(getGuideTranslations(locale));
  const initialSerializedSections = serializeI18n(getSystemPagesI18n(locale).guideSections);

  return (
    <GuideClient
      initialLocale={locale}
      initialSerializedGuide={initialSerializedGuide}
      initialSerializedSections={initialSerializedSections}
    />
  );
}
