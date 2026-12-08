'use client';

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { Globe, ChevronDown } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useLocale } from '@/contexts/LocaleContext';
import { LOCALE_META, type SupportedLocale } from '@/lib/i18n';
import { trackFunnelEvent } from '@/lib/croTelemetry';

interface LangDropdownProps {
  align?: 'right' | 'left';
}

interface PopoverLayout {
  left: number;
  width: number;
  caretLeft: number;
}

const APPLE_SPRING = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };

/** Curated 100%-polished UI languages exposed in the switcher (zero partial translations). */
const CURATED_UI_LOCALES: SupportedLocale[] = ['en', 'ua', 'pl'];

const DROPDOWN_COPY: Record<
  'en' | 'ua' | 'pl',
  {
    buttonTitle: string;
    buttonAria: string;
    selectLanguage: string;
    optionsLabel: (n: number) => string;
    livePill: string;
    cardDesc: string;
  }
> = {
  en: {
    buttonTitle: 'Interface Language',
    buttonAria: 'Select language',
    selectLanguage: 'Select Language',
    optionsLabel: (n) => `${n} verified`,
    livePill: '3 UI LOCALES · 10+ STT',
    cardDesc:
      'Complete localization: interface, 16kHz speech recognition, and live Copilot teleprompter prompts adapt instantly.',
  },
  ua: {
    buttonTitle: 'Мова інтерфейсу',
    buttonAria: 'Оберіть мову інтерфейсу',
    selectLanguage: 'Оберіть мову',
    optionsLabel: (n) => `${n} мови`,
    livePill: '3 МОВИ UI · 10+ STT',
    cardDesc:
      'Повна адаптація: інтерфейс, пряма транскрипція 16kHz аудіо та підказки Copilot переходять на обрану мову.',
  },
  pl: {
    buttonTitle: 'Język interfejsu',
    buttonAria: 'Wybierz język',
    selectLanguage: 'Wybierz język',
    optionsLabel: (n) => `${n} języki`,
    livePill: '3 JĘZYKI UI · 10+ STT',
    cardDesc:
      'Pełna lokalizacja: interfejs, transkrypcja 16kHz na żywo oraz podpowiedzi telepromptera Copilot dostosowują się natychmiast.',
  },
};

export function LangDropdown({ align = 'right' }: LangDropdownProps) {
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<PopoverLayout | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const keyboardModeRef = useRef(false);
  const focusFrameRef = useRef<number | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const copyKey: 'en' | 'ua' | 'pl' = locale === 'ua' ? 'ua' : locale === 'pl' ? 'pl' : 'en';
  const copy = DROPDOWN_COPY[copyKey];

  const computePopoverLayout = useCallback((): PopoverLayout | null => {
    const wrapper = ref.current;
    if (!wrapper || typeof window === 'undefined') return null;

    const vw = document.documentElement.clientWidth || window.innerWidth;
    const isDesktop = vw >= 640;
    const margin = isDesktop ? 16 : 12;

    let minX = margin;
    let maxX = vw - margin;

    let cur: HTMLElement | null = wrapper.parentElement;
    while (cur && cur !== document.documentElement && cur !== document.body) {
      const cs = getComputedStyle(cur);
      if (
        cs.overflowX === 'hidden' ||
        cs.overflowX === 'clip' ||
        cs.overflow === 'hidden' ||
        cs.overflow === 'clip'
      ) {
        const ancRect = cur.getBoundingClientRect();
        minX = Math.max(minX, ancRect.left + 8);
        maxX = Math.min(maxX, ancRect.right - 8);
      }
      cur = cur.parentElement;
    }

    const availableWidth = Math.max(240, maxX - minX);
    const desiredWidth = isDesktop && availableWidth >= 480 ? 500 : 320;
    const cardWidth = Math.min(desiredWidth, availableWidth);

    const rect = wrapper.getBoundingClientRect();
    const triggerCenter = rect.left + rect.width / 2;
    const naturalLeft = align === 'right' ? rect.right - cardWidth : rect.left;
    const maxLeft = Math.max(minX, maxX - cardWidth);
    const clampedLeft = Math.max(minX, Math.min(naturalLeft, maxLeft));

    const relativeLeft = Math.round((clampedLeft - rect.left) * 100) / 100;
    const caretLeft =
      Math.round(Math.max(20, Math.min(cardWidth - 34, triggerCenter - clampedLeft - 7)) * 100) /
      100;

    return { left: relativeLeft, width: Math.round(cardWidth * 100) / 100, caretLeft };
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    const sync = () => setLayout(computePopoverLayout());
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [open, computePopoverLayout]);

  const showSideCard = layout ? layout.width >= 440 : true;

  useEffect(() => {
    return () => {
      if (focusFrameRef.current !== null) {
        cancelAnimationFrame(focusFrameRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        keyboardModeRef.current = false;
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        setOpen(false);
        if (focusFrameRef.current !== null) {
          cancelAnimationFrame(focusFrameRef.current);
        }
        focusFrameRef.current = requestAnimationFrame(() =>
          triggerRef.current?.focus({ preventScroll: true })
        );
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const currentMeta = LOCALE_META[locale as SupportedLocale] || LOCALE_META.en;

  return (
    <div
      className="relative"
      ref={ref}
      onPointerDown={() => {
        keyboardModeRef.current = false;
      }}
      onKeyDown={(e) => {
        if (
          e.key === 'Enter' ||
          e.key === ' ' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowUp' ||
          e.key === 'Tab'
        ) {
          keyboardModeRef.current = true;
        }
      }}
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) {
            setLayout(computePopoverLayout());
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        className={`gb-apple-pill inline-flex items-center gap-1 sm:gap-1.5 h-8 min-[375px]:h-9 sm:h-8 px-2 min-[375px]:px-2.5 sm:px-3 rounded-full text-xs font-medium cursor-pointer select-none ${
          open ? 'border-[var(--gb-border-highlight)] text-white' : 'text-zinc-200 hover:text-white'
        }`}
        title={copy.buttonTitle}
        aria-label={copy.buttonAria}
        aria-expanded={open}
        aria-controls="gb-lang-popover"
      >
        <Globe className="hidden sm:block w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
        <span className="font-mono text-xs uppercase tracking-wider">{locale}</span>
        <ChevronDown
          aria-hidden="true"
          className={`w-3 h-3 text-zinc-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id="gb-lang-popover"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            transition={prefersReducedMotion ? { duration: 0.01 } : APPLE_SPRING}
            style={layout ? { left: `${layout.left}px`, right: 'auto' } : undefined}
            className={`absolute top-full pt-3 z-[100] pointer-events-auto ${
              layout ? '' : align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            {/* High-Contrast Frosted Glass Card */}
            <div
              style={layout ? { width: `${layout.width}px` } : undefined}
              className="relative rounded-[24px] sm:rounded-[28px] bg-[#09090b]/96 backdrop-blur-lg border border-[var(--gb-border-subtle)] shadow-[0_30px_80px_rgba(0,0,0,0.92),inset_0_1px_0.5px_rgba(255,255,255,0.16)] p-4 sm:p-6 text-left overflow-hidden w-[min(320px,calc(100vw-1.5rem))] sm:w-[min(500px,calc(100vw-2rem))]"
            >
              {/* Pointing caret arrow */}
              <div
                aria-hidden="true"
                style={layout ? { left: `${layout.caretLeft}px`, right: 'auto' } : undefined}
                className={`absolute -top-[6px] w-3.5 h-3.5 rotate-45 bg-[#09090b] border-l border-t border-[var(--gb-border-subtle)] z-20 pointer-events-none ${
                  layout ? '' : align === 'right' ? 'right-7' : 'left-7'
                }`}
              />

              {/* Top iridescent prism ambient hairline */}
              <div
                aria-hidden="true"
                className="absolute top-0 left-1/4 right-1/4 h-[1px] gb-prism-hairline pointer-events-none"
              />

              <div className={`grid grid-cols-1 ${showSideCard ? 'sm:grid-cols-12' : ''} gap-5 items-stretch`}>
                {/* Left: Curated Fully-Translated Locales */}
                <div className={showSideCard ? 'sm:col-span-6' : ''}>
                  <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider mb-2.5 px-1 flex items-center justify-between">
                    <span>{copy.selectLanguage}</span>
                    <span className="text-zinc-400 font-sans">{copy.optionsLabel(CURATED_UI_LOCALES.length)}</span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {CURATED_UI_LOCALES.map((loc) => {
                      const meta = LOCALE_META[loc];
                      const isSelected = locale === loc;
                      return (
                        <button
                          key={loc}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={(e) => {
                            const shouldRestoreFocus = e.detail === 0 || keyboardModeRef.current;
                            setLocale(loc);
                            trackFunnelEvent('language_switched', { locale: loc });
                            setOpen(false);
                            if (shouldRestoreFocus) {
                              if (focusFrameRef.current !== null) {
                                cancelAnimationFrame(focusFrameRef.current);
                              }
                              focusFrameRef.current = requestAnimationFrame(() =>
                                triggerRef.current?.focus({ preventScroll: true })
                              );
                            }
                          }}
                          className={`group flex items-center gap-2.5 min-h-[46px] p-2 rounded-xl text-left transition-all cursor-pointer active:scale-[0.97] ${
                            isSelected
                              ? 'bg-white/[0.11] border border-[var(--gb-border-highlight)] text-white shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.2)]'
                              : 'hover:bg-white/[0.07] border border-transparent hover:border-[var(--gb-border-subtle)] text-zinc-300 hover:text-white'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/10 group-hover:border-[var(--gb-border-highlight)] flex items-center justify-center shrink-0 text-base shadow-sm transition-colors">
                            {meta.flag}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-semibold leading-tight flex items-center justify-between">
                              <span className="truncate">{meta.nativeName}</span>
                              {isSelected && (
                                <span
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full bg-[#00d294] shadow-[0_0_8px_rgba(0,210,148,0.85)] shrink-0 ml-1"
                                />
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-400 truncate font-mono mt-0.5">
                              {meta.name}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Focused Language & AI Status Card */}
                <div
                  className={`${
                    showSideCard ? 'hidden sm:flex sm:col-span-6' : 'hidden'
                  } flex-col justify-between p-4 rounded-2xl gb-iridescent-card bg-[#050507] border border-[var(--gb-border-subtle)] shadow-inner`}
                >
                  <div className="space-y-3">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/30 text-[10px] font-mono font-bold text-emerald-200 uppercase tracking-wider">
                      <span className="w-2 h-2 rounded-full bg-[#00d294] animate-pulse motion-reduce:animate-none" aria-hidden="true" />
                      <span>{copy.livePill}</span>
                    </div>

                    <div>
                      <h4 className="font-semibold text-sm text-white leading-tight flex items-center gap-2">
                        <span className="text-lg">{currentMeta.flag}</span>
                        <span>{currentMeta.nativeName}</span>
                      </h4>
                      <div className="text-[11px] text-zinc-400 font-mono mt-0.5">
                        {currentMeta.name} · {locale.toUpperCase()}
                      </div>
                    </div>

                    <p className="text-xs text-zinc-300 leading-relaxed font-normal">
                      {copy.cardDesc}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--gb-border-subtle)] mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-zinc-400">STT ENGINE</span>
                      <span className="text-zinc-200">Deepgram Nova-3</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-zinc-400">LATENCY</span>
                      <span className="text-emerald-300 font-semibold">~300ms–1.2s TTFT</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-zinc-400">MODEL</span>
                      <span className="text-zinc-200">Gemini 3.8 Flash</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
