"use client";

import { useSyncExternalStore } from "react";
import type { Theme } from "./theme";

const listeners = new Set<() => void>();
let sharedObserver: MutationObserver | null = null;

function subscribe(cb: () => void) {
  if (typeof document === "undefined") return () => {};
  listeners.add(cb);
  if (!sharedObserver) {
    sharedObserver = new MutationObserver(() => {
      for (const listener of listeners) listener();
    });
    sharedObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && sharedObserver) {
      sharedObserver.disconnect();
      sharedObserver = null;
    }
  };
}

/** Reactive current theme (SSR-safe: renders "dark" on the server, corrects after hydration). */
export function useTheme(): Theme {
  return useSyncExternalStore<Theme>(
    subscribe,
    () => (typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "light" : "dark"),
    () => "dark"
  );
}
