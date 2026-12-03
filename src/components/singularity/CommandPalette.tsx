"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Search, CornerDownLeft } from "lucide-react";
import { isCopilotPerformanceRoute } from "@/components/ui/GhostFx";
import { emitShockwave } from "./BlackHoleCanvas";
import { toggleTheme } from "./theme";

const DESTINATIONS = [
  { label: "Home", href: "/", hint: "Landing" },
  { label: "Interview HUD", href: "/interview", hint: "Live teleprompter" },
  { label: "Mock interview", href: "/mock-interview", hint: "Practice" },
  { label: "Cabinet", href: "/cabinet", hint: "Mission control" },
  { label: "Dashboard", href: "/dashboard", hint: "Sessions" },
  { label: "Pricing", href: "/pricing", hint: "Plans" },
  { label: "Download", href: "/download", hint: "Desktop & mobile" },
  { label: "Guide", href: "/guide", hint: "Documentation" },
  { label: "Settings", href: "/settings", hint: "Audio, keys, theme" },
  { label: "Profile", href: "/profile", hint: "Account" },
  { label: "Sign in", href: "/auth/login", hint: "Auth" },
  { label: "Create account", href: "/auth/signup", hint: "Auth" },
  { label: "Toggle theme", href: "#theme", hint: "Dark / Light" },
];

const APPLE_SPRING = { type: "spring" as const, stiffness: 350, damping: 28, mass: 0.6 };

/** ⌘K / Ctrl+K — the space-fold navigator. */
export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const skipOnCopilot = isCopilotPerformanceRoute(pathname);
  const prefersReducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? DESTINATIONS.filter((d) => `${d.label} ${d.hint} ${d.href}`.toLowerCase().includes(s)) : DESTINATIONS;
  }, [q]);

  useEffect(() => {
    if (skipOnCopilot) {
      setOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => {
          if (!o) prevFocus.current = document.activeElement as HTMLElement | null;
          return !o;
        });
        setQ("");
        setIdx(0);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [skipOnCopilot]);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
    else prevFocus.current?.focus?.();
  }, [open]);

  const go = (href: string) => {
    setOpen(false);
    if (href === "#theme") {
      toggleTheme();
      return;
    }
    emitShockwave(window.innerWidth / 2, window.innerHeight * 0.25);
    router.push(href);
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && items[idx]) {
      e.preventDefault();
      go(items[idx].href);
    }
  };

  const onDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const focusables = [inputRef.current, closeBtnRef.current].filter(
      (el): el is HTMLInputElement | HTMLButtonElement => Boolean(el)
    );
    if (focusables.length < 2) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === focusables[0] || !focusables.includes(active as HTMLInputElement | HTMLButtonElement)) {
        e.preventDefault();
        focusables[focusables.length - 1].focus();
      }
    } else if (active === focusables[focusables.length - 1] || !focusables.includes(active as HTMLInputElement | HTMLButtonElement)) {
      e.preventDefault();
      focusables[0].focus();
    }
  };

  if (skipOnCopilot) return null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-start justify-center sg-scrim bg-black/75 px-4 pt-[14vh] backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.01 : 0.15 }}
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            onKeyDown={onDialogKeyDown}
            className="gb-iridescent-card gb-apple-dock relative w-full max-w-lg overflow-hidden rounded-2xl bg-[#09090b]/95 border border-[rgba(176,199,217,0.2)] shadow-[0_30px_90px_rgba(0,0,0,0.92)] overscroll-contain"
            style={{ transformPerspective: 900, transformOrigin: "50% 0%" }}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { scaleY: 0.92, rotateX: -12, opacity: 0 }
            }
            animate={{ scaleY: 1, rotateX: 0, opacity: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { scaleY: 0.94, rotateX: -10, opacity: 0 }
            }
            transition={prefersReducedMotion ? { duration: 0.01 } : APPLE_SPRING}
          >
            {/* Top 1px Iridescent Prism Beam */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#3080ff]/60 via-[#00d294]/60 via-[#8d54ff]/60 to-transparent"
            />

            <div className="flex items-center gap-3 border-b border-[rgba(176,199,217,0.14)] px-4 focus-within:border-[rgba(215,239,248,0.35)] transition-colors">
              <Search className="h-4 w-4 text-zinc-400 shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => (setQ(e.target.value), setIdx(0))}
                onKeyDown={onInputKey}
                role="combobox"
                aria-label="Jump to…"
                aria-expanded="true"
                aria-controls="gb-cmdk-list"
                aria-activedescendant={items[idx] ? `gb-cmdk-${idx}` : undefined}
                placeholder="Jump to…"
                className="h-12 w-full bg-transparent text-base text-white placeholder:text-zinc-400 focus:outline-none border-none shadow-none focus:shadow-none"
              />
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close command palette"
                className="gb-apple-pill rounded-md px-2 py-1 font-mono text-[10px] text-zinc-300 hover:text-white cursor-pointer shrink-0"
              >
                ESC
              </button>
            </div>
            <ul id="gb-cmdk-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2 overscroll-contain custom-scrollbar">
              {items.length === 0 && (
                <li className="px-3 py-6 text-center text-sm text-zinc-400">
                  Nothing in this region of space.
                </li>
              )}
              {items.map((d, i) => (
                <li
                  key={d.href}
                  id={`gb-cmdk-${i}`}
                  role="option"
                  aria-selected={i === idx}
                  onMouseMove={() => setIdx(i)}
                  onClick={() => go(d.href)}
                  className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors border ${
                    i === idx
                      ? "bg-white/[0.1] border-[rgba(215,239,248,0.28)] text-white font-semibold shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.18)]"
                      : "border-transparent text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2 font-medium">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full shrink-0 transition-opacity ${
                        i === idx ? "bg-[#00d294] opacity-100" : "opacity-0"
                      }`}
                    />
                    <span className="truncate">{d.label}</span>
                  </span>
                  <span className={`flex min-w-0 items-center gap-2 text-xs ${i === idx ? "text-zinc-200" : "text-zinc-400"}`}>
                    <span className="truncate">{d.hint}</span>
                    {i === idx && <CornerDownLeft className="h-3 w-3 shrink-0" aria-hidden="true" />}
                  </span>
                </li>
              ))}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
