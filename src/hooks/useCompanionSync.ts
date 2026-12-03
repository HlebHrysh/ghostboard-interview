export interface CompanionSyncControllerOptions {
  fetchSync: () => Promise<void>;
  connectSse: (callbacks: {
    onOpen: () => void;
    onError: () => void;
  }) => Promise<(() => void) | null>;
  isDocumentHidden?: () => boolean;
  fallbackPollIntervalMs?: number;
  sseConnectGraceMs?: number;
}

export interface CompanionSyncController {
  start: () => void;
  onVisibilityChange: (visible: boolean) => void;
  dispose: () => void;
  isSseConnected: () => boolean;
  isFallbackPollingActive: () => boolean;
}

export function createCompanionSyncController({
  fetchSync,
  connectSse,
  isDocumentHidden = () => typeof document !== 'undefined' && Boolean(document.hidden),
  fallbackPollIntervalMs = 1200,
  sseConnectGraceMs = 1500,
}: CompanionSyncControllerOptions): CompanionSyncController {
  let disposed = false;
  let started = false;
  let sseConnected = false;
  let pollInFlight = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;
  let sseCleanup: (() => void) | null = null;

  const clearGraceTimer = () => {
    if (graceTimer !== null) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
  };

  const stopFallbackPolling = () => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const runFetch = async () => {
    if (disposed || pollInFlight) return;
    pollInFlight = true;
    try {
      await fetchSync();
    } catch {
      // Non-fatal; fallback polling / reconnect handles transient failures
    } finally {
      pollInFlight = false;
    }
  };

  const startFallbackPolling = () => {
    if (disposed || sseConnected || pollTimer !== null) return;
    pollTimer = setInterval(() => {
      if (disposed || sseConnected || isDocumentHidden()) return;
      void runFetch();
    }, fallbackPollIntervalMs);
  };

  const handleOpen = () => {
    if (disposed) return;
    sseConnected = true;
    clearGraceTimer();
    stopFallbackPolling();
  };

  const handleError = () => {
    if (disposed) return;
    sseConnected = false;
    clearGraceTimer();
    startFallbackPolling();
  };

  return {
    start() {
      if (started || disposed) return;
      started = true;

      // Hydrate initial state once immediately on mount
      void runFetch();

      // Only fall back to polling if SSE has not opened within the grace window
      graceTimer = setTimeout(() => {
        graceTimer = null;
        if (!disposed && !sseConnected) {
          startFallbackPolling();
        }
      }, sseConnectGraceMs);

      void Promise.resolve(
        connectSse({
          onOpen: handleOpen,
          onError: handleError,
        })
      )
        .then((cleanup) => {
          if (disposed) {
            cleanup?.();
            return;
          }
          sseCleanup = cleanup;
          if (!cleanup && !sseConnected) {
            clearGraceTimer();
            startFallbackPolling();
          }
        })
        .catch(() => {
          if (!disposed && !sseConnected) {
            clearGraceTimer();
            startFallbackPolling();
          }
        });
    },
    onVisibilityChange(visible: boolean) {
      if (disposed || !visible || sseConnected) return;
      void runFetch();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearGraceTimer();
      stopFallbackPolling();
      if (sseCleanup) {
        try {
          sseCleanup();
        } catch {}
        sseCleanup = null;
      }
    },
    isSseConnected: () => sseConnected,
    isFallbackPollingActive: () => pollTimer !== null,
  };
}
