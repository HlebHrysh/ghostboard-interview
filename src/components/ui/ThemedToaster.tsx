"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  getTheme,
  subscribeThemeSync,
  syncThemeDom,
} from "@/components/singularity/theme";
import { useTheme } from "@/components/singularity/useTheme";

const SonnerToaster = dynamic(
  () => import("sonner").then((m) => m.Toaster),
  { ssr: false }
);

export function ThemedToaster() {
  const pathname = usePathname();
  const theme = useTheme();

  useEffect(() => {
    syncThemeDom(getTheme());
    return subscribeThemeSync();
  }, []);

  useEffect(() => {
    syncThemeDom(getTheme());
    const raf = window.requestAnimationFrame(() => syncThemeDom(getTheme()));
    return () => window.cancelAnimationFrame(raf);
  }, [pathname]);

  return (
    <SonnerToaster
      theme={theme}
      position="bottom-right"
      closeButton
      richColors
      toastOptions={{
        className: "gb-iridescent-card backdrop-blur-md",
        style: {
          background: "var(--sg-glass-strong)",
          borderColor: "var(--gb-border-highlight)",
          color: "var(--gb-text-primary)",
        },
      }}
    />
  );
}
