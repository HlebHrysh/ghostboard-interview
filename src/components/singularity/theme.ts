export type Theme = "dark" | "light";

export function getTheme(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function resolveStoredOrSystemTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  try {
    const stored = localStorage.getItem("gb-theme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {}
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** Sync DOM attributes and all theme meta tags without modifying localStorage. */
export function syncThemeDom(next: Theme) {
  if (typeof document === "undefined") return;
  const d = document.documentElement;
  if (d.dataset.theme !== next) {
    d.dataset.theme = next;
  }
  const isDark = next === "dark";
  if (d.classList.contains("dark") !== isDark) {
    d.classList.toggle("dark", isDark);
  }
  const themeColor = next === "light" ? "#f5f5f7" : "#000000";
  document.querySelectorAll('meta[name="theme-color"]').forEach((el) => {
    if (el.getAttribute("content") !== themeColor) {
      el.setAttribute("content", themeColor);
    }
  });
  const colorScheme = next === "light" ? "light dark" : "dark light";
  document.querySelectorAll('meta[name="color-scheme"]').forEach((el) => {
    if (el.getAttribute("content") !== colorScheme) {
      el.setAttribute("content", colorScheme);
    }
  });
}

/** Apply + persist a theme synchronously across DOM state and meta tags. */
export function setTheme(next: Theme) {
  syncThemeDom(next);
  try {
    localStorage.setItem("gb-theme", next);
  } catch {}
}

export const toggleTheme = () => setTheme(getTheme() === "dark" ? "light" : "dark");

let activeSyncSubscribers = 0;
let teardownGlobalSync: (() => void) | null = null;

/**
 * Keep DOM + all <meta name="theme-color"> / <meta name="color-scheme"> tags synced
 * across OS matchMedia changes, cross-tab storage events, and <head> mutations.
 * Ref-counted so multiple mounted components share one set of global listeners.
 */
export function subscribeThemeSync(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  activeSyncSubscribers += 1;
  if (activeSyncSubscribers === 1) {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onSys = () => {
      try {
        const stored = localStorage.getItem("gb-theme");
        if (stored === "light" || stored === "dark") return;
      } catch {}
      syncThemeDom(mq.matches ? "light" : "dark");
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "gb-theme" || e.key === null) {
        syncThemeDom(resolveStoredOrSystemTheme());
      }
    };

    mq.addEventListener("change", onSys);
    window.addEventListener("storage", onStorage);

    let headObserver: MutationObserver | null = null;
    const w = window as Window & { __gbHeadThemeObs?: boolean };
    if (!w.__gbHeadThemeObs && typeof MutationObserver !== "undefined" && document.head) {
      w.__gbHeadThemeObs = true;
      headObserver = new MutationObserver((mutations) => {
        let shouldSync = false;
        for (let i = 0; i < mutations.length; i++) {
          const added = mutations[i].addedNodes;
          for (let j = 0; j < added.length; j++) {
            const node = added[j];
            if (node instanceof HTMLMetaElement && (node.name === "theme-color" || node.name === "color-scheme")) {
              shouldSync = true;
              break;
            }
          }
          if (shouldSync) break;
        }
        if (shouldSync) {
          syncThemeDom(getTheme());
        }
      });
      headObserver.observe(document.head, { childList: true });
    }

    teardownGlobalSync = () => {
      mq.removeEventListener("change", onSys);
      window.removeEventListener("storage", onStorage);
      if (headObserver) {
        headObserver.disconnect();
        w.__gbHeadThemeObs = false;
      }
    };
  }

  return () => {
    activeSyncSubscribers = Math.max(0, activeSyncSubscribers - 1);
    if (activeSyncSubscribers === 0 && teardownGlobalSync) {
      teardownGlobalSync();
      teardownGlobalSync = null;
    }
  };
}
