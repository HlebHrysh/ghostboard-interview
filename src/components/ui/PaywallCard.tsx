'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Lock, Sparkles, ArrowRight, ArrowLeft, ShieldCheck } from 'lucide-react';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { GhostDetectiveLogo } from '@/components/ui/GhostDetectiveLogo';

interface PaywallCardProps {
  title?: string;
  description?: string;
  badge?: string;
  isAuthenticated?: boolean;
  fullPage?: boolean;
  usedCount?: number;
  limitCount?: number;
}

const SPRING = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

export const PaywallCard: React.FC<PaywallCardProps> = ({
  title = 'Лимит бесплатного доступа исчерпан',
  description = 'Вы использовали все доступные бесплатные запросы. Оформите подписку Pro или Lifetime, чтобы разблокировать безлимитный AI-телесуфлер, Panic Shield и Mock-интервью.',
  badge = 'PRO ACCESS REQUIRED',
  isAuthenticated = true,
  fullPage = true,
  usedCount,
  limitCount,
}) => {
  const card = (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING}
      className="w-full max-w-lg mx-auto rounded-3xl border border-white/[0.08] bg-[#0d0f12]/90 backdrop-blur-2xl p-7 sm:p-9 text-center shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.08)] relative overflow-hidden"
    >
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-gradient-to-tr from-cyan-500/15 via-transparent to-violet-500/15 blur-3xl" />

      <div className="relative z-10 flex flex-col items-center">
        <div className="w-12 h-12 rounded-2xl border border-white/[0.1] bg-white/[0.04] flex items-center justify-center mb-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]">
          <Lock className="w-5 h-5 text-white" />
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/[0.1] bg-white/[0.04] text-[11px] font-mono tracking-widest uppercase text-zinc-300 mb-4">
          <Sparkles className="w-3 h-3 text-cyan-300" />
          <span>{badge}</span>
        </span>

        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
          {title}
        </h1>

        <p className="mt-2.5 text-sm text-zinc-400 leading-relaxed max-w-md">
          {description}
        </p>

        {typeof usedCount === 'number' && typeof limitCount === 'number' && (
          <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] text-xs font-mono text-zinc-300 tabular-nums">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Использовано: {Math.min(usedCount, limitCount)} / {limitCount}
            </span>
          </div>
        )}

        <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3 w-full">
          <Link
            href={isAuthenticated ? '/pricing' : '/auth/login?from=/pricing'}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white text-black font-semibold text-sm hover:bg-zinc-200 transition-colors active:scale-[0.98]"
          >
            <span>{isAuthenticated ? 'Перейти к тарифам' : 'Войти в аккаунт'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            href="/profile"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 hover:text-white text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>В кабинет</span>
          </Link>
        </div>
      </div>
    </motion.div>
  );

  if (!fullPage) {
    return card;
  }

  return (
    <SubpageStripesContainer pattern="fracture" className="min-h-[100dvh] flex flex-col justify-between py-10 px-4 sm:px-6 bg-[#08090a]">
      <div className="max-w-4xl mx-auto w-full flex items-center justify-between border-b border-white/[0.08] pb-4">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <GhostDetectiveLogo size="mini" />
          <span className="font-mono text-xs font-bold tracking-widest text-zinc-300 uppercase">
            GHOSTBOARD
          </span>
        </Link>
        <Link href="/pricing" className="text-xs font-mono text-zinc-400 hover:text-white transition-colors">
          PRICING →
        </Link>
      </div>

      <main className="my-auto py-12">{card}</main>

      <footer className="max-w-4xl mx-auto w-full text-center text-[10px] font-mono text-zinc-600 border-t border-white/[0.08] pt-4">
        © 2026 Ghostboard · Secure Entitlements Gate
      </footer>
    </SubpageStripesContainer>
  );
};
