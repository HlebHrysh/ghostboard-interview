import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const DEMOS_DIR = path.join(process.cwd(), 'public', 'videos', 'demos');

function findFirstExisting(candidates: string[]): string | null {
  for (const filename of candidates) {
    const fullPath = path.join(DEMOS_DIR, filename);
    if (fs.existsSync(fullPath)) {
      return `/videos/demos/${filename}`;
    }
  }
  return null;
}

export async function GET() {
  const desktop = {
    src: findFirstExisting(['desktop-usage.mp4', 'desktop-usage.webm']),
    poster: findFirstExisting(['desktop-poster.jpg', 'desktop-poster.png', 'desktop-poster.webp']),
  };

  const web = {
    src: findFirstExisting(['web-usage.mp4', 'web-usage.webm']),
    poster: findFirstExisting(['web-poster.jpg', 'web-poster.png', 'web-poster.webp']),
  };

  return NextResponse.json(
    { desktop, web },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
