'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { GhostDetectiveLogo } from './GhostDetectiveLogo';
import { ThemeToggle } from './ThemeToggle';
import { LangDropdown } from './LangDropdown';
import { ResendMegaMenu } from './nav/ResendMegaMenu';
import { ArrowRight, Menu, X, User, Volume2 } from 'lucide-react';
import { useLocale } from '@/contexts/LocaleContext';

interface UnifiedNavbarProps {
  showLinks?: boolean;
}

const APPLE_SPRING = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

function pickNavUi<T>(locale: string, copy: { en: T; ua: T; pl: T }): T {
  if (locale === 'ua') return copy.ua;
  if (locale === 'pl') return copy.pl;
  return copy.en;
}

export const UnifiedNavbar: React.FC<UnifiedNavbarProps> = ({ showLinks = true }) => {
  const pathname = usePathname();
  const { locale, t } = useLocale();
  const isHome = pathname === '/' || pathname === '/landing';
  const prefersReducedMotion = useReducedMotion();

  const ui = pickNavUi(locale, {
    en: {
      home: 'Home',
      download: 'Download',
      settings: 'Settings',
      profileTitle: 'Candidate Profile',
      profileShort: 'Profile',
      launchCopilot: 'Launch Copilot',
      soundCheck: 'Sound Check',
      privacy: 'Privacy',
    },
    ua: {
      home: 'Головна',
      download: 'Завантажити',
      settings: 'Налаштування',
      profileTitle: 'Профіль кандидата',
      profileShort: 'Профіль',
      launchCopilot: 'Запустити Copilot',
      soundCheck: 'Тест звуку',
      privacy: 'Конфіденційність',
    },
    pl: {
      home: 'Start',
      download: 'Pobierz',
      settings: 'Ustawienia',
      profileTitle: 'Profil kandydata',
      profileShort: 'Profil',
      launchCopilot: 'Uruchom Copilot',
      soundCheck: 'Test dźwięku',
      privacy: 'Prywatność',
    },
  });

  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    email: string;
    name?: string | null;
    plan: string;
  } | null>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        requestAnimationFrame(() => menuButtonRef.current?.focus());
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    const syncScroll = () => {
      const scrolled = window.scrollY > 24;
      setIsScrolled((prev) => (prev === scrolled ? prev : scrolled));
    };
    syncScroll();
    window.addEventListener('scroll', syncScroll, { passive: true });
    return () => window.removeEventListener('scroll', syncScroll);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/sessions/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.authenticated && data?.user) {
          setCurrentUser(data.user);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  const mobileLinks = [
    { href: '/', label: ui.home },
    { href: '/interview', label: t.nav.copilotStudio },
    { href: '/mock-interview', label: t.nav.arena },
    { href: '/download', label: ui.download },
    { href: '/pricing', label: t.nav.pricing },
    { href: '/guide', label: t.nav.guide },
    { href: '/settings', label: ui.settings },
  ];

  const copilotHref = currentUser ? '/interview' : '/auth/login?from=/interview';

  return (
    <header className="gb-top-navbar sticky top-0 left-0 right-0 z-50 bg-[#000000]/82 backdrop-blur-md saturate-150 border-b border-[var(--gb-border-subtle)] select-none">
      {/* Subtle GPU-only Iridescent Prism Specular Scroll Sheen */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-px gb-prism-hairline transition-opacity duration-300 ${
          isScrolled ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <nav aria-label="Primary" className="gb-pill-nav max-w-7xl mx-auto px-2 min-[375px]:px-3 sm:px-6">
        <div className="h-14 flex items-center justify-between gap-1 min-[375px]:gap-1.5 sm:gap-3 xl:gap-4">
          {/* Brand Lockup + Specular Wordmark */}
          <Link
            href="/"
            aria-current={isHome ? 'page' : undefined}
            className="flex items-center gap-1 min-[375px]:gap-1.5 sm:gap-2.5 min-w-0 group cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/85"
          >
            <GhostDetectiveLogo size="sm" animated={false} />
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display font-extrabold text-[10px] min-[375px]:text-[11px] sm:text-sm tracking-[0.02em] min-[375px]:tracking-[0.1em] sm:tracking-[0.18em] gb-display-heading truncate">
                GHOSTBOARD
              </span>
              <span className="hidden xl:inline-flex items-center gap-1.5 font-mono text-[10px] tracking-wider px-2 py-0.5 rounded-full border border-[var(--gb-border-subtle)] bg-white/[0.04] text-zinc-200 uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00d294] shadow-[0_0_8px_rgba(0,210,148,0.65)]" aria-hidden="true" />
                <span>STEALTH</span>
              </span>
            </div>
          </Link>

          {/* Center Desktop Full-Site MegaMenu Navigation */}
          {showLinks && (
            <div className="hidden lg:flex items-center">
              <ResendMegaMenu />
            </div>
          )}

          {/* Polished Apple Pill Right Controls */}
          <div className="flex items-center gap-1 min-[375px]:gap-1.5 sm:gap-2 shrink-0">
            <LangDropdown />
            <ThemeToggle />

            {currentUser ? (
              <Link
                href="/profile"
                aria-current={pathname === '/profile' ? 'page' : undefined}
                className="hidden sm:inline-flex gb-apple-pill items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
                title={ui.profileTitle}
              >
                <User className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                <span className="max-w-[96px] truncate">
                  {currentUser.name ? currentUser.name.split(' ')[0] : ui.profileShort}
                </span>
                {currentUser.plan && currentUser.plan !== 'free' && (
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full bg-white/[0.08] border border-[var(--gb-border-highlight)] text-zinc-100 uppercase tracking-wider">
                    {currentUser.plan === 'lifetime' ? 'VIP' : 'PRO'}
                  </span>
                )}
              </Link>
            ) : (
              <Link
                href="/auth/login"
                className="hidden sm:inline-flex gb-apple-pill items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                <span>{t.nav.signIn}</span>
              </Link>
            )}

            <Link
              href={copilotHref}
              className="gb-btn-primary gb-apple-primary inline-flex items-center gap-1.5 min-h-[34px] min-[375px]:min-h-[38px] sm:min-h-0 sm:h-8 px-2 min-[375px]:px-3 sm:px-3.5 rounded-full text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#00d294] shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{ui.launchCopilot}</span>
              <span className="sm:hidden">Copilot</span>
              <ArrowRight className="hidden sm:inline-block w-3 h-3" aria-hidden="true" />
            </Link>

            {showLinks && (
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="flex lg:hidden gb-apple-pill h-9 w-9 min-[375px]:h-10 min-[375px]:w-10 sm:h-9 sm:w-9 rounded-full text-zinc-200 hover:text-white cursor-pointer items-center justify-center shrink-0"
                aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={mobileMenuOpen}
                aria-controls="gb-mobile-nav"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Drawer Dropdown: Full Site Route Switching */}
        <AnimatePresence>
          {showLinks && mobileMenuOpen && (
            <motion.div
              id="gb-mobile-nav"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={prefersReducedMotion ? { duration: 0.01 } : APPLE_SPRING}
              className="lg:hidden pt-3 pb-4 border-t border-[var(--gb-border-subtle)] max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain"
            >
              <ul className="flex flex-col gap-1.5 text-sm">
                {mobileLinks.map((link) => {
                  const isActive = pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
                  return (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border transition-colors flex items-center justify-between cursor-pointer ${
                          isActive
                            ? 'bg-white/[0.09] border-[var(--gb-border-highlight)] text-white font-semibold'
                            : 'bg-white/[0.02] border-[var(--gb-border-subtle)] text-zinc-300 hover:text-white hover:border-[var(--gb-border-highlight)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          {isActive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#00d294] shrink-0" aria-hidden="true" />
                          )}
                          <span>{link.label}</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>

              <div className="grid grid-cols-2 gap-2 pt-3 mt-3 border-t border-[var(--gb-border-subtle)]">
                <Link
                  href="/interview?modal=soundcheck"
                  onClick={() => setMobileMenuOpen(false)}
                  className="gb-apple-pill min-h-[44px] px-3 py-2.5 rounded-xl text-zinc-200 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#00d294]" aria-hidden="true" />
                  <span>{ui.soundCheck}</span>
                </Link>
                <Link
                  href={currentUser ? '/profile' : '/auth/login'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="gb-apple-pill min-h-[44px] px-3 py-2.5 rounded-xl text-zinc-200 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                  <span>{currentUser ? ui.profileShort : t.nav.signIn}</span>
                </Link>
              </div>

              {!currentUser && (
                <div className="pt-3 mt-3 border-t border-[var(--gb-border-subtle)] flex items-center justify-between px-1 text-xs font-mono">
                  <Link
                    href="/privacy"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[40px] inline-flex items-center text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {ui.privacy}
                  </Link>
                  <Link
                    href="/auth/signup"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[40px] inline-flex items-center text-white hover:text-zinc-200 font-semibold cursor-pointer"
                  >
                    {t.nav.signUp} →
                  </Link>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    </header>
  );
};
