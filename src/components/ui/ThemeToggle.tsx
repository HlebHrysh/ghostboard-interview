"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import {
  getTheme,
  subscribeThemeSync,
  syncThemeDom,
  toggleTheme,
} from "@/components/singularity/theme";
import { useTheme } from "@/components/singularity/useTheme";

export function ThemeToggle() {
  const theme = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    syncThemeDom(getTheme());
    return subscribeThemeSync();
  }, []);

  const reduceMotion = mounted && Boolean(prefersReducedMotion);
  const dark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      aria-pressed={!dark}
      title={dark ? "Light theme" : "Dark theme"}
      className="gb-apple-pill h-8 w-8 min-[375px]:h-9 min-[375px]:w-9 sm:h-8 sm:w-8 rounded-full text-zinc-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer hover:scale-105 active:scale-[0.93] motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/85"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={dark ? "sun" : "moon"}
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.72, rotate: -24 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, rotate: 24 }}
          transition={reduceMotion ? { duration: 0.01 } : { duration: 0.16, ease: "easeOut" }}
          className="inline-flex items-center justify-center"
        >
          {dark ? (
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
