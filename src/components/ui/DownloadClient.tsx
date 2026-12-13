'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Download,
  EyeOff,
  Zap,
  Smartphone,
  Laptop,
  Monitor,
  Copy,
  ExternalLink,
  Sparkles,
  Lock,
  Terminal,
  ShieldCheck,
  AlertCircle,
  Check,
  ChevronDown,
  UserPlus,
  LogIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { UnifiedNavbar } from '@/components/ui/UnifiedNavbar';
import { UnifiedFooter } from '@/components/ui/UnifiedFooter';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { useLocale } from '@/contexts/LocaleContext';
import type { SupportedLocale } from '@/lib/geoLang';
import type { SystemPagesDictionary } from '@/lib/systemPagesI18n';
import type { DownloadComparisonData } from '@/lib/downloadComparisonI18n';
import { hydrateI18n, type SerializedI18n } from '@/lib/hydrateI18n';
import { SmartDownloadButton } from '@/components/download/SmartDownloadButton';

type DownloadPageCopy = SystemPagesDictionary['downloadPage'];

interface DownloadClientProps {
  sha256SumsUrl: string;
  initialLocale?: SupportedLocale;
  initialSerializedDownloadCopy?: SerializedI18n<DownloadPageCopy>;
  initialComparison?: DownloadComparisonData;
}

const FALLBACK_COMPARISON: DownloadComparisonData = {
  title: 'How is the Desktop App different from the Website?',
  subtitle: 'The web version is great for preparation and practice, while the desktop app is built specifically for live interviews.',
  thFeature: 'Feature',
  thWeb: 'Web Version (Browser)',
  thApp: 'Ghostboard Desktop App',
  rows: [],
};

const FALLBACK_DOWNLOAD_COPY: DownloadPageCopy = {
  heroBadge: 'Stealth Ecosystem',
  heroTitle: 'Download Ghostboard',
  heroSubtitle: '',
  block1Badge: 'OS-Level Stealth',
  block1Title: 'Ghostboard Desktop App',
  block1DescPrefix: '',
  block1DescSuffix: '',
  quickDownloadLabel: 'Direct binaries:',
  toastWin: 'Downloading Windows installer',
  toastMacArm: 'Downloading macOS Apple Silicon',
  toastMacIntel: 'Downloading macOS Intel',
  toastLinuxAppImage: 'Downloading Linux AppImage',
  toastLinuxDeb: 'Downloading Debian package',
  sha256Summary: 'Verify SHA-256 Checksum',
  sha256Desc: '',
  copyCmdTitle: 'Copy command',
  checksumCopiedToast: (os: string) => `${os} checksum command copied`,
  block2Badge: 'Chrome Extension',
  block2Title: 'LeetCode & HackerRank Capture',
  block2Desc: '',
  extSetupTitle: 'Setup',
  extStep1BeforeCode: 'Open ',
  extStep1AfterCode: '',
  extStep2: '',
  extStep3: '',
  downloadZip: 'Download ZIP',
  toastExtension: 'Downloading extension',
  testInHud: 'Test in HUD',
  block3Badge: 'Mobile Companion',
  block3Title: 'Phone Eyeline Sync',
  block3Desc: '',
  pairingTokenLabel: 'Pairing Token',
  copyTokenTitle: 'Copy token',
  tokenCopiedToast: 'Token copied',
  loginToPairToast: 'Sign in to pair',
  openInBrowser: 'Open in browser',
  launchInApp: 'Launch in app',
  guestQrTitle: 'Sign in to pair mobile device',
  guestQrDesc: '',
  guestQrSignupCta: 'Create Account',
  guestQrLoginCta: 'Sign In',
  matrixBadge: 'Comparison',
  compareHeading: 'Web vs Desktop App',
  showTableBtn: 'Show table',
  secGuide: {
    title: 'First-Launch Security Guide',
    subtitle: '',
    badge: 'OS Security',
    copyBtn: 'Copy',
    copiedBtn: 'Copied',
    macQuarantineNote: '',
    linuxChmodCopiedToast: 'Command copied',
    linuxFuseCopiedToast: 'Command copied',
    tabs: { win: 'Windows', mac: 'macOS', linux: 'Linux' },
    win: { alertBadge: 'SmartScreen', alertTitle: '', alertDesc: '', steps: [], tipTitle: 'Tip', tipDesc: '' },
    mac: { alertBadge: 'Gatekeeper', alertTitle: '', alertDesc: '', opt1Title: '', opt1Steps: [], opt2Title: '', cmd: '', cmdCopyToast: 'Command copied', tipTitle: 'Tip', tipDesc: '' },
    linux: { alertBadge: 'AppImage', alertTitle: '', alertDesc: '', step1Title: '', step1Cmd: '', step2Title: '', step2Cmd: '', tipTitle: 'Tip', tipDesc: '' },
  },
};

export function DownloadClient({
  sha256SumsUrl,
  initialLocale = 'en',
  initialSerializedDownloadCopy,
  initialComparison,
}: DownloadClientProps) {
  const { locale } = useLocale();
  const initialHydrated = useMemo(
    () => (initialSerializedDownloadCopy ? hydrateI18n<DownloadPageCopy>(initialSerializedDownloadCopy) : null),
    [initialSerializedDownloadCopy]
  );
  const [downloadCopy, setDownloadCopy] = useState<DownloadPageCopy | null>(initialHydrated);
  const [compState, setCompState] = useState<DownloadComparisonData | null>(initialComparison ?? null);

  useEffect(() => {
    if (initialHydrated && initialComparison && locale === initialLocale) {
      setDownloadCopy(initialHydrated);
      setCompState(initialComparison);
      return;
    }
    let cancelled = false;
    Promise.all([
      import('@/lib/systemPagesI18n'),
      import('@/lib/downloadComparisonI18n'),
    ])
      .then(([sysMod, cmpMod]) => {
        if (cancelled) return;
        setDownloadCopy(sysMod.getSystemPagesI18n(locale).downloadPage);
        setCompState(cmpMod.getDownloadComparison(locale));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, initialHydrated, initialComparison]);

  const d = downloadCopy ?? FALLBACK_DOWNLOAD_COPY;
  const secGuide = d.secGuide;
  const comp = compState ?? FALLBACK_COMPARISON;

  const [pairingToken, setPairingToken] = useState<string>('');
  const [companionUrl, setCompanionUrl] = useState<string>('');
  const [qrCodeDataUri, setQrCodeDataUri] = useState<string>('');
  const [pairingState, setPairingState] = useState<
    'loading' | 'ready' | 'unauthenticated' | 'error'
  >('loading');
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [activeGuideTab, setActiveGuideTab] = useState<'win' | 'mac' | 'linux'>('win');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopyCommand = (cmd: string, successMsg: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    toast.success(successMsg);
    setTimeout(() => setCopiedCmd(null), 2500);
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const ua = navigator.userAgent.toLowerCase();
      if (ua.includes('mac')) {
        setActiveGuideTab('mac');
      } else if (ua.includes('linux')) {
        setActiveGuideTab('linux');
      } else {
        setActiveGuideTab('win');
      }
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchPairing = async () => {
      try {
        const res = await fetch('/api/companion/pair', { method: 'POST' });
        if (res.status === 401 || res.status === 403) {
          if (isMounted) setPairingState('unauthenticated');
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!isMounted) return;
          if (data.token && data.companionUrl) {
            setPairingToken(data.token);
            setCompanionUrl(data.companionUrl);
            const QRCode = (await import('qrcode')).default;
            const uri = await QRCode.toDataURL(data.companionUrl, {
              width: 220,
              margin: 1,
              color: { dark: '#09090b', light: '#ffffff' },
            });
            if (isMounted) {
              setQrCodeDataUri(uri);
              setPairingState('ready');
            }
            return;
          }
        }
        if (isMounted) setPairingState('error');
      } catch {
        if (isMounted) setPairingState('error');
      }
    };

    void fetchPairing();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleCopyToken = () => {
    if (pairingToken) {
      navigator.clipboard.writeText(pairingToken);
      setIsCopied(true);
      toast.success(d.tokenCopiedToast);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleLaunchApp = () => {
    if (pairingToken) {
      window.location.href = `ghostboard://pair?token=${encodeURIComponent(pairingToken)}`;
    } else {
      toast.error(d.loginToPairToast);
    }
  };

  return (
    <div className="gb-page-canvas min-h-screen bg-[#050507] text-[#FAFAFA] font-sans selection:bg-sky-500/25 selection:text-white">
      <UnifiedNavbar />

      <SubpageStripesContainer pattern="blueprint" className="flex-1 pt-20 pb-20 px-4 sm:px-6">
        <main className="max-w-6xl mx-auto space-y-16">
          {/* Hero Section */}
          <section className="text-center space-y-4 max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/[0.08] border border-sky-400/25 text-sky-200 text-xs font-mono font-semibold">
              <EyeOff className="w-3.5 h-3.5 text-sky-400" />
              {d.heroBadge}
            </div>

            <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-[-0.035em] gb-display-heading leading-tight">
              {d.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl mx-auto">
              {d.heroSubtitle}
            </p>
          </section>

          {/* First-Screen Ecosystem Grid: 3 Pillars */}
          <section className="space-y-6">
            {/* Block 1: Ghostboard Desktop Hero Card */}
            <div className="surface-specular rounded-3xl p-6 sm:p-8 relative overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-3 max-w-xl">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-emerald-200 font-mono text-xs font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{d.block1Badge}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold gb-display-heading tracking-tight">
                    {d.block1Title}
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {d.block1DescPrefix}
                    <code className="font-mono text-zinc-200">WDA_EXCLUDEFROMCAPTURE</code> /{' '}
                    <code className="font-mono text-zinc-200">NSWindowSharingNone</code>
                    {d.block1DescSuffix}
                  </p>
                </div>

                <div className="shrink-0 flex flex-col items-start md:items-end gap-2">
                  <SmartDownloadButton />
                </div>
              </div>

              {/* Architecture Quick Switcher */}
              <div className="mt-6 pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                <span className="text-zinc-400 font-medium">{d.quickDownloadLabel}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/download?os=win"
                    onClick={() => toast.success(d.toastWin)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    Windows (.exe)
                  </a>
                  <a
                    href="/api/download?os=mac-arm64"
                    onClick={() => toast.success(d.toastMacArm)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    macOS Apple Silicon (.dmg)
                  </a>
                  <a
                    href="/api/download?os=mac-intel"
                    onClick={() => toast.success(d.toastMacIntel)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    macOS Intel (.dmg)
                  </a>
                  <a
                    href="/api/download?os=linux"
                    onClick={() => toast.success(d.toastLinuxAppImage)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    Linux (.AppImage)
                  </a>
                  <a
                    href="/api/download?os=linux-deb"
                    onClick={() => toast.success(d.toastLinuxDeb)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    Debian/Ubuntu (.deb)
                  </a>
                </div>
              </div>

              {/* SHA-256 Release Verification Accordion */}
              <details className="group/hashes mt-4 pt-3 border-t border-white/[0.06]">
                <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-mono text-zinc-400 hover:text-zinc-200 transition-colors">
                  <span className="flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-sky-400" />
                    <span>{d.sha256Summary}</span>
                  </span>
                  <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open/hashes:rotate-180" />
                </summary>
                <div className="mt-3 space-y-3 font-mono text-xs text-zinc-400 pt-2">
                  <p className="text-[11px] text-zinc-400 leading-relaxed font-sans">
                    {d.sha256Desc}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={sha256SumsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 text-sky-200 text-[11px] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                      <span>SHA256SUMS.txt (Latest Release)</span>
                    </a>
                    <a
                      href="https://github.com/HlebHrysh/ghostboard-interview/releases/latest"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-zinc-300 text-[11px] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>GitHub Releases</span>
                    </a>
                  </div>
                  <div className="space-y-1.5">
                    {[
                      { os: 'macOS', cmd: 'shasum -a 256 Ghostboard-*.dmg' },
                      { os: 'Linux', cmd: 'sha256sum Ghostboard-*.AppImage' },
                      { os: 'Windows', cmd: 'certutil -hashfile Ghostboard-Setup-*.exe SHA256' },
                    ].map((item) => (
                      <div
                        key={item.os}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-black/40 border border-white/[0.06]"
                      >
                        <div className="min-w-0 truncate">
                          <span className="text-zinc-500 mr-2">{item.os}:</span>
                          <code className="text-[11px] text-zinc-300">{item.cmd}</code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyCommand(item.cmd, d.checksumCopiedToast(item.os))}
                          className="p-1 rounded bg-white/[0.05] hover:bg-white/[0.12] text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                          title={d.copyCmdTitle}
                        >
                          {copiedCmd === item.cmd ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            </div>

            {/* Block 2 & Block 3: 2-Column Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Block 2: Chrome Extension for LeetCode */}
              <div
                id="extension"
                className="surface-specular rounded-3xl p-6 sm:p-7 flex flex-col justify-between scroll-mt-24"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/12 border border-sky-400/30 text-sky-200 font-mono text-xs font-semibold">
                      <Zap className="w-3.5 h-3.5 text-sky-400" />
                      <span>{d.block2Badge}</span>
                    </div>
                    <kbd className="kbd-obsidian text-sky-200 font-mono text-xs">
                      Alt + Shift + G
                    </kbd>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold gb-display-heading font-mono">
                      {d.block2Title}
                    </h3>
                    <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{d.block2Desc}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-black/40 border border-white/[0.08] space-y-2">
                    <span className="text-[11px] font-mono text-zinc-400 uppercase font-semibold block">
                      {d.extSetupTitle}
                    </span>
                    <ol className="space-y-1.5 text-xs text-zinc-300 list-decimal pl-4 font-sans">
                      <li>
                        {d.extStep1BeforeCode}
                        <code className="text-sky-200 font-mono bg-white/5 px-1 py-0.5 rounded">
                          chrome://extensions
                        </code>
                        {d.extStep1AfterCode}
                      </li>
                      <li>{d.extStep2}</li>
                      <li>{d.extStep3}</li>
                    </ol>
                  </div>
                </div>

                <div className="pt-5 mt-4 border-t border-white/[0.08] flex items-center gap-3">
                  <a
                    href="/api/download?os=extension"
                    onClick={() => toast.success(d.toastExtension)}
                    className="btn-resend-glass !py-2.5 !px-4 text-xs font-mono flex items-center gap-2 cursor-pointer flex-1 justify-center"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>{d.downloadZip}</span>
                  </a>
                  <Link
                    href="/interview"
                    className="btn-resend-primary !py-2.5 !px-4 text-xs font-mono flex items-center gap-2 cursor-pointer flex-1 justify-center"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{d.testInHud}</span>
                  </Link>
                </div>
              </div>

              {/* Block 3: Mobile Eyeline Companion */}
              <div className="surface-specular rounded-3xl p-6 sm:p-7 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-emerald-200 font-mono text-xs font-semibold">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{d.block3Badge}</span>
                    </div>
                    <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-white/[0.06] text-zinc-200 border border-white/[0.14]">
                      OLED Black
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold gb-display-heading font-mono">
                      {d.block3Title}
                    </h3>
                    <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{d.block3Desc}</p>
                  </div>

                  {pairingState === 'unauthenticated' ? (
                    <div className="p-4 rounded-xl bg-black/50 border border-sky-400/25 space-y-3">
                      <div className="text-xs font-bold text-[#FAFAFA] font-mono">
                        {d.guestQrTitle}
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">{d.guestQrDesc}</p>
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <Link
                          href="/auth/signup?from=%2Fdownload"
                          className="gb-apple-primary px-3.5 py-2 rounded-xl text-xs font-mono gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{d.guestQrSignupCta}</span>
                        </Link>
                        <Link
                          href="/auth/login?from=%2Fdownload"
                          className="gb-apple-pill px-3.5 py-2 rounded-xl text-xs font-mono gap-1.5"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>{d.guestQrLoginCta}</span>
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-xl bg-black/40 border border-white/[0.08]">
                      <div className="gb-qr-surface p-2 rounded-xl shrink-0 shadow-lg">
                        {qrCodeDataUri ? (
                          <img src={qrCodeDataUri} alt="Phone QR Pairing" className="w-20 h-20" />
                        ) : (
                          <div className="w-20 h-20 flex items-center justify-center text-zinc-600 text-[11px] font-mono">
                            {pairingState === 'loading' ? '...' : 'QR'}
                          </div>
                        )}
                      </div>
                      <div className="space-y-1.5 text-xs text-zinc-300 w-full">
                        <span className="text-[11px] font-mono text-zinc-400 uppercase font-semibold block">
                          {d.pairingTokenLabel}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            readOnly
                            value={pairingToken || '—'}
                            className="bg-white/5 border border-white/10 rounded-lg font-mono text-[11px] text-zinc-300 px-2 py-1 w-full outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleCopyToken}
                            disabled={!pairingToken}
                            className="btn-resend-glass !py-1 !px-2.5 text-xs shrink-0 cursor-pointer disabled:opacity-40"
                            title={d.copyTokenTitle}
                          >
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-5 mt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
                  <Link
                    href={companionUrl || '/companion/live'}
                    target="_blank"
                    className="text-xs font-mono text-zinc-400 hover:text-white flex items-center gap-1 hover:underline"
                  >
                    <span>{d.openInBrowser}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleLaunchApp}
                    className="btn-resend-primary !py-2.5 !px-4 text-xs font-mono flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{d.launchInApp}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* First-Launch OS Security Assistant */}
          <section className="gb-deferred-section surface-specular rounded-3xl p-6 sm:p-8 space-y-6 relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-mono text-sky-200 font-bold uppercase">
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  <span>{secGuide.badge}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                  {secGuide.title}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
                  {secGuide.subtitle}
                </p>
              </div>

              <div className="flex items-center p-1 rounded-2xl bg-white/[0.04] border border-white/10 shrink-0 self-stretch sm:self-auto">
                {[
                  { id: 'win' as const, label: 'Windows', Icon: Laptop },
                  { id: 'mac' as const, label: 'macOS', Icon: Monitor },
                  { id: 'linux' as const, label: 'Linux', Icon: Terminal },
                ].map(({ id, label, Icon }) => {
                  const active = activeGuideTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveGuideTab(id)}
                      className={`relative flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer z-10 ${
                        active ? 'bg-[#FAFAFA] text-[#050507] font-semibold shadow-md' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeGuideTab === 'win' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-sky-500/[0.06] border border-sky-400/25 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-mono text-sky-200 font-semibold">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      {secGuide.win.alertBadge}: {secGuide.win.alertTitle}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed pl-6">{secGuide.win.alertDesc}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {secGuide.win.steps.map((s, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] flex items-start gap-3"
                    >
                      <span className="w-6 h-6 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-200 font-mono text-xs flex items-center justify-center shrink-0 font-bold">
                        {s.step}
                      </span>
                      <p className="text-xs text-zinc-200 leading-relaxed">{s.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-zinc-400 font-mono flex items-start gap-2">
                  <span className="text-zinc-500 uppercase font-bold shrink-0">
                    {secGuide.win.tipTitle}:
                  </span>
                  <span>{secGuide.win.tipDesc}</span>
                </div>
              </div>
            )}

            {activeGuideTab === 'mac' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-sky-500/[0.06] border border-sky-400/25 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-mono text-sky-200 font-semibold">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      {secGuide.mac.alertBadge}: {secGuide.mac.alertTitle}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed pl-6">{secGuide.mac.alertDesc}</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <span className="text-xs font-mono font-bold text-white block">
                      {secGuide.mac.opt1Title}
                    </span>
                    <ol className="space-y-2 text-xs text-zinc-300 list-decimal pl-4 leading-relaxed font-sans">
                      {secGuide.mac.opt1Steps.map((st, i) => (
                        <li key={i}>{st}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-white">
                        {secGuide.mac.opt2Title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(secGuide.mac.cmd, secGuide.mac.cmdCopyToast)
                        }
                        className="gb-apple-pill py-1 px-2.5 rounded-lg text-[11px] font-mono gap-1.5"
                      >
                        {copiedCmd === secGuide.mac.cmd ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-200">{secGuide.copiedBtn}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{secGuide.copyBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono text-xs text-sky-200 select-all overflow-x-auto">
                      <code>{secGuide.mac.cmd}</code>
                    </div>
                    <p className="text-[11px] text-zinc-400 font-sans">
                      {secGuide.macQuarantineNote}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-zinc-400 font-mono flex items-start gap-2">
                  <span className="text-zinc-500 uppercase font-bold shrink-0">
                    {secGuide.mac.tipTitle}:
                  </span>
                  <span>{secGuide.mac.tipDesc}</span>
                </div>
              </div>
            )}

            {activeGuideTab === 'linux' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-sky-500/[0.06] border border-sky-400/25 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-mono text-sky-200 font-semibold">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      {secGuide.linux.alertBadge}: {secGuide.linux.alertTitle}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed pl-6">{secGuide.linux.alertDesc}</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-white">
                        {secGuide.linux.step1Title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(secGuide.linux.step1Cmd, secGuide.linuxChmodCopiedToast)
                        }
                        className="btn-resend-glass !py-1 !px-2.5 text-[11px] font-mono gap-1.5 cursor-pointer"
                      >
                        {copiedCmd === secGuide.linux.step1Cmd ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-200">{secGuide.copiedBtn}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{secGuide.copyBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono text-xs text-sky-200 select-all overflow-x-auto">
                      <code>{secGuide.linux.step1Cmd}</code>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-white">
                        {secGuide.linux.step2Title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(secGuide.linux.step2Cmd, secGuide.linuxFuseCopiedToast)
                        }
                        className="btn-resend-glass !py-1 !px-2.5 text-[11px] font-mono gap-1.5 cursor-pointer"
                      >
                        {copiedCmd === secGuide.linux.step2Cmd ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-200">{secGuide.copiedBtn}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{secGuide.copyBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono text-xs text-sky-200 select-all overflow-x-auto">
                      <code>{secGuide.linux.step2Cmd}</code>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-zinc-400 font-mono flex items-start gap-2">
                  <span className="text-zinc-500 uppercase font-bold shrink-0">
                    {secGuide.linux.tipTitle}:
                  </span>
                  <span>{secGuide.linux.tipDesc}</span>
                </div>
              </div>
            )}
          </section>

          {/* Feature Comparison Table: Web vs App Collapsible */}
          <section className="gb-deferred-section pt-4">
            <details className="group/table surface-specular p-6 sm:p-8 space-y-4 rounded-3xl transition-colors">
              <summary className="cursor-pointer list-none flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-xs font-mono text-zinc-400 font-semibold uppercase">
                    <span>{d.matrixBadge}</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight flex items-center gap-2">
                    <span>{d.compareHeading}</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400">{comp.subtitle}</p>
                </div>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-xs font-mono text-zinc-300 shrink-0">
                  <span className="hidden sm:inline">{d.showTableBtn}</span>
                  <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open/table:rotate-180" />
                </div>
              </summary>

              <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-black/60 mt-6 pt-2">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-zinc-900/80 text-zinc-400 font-mono text-[11px] uppercase border-b border-white/[0.08]">
                    <tr>
                      <th className="py-3.5 px-4 sm:px-6">{comp.thFeature}</th>
                      <th className="py-3.5 px-4 sm:px-6">{comp.thWeb}</th>
                      <th className="py-3.5 px-4 sm:px-6 text-white font-bold">{comp.thApp}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-zinc-300">
                    {comp.rows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-3.5 px-4 sm:px-6 font-medium text-white">
                          {row.feature}
                        </td>
                        <td
                          className={`py-3.5 px-4 sm:px-6 ${
                            row.webHighlight ? 'text-zinc-200 font-semibold' : 'text-zinc-500'
                          }`}
                        >
                          {row.web}
                        </td>
                        <td className="py-3.5 px-4 sm:px-6 text-white font-bold">{row.app}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        </main>
      </SubpageStripesContainer>

      <UnifiedFooter />
    </div>
  );
}
export default DownloadClient;
