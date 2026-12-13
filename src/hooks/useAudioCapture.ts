import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { TabAudioCapture } from '@/lib/tabAudioCapture';
import type { CandidateProfile } from '@/components/CandidateProfileModal';

export type AudioCaptureMode = 'interviewer_only' | 'both_split' | 'mic_only';

export const INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS = 450;

export interface TranscriptSyncDispatcher {
  push: (text: string, isFinal: boolean, speechFinal: boolean) => void;
  cancel: () => void;
  reset: () => void;
}

export function createTranscriptSyncDispatcher(
  sendFn: (text: string) => void,
  debounceMs = INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS
): TranscriptSyncDispatcher {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingText: string | null = null;
  let lastSentText = '';

  const clearPendingTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    push(text: string, isFinal: boolean, speechFinal: boolean) {
      const trimmed = (text || '').trim();
      if (!trimmed) return;

      if (isFinal || speechFinal) {
        clearPendingTimer();
        pendingText = null;
        if (trimmed !== lastSentText) {
          lastSentText = trimmed;
          sendFn(trimmed);
        }
        return;
      }

      if (trimmed === lastSentText) {
        clearPendingTimer();
        pendingText = null;
        return;
      }

      pendingText = trimmed;
      clearPendingTimer();
      timer = setTimeout(() => {
        timer = null;
        const nextToSend = pendingText;
        pendingText = null;
        if (nextToSend && nextToSend !== lastSentText) {
          lastSentText = nextToSend;
          sendFn(nextToSend);
        }
      }, debounceMs);
    },
    cancel() {
      clearPendingTimer();
      pendingText = null;
    },
    reset() {
      clearPendingTimer();
      pendingText = null;
      lastSentText = '';
    },
  };
}

interface UseAudioCaptureOptions {
  locale?: string;
  speechLanguageRef: React.MutableRefObject<string>;
  triggerModeRef: React.MutableRefObject<'auto' | 'enter'>;
  userPlanRef: React.MutableRefObject<'free' | 'pro' | 'lifetime'>;
  onLiveTranscript: (text: string, isFinal: boolean, speechFinal: boolean, speaker?: 'interviewer' | 'candidate') => void;
  onUtteranceEnd?: () => void;
  setShowTrialLimitModal: (val: boolean) => void;
  onTrialLimitReached?: (reason?: 'time' | 'questions') => void;
  sessionDuration: number;
  setSessionDuration: (val: number) => void;
  candidateProfileRef?: React.MutableRefObject<CandidateProfile>;
  /** When false, RMS/VU levels stay in volumeRef + ghostboard:audio_volume events without triggering React state re-renders */
  trackVolumeInState?: boolean;
  /** When false, interim/live transcript updates notify leaf subscribers & refs without re-rendering parent state */
  trackTranscriptInState?: boolean;
  /** When false, 1Hz session duration ticks notify leaf subscribers & ref without re-rendering parent state */
  trackDurationInState?: boolean;
}

function getAudioCaptureStrings(locale?: string) {
  const isUa = locale === 'ua' || locale === 'uk';
  return isUa
    ? {
        micEnableWarning: 'Не вдалося увімкнути мікрофон. Перевірте дозволи браузера.',
        micDisconnected: 'Мікрофон відключено. Перевірте пристрій/дозволи браузера і натисніть Start для відновлення.',
        tabDisconnected: 'Захоплення звуку вкладки зупинено. Натисніть Start, щоб знову обрати вкладку або мікрофон.',
        pickTabHint: 'Оберіть вкладку зустрічі (Google Meet / Zoom / YouTube) у вікні браузера',
        trialTenSecLeft: '⏳ Залишилося 10 секунд безкоштовного демо-тесту!',
        connectErrorFallback: 'Не вдалося підключитися до звуку. Перевірте дозволи.',
        startingCapture: 'Запуск захоплення аудіо...',
        reconnectingStt: 'Перезапуск зʼєднання з Deepgram STT...',
        repickTabAudio: 'Оберіть вкладку зустрічі з увімкненим аудіо...',
      }
    : {
        micEnableWarning: 'Could not enable microphone. Check browser permissions.',
        micDisconnected: 'Microphone disconnected. Check your device or browser permissions and press Start to resume.',
        tabDisconnected: 'Tab audio capture stopped. Press Start to re-select a meeting tab or microphone.',
        pickTabHint: 'Select your meeting tab (Google Meet / Zoom / Teams) in the browser picker',
        trialTenSecLeft: '⏳ 10 seconds remaining in your free demo session!',
        connectErrorFallback: 'Failed to connect audio capture. Check browser permissions.',
        startingCapture: 'Starting audio capture...',
        reconnectingStt: 'Reconnecting to Deepgram STT...',
        repickTabAudio: 'Select a meeting tab with tab audio enabled...',
      };
}

export function useAudioCapture({
  locale = 'ua',
  speechLanguageRef,
  triggerModeRef,
  userPlanRef,
  onLiveTranscript,
  onUtteranceEnd,
  setShowTrialLimitModal,
  onTrialLimitReached,
  sessionDuration,
  setSessionDuration,
  candidateProfileRef,
  trackVolumeInState = true,
  trackTranscriptInState = true,
  trackDurationInState = true,
}: UseAudioCaptureOptions) {
  const strings = useMemo(() => getAudioCaptureStrings(locale), [locale]);
  const stringsRef = useRef(strings);
  stringsRef.current = strings;
  const [isCapturing, setIsCapturing] = useState(false);
  const [liveVolume, setLiveVolume] = useState<number>(0);
  const [interviewerVolume, setInterviewerVolume] = useState<number>(0);
  const [candidateVolume, setCandidateVolume] = useState<number>(0);
  const trackVolumeInStateRef = useRef<boolean>(trackVolumeInState);
  trackVolumeInStateRef.current = trackVolumeInState;
  const trackTranscriptInStateRef = useRef<boolean>(trackTranscriptInState);
  trackTranscriptInStateRef.current = trackTranscriptInState;
  const trackDurationInStateRef = useRef<boolean>(trackDurationInState);
  trackDurationInStateRef.current = trackDurationInState;

  const volumeRef = useRef<{ volume: number; interviewer: number; candidate: number }>({
    volume: 0,
    interviewer: 0,
    candidate: 0,
  });
  const [sttStatus, setSttStatus] = useState<'connected' | 'reconnecting' | 'idle' | 'disconnected'>('idle');
  const [hasTabAudio, setHasTabAudio] = useState<boolean>(true);
  const [liveTranscriptState, setLiveTranscriptState] = useState<string>('');
  const [candidateLiveTranscriptState, setCandidateLiveTranscriptState] = useState<string>('');
  const liveTranscriptRef = useRef<string>('');
  const candidateLiveTranscriptRef = useRef<string>('');
  const sessionDurationRef = useRef<number>(sessionDuration);
  sessionDurationRef.current = sessionDuration;

  const transcriptListenersRef = useRef<Set<() => void>>(new Set());
  const durationListenersRef = useRef<Set<() => void>>(new Set());

  const subscribeLiveTranscripts = useCallback((listener: () => void) => {
    transcriptListenersRef.current.add(listener);
    return () => {
      transcriptListenersRef.current.delete(listener);
    };
  }, []);

  const subscribeSessionDuration = useCallback((listener: () => void) => {
    durationListenersRef.current.add(listener);
    return () => {
      durationListenersRef.current.delete(listener);
    };
  }, []);

  const notifyTranscriptListeners = useCallback(() => {
    transcriptListenersRef.current.forEach((cb) => cb());
  }, []);

  const setLiveTranscript = useCallback(
    (next: React.SetStateAction<string>) => {
      const resolved = typeof next === 'function' ? next(liveTranscriptRef.current) : next;
      if (resolved === liveTranscriptRef.current) return;
      liveTranscriptRef.current = resolved;
      notifyTranscriptListeners();
      if (trackTranscriptInStateRef.current) {
        setLiveTranscriptState(resolved);
      }
    },
    [notifyTranscriptListeners]
  );

  const setCandidateLiveTranscript = useCallback(
    (next: React.SetStateAction<string>) => {
      const resolved = typeof next === 'function' ? next(candidateLiveTranscriptRef.current) : next;
      if (resolved === candidateLiveTranscriptRef.current) return;
      candidateLiveTranscriptRef.current = resolved;
      notifyTranscriptListeners();
      if (trackTranscriptInStateRef.current) {
        setCandidateLiveTranscriptState(resolved);
      }
    },
    [notifyTranscriptListeners]
  );

  // Sync imperative transcript refs when a modal opts into React state tracking
  useEffect(() => {
    if (trackTranscriptInState) {
      setLiveTranscriptState(liveTranscriptRef.current);
      setCandidateLiveTranscriptState(candidateLiveTranscriptRef.current);
    }
  }, [trackTranscriptInState]);

  const [candidateSpeechHistory, setCandidateSpeechHistory] = useState<Array<{ id: string; text: string; timestamp: number }>>([]);
  
  // Audio source: 'tab' (Meeting tab + mic mix) vs 'mic' (Microphone only)
  const [audioSource, setAudioSourceState] = useState<'tab' | 'mic'>('tab');
  const audioSourceRef = useRef<'tab' | 'mic'>('tab');

  // Strict Audio Channel Isolation mode: always starts on 'interviewer_only' (mic off, display-only when enabled)
  const [audioMode, setAudioModeState] = useState<AudioCaptureMode>('interviewer_only');
  const audioModeRef = useRef<AudioCaptureMode>('interviewer_only');

  const setAudioMode = useCallback(async (mode: AudioCaptureMode) => {
    setAudioModeState(mode);
    audioModeRef.current = mode;
    try {
      localStorage.setItem('ghostboard_audio_mode', mode);
    } catch {}
    if (mode === 'interviewer_only') {
      tabCaptureRef.current?.disableMicrophone();
      setCandidateVolume(0);
      setCandidateLiveTranscript('');
      return true;
    }
    if (mode === 'both_split' && isCapturingRef.current && tabCaptureRef.current) {
      const ok = await tabCaptureRef.current.enableMicrophone();
      if (!ok) {
        setAudioModeState('interviewer_only');
        audioModeRef.current = 'interviewer_only';
        toast.warning(stringsRef.current.micEnableWarning);
        return false;
      }
    }
    return true;
  }, [setCandidateLiveTranscript]);

  const toggleCandidateMic = useCallback(async () => {
    const next: AudioCaptureMode =
      audioModeRef.current === 'both_split' ? 'interviewer_only' : 'both_split';
    return setAudioMode(next);
  }, [setAudioMode]);

  const setAudioSource = useCallback((src: 'tab' | 'mic') => {
    setAudioSourceState(src);
    audioSourceRef.current = src;
    try {
      localStorage.setItem('ghostboard_audio_source', src);
    } catch {}
    if (src === 'mic') {
      void setAudioMode('mic_only');
    } else if (audioModeRef.current === 'mic_only') {
      void setAudioMode('interviewer_only');
    }
  }, [setAudioMode]);

  const isCapturingRef = useRef<boolean>(false);
  const captureEpochRef = useRef<number>(0);
  const tabCaptureRef = useRef<TabAudioCapture | null>(null);
  const deepgramTokenRef = useRef<{ key: string; expiresAt: number } | null>(null);
  const inFlightTokenFetchRef = useRef<Promise<string> | null>(null);
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null);

  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const candidateSilenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const sessionStartTimeRef = useRef<number>(0);
  const sessionTimerRef = useRef<NodeJS.Timeout | null>(null);
  const warnedAboutLimitRef = useRef<boolean>(false);
  const lastVolUpdateRef = useRef<number>(0);

  const transcriptSyncRef = useRef<TranscriptSyncDispatcher | null>(null);
  if (!transcriptSyncRef.current) {
    transcriptSyncRef.current = createTranscriptSyncDispatcher((trimmed) => {
      if (!isCapturingRef.current) return;
      fetch('/api/ai/interview-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'LIVE_TRANSCRIPT', text: trimmed }),
      }).catch(() => {});
    }, INTERIM_TRANSCRIPT_SYNC_DEBOUNCE_MS);
  }

  const getDynamicDeepgramKey = useCallback(async (): Promise<string> => {
    const now = Date.now();
    if (deepgramTokenRef.current && deepgramTokenRef.current.expiresAt > now + 15_000) {
      return deepgramTokenRef.current.key;
    }

    if (inFlightTokenFetchRef.current) {
      return inFlightTokenFetchRef.current;
    }

    const fetchPromise = (async (): Promise<string> => {
      try {
        const res = await fetch('/api/ai/deepgram', {
          method: 'GET',
          cache: 'no-store',
          headers: { 'x-ghostboard-client': 'studio-session' },
        });
        if (!res.ok) {
          deepgramTokenRef.current = null;
          return '';
        }
        const data = (await res.json().catch(() => null)) as { apiKey?: string; ttlSeconds?: number } | null;
        const clean = (data?.apiKey || '').trim().replace(/^["']|["']$/g, '');
        if (!clean) {
          deepgramTokenRef.current = null;
          return '';
        }
        const ttlMs =
          typeof data?.ttlSeconds === 'number' && data.ttlSeconds > 0
            ? Math.min(60_000, data.ttlSeconds * 1000)
            : 60_000;
        deepgramTokenRef.current = {
          key: clean,
          expiresAt: Date.now() + ttlMs,
        };
        return clean;
      } catch (e) {
        console.warn('[useAudioCapture] Dynamic Deepgram key fetch error:', e);
        deepgramTokenRef.current = null;
        return '';
      } finally {
        inFlightTokenFetchRef.current = null;
      }
    })();

    inFlightTokenFetchRef.current = fetchPromise;
    return fetchPromise;
  }, []);

  // 1. Purge any legacy persisted Deepgram keys from browser storage and pre-fetch an ephemeral in-memory token
  // Pre-fetching is crucial so getDisplayMedia() never gets blocked by network latency!
  useEffect(() => {
    try {
      const savedSrc = localStorage.getItem('ghostboard_audio_source');
      if (savedSrc === 'mic' || savedSrc === 'tab') {
        setAudioSourceState(savedSrc);
        audioSourceRef.current = savedSrc;
      }
      sessionStorage.removeItem('ghostboard_deepgram_token');
      localStorage.removeItem('ghostboard_deepgram_api_key');
    } catch {}

    void getDynamicDeepgramKey();
  }, [getDynamicDeepgramKey]);

  // 2. Listen for cross-OS audio events dispatched by TabAudioCapture
  useEffect(() => {
    const handleAudioToast = (e: Event) => {
      const detail = (e as CustomEvent<{ type?: string; message?: string }>).detail;
      if (!detail) return;
      if (detail.type === 'warning') {
        toast.warning(detail.message || '', { duration: 6000 });
      } else if (detail.type === 'info') {
        toast.info(detail.message || '', { duration: 4000 });
      }
    };
    const handleTabAudioStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ hasTabAudio?: boolean }>).detail;
      if (typeof detail?.hasTabAudio === 'boolean') {
        setHasTabAudio(detail.hasTabAudio);
      }
    };
    const handleAudioDisconnected = (e: Event) => {
      const reason = (e as CustomEvent<{ reason?: 'tab' | 'mic' }>).detail?.reason;
      if (!isCapturingRef.current) return;
      captureEpochRef.current++;
      if (tabCaptureRef.current) {
        tabCaptureRef.current.stopCapture();
        tabCaptureRef.current = null;
      }
      if (wakeLockRef.current) {
        const sentinel = wakeLockRef.current;
        wakeLockRef.current = null;
        void sentinel.release?.().catch(() => {});
      }
      isCapturingRef.current = false;
      transcriptSyncRef.current?.reset();
      setIsCapturing(false);
      setSttStatus('disconnected');
      setLiveVolume(0);
      setInterviewerVolume(0);
      setCandidateVolume(0);
      if (sessionTimerRef.current) {
        clearInterval(sessionTimerRef.current);
        sessionTimerRef.current = null;
      }
      toast.error(
        reason === 'mic'
          ? stringsRef.current.micDisconnected
          : stringsRef.current.tabDisconnected,
        { id: 'audio-disconnected-toast', duration: 6000 }
      );
    };
    window.addEventListener('ghostboard:audio_toast', handleAudioToast as EventListener);
    window.addEventListener('ghostboard:tab_audio_status', handleTabAudioStatus as EventListener);
    window.addEventListener('ghostboard:audio_disconnected', handleAudioDisconnected as EventListener);
    return () => {
      window.removeEventListener('ghostboard:audio_toast', handleAudioToast as EventListener);
      window.removeEventListener('ghostboard:tab_audio_status', handleTabAudioStatus as EventListener);
      window.removeEventListener('ghostboard:audio_disconnected', handleAudioDisconnected as EventListener);
    };
  }, []);

  const requestWakeLock = async (epoch: number) => {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        const sentinel = await (navigator as unknown as {
          wakeLock: { request: (type: string) => Promise<{ release?: () => Promise<void> }> };
        }).wakeLock.request('screen');
        if (captureEpochRef.current !== epoch || !isCapturingRef.current) {
          await sentinel?.release?.().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
      }
    } catch {}
  };

  const handleSttStatusChange = (st: 'connected' | 'reconnecting' | 'idle' | 'disconnected') => {
    setSttStatus(st);
    if (isCapturingRef.current) {
      fetch('/api/ai/interview-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SET_STT_STATUS', sttStatus: st }),
      }).catch(() => {});
    }
  };

  const stopCapture = useCallback(() => {
    captureEpochRef.current++;
    isCapturingRef.current = false;
    transcriptSyncRef.current?.reset();
    inFlightTokenFetchRef.current = null;
    setIsCapturing(false);
    setLiveVolume(0);
    setInterviewerVolume(0);
    setCandidateVolume(0);
    setSttStatus('idle');
    setLiveTranscript('');
    setCandidateLiveTranscript('');

    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    if (candidateSilenceTimeoutRef.current) {
      clearTimeout(candidateSilenceTimeoutRef.current);
      candidateSilenceTimeoutRef.current = null;
    }

    if (wakeLockRef.current) {
      const sentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      void sentinel.release?.().catch(() => {});
    }

    if (tabCaptureRef.current) {
      try {
        tabCaptureRef.current.stopCapture();
      } catch (e) {
        console.warn('Error stopping tab capture:', e);
      }
      tabCaptureRef.current = null;
    }

    if (sessionTimerRef.current) {
      clearInterval(sessionTimerRef.current);
      sessionTimerRef.current = null;
    }

    fetch('/api/ai/interview-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'STATUS', isCapturing: false }),
    }).catch(() => {});
  }, [setCandidateLiveTranscript, setLiveTranscript]);

  useEffect(() => {
    return () => {
      stopCapture();
    };
  }, [stopCapture]);

  const startCapture = useCallback(async (sourceParam?: 'mic' | 'tab' | unknown) => {
    if (isCapturingRef.current || tabCaptureRef.current) {
      stopCapture();
    }

    const myEpoch = ++captureEpochRef.current;

    // Determine target source: in interviewer_only mode NEVER allow mic capture
    const requested: 'mic' | 'tab' =
      sourceParam === 'mic' ? 'mic' :
      sourceParam === 'tab' ? 'tab' :
      audioSourceRef.current;
    const source: 'mic' | 'tab' =
      audioModeRef.current === 'interviewer_only' ? 'tab' : requested;

    isCapturingRef.current = true;
    setIsCapturing(true);
    void requestWakeLock(myEpoch);

    if (source === 'tab') {
      toast.info(stringsRef.current.pickTabHint, { duration: 4000 });
    }

    const localTabCapture = new TabAudioCapture();
    tabCaptureRef.current = localTabCapture;

    try {
      // Strict Channel Isolation: If audioMode is 'interviewer_only', never request or attach the microphone!
      const shouldIncludeMic =
        audioModeRef.current !== 'interviewer_only' &&
        (source === 'mic' || audioModeRef.current === 'both_split' || audioModeRef.current === 'mic_only');

      const profile = candidateProfileRef?.current;
      const customStackOrCv: string[] = profile
        ? [
            ...(Array.isArray(profile.techStack) ? profile.techStack : []),
            profile.role,
            profile.cvContext,
            profile.customContext,
            profile.primaryStack,
          ].filter((s): s is string => Boolean(s))
        : [];

      const freshCachedKey =
        deepgramTokenRef.current && deepgramTokenRef.current.expiresAt > Date.now() + 15_000
          ? deepgramTokenRef.current.key
          : '';

      const captureResult = await localTabCapture.startCapture({
        source,
        includeMic: shouldIncludeMic,
        deepgramApiKey: freshCachedKey,
        getDeepgramApiKey: getDynamicDeepgramKey,
        speechLanguage: speechLanguageRef.current,
        customStackOrCv,
        onUtteranceEnd,
        onConnectionStateChange: handleSttStatusChange,
        onVolumeChange: (vol, candVol = 0) => {
          if (captureEpochRef.current !== myEpoch) return;
          volumeRef.current = { volume: Math.max(vol, candVol), interviewer: vol, candidate: candVol };
          if (!trackVolumeInStateRef.current) return;
          const now = Date.now();
          if (now - lastVolUpdateRef.current > 200) {
            lastVolUpdateRef.current = now;
            setLiveVolume(vol);
            setInterviewerVolume(vol);
            setCandidateVolume(candVol);
          }
        },
        onLiveTranscript: (text: string, isFinal: boolean, speechFinal: boolean, speaker = 'interviewer') => {
          if (captureEpochRef.current !== myEpoch) return;
          if (!text || !text.trim()) return;
          const trimmed = text.trim();
          if (speaker === 'candidate') {
            setCandidateLiveTranscript(trimmed);
            if (isFinal || speechFinal) {
              setCandidateSpeechHistory((prev) => [
                {
                  id: `cand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  text: trimmed,
                  timestamp: Date.now(),
                },
                ...prev.slice(0, 19),
              ]);
            }
            if (candidateSilenceTimeoutRef.current) clearTimeout(candidateSilenceTimeoutRef.current);
            candidateSilenceTimeoutRef.current = setTimeout(() => {
              setCandidateLiveTranscript('');
            }, 4500);
          } else {
            setLiveTranscript(trimmed);
            if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
            silenceTimeoutRef.current = setTimeout(() => {
              setLiveTranscript('');
            }, 6000);

            transcriptSyncRef.current?.push(trimmed, isFinal, speechFinal);
          }

          onLiveTranscript(trimmed, isFinal, speechFinal, speaker);
        },
      });

      // If user clicked stop or another startCapture superseded this one while permission dialog was open, abort cleanly
      if (captureEpochRef.current !== myEpoch || !isCapturingRef.current) {
        localTabCapture.stopCapture();
        if (tabCaptureRef.current === localTabCapture) {
          tabCaptureRef.current = null;
        }
        return;
      }

      setHasTabAudio(captureResult.hasTabAudio);

      fetch('/api/ai/interview-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'STATUS', isCapturing: true }),
      }).catch(() => {});

      sessionStartTimeRef.current = Date.now();
      warnedAboutLimitRef.current = false;
      if (sessionTimerRef.current) clearInterval(sessionTimerRef.current);
      sessionTimerRef.current = setInterval(() => {
        if (captureEpochRef.current !== myEpoch) return;
        const elapsed = Math.floor((Date.now() - sessionStartTimeRef.current) / 1000);
        sessionDurationRef.current = elapsed;
        durationListenersRef.current.forEach((cb) => cb());
        if (trackDurationInStateRef.current) {
          setSessionDuration(elapsed);
        }

        if (userPlanRef.current === 'free') {
          if (elapsed >= 890 && !warnedAboutLimitRef.current) {
            warnedAboutLimitRef.current = true;
            toast.warning(stringsRef.current.trialTenSecLeft);
          }
          if (elapsed >= 900) {
            stopCapture();
            onTrialLimitReached?.('time');
            setShowTrialLimitModal(true);
          }
        }
      }, 1000);
    } catch (err: unknown) {
      localTabCapture.stopCapture();
      if (captureEpochRef.current === myEpoch) {
        if (tabCaptureRef.current === localTabCapture) {
          tabCaptureRef.current = null;
        }
        stopCapture();
        toast.error((err as { message?: string })?.message || stringsRef.current.connectErrorFallback);
      }
    }
  }, [onLiveTranscript, onTrialLimitReached, onUtteranceEnd, setCandidateLiveTranscript, setLiveTranscript, setShowTrialLimitModal, setSessionDuration, stopCapture, userPlanRef, speechLanguageRef, candidateProfileRef, getDynamicDeepgramKey]);

  const handleManualReconnect = useCallback(() => {
    if (!isCapturingRef.current) {
      toast.info(stringsRef.current.startingCapture);
      startCapture();
      return;
    }
    toast.info(stringsRef.current.reconnectingStt);
    handleSttStatusChange('reconnecting');
    if (tabCaptureRef.current) {
      tabCaptureRef.current.reconnect();
    }
  }, [startCapture]);

  const repickTabAudio = useCallback(async () => {
    if (tabCaptureRef.current) {
      toast.info(stringsRef.current.repickTabAudio);
      const ok = await tabCaptureRef.current.repickTabAudio();
      if (ok) {
        setHasTabAudio(true);
      }
      return ok;
    }
    return false;
  }, []);

  const clearCandidateHistory = useCallback(() => {
    setCandidateSpeechHistory([]);
    setCandidateLiveTranscript('');
  }, [setCandidateLiveTranscript]);

  return {
    isCapturing,
    isCapturingRef,
    liveVolume,
    interviewerVolume,
    candidateVolume,
    volumeRef,
    sttStatus,
    hasTabAudio,
    liveTranscript: liveTranscriptState,
    liveTranscriptRef,
    setLiveTranscript,
    candidateLiveTranscript: candidateLiveTranscriptState,
    candidateLiveTranscriptRef,
    setCandidateLiveTranscript,
    subscribeLiveTranscripts,
    sessionDurationRef,
    subscribeSessionDuration,
    candidateSpeechHistory,
    clearCandidateHistory,
    repickTabAudio,
    silenceTimeoutRef,
    startCapture,
    stopCapture,
    handleManualReconnect,
    tabCaptureRef,
    audioSource,
    setAudioSource,
    audioMode,
    audioModeRef,
    setAudioMode,
    toggleCandidateMic,
  };
}
