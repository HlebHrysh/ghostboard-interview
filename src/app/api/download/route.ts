import { NextRequest, NextResponse } from 'next/server';

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubRelease {
  tag_name: string;
  assets: GitHubReleaseAsset[];
}

const GITHUB_REPO = 'HlebHrysh/ghostboard-interview';
const CANONICAL_EXTENSION_DOWNLOAD_URL =
  `https://github.com/${GITHUB_REPO}/releases/latest/download/Ghostboard-Extension-latest.zip`;
let cachedRelease: { data: GitHubRelease; expiry: number } | null = null;

function isDirectInstaller(name: string): boolean {
  const lower = name.toLowerCase();
  return !lower.endsWith('.sig') && !lower.endsWith('.tar.gz') && !lower.endsWith('.nsis.zip');
}

async function getLatestRelease(): Promise<GitHubRelease | null> {
  const now = Date.now();
  if (cachedRelease && cachedRelease.expiry > now) {
    return cachedRelease.data;
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github.v3+json',
        'User-Agent': 'Ghostboard-Download-Bridge',
        ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 300 }, // Cache 5 minutes
    });

    if (!res.ok) return null;
    const data: GitHubRelease = await res.json();
    cachedRelease = { data, expiry: now + 300 * 1000 };
    return data;
  } catch (err) {
    console.error('[/api/download] GitHub API error:', err);
    return null;
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const userAgent = req.headers.get('user-agent') || '';
  
  let os = searchParams.get('os')?.toLowerCase();

  if (os === 'extension' || os === 'chrome-extension') {
    let extensionUrl = process.env.CHROME_EXTENSION_DOWNLOAD_URL?.trim() || '';
    if (!extensionUrl) {
      const release = await getLatestRelease();
      const extensionAsset = release?.assets?.find((a) => {
        const lower = a.name.toLowerCase();
        return (
          (lower.includes('extension') || lower.includes('chrome')) &&
          (lower.endsWith('.zip') || lower.endsWith('.crx'))
        );
      });
      extensionUrl = extensionAsset?.browser_download_url || CANONICAL_EXTENSION_DOWNLOAD_URL;
    }

    const accept = req.headers.get('accept') || '';
    const wantsJson =
      searchParams.get('format')?.toLowerCase() === 'json' ||
      (accept.includes('application/json') && !accept.includes('text/html'));
    if (wantsJson) {
      return NextResponse.json(
        {
          os: 'extension',
          url: extensionUrl,
          format: extensionUrl.toLowerCase().endsWith('.crx') ? 'crx' : 'zip',
          installGuide: '/download#chrome-extension',
        },
        { status: 200, headers: { 'Cache-Control': 'public, max-age=300' } }
      );
    }

    return NextResponse.redirect(extensionUrl, 302);
  }

  // Intelligent User-Agent OS inference if query param omitted
  if (!os) {
    const ua = userAgent.toLowerCase();
    if (ua.includes('macintosh') || ua.includes('mac os')) {
      os = 'mac-arm64'; // Default modern Mac to Apple Silicon
    } else if (ua.includes('windows')) {
      os = 'win';
    } else if (ua.includes('linux')) {
      os = 'linux';
    } else {
      os = 'win';
    }
  }

  const release = await getLatestRelease();

  // Fallback direct URL if release API is rate-limited
  const fallbackBase = `https://github.com/${GITHUB_REPO}/releases/latest/download`;

  if (!release || !release.assets || release.assets.length === 0) {
    switch (os) {
      case 'mac-arm64':
        return NextResponse.redirect(`${fallbackBase}/Ghostboard_1.2.0_aarch64.dmg`, 302);
      case 'mac-intel':
      case 'mac-x64':
        return NextResponse.redirect(`${fallbackBase}/Ghostboard_1.2.0_x64.dmg`, 302);
      case 'mac-universal':
        return NextResponse.redirect(`${fallbackBase}/Ghostboard_1.2.0_universal.dmg`, 302);
      case 'win':
      case 'win-setup':
      case 'win-portable':
        return NextResponse.redirect(`${fallbackBase}/Ghostboard_1.2.0_x64-setup.exe`, 302);
      case 'linux-deb':
        return NextResponse.redirect(`${fallbackBase}/Ghostboard_1.2.0_amd64.deb`, 302);
      case 'linux':
      default:
        return NextResponse.redirect(`${fallbackBase}/Ghostboard_1.2.0_amd64.AppImage`, 302);
    }
  }

  const assets = release.assets;
  let targetAsset: GitHubReleaseAsset | undefined;

  switch (os) {
    case 'mac-arm64':
      targetAsset =
        assets.find((a) => isDirectInstaller(a.name) && (a.name.endsWith('_aarch64.dmg') || a.name.endsWith('-arm64.dmg'))) ||
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('.dmg') && !a.name.includes('x64'));
      break;

    case 'mac-intel':
    case 'mac-x64':
      targetAsset =
        assets.find((a) => isDirectInstaller(a.name) && (a.name.endsWith('_x64.dmg') || a.name.endsWith('-x64.dmg'))) ||
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('.dmg'));
      break;

    case 'mac-universal':
      targetAsset =
        assets.find((a) => isDirectInstaller(a.name) && a.name.includes('universal.dmg')) ||
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('.dmg'));
      break;

    case 'win':
    case 'win-setup':
    case 'win-portable':
      targetAsset =
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('_x64-setup.exe')) ||
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('-setup.exe')) ||
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('.exe'));
      break;

    case 'linux-deb':
      targetAsset =
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('_amd64.deb')) ||
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('.deb'));
      break;

    case 'linux':
    case 'linux-appimage':
    default:
      targetAsset =
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('_amd64.AppImage')) ||
        assets.find((a) => isDirectInstaller(a.name) && a.name.endsWith('.AppImage'));
      break;
  }

  if (targetAsset) {
    return NextResponse.redirect(targetAsset.browser_download_url, 302);
  }

  // Graceful fallback to GitHub Releases web view
  return NextResponse.redirect(`https://github.com/${GITHUB_REPO}/releases/latest`, 302);
}
