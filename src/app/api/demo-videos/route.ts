import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const DEMOS_DIR = path.join(process.cwd(), 'public', 'videos', 'demos');
const DEMO_SCAN_TTL_MS = 60_000;
const PUBLIC_CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
};

interface DemoVideosResponse {
  desktop: { src: string | null; poster: string | null };
  web: { src: string | null; poster: string | null };
}

let cachedPayload: DemoVideosResponse | null = null;
let cachedAt = 0;
let inFlightScan: Promise<DemoVideosResponse> | null = null;

function findFirstExisting(files: Set<string>, candidates: string[]): string | null {
  for (const filename of candidates) {
    if (files.has(filename)) {
      return `/videos/demos/${filename}`;
    }
  }
  return null;
}

async function scanDemoVideos(): Promise<DemoVideosResponse> {
  const files = new Set<string>();
  try {
    const entries = await fs.readdir(DEMOS_DIR);
    for (const entry of entries) {
      files.add(entry);
    }
  } catch {
    // Directory missing or unreadable — return null asset pointers
  }
  return {
    desktop: {
      src: findFirstExisting(files, ['desktop-usage.mp4', 'desktop-usage.webm']),
      poster: findFirstExisting(files, ['desktop-poster.jpg', 'desktop-poster.png', 'desktop-poster.webp']),
    },
    web: {
      src: findFirstExisting(files, ['web-usage.mp4', 'web-usage.webm']),
      poster: findFirstExisting(files, ['web-poster.jpg', 'web-poster.png', 'web-poster.webp']),
    },
  };
}

export async function GET() {
  const now = Date.now();
  if (cachedPayload && now - cachedAt < DEMO_SCAN_TTL_MS) {
    return NextResponse.json(cachedPayload, { headers: PUBLIC_CACHE_HEADERS });
  }

  if (!inFlightScan) {
    inFlightScan = scanDemoVideos()
      .then((res) => {
        cachedPayload = res;
        cachedAt = Date.now();
        return res;
      })
      .finally(() => {
        inFlightScan = null;
      });
  }

  const payload = await inFlightScan;
  return NextResponse.json(payload, { headers: PUBLIC_CACHE_HEADERS });
}
