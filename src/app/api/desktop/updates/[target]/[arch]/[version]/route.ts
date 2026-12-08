import { NextRequest, NextResponse } from 'next/server';
import { corsPreflight, withCors } from '@/lib/cors';

export interface UpdateManifestResponse {
  version: string;
  notes: string;
  pub_date: string;
  url: string;
  signature: string;
}

interface GitHubLatestManifest {
  version?: string;
  notes?: string;
  pub_date?: string;
  platforms?: Record<string, { url?: string; signature?: string }>;
}

const DEFAULT_RELEASE_BASE_URL = 'https://github.com/HlebHrysh/ghostboard-interview/releases/download';
const DEFAULT_UPDATER_MANIFEST_URL =
  'https://github.com/HlebHrysh/ghostboard-interview/releases/latest/download/latest.json';

let cachedManifest: { url: string; data: GitHubLatestManifest; expiry: number } | null = null;

/**
 * Parses semver string into [major, minor, patch] numeric tuple.
 */
export function parseSemver(v: string): [number, number, number] {
  if (!v) return [0, 0, 0];
  const clean = v.replace(/^v/i, '').trim();
  const main = clean.split('-')[0].split('+')[0];
  const parts = main.split('.').map((p) => {
    const num = parseInt(p, 10);
    return isNaN(num) ? 0 : num;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/**
 * Returns true if targetVer is strictly greater than clientVer according to semver precedence.
 */
export function isNewerVersion(clientVer: string, targetVer: string): boolean {
  const [cMajor, cMinor, cPatch] = parseSemver(clientVer);
  const [tMajor, tMinor, tPatch] = parseSemver(targetVer);

  if (tMajor > cMajor) return true;
  if (tMajor < cMajor) return false;
  if (tMinor > cMinor) return true;
  if (tMinor < cMinor) return false;
  return tPatch > cPatch;
}

/**
 * Resolves platform-specific updater bundle filename and URL for Tauri v2 Updater.
 */
export function resolveReleaseAssetUrl(
  baseUrl: string,
  version: string,
  target: string,
  arch: string
): string {
  const normalizedTarget = target.toLowerCase();
  let assetName: string;

  if (normalizedTarget.includes('windows') || normalizedTarget.includes('msvc')) {
    assetName = normalizedTarget.includes('msi')
      ? `ghostboard_${version}_${arch}.msi.zip`
      : `ghostboard_${version}_${arch}-setup.nsis.zip`;
  } else if (
    normalizedTarget.includes('darwin') ||
    normalizedTarget.includes('apple') ||
    normalizedTarget.includes('mac')
  ) {
    assetName = `ghostboard_${version}_${arch}.app.tar.gz`;
  } else {
    assetName = `ghostboard_${version}_${arch}.AppImage.tar.gz`;
  }

  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/v${version}/${assetName}`;
}

function normalizePlatformCandidates(target: string, arch: string): string[] {
  const t = target.toLowerCase();
  const a = arch.toLowerCase();
  const normalizedArch = a === 'arm64' || a === 'aarch64' ? 'aarch64' : a === 'x64' || a === 'amd64' ? 'x86_64' : a;

  if (t.includes('darwin') || t.includes('apple') || t.includes('mac')) {
    const primary = `darwin-${normalizedArch}`;
    return primary === 'darwin-aarch64'
      ? ['darwin-aarch64', 'darwin-universal']
      : ['darwin-x86_64', 'darwin-universal'];
  }
  if (t.includes('windows') || t.includes('msvc')) {
    return [`windows-${normalizedArch}`, 'windows-x86_64'];
  }
  return [`linux-${normalizedArch}`, 'linux-x86_64'];
}

async function fetchUpdaterManifest(manifestUrl: string): Promise<GitHubLatestManifest | null> {
  const now = Date.now();
  if (process.env.NODE_ENV !== 'test' && cachedManifest && cachedManifest.url === manifestUrl && cachedManifest.expiry > now) {
    return cachedManifest.data;
  }

  try {
    const res = await fetch(manifestUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Ghostboard-Updater-Proxy',
      },
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as GitHubLatestManifest;
    if (process.env.NODE_ENV !== 'test') {
      cachedManifest = { url: manifestUrl, data, expiry: now + 300 * 1000 };
    }
    return data;
  } catch {
    return null;
  }
}

export async function OPTIONS(req: NextRequest): Promise<NextResponse> {
  return corsPreflight(req, 'GET, OPTIONS');
}

/**
 * Dynamic Update Server route handler compliant with Tauri v2 Updater specification.
 *
 * Route: GET /api/desktop/updates/[target]/[arch]/[version]
 *
 * Returns:
 * - 204 No Content: When client version is up-to-date, unsigned, or no release manifest exists.
 * - 200 OK: When a newer signed version is available.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ target: string; arch: string; version: string }> }
): Promise<NextResponse> {
  const respond = <T extends Response>(res: T): T => withCors(request, res, 'GET, OPTIONS');
  const { target, arch, version: clientVersion } = await context.params;

  const validSlugRegex = /^[a-zA-Z0-9_-]{1,32}$/;
  if (!validSlugRegex.test(target) || !validSlugRegex.test(arch)) {
    return respond(NextResponse.json({ error: 'Invalid target or architecture parameter' }, { status: 400 }));
  }

  const latestVersion = process.env.DESKTOP_LATEST_VERSION?.trim();

  if (latestVersion) {
    if (!isNewerVersion(clientVersion, latestVersion)) {
      return respond(new NextResponse(null, { status: 204 }));
    }

    const configuredSignature = process.env.DESKTOP_RELEASE_SIGNATURE?.trim();
    if (!configuredSignature) {
      return respond(new NextResponse(null, { status: 204 }));
    }

    const baseUrl = process.env.DESKTOP_RELEASE_BASE_URL || DEFAULT_RELEASE_BASE_URL;
    const downloadUrl =
      process.env.DESKTOP_RELEASE_URL ||
      resolveReleaseAssetUrl(baseUrl, latestVersion, target, arch);
    const notes =
      process.env.DESKTOP_RELEASE_NOTES ||
      `Ghostboard Desktop v${latestVersion}: High-frequency STT enhancements, screen share stealth upgrades, and sub-second copilot performance.`;
    const pubDate = process.env.DESKTOP_RELEASE_PUB_DATE || '2026-10-25T00:00:00Z';

    const payload: UpdateManifestResponse = {
      version: latestVersion,
      notes,
      pub_date: pubDate,
      url: downloadUrl,
      signature: configuredSignature,
    };

    return respond(
      NextResponse.json(payload, {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'Content-Type': 'application/json',
        },
      })
    );
  }

  const configuredManifestUrl = process.env.DESKTOP_UPDATER_MANIFEST_URL?.trim();
  if (!configuredManifestUrl && process.env.NODE_ENV === 'test') {
    return respond(new NextResponse(null, { status: 204 }));
  }

  const manifest = await fetchUpdaterManifest(configuredManifestUrl || DEFAULT_UPDATER_MANIFEST_URL);
  if (!manifest?.version || !isNewerVersion(clientVersion, manifest.version) || !manifest.platforms) {
    return respond(new NextResponse(null, { status: 204 }));
  }

  const platformKeys = normalizePlatformCandidates(target, arch);
  const directKey = platformKeys.find((k) => {
    const entry = manifest.platforms?.[k];
    return Boolean(entry?.url && entry?.signature);
  });
  const platformEntry = directKey ? manifest.platforms[directKey] : undefined;

  if (!platformEntry?.url || !platformEntry?.signature) {
    return respond(new NextResponse(null, { status: 204 }));
  }

  const payload: UpdateManifestResponse = {
    version: manifest.version,
    notes: manifest.notes || `Ghostboard Desktop v${manifest.version}`,
    pub_date: manifest.pub_date || new Date().toISOString(),
    url: platformEntry.url,
    signature: platformEntry.signature,
  };

  return respond(
    NextResponse.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=60',
        'Content-Type': 'application/json',
      },
    })
  );
}
