import type { Metadata } from 'next';
import React from 'react';
import { DownloadClient } from '@/components/ui/DownloadClient';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getSystemPagesI18n } from '@/lib/systemPagesI18n';
import { getDownloadComparison } from '@/lib/downloadComparisonI18n';
import { serializeI18n } from '@/lib/hydrateI18n';

const SHA256SUMS_URL =
  'https://github.com/HlebHrysh/ghostboard-interview/releases/latest/download/SHA256SUMS.txt';

export const metadata: Metadata = {
  title: 'Download Desktop App & Mobile Companion',
  description:
    'Install Ghostboard Desktop (Windows, macOS Apple Silicon/Intel, Linux AppImage & .deb) with OS-level screen-capture exclusion, Chrome Extension, and Mobile Eyeline Companion.',
  alternates: {
    canonical: '/download',
  },
};

export default async function DownloadPage() {
  const { locale } = await resolveServerLocale();
  const initialSerializedDownloadCopy = serializeI18n(getSystemPagesI18n(locale).downloadPage);
  const initialComparison = getDownloadComparison(locale);

  return (
    <DownloadClient
      sha256SumsUrl={SHA256SUMS_URL}
      initialLocale={locale}
      initialSerializedDownloadCopy={initialSerializedDownloadCopy}
      initialComparison={initialComparison}
    />
  );
}
