"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Toaster } from "sonner";
import {
  getTheme,
  subscribeThemeSync,
  syncThemeDom,
} from "@/components/singularity/theme";
import { useTheme } from "@/components/singularity/useTheme";

export function ThemedToaster() {
  const pathname = usePathname();
  const theme = useTheme();

  useEffect(() => {
    syncThemeDom(getTheme());
    return subscribeThemeSync();
  }, []);

  useEffect(() => {
    syncThemeDom(getTheme());
  }, [pathname]);

  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      closeButton
      richColors
      toastOptions={{
        className: "gb-iridescent-card backdrop-blur-2xl",
        style: {
          background: "var(--sg-glass-strong)",
          borderColor: "var(--gb-border-highlight)",
          color: "var(--gb-text-primary)",
        },
      }}
    />
  );
}
