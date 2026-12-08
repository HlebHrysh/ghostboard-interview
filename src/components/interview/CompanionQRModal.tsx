'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Tablet, Copy, Check, ExternalLink, X, Wifi, RefreshCw, LogIn } from 'lucide-react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { useLocale } from '@/contexts/LocaleContext';
import { getModalsTranslations } from '@/lib/modalsI18n';

interface CompanionQRModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CompanionQRModal: React.FC<CompanionQRModalProps> = ({ isOpen, onClose }) => {
  const { locale } = useLocale();
  const isUa = locale === 'ua';
  const c = getModalsTranslations(locale).companion;
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [hudUrl, setHudUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [isUnauthorized, setIsUnauthorized] = useState<boolean>(false);
  const [pairError, setPairError] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const initPairing = useCallback(async (isActive: () => boolean) => {
    setIsLoading(true);
    setQrDataUrl('');
    setHudUrl('');
    setIsUnauthorized(false);
    setPairError('');

    try {
      const res = await fetch('/api/companion/pair', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!isActive()) return;

      if (res.status === 401 || res.status === 403) {
        setIsUnauthorized(true);
        return;
      }

      if (!res.ok) {
        setPairError(
          isUa
            ? 'Не вдалося згенерувати одноразовий QR-код. Спробуйте ще раз.'
            : 'Unable to create companion pairing session. Please retry.'
        );
        return;
      }

      const data = (await res.json().catch(() => null)) as { companionUrl?: string } | null;
      const url = data?.companionUrl?.trim();
      if (!url) {
        setPairError(
          isUa
            ? 'Сервер не повернув посилання для підключення.'
            : 'Pairing URL was not returned by server.'
        );
        return;
      }

      if (!isActive()) return;
      setHudUrl(url);

      const dataUri = await QRCode.toDataURL(url, {
        width: 260,
        margin: 1,
        color: {
          dark: '#000000',
          light: '#ffffff',
        },
      });
      if (isActive()) {
        setQrDataUrl(dataUri);
      }
    } catch {
      if (isActive()) {
        setPairError(
          isUa
            ? 'Помилка мережі при підключенні компаньйона.'
            : 'Network error while initializing companion pairing.'
        );
      }
    } finally {
      if (isActive()) setIsLoading(false);
    }
  }, [isUa]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    let mounted = true;
    void initPairing(() => mounted);
    return () => {
      mounted = false;
    };
  }, [isOpen, initPairing]);

  if (!isOpen) return null;

  const handleCopyLink = () => {
    if (hudUrl) {
      navigator.clipboard.writeText(hudUrl);
      setCopied(true);
      toast.success(c.toastCopied);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleOpenLocal = () => {
    if (!hudUrl) return;
    window.open(hudUrl, 'GhostboardTeleprompter', 'width=700,height=900,left=1200,top=100');
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80  ">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-md overflow-hidden surface-specular bg-[#0A0A0D]/95 rounded-3xl p-6 sm:p-7 text-zinc-100"
        >
          {/* Close button */}
          <button
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-xl text-zinc-500 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center text-white">
              <Tablet className="w-5 h-5" />
            </div>
            <div>
              <div className="font-mono text-xs text-zinc-300 uppercase tracking-widest font-bold">
                {c.badge}
              </div>
              <h3 className="text-xl font-bold font-sans text-white">
                {c.title}
              </h3>
            </div>
          </div>

          <p className="text-xs text-zinc-400 font-sans leading-relaxed mb-5">
            {c.desc}
          </p>

          {isUnauthorized ? (
            <div className="mb-4 p-5 rounded-2xl bg-white/[0.04] border border-white/[0.12] flex flex-col items-center text-center gap-3">
              <p className="text-xs text-zinc-200 leading-relaxed">
                {isUa
                  ? 'Увійдіть у свій акаунт Ghostboard, щоб згенерувати захищене посилання та QR-код для телефону.'
                  : 'Sign in to your Ghostboard account to generate a private companion QR code and live pairing session.'}
              </p>
              <Link
                href="/auth/login?from=/interview?modal=companion"
                className="gb-apple-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-mono font-bold"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{isUa ? 'Увійти в акаунт' : 'Sign In to Pair'}</span>
              </Link>
            </div>
          ) : pairError ? (
            <div className="mb-4 p-5 rounded-2xl bg-rose-500/[0.08] border border-rose-500/25 flex flex-col items-center text-center gap-3">
              <p className="text-xs text-rose-200 leading-relaxed">{pairError}</p>
              <button
                type="button"
                onClick={() => void initPairing(() => true)}
                className="gb-apple-pill inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isUa ? 'Спробувати ще раз' : 'Retry'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* QR Code Container */}
              <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] mb-5">
                {qrDataUrl && !isLoading ? (
                  <div className="p-3 bg-white rounded-xl shadow-lg">
                    <img
                      src={qrDataUrl}
                      alt="Ghostboard Companion QR Code"
                      className="w-48 h-48 block rounded-lg"
                    />
                  </div>
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-xs font-mono text-zinc-500">
                    {c.generating}
                  </div>
                )}

                <div className="flex items-center gap-1.5 mt-3 text-xs font-mono text-zinc-400">
                  <Wifi className="w-3.5 h-3.5 text-white" />
                  <span>{c.sseSync}</span>
                </div>
              </div>

              {/* Action buttons */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!hudUrl}
                    onClick={handleCopyLink}
                    className="gb-apple-pill flex-1 py-2.5 px-4 rounded-xl text-xs font-mono font-medium gap-2 disabled:opacity-50"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? c.copied : c.copyLink}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hudUrl}
                    onClick={handleOpenLocal}
                    className="gb-apple-primary flex-1 py-2.5 px-4 rounded-xl text-xs font-mono gap-2 disabled:opacity-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{c.popout}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
