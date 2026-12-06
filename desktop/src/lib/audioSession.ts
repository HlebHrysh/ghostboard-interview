/**
 * Audio session control shared by the Office (launch, soundcheck) and the HUD (live mode switch).
 *
 * Strict isolation contract:
 *  - `interviewer`  -> source `loopback`: the microphone stream is never opened;
 *  - `dual`         -> source `dual`: loopback = [Інтерв'юер] (triggers AI), mic = [Ви] (log only);
 *  - `mic`          -> source `mic`: single room microphone (speakerphone / loudspeaker tests).
 */

import { useEffect, useState } from 'react';
import {
  emitTauriEvent,
  listenTauriEvent,
  setListenMode,
  startAudioCaptureDetailed,
  stopAudioCapture,
} from './tauriBridge';
import type { DesktopSettings, ListenMode } from './desktopSettings';

export const AUDIO_STATUS_KEY = 'gb_audio_status';
export const AUDIO_STATUS_EVENT = 'gb:audio-status';

export interface AudioStatus {
  ok: boolean;
  mode: ListenMode;
  error?: string;
  at: number;
  /** Device/language signature; lets a second window skip a redundant restart of identical capture. */
  sig?: string;
}

export const LISTEN_MODE_META: Record<
  ListenMode,
  { source: 'loopback' | 'dual' | 'mic'; native: 'interviewer_only' | 'both' | 'mic_only'; short: string; badge: string }
> = {
  interviewer: { source: 'loopback', native: 'interviewer_only', short: "Інтерв'юер", badge: "Тільки Інтерв'юер" },
  dual: { source: 'dual', native: 'both', short: '2 канали', badge: '2 Канали (Loopback + Mic)' },
  mic: { source: 'mic', native: 'mic_only', short: 'Мікрофон', badge: 'Тільки Мікрофон' },
};

export const LISTEN_MODE_ORDER: ListenMode[] = ['interviewer', 'dual', 'mic'];

function persistStatus(status: AudioStatus): void {
  try {
    localStorage.setItem(AUDIO_STATUS_KEY, JSON.stringify(status));
  } catch {
    /* ignore */
  }
  void emitTauriEvent(AUDIO_STATUS_EVENT, status);
}

/**
 * (Re)starts native capture for `mode` with the user's explicit devices. Always stops first so a
 * previously running source set can never leak into the new isolation mode.
 */
const DEDUPE_WINDOW_MS = 10_000;
let inflight: { sig: string; promise: Promise<AudioStatus> } | null = null;

export async function startListening(
  settings: Pick<DesktopSettings, 'listenMode' | 'loopbackDevice' | 'micDevice' | 'sttLanguage'>,
  modeOverride?: ListenMode,
  opts?: { force?: boolean }
): Promise<AudioStatus> {
  const mode = modeOverride ?? settings.listenMode;
  const meta = LISTEN_MODE_META[mode];
  const loopbackDevice = mode === 'mic' ? null : settings.loopbackDevice;
  const micDevice = mode === 'interviewer' ? null : settings.micDevice;
  const sig = JSON.stringify([mode, loopbackDevice, micDevice, settings.sttLanguage]);

  if (!opts?.force) {
    // Same window: join the start already in flight.
    if (inflight && inflight.sig === sig) return inflight.promise;
    // Other window (Office -> HUD hand-off): identical capture was just started, don't restart it.
    const prev = readStoredStatus();
    if (prev?.ok && prev.sig === sig && Date.now() - prev.at < DEDUPE_WINDOW_MS) return prev;
  }

  const promise = (async () => {
    await stopAudioCapture().catch(() => false);
    await setListenMode(meta.native).catch(() => meta.native);
    const res = await startAudioCaptureDetailed(meta.source, {
      loopbackDevice,
      micDevice,
      sttLanguage: settings.sttLanguage,
    });
    const status: AudioStatus = { ok: res.ok, mode, error: res.ok ? undefined : res.error, at: Date.now(), sig };
    persistStatus(status);
    return status;
  })();
  inflight = { sig, promise };
  try {
    return await promise;
  } finally {
    if (inflight?.promise === promise) inflight = null;
  }
}

export async function stopListening(): Promise<void> {
  await stopAudioCapture().catch(() => false);
  try {
    localStorage.removeItem(AUDIO_STATUS_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Live zero-dropout mode toggle: when switching between `interviewer` <-> `dual`
 * while capture is already running, asks native Rust to attach/detach the candidate mic
 * without stopping the warm loopback stream.
 */
export async function switchListenModeLive(
  settings: Pick<DesktopSettings, 'listenMode' | 'loopbackDevice' | 'micDevice' | 'sttLanguage'>,
  nextMode: ListenMode
): Promise<AudioStatus> {
  const prev = readStoredStatus();
  const isHotToggle =
    Boolean(prev?.ok) &&
    ((prev?.mode === 'interviewer' && nextMode === 'dual') ||
      (prev?.mode === 'dual' && nextMode === 'interviewer'));

  if (!isHotToggle) {
    return startListening(settings, nextMode, { force: true });
  }

  const meta = LISTEN_MODE_META[nextMode];
  const loopbackDevice = settings.loopbackDevice;
  const micDevice = nextMode === 'interviewer' ? null : settings.micDevice;
  const sig = JSON.stringify([nextMode, loopbackDevice, micDevice, settings.sttLanguage]);
  await setListenMode(meta.native).catch(() => meta.native);
  const status: AudioStatus = { ok: true, mode: nextMode, at: Date.now(), sig };
  persistStatus(status);
  return status;
}

function readStoredStatus(): AudioStatus | null {
  try {
    const raw = localStorage.getItem(AUDIO_STATUS_KEY);
    return raw ? (JSON.parse(raw) as AudioStatus) : null;
  } catch {
    return null;
  }
}

/** Live view of the last capture start result (written by whichever window started it). */
export function useAudioStatus(): AudioStatus | null {
  const [status, setStatus] = useState<AudioStatus | null>(() => readStoredStatus());
  useEffect(() => {
    const off = listenTauriEvent<AudioStatus>(AUDIO_STATUS_EVENT, (s) => setStatus(s));
    const onStorage = (e: StorageEvent) => {
      if (e.key === AUDIO_STATUS_KEY) setStatus(readStoredStatus());
    };
    window.addEventListener('storage', onStorage);
    return () => {
      off();
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return status;
}
