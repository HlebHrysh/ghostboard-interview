import type { Metadata } from 'next';
import React from 'react';
import { DownloadClient } from '@/components/ui/DownloadClient';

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

export default function DownloadPage() {
  return <DownloadClient sha256SumsUrl={SHA256SUMS_URL} />;
}
