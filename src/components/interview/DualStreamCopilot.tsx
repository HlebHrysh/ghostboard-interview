'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Eye } from 'lucide-react';
import { PaywallCard } from '@/components/ui/PaywallCard';
import { FREE_TRIAL_QUESTIONS } from '@/lib/plans';

import { useCopilotAI, stripControlTagsAndPartialDelimiters, isIgnoreControlResponse } from '@/hooks/useCopilotAI';
import { useAudioCapture } from '@/hooks/useAudioCapture';
import { InterviewQAItem } from '@/types/interview';
import { useScreenshotAI } from '@/hooks/useScreenshotAI';
import { useLocale } from '@/contexts/LocaleContext';
import { getHudTranslations } from '@/lib/hudI18n';
import { useDocumentPiP } from '@/hooks/useDocumentPiP';
import { DocumentPiPPrompter } from '@/components/interview/DocumentPiPPrompter';

import CandidateProfileModal, {
  CandidateProfile,
  getStoredCandidateProfile,
  DEFAULT_CANDIDATE_PROFILE,
} from '@/components/CandidateProfileModal';
import { StealthHistoryDrawer } from '@/components/interview/StealthHistoryDrawer';
import { getLuxTranslations } from '@/lib/luxI18n';
import { TrialLimitBanner } from '@/components/interview/TrialLimitModal';
import { CommandPalette, type PaletteCommand } from '@/components/interview/CommandPalette';
import { SoundCheckModal } from '@/components/interview/SoundCheckModal';
import { CompanionQRModal } from '@/components/interview/CompanionQRModal';
import { AudioSetupWizard } from '@/components/onboarding/AudioSetupWizard';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { cleanStreamText } from '@shared/answerParser';

import { HudTopBar } from '@/components/interview/hud/HudTopBar';
import { DialogueRail } from '@/components/interview/hud/DialogueRail';
import { AnswerStage } from '@/components/interview/hud/AnswerStage';
import { Launchpad } from '@/components/interview/hud/Launchpad';
import { ControlDeck } from '@/components/interview/hud/ControlDeck';


export type DualStreamCopilotProps = Record<string, never>;


const BRIDGE_PHRASES: Record<string, string[]> = {
  uk: [
    'Тут важливо розділити головний принцип роботи і практичні компроміси...',
    'Гарне питання. Давайте спочатку подивимося на базову механіку, а потім — на нюанси під навантаженням...',
    'Ключовий момент тут залежить від того, що для нас важливіше — менша затримка (latency) чи вища пропускна здатність...',
  ],
  en: [
    "Let's break this down into the core mechanism first, and then look at the key trade-offs...",
    'The key distinction here is between the protocol layer and how state or memory is managed underneath...',
    'The right choice depends on the workload — whether we optimize for lower tail latency or higher throughput...',
  ],
  ru: [
    'Здесь важно сначала разделить сам принцип работы, а потом уже говорить о компромиссах...',
    'Хороший вопрос. Если говорить простыми словами, то ключевое здесь — баланс между скоростью и надёжностью...',
    'Выбор решения тут напрямую зависит от нагрузки — что важнее: минимальная задержка или пропускная способность...',
  ],
};

const MAX_DIALOGUE_MESSAGES = 200;

export const DualStreamCopilot: React.FC<DualStreamCopilotProps> = () => {
  const router = useRouter();
  const { locale } = useLocale();
  const hudTranslations = useMemo(() => getHudTranslations(locale), [locale]);
  const hudT = hudTranslations.transcript;
  const hudAnswer = hudTranslations.answer;
  const hudToasts = hudTranslations.toasts;
  const luxT = useMemo(() => getLuxTranslations(locale), [locale]);

  // ── Document Picture-in-Picture Always-On-Top Window ──
  const { isSupported: isPiPSupported, isOpen: isPiPOpen, pipContainer, togglePiP, closePiP } = useDocumentPiP({
    title: 'Ghostboard Teleprompter · Always-on-Top',
  });

  // ── Emergency Bridge Mode Phrase State ──
  const [isBridgeActive, setIsBridgeActive] = useState(false);
  const [bridgePhrase, setBridgePhrase] = useState('');
  const bridgeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const copyTimerRef = useRef<NodeJS.Timeout | null>(null);

  // ── Shared session state (same model as the Classic HUD) ──
  const [sessionDuration, setSessionDuration] = useState(0);
  const liveSessionDurationRef = useRef<number>(0);
  const speechLanguageRef = useRef<string>('auto');
  const outputLanguageRef = useRef<string>('auto');
  const [aiLanguageMode, setAiLanguageMode] = useState<string>('auto');

  const handleAiLanguageChange = useCallback((mode: string) => {
    setAiLanguageMode(mode);
    outputLanguageRef.current = mode;
    try {
      localStorage.setItem('ghostboard_ai_language', mode);
      localStorage.setItem('ghostboard_output_language', mode);
    } catch {}
  }, []);

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isSoundCheckOpen, setIsSoundCheckOpen] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isCompanionQROpen, setIsCompanionQROpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAudioWizardOpen, setIsAudioWizardOpen] = useState(false);

  const [isFrozen, setIsFrozen] = useState(false);
  const isFrozenRef = useRef(false);
  const isConciseRef = useRef(false);
  const [triggerMode, setTriggerMode] = useState<'auto' | 'enter'>('auto');
  const triggerModeRef = useRef<'auto' | 'enter'>('auto');

  const [userPlan, setUserPlan] = useState<'free' | 'pro' | 'lifetime'>('free');
  const userPlanRef = useRef<'free' | 'pro' | 'lifetime'>('free');
  const [trialQuestionsUsed, setTrialQuestionsUsed] = useState(0);
  const [isPanicHidden, setIsPanicHidden] = useState(false);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [showTrialLimitModal, setShowTrialLimitModal] = useState(false);
  const [trialLimitReason, setTrialLimitReason] = useState<'questions' | 'time'>('questions');

  const sessionModeRef = useRef<'interview' | 'meeting'>('interview');

  const [candidateProfile, setCandidateProfile] = useState<CandidateProfile>(DEFAULT_CANDIDATE_PROFILE);
  const candidateProfileRef = useRef<CandidateProfile>(DEFAULT_CANDIDATE_PROFILE);
  const hudBroadcastRef = useRef<BroadcastChannel | null>(null);

  // ── Dual-stream specific UI state ──
  const [fontSize, setFontSize] = useState(20);
  const [isCodeExpanded, setIsCodeExpanded] = useState(true);
  const [mobileTab, setMobileTab] = useState<'hearing' | 'prompter'>('hearing');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const prompterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel('ghostboard_hud_channel');
      hudBroadcastRef.current = channel;
      return () => channel.close();
    }
  }, []);

  useEffect(() => {
    const handlePaywall = (e: Event) => {
      const reason = (e as CustomEvent<{ reason?: 'time' | 'questions' }>).detail?.reason;
      setTrialLimitReason(reason === 'time' ? 'time' : 'questions');
      setShowTrialLimitModal(true);
    };
    window.addEventListener('ghostboard:show_paywall', handlePaywall);
    return () => window.removeEventListener('ghostboard:show_paywall', handlePaywall);
  }, []);

  const listenIsolationRef = useRef<'interviewer_only' | 'both_split' | 'mic_only'>('interviewer_only');
  const msgSeqRef = useRef(0);
  const prevPrompterQaIdRef = useRef<string | null>(null);

  const {
    interviewQAs,
    setInterviewQAs,
    activeQAId,
    setActiveQAId,
    activeQAIdRef,
    pinnedQAIdRef,
    isViewingHistory,
    selectQA,
    returnToLive,
    handleUtteranceEnd,
    resetTurnState,
    isCopilotGenerating,
    processAggregatedQuestion,
    handleManualEnterTrigger,
    handleRefineQA,
    handleIncomingTranscript,
    pendingNewCount,
    setPendingNewCount,
    pendingNewCountRef,
    togglePillarCompletion,
    handleExplainLine,
    speculativeHitMap,
    patchingSlotMap,
  } = useCopilotAI({
    speechLanguageRef,
    outputLanguageRef,
    candidateProfileRef,
    isConciseRef,
    triggerModeRef,
    hudBroadcastRef,
    isFrozenRef,
    sessionModeRef,
    sessionDuration,
    sessionDurationRef: liveSessionDurationRef,
    listenModeRef: listenIsolationRef,
    userPlanRef,
  });

  const [dialogueMessages, setDialogueMessages] = useState<Array<{
    id: string;
    speaker: 'interviewer' | 'candidate';
    text: string;
    timestamp: number;
    qaId?: string;
    statusText?: string;
  }>>([]);

  const handleLiveTranscript = useCallback((
    text: string,
    isFinal: boolean,
    speechFinal: boolean,
    speaker: 'interviewer' | 'candidate' = 'interviewer'
  ) => {
    const clean = text.trim();
    const now = Date.now();
    const msgId = (isFinal || speechFinal) && clean
      ? `msg_${now}_${++msgSeqRef.current}`
      : undefined;

    // 1. Pass to AI copilot logic (which strictly discards candidate speech from generating answers)
    const result = handleIncomingTranscript(text, isFinal, speechFinal, speaker, msgId);

    // 2. Append final utterance to verbatim dialogue history
    if ((isFinal || speechFinal) && clean && msgId) {
      const statusText = result?.decision === 'WAIT_FOR_COMPLETION' ? 'Слухаю розповідь...' : undefined;
      setDialogueMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.speaker === speaker && last.text.toLowerCase() === clean.toLowerCase()) {
          if (statusText && !last.statusText) {
            return [...prev.slice(0, -1), { ...last, statusText }];
          }
          return prev;
        }
        const next = [
          ...prev,
          {
            id: msgId,
            speaker,
            text: clean,
            timestamp: now,
            statusText,
          },
        ];
        return next.length > MAX_DIALOGUE_MESSAGES ? next.slice(-MAX_DIALOGUE_MESSAGES) : next;
      });
    }
  }, [handleIncomingTranscript]);

  useEffect(() => {
    const handleQaInject = (e: Event) => {
      const detail = (e as CustomEvent<{ text: string; isFinal?: boolean; speechFinal?: boolean; speaker?: 'interviewer' | 'candidate' }>).detail;
      if (detail?.text) {
        handleLiveTranscript(
          detail.text,
          detail.isFinal ?? true,
          detail.speechFinal ?? true,
          detail.speaker ?? 'interviewer'
        );
      }
    };
    window.addEventListener('ghostboard:qa_inject_transcript', handleQaInject);
    return () => window.removeEventListener('ghostboard:qa_inject_transcript', handleQaInject);
  }, [handleLiveTranscript]);

  const {
    isCapturing,
    isCapturingRef,
    liveVolume,
    hasTabAudio,
    liveTranscript,
    liveTranscriptRef,
    candidateLiveTranscript,
    candidateLiveTranscriptRef,
    subscribeLiveTranscripts,
    sessionDurationRef: captureDurationRef,
    subscribeSessionDuration,
    repickTabAudio,
    startCapture,
    stopCapture,
    tabCaptureRef,
    audioSource,
    setAudioSource,
    audioMode,
    toggleCandidateMic,
  } = useAudioCapture({
    locale,
    speechLanguageRef,
    triggerModeRef,
    userPlanRef,
    onLiveTranscript: handleLiveTranscript,
    onUtteranceEnd: handleUtteranceEnd,
    setShowTrialLimitModal,
    onTrialLimitReached: (reason = 'time') => {
      setTrialLimitReason(reason);
      setShowTrialLimitModal(true);
    },
    sessionDuration,
    setSessionDuration,
    candidateProfileRef,
    trackVolumeInState: isSoundCheckOpen || isAudioWizardOpen,
    trackTranscriptInState: isSoundCheckOpen || isAudioWizardOpen,
    trackDurationInState: false,
  });

  useEffect(() => {
    liveSessionDurationRef.current = captureDurationRef.current;
    return subscribeSessionDuration(() => {
      liveSessionDurationRef.current = captureDurationRef.current;
    });
  }, [captureDurationRef, subscribeSessionDuration]);

  const getLiveTranscriptSnapshot = useCallback(() => liveTranscriptRef.current, [liveTranscriptRef]);
  const getCandidateLiveTranscriptSnapshot = useCallback(
    () => candidateLiveTranscriptRef.current,
    [candidateLiveTranscriptRef]
  );
  const getSessionDurationSnapshot = useCallback(
    () => captureDurationRef.current,
    [captureDurationRef]
  );

  listenIsolationRef.current = audioMode;

  // Auto-throttle ambient gravitational canvas when live audio capture runs
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (isCapturing) {
      root.dataset.gbCapturing = 'true';
    } else {
      delete root.dataset.gbCapturing;
    }
    return () => {
      delete root.dataset.gbCapturing;
    };
  }, [isCapturing]);

  const handleStartCaptureRequest = useCallback(
    (source?: 'mic' | 'tab') => {
      try {
        const wizardDone = localStorage.getItem('ghostboard_audio_setup_done') === 'true';
        if (!wizardDone && !isCapturingRef.current) {
          setIsAudioWizardOpen(true);
          return;
        }
      } catch {}
      void startCapture(source);
    },
    [isCapturingRef, startCapture]
  );

  const { isAnalyzingScreenshot, handleTriggerScreenshot, handleTriggerScreenshotRef } = useScreenshotAI({
    speechLanguageRef,
    outputLanguageRef,
    candidateProfileRef,
    tabCaptureRef,
    setInterviewQAs,
    setActiveQAId,
    isFrozenRef,
    activeQAIdRef,
    setPendingNewCount,
    hudBroadcastRef,
    sessionModeRef,
    sessionDuration,
    sessionDurationRef: liveSessionDurationRef,
  });

  const handleToggleTriggerMode = useCallback(() => {
    const next = triggerModeRef.current === 'auto' ? 'enter' : 'auto';
    triggerModeRef.current = next;
    setTriggerMode(next);
    try { localStorage.setItem('ghostboard_trigger_mode', next); } catch {}
    if (next === 'enter') toast.info(hudToasts.enterMode);
    else toast.success(hudToasts.autoMode);
  }, [hudToasts.autoMode, hudToasts.enterMode]);

  const handleToggleFreeze = useCallback(() => {
    const next = !isFrozenRef.current;
    isFrozenRef.current = next;
    setIsFrozen(next);
    if (!next) {
      returnToLive();
    }
  }, [returnToLive]);

  const handleReturnToLive = useCallback(() => {
    isFrozenRef.current = false;
    setIsFrozen(false);
    returnToLive();
  }, [returnToLive]);

  const handleToggleTriggerModeRef = useRef(handleToggleTriggerMode);
  const handleManualEnterTriggerRef = useRef(() => handleManualEnterTrigger(liveTranscriptRef.current));

  useEffect(() => {
    handleToggleTriggerModeRef.current = handleToggleTriggerMode;
    handleManualEnterTriggerRef.current = () => handleManualEnterTrigger(liveTranscriptRef.current);
  }, [handleToggleTriggerMode, handleManualEnterTrigger, liveTranscriptRef]);

  const handleTriggerBridge = useCallback(() => {
    const outLang = outputLanguageRef.current;
    const lang =
      outLang === 'en'
        ? 'en'
        : outLang === 'ru' || outLang === 'bilingual_ru'
        ? 'ru'
        : 'uk';
    const list = BRIDGE_PHRASES[lang] || BRIDGE_PHRASES.uk;
    const phrase = list[Math.floor(Math.random() * list.length)];
    setBridgePhrase(phrase);
    setIsBridgeActive(true);
    toast.info(
      lang === 'ru'
        ? '⚡ Фраза-переход: скажите это спокойно и по делу!'
        : lang === 'en'
        ? '⚡ Bridge phrase: speak this calmly to buy a few seconds!'
        : '⚡ Bridge phrase: говоріть цю фразу впевнено!',
      { duration: 4000 }
    );

    if (bridgeTimerRef.current) clearTimeout(bridgeTimerRef.current);
    bridgeTimerRef.current = setTimeout(() => {
      setIsBridgeActive(false);
    }, 9000);
  }, []);

  const manualInputRef = useRef<HTMLInputElement | null>(null);


  const interviewQAsRef = useRef<InterviewQAItem[]>([]);
  useEffect(() => {
    interviewQAsRef.current = interviewQAs;
  }, [interviewQAs]);

  const applyCompanionSyncEvent = useCallback(
    (rawEvent: unknown) => {
      if (!rawEvent || typeof rawEvent !== 'object') return;
      const data = rawEvent as {
        type?: string;
        action?: string;
        isFrozen?: boolean;
        activeId?: string;
        payload?: Record<string, unknown>;
      };
      const eventType = data.type || data.action;

      if (eventType === 'FREEZE_TOGGLE' || eventType === 'SET_FREEZE') {
        const payloadFrozen = data.payload?.isFrozen;
        const nextFrozen =
          typeof payloadFrozen === 'boolean'
            ? payloadFrozen
            : typeof data.isFrozen === 'boolean'
            ? data.isFrozen
            : !isFrozenRef.current;
        isFrozenRef.current = nextFrozen;
        setIsFrozen(nextFrozen);
        if (!nextFrozen) {
          setPendingNewCount(0);
          pendingNewCountRef.current = 0;
          const latest = interviewQAsRef.current[0];
          if (latest) {
            setActiveQAId(latest.id);
            activeQAIdRef.current = latest.id;
          }
        }
        return;
      }

      if (eventType === 'SELECT_QA') {
        const targetId =
          (typeof data.payload?.activeId === 'string' && data.payload.activeId) ||
          (typeof data.payload?.id === 'string' && data.payload.id) ||
          (typeof data.activeId === 'string' && data.activeId) ||
          '';
        if (targetId) {
          selectQA(targetId);
          if (prompterRef.current) {
            prompterRef.current.scrollTop = 0;
          }
        }
        return;
      }

      if (eventType === 'STATUS' && data.payload) {
        if (typeof data.payload.isFrozen === 'boolean' && data.payload.isFrozen !== isFrozenRef.current) {
          const nextFrozen = data.payload.isFrozen;
          isFrozenRef.current = nextFrozen;
          setIsFrozen(nextFrozen);
          if (!nextFrozen) {
            setPendingNewCount(0);
            pendingNewCountRef.current = 0;
          }
        }
        if (
          typeof data.payload.activeId === 'string' &&
          data.payload.activeId &&
          interviewQAsRef.current.some((q) => q.id === data.payload!.activeId)
        ) {
          setActiveQAId(data.payload.activeId);
          activeQAIdRef.current = data.payload.activeId;
        }
        return;
      }

      if (eventType === 'NEW_QA' && data.payload) {
        const p = data.payload as Record<string, unknown>;
        const rawAnswer = String(p.quickAnswer || p.shortAnswer || p.answer || '');
        const rawHook = String(p.startHook || '');
        if (isIgnoreControlResponse(rawAnswer, true) || isIgnoreControlResponse(rawHook, true)) {
          return;
        }
        const cleanHook = stripControlTagsAndPartialDelimiters(cleanStreamText(rawHook)).trim();
        const cleanQuick = stripControlTagsAndPartialDelimiters(cleanStreamText(rawAnswer)).trim();
        const cleanHints = Array.isArray(p.hints) && p.hints.length > 0
          ? p.hints
          : Array.isArray(p.bullets)
          ? p.bullets
          : [];
        const sanitizedHints = cleanHints
          .map((h: unknown) => stripControlTagsAndPartialDelimiters(cleanStreamText(String(h ?? ''))).trim())
          .filter(Boolean);
        const rawPillars = Array.isArray(p.pillars) ? p.pillars : [];
        const sanitizedPillars = rawPillars
          .map((h: unknown) => stripControlTagsAndPartialDelimiters(cleanStreamText(String(h ?? ''))).trim())
          .filter(Boolean);
        const rawCode = p.codeSnippet || p.deepDive || p.code || '';
        const cleanCode = rawCode
          ? stripControlTagsAndPartialDelimiters(cleanStreamText(String(rawCode))).trim()
          : '';
        if (!cleanHook && !cleanQuick && sanitizedHints.length === 0 && sanitizedPillars.length === 0 && !cleanCode) {
          return;
        }
        const timestamp = typeof p.timestamp === 'number' ? p.timestamp : Date.now();
        const rawTrap = p.followUpTrap as { question?: unknown; answer?: unknown } | undefined;
        const followUpTrap =
          rawTrap && typeof rawTrap === 'object' && (rawTrap.question || rawTrap.answer)
            ? {
                question: stripControlTagsAndPartialDelimiters(cleanStreamText(String(rawTrap.question || ''))).trim(),
                answer: stripControlTagsAndPartialDelimiters(cleanStreamText(String(rawTrap.answer || ''))).trim(),
              }
            : undefined;
        const rawMeta = p.meta as { domain?: unknown; level?: unknown; language?: unknown; raw?: unknown } | undefined;
        const meta =
          rawMeta && typeof rawMeta === 'object'
            ? {
                domain: String(rawMeta.domain || ''),
                level: String(rawMeta.level || ''),
                language: String(rawMeta.language || ''),
                ...(typeof rawMeta.raw === 'string' ? { raw: rawMeta.raw } : {}),
              }
            : undefined;
        const newQA: InterviewQAItem = {
          id: (typeof p.id === 'string' && p.id) || `qa-${Date.now()}`,
          timecode:
            (typeof p.timecode === 'string' && p.timecode) ||
            new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          question:
            stripControlTagsAndPartialDelimiters(cleanStreamText(String(p.question || ''))).trim() ||
            String(p.question || ''),
          startHook: cleanHook || undefined,
          quickAnswer: cleanQuick || cleanHook,
          hints: sanitizedHints.length > 0 ? sanitizedHints : sanitizedPillars,
          ...(sanitizedPillars.length > 0 ? { pillars: sanitizedPillars } : {}),
          codeSnippet: cleanCode || undefined,
          deepDive: cleanCode || undefined,
          ...(followUpTrap ? { followUpTrap } : {}),
          ...(meta ? { meta } : {}),
          ...(Array.isArray(p.completedPillarIndices)
            ? { completedPillarIndices: p.completedPillarIndices.filter((n): n is number => typeof n === 'number') }
            : {}),
          ...(typeof p.activePillarIndex === 'number' ? { activePillarIndex: p.activePillarIndex } : {}),
          ...(typeof p.deliveryTip === 'string' && p.deliveryTip.trim() ? { deliveryTip: p.deliveryTip.trim() } : {}),
          ...(typeof p.nativeTranslation === 'string' && p.nativeTranslation.trim()
            ? { nativeTranslation: p.nativeTranslation.trim() }
            : {}),
          ...(typeof p.ttftMs === 'number' ? { ttftMs: p.ttftMs } : {}),
          tag: (typeof p.tag === 'string' && p.tag) || 'DESKTOP-SYNC',
          timestamp,
        };

        const alreadyExists = interviewQAsRef.current.some((q) => q.id === newQA.id);
        setInterviewQAs((prev) => {
          if (prev.some((q) => q.id === newQA.id)) {
            return prev.map((q) => {
              if (q.id !== newQA.id) return q;
              if (q.isStreaming) return q;
              return {
                ...q,
                ...newQA,
                hints: newQA.hints.length > 0 ? newQA.hints : q.hints,
                pillars: newQA.pillars?.length ? newQA.pillars : q.pillars,
                codeSnippet: newQA.codeSnippet || q.codeSnippet,
                deepDive: newQA.deepDive || q.deepDive,
                followUpTrap: newQA.followUpTrap || q.followUpTrap,
                meta: newQA.meta || q.meta,
              };
            });
          }
          return [newQA, ...prev];
        });

        if (!alreadyExists) {
          if (!isFrozenRef.current && !pinnedQAIdRef.current) {
            setActiveQAId(newQA.id);
            activeQAIdRef.current = newQA.id;
          } else {
            setPendingNewCount((c) => {
              const next = c + 1;
              pendingNewCountRef.current = next;
              return next;
            });
          }
        }
      }
    },
    [selectQA, setInterviewQAs, setActiveQAId, setPendingNewCount, isFrozenRef, pinnedQAIdRef, activeQAIdRef, pendingNewCountRef]
  );

  useEffect(() => {
    const channel = hudBroadcastRef.current;
    if (!channel) return;
    channel.onmessage = (event) => {
      if (event?.data) {
        applyCompanionSyncEvent(event.data);
      }
    };
    return () => {
      channel.onmessage = null;
    };
  }, [applyCompanionSyncEvent]);

  // Cross-device ticketed SSE synchronization with Desktop HUD & Companion
  useEffect(() => {
    let sse: EventSource | null = null;
    let cancelled = false;
    const controller = new AbortController();

    const connectSseWithTicket = async () => {
      try {
        const res = await fetch('/api/companion/ticket', {
          method: 'POST',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!res.ok || cancelled) return;
        const payload = (await res.json().catch(() => null)) as { ticket?: string } | null;
        if (!payload?.ticket || cancelled) return;

        sse = new EventSource(
          `/api/companion/stream?ticket=${encodeURIComponent(payload.ticket)}&device=web`
        );
        sse.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            applyCompanionSyncEvent(data);
          } catch {}
        };
      } catch {
        // Ignore aborted or unauthenticated SSE setup
      }
    };

    void connectSseWithTicket();

    return () => {
      cancelled = true;
      controller.abort();
      if (sse) sse.close();
    };
  }, [applyCompanionSyncEvent]);

  // Init: profile, language prefs, auth, trigger mode
  useEffect(() => {
    const stored = getStoredCandidateProfile();
    setCandidateProfile(stored);
    candidateProfileRef.current = stored;

    try {
      const params = new URLSearchParams(window.location.search);
      const modal = params.get('modal');
      if (modal === 'soundcheck') setIsSoundCheckOpen(true);
      else if (modal === 'wizard') setIsAudioWizardOpen(true);
      else if (modal === 'profile') setIsProfileOpen(true);
      else if (modal === 'companion') setIsCompanionQROpen(true);

      const savedLang = localStorage.getItem('ghostboard_speech_language');
      const allSpeechLangs = ['uk', 'en', 'pl', 'de', 'fr', 'es', 'pt', 'it', 'cs', 'nl', 'ru', 'auto'];
      if (savedLang && allSpeechLangs.includes(savedLang)) speechLanguageRef.current = savedLang;

      const savedAi = localStorage.getItem('ghostboard_ai_language') || localStorage.getItem('ghostboard_output_language');
      const supportedAiLangs = ['auto', 'bilingual_uk', 'bilingual_ru', 'uk', 'en', 'ru', 'pl', 'de', 'es', 'fr'];
      if (savedAi && supportedAiLangs.includes(savedAi)) {
        setAiLanguageMode(savedAi);
        outputLanguageRef.current = savedAi;
      } else {
        const fallback = locale === 'ua' ? 'bilingual_uk' : (locale as string) === 'ru' ? 'bilingual_ru' : 'auto';
        setAiLanguageMode(fallback);
        outputLanguageRef.current = fallback;
      }

      const savedMode = localStorage.getItem('ghostboard_trigger_mode');
      if (savedMode === 'auto' || savedMode === 'enter') {
        setTriggerMode(savedMode);
        triggerModeRef.current = savedMode;
      }
    } catch {}

    const upgradeParam = (() => {
      try {
        const params = new URLSearchParams(window.location.search);
        const up = params.get('upgrade');
        if (up === 'pro_activated' || up === 'success') {
          window.history.replaceState({}, '', '/interview');
          return true;
        }
      } catch {}
      return false;
    })();

    fetch('/api/sessions/me')
      .then((res) => {
        if (!res.ok) throw new Error('Unauthenticated');
        return res.json();
      })
      .then((data) => {
        if (data.authenticated && data.user) {
          const plan = data.user.plan || 'free';
          setUserPlan(plan);
          userPlanRef.current = plan;
          setTrialQuestionsUsed(Number(data.user.trialQuestionsUsed || 0));
          if (upgradeParam && (plan === 'pro' || plan === 'lifetime')) {
            toast.success(plan === 'lifetime' ? '💎 Lifetime Founder Pass activated!' : '🎉 Pro Plan activated!');
          }
          setIsAuthChecking(false);
        } else {
          router.replace('/auth/login?from=/interview');
        }
      })
      .catch(() => router.replace('/auth/login?from=/interview'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  const activeIndex = Math.max(0, interviewQAs.findIndex((q) => q.id === activeQAId));
  const activeQA = interviewQAs[activeIndex] || null;
  const activePatchSlot = activeQA ? patchingSlotMap[activeQA.id] : undefined;
  const isActiveSpeculativeHit = activeQA ? Boolean(speculativeHitMap[activeQA.id]) : false;
  const isBilingualOutput = Boolean(aiLanguageMode && aiLanguageMode.startsWith('bilingual'));

  const [isFullTeleprompter, setIsFullTeleprompter] = useState(false);
  const [hudOpacity, setHudOpacity] = useState(100);
  const vuMeterRef = useRef<HTMLDivElement | null>(null);
  const hearingVuRef = useRef<HTMLDivElement | null>(null);

  // Update VU meters directly via DOM refs + CSS custom properties + transform (0 layout thrashing)
  useEffect(() => {
    const applyLevels = (combined: number, interviewer: number, candidate: number) => {
      const v = isCapturing ? Math.max(0.15, Math.min(1, (combined || interviewer || 12) / 100)) : 0.14;
      if (vuMeterRef.current) {
        vuMeterRef.current.style.setProperty('--vu-level', v.toFixed(3));
        vuMeterRef.current.style.setProperty('--vu-1', Math.max(0.15, Math.min(1, v * 0.8)).toFixed(3));
        vuMeterRef.current.style.setProperty('--vu-2', v.toFixed(3));
        vuMeterRef.current.style.setProperty('--vu-3', Math.max(0.15, Math.min(1, v * 0.9)).toFixed(3));
        vuMeterRef.current.style.setProperty('--vu-4', Math.max(0.12, Math.min(1, v * 0.65)).toFixed(3));
      }
      if (hearingVuRef.current) {
        const intV = isCapturing ? Math.max(0.04, Math.min(1, interviewer / 100)) : 0;
        const candV = isCapturing ? Math.max(0.04, Math.min(1, candidate / 100)) : 0;
        hearingVuRef.current.style.setProperty('--vu-int', intV.toFixed(3));
        hearingVuRef.current.style.setProperty('--vu-cand', candV.toFixed(3));
      }
    };

    applyLevels(0, 0, 0);
    if (!isCapturing || typeof window === 'undefined') return;

    let rafId: number | null = null;
    let pending = { volume: 0, interviewer: 0, candidate: 0 };

    const onAudioVolume = (e: Event) => {
      const detail = (e as CustomEvent<{ volume?: number; interviewer?: number; candidate?: number }>).detail;
      if (!detail) return;
      pending = {
        volume: detail.volume ?? 0,
        interviewer: detail.interviewer ?? 0,
        candidate: detail.candidate ?? 0,
      };
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        applyLevels(pending.volume, pending.interviewer, pending.candidate);
      });
    };

    window.addEventListener('ghostboard:audio_volume', onAudioVolume);
    return () => {
      window.removeEventListener('ghostboard:audio_volume', onAudioVolume);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isCapturing]);


  // Unified zero-mouse keyboard control (1-5, Space, Ctrl+K / '/', Ctrl+M, Tab)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      );

      // Alt+H or Shift+Escape: Instant Panic Shield / Hide HUD
      if ((e.altKey && e.key.toLowerCase() === 'h') || (e.shiftKey && e.key === 'Escape')) {
        e.preventDefault();
        setIsPanicHidden((prev) => !prev);
        return;
      }

      // F9: Trigger screenshot analysis
      if (e.key === 'F9') {
        e.preventDefault();
        handleTriggerScreenshotRef.current();
        return;
      }

      // Ctrl+K / Cmd+K: Toggle Command Palette
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
        return;
      }

      // '/': Focus manual question input bar immediately when not typing
      if (e.key === '/' && !isInput) {
        e.preventDefault();
        manualInputRef.current?.focus();
        return;
      }

      // Ctrl+M / Cmd+M: Toggle mic / audio capture (does not collide with bare M trigger mode)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'm' && !isInput) {
        e.preventDefault();
        if (isCapturingRef.current) {
          stopCapture();
        } else {
          startCapture(audioSource);
        }
        return;
      }

      // Esc: unfreeze or return from pinned history back to live
      if (e.key === 'Escape' && !isInput) {
        if (isFrozenRef.current) {
          e.preventDefault();
          handleToggleFreeze();
          return;
        }
        if (pinnedQAIdRef.current !== null) {
          e.preventDefault();
          handleReturnToLive();
          return;
        }
      }

      if (isPaletteOpen || isInput) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Space: Freeze / Unfreeze Teleprompter (+N queue)
      if (e.code === 'Space') {
        e.preventDefault();
        handleToggleFreeze();
        if (!isFrozenRef.current) {
          toast.success('▶️ Трансляцію відновлено.', { id: 'freeze-toast', duration: 1800 });
        } else {
          toast.info('⏸️ Екран зафіксовано. Нові відповіді накопичуються в черзі.', { id: 'freeze-toast', duration: 2500 });
        }
        return;
      }

      // Tab: toggle 100% Teleprompter Focus
      if (e.key === 'Tab') {
        e.preventDefault();
        setIsFullTeleprompter((v) => !v);
        return;
      }

      // ArrowLeft / ArrowRight: Navigate across QA history smoothly with auto-pinning
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && interviewQAs.length > 1) {
        e.preventDefault();
        const currentIdx = Math.max(0, interviewQAs.findIndex((q) => q.id === activeQAIdRef.current));
        if (e.key === 'ArrowLeft' && currentIdx < interviewQAs.length - 1) {
          selectQA(interviewQAs[currentIdx + 1].id);
        } else if (e.key === 'ArrowRight' && currentIdx > 0) {
          const target = interviewQAs[currentIdx - 1];
          selectQA(target.id);
          if (pendingNewCountRef.current > 0) {
            setPendingNewCount((prev) => {
              const next = Math.max(0, typeof prev === 'number' ? prev - 1 : 0);
              pendingNewCountRef.current = next;
              return next;
            });
          }
        }
        return;
      }

      // Enter outside buttons/links in manual-enter trigger mode
      if (
        e.key === 'Enter' &&
        !(target instanceof HTMLButtonElement) &&
        !(target instanceof HTMLAnchorElement) &&
        isCapturingRef.current &&
        triggerModeRef.current === 'enter'
      ) {
        e.preventDefault();
        handleManualEnterTriggerRef.current();
        return;
      }

      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleToggleTriggerModeRef.current();
      } else if (e.key.toLowerCase() === 'q') {
        e.preventDefault();
        const next = !isConciseRef.current;
        isConciseRef.current = next;
        toast.info(next ? hudToasts.conciseOn : hudToasts.detailedOn);
      } else if (e.key === '=' || e.key === '+') {
        setFontSize((s) => Math.min(32, s + 2));
      } else if (e.key === '-') {
        setFontSize((s) => Math.max(14, s - 2));
      } else if (e.key.toLowerCase() === 'b' || e.key === '5') {
        e.preventDefault();
        handleTriggerBridge();
      } else if (activeQA && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        const modMap: Record<string, 'shorter' | 'simpler' | 'code' | 're_angle'> = {
          '1': 'shorter',
          '2': 'simpler',
          '3': 'code',
          '4': 're_angle',
        };
        const modKey = modMap[e.key];
        if (modKey) {
          if (modKey === 'code') setIsCodeExpanded(true);
          handleRefineQA(activeQA.id, modKey);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    handleTriggerBridge,
    handleToggleFreeze,
    handleReturnToLive,
    selectQA,
    activeQA,
    handleRefineQA,
    isPaletteOpen,
    audioSource,
    isCapturingRef,
    isFrozenRef,
    pinnedQAIdRef,
    triggerModeRef,
    pendingNewCountRef,
    activeQAIdRef,
    interviewQAs,
    setPendingNewCount,
    isConciseRef,
    hudToasts.conciseOn,
    hudToasts.detailedOn,
    handleTriggerScreenshotRef,
    startCapture,
    stopCapture,
  ]);

  const handleStop = useCallback(() => {
    stopCapture();
    const currentQAs = interviewQAsRef.current;
    const dur = liveSessionDurationRef.current;
    if (currentQAs.length > 0) {
      const title = `Interview ${new Date().toLocaleDateString()} (${candidateProfileRef.current.role || 'Senior Engineer'})`;
      const localId = `sess_${Date.now()}`;
      try {
        const existing = JSON.parse(localStorage.getItem('ghostboard_saved_sessions') || '[]') as Array<{
          id?: string;
          [key: string]: unknown;
        }>;
        existing.unshift({
          id: localId,
          title,
          timestamp: Date.now(),
          durationSec: dur,
          questionsCount: currentQAs.length,
          items: [...currentQAs],
        });
        localStorage.setItem('ghostboard_saved_sessions', JSON.stringify(existing.slice(0, 30)));
      } catch {}
      fetch('/api/sessions/history', {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, durationSec: dur, items: currentQAs }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const serverId = data?.session?.id || data?.id;
          if (serverId) {
            try {
              localStorage.setItem('ghostboard_last_history_id', serverId);
              const existing = JSON.parse(localStorage.getItem('ghostboard_saved_sessions') || '[]') as Array<{
                id?: string;
                [key: string]: unknown;
              }>;
              const patched = existing.map((entry) =>
                entry.id === localId ? { ...entry, id: serverId } : entry
              );
              localStorage.setItem('ghostboard_saved_sessions', JSON.stringify(patched));
            } catch {}
          }
        })
        .catch(() => {});
      toast.success(hudToasts.audioStopped);
    } else {
      toast.info(hudToasts.audioStopped);
    }
  }, [hudToasts.audioStopped, stopCapture]);

  const handleStopRef = useRef(handleStop);
  handleStopRef.current = handleStop;
  const handleStartCaptureRequestRef = useRef(handleStartCaptureRequest);
  handleStartCaptureRequestRef.current = handleStartCaptureRequest;
  const resetTurnStateRef = useRef(resetTurnState);
  resetTurnStateRef.current = resetTurnState;

  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const hasQA = Boolean(activeQA);
    const busy = isCopilotGenerating;
    const refine = (key: 'shorter' | 'simpler' | 'code' | 're_angle' | 'under_the_hood') => () => {
      if (!activeQA) return;
      if (key === 'code' || key === 'under_the_hood') setIsCodeExpanded(true);
      handleRefineQA(activeQA.id, key);
    };
    return [
      { id: 'mod-shorter', group: 'Відповідь', label: '⚡ Коротше', hint: '1', disabled: !hasQA || busy, keywords: 'shorter blitz', run: refine('shorter') },
      { id: 'mod-simpler', group: 'Відповідь', label: '💡 Простіше', hint: '2', disabled: !hasQA || busy, keywords: 'simpler', run: refine('simpler') },
      { id: 'mod-code', group: 'Відповідь', label: '</> Код', hint: '3', disabled: !hasQA || busy, keywords: 'code', run: refine('code') },
      { id: 'mod-reangle', group: 'Відповідь', label: '🔄 Інший підхід', hint: '4', disabled: !hasQA || busy, keywords: 're_angle alternative', run: refine('re_angle') },
      { id: 'mod-bridge', group: 'Відповідь', label: '💬 Тягнути час', hint: '5', disabled: false, keywords: 'bridge phrase time', run: () => handleTriggerBridge() },
      { id: 'freeze', group: 'Керування', label: isFrozen ? 'Розморозити відповідь' : 'Заморозити відповідь', hint: 'Space', keywords: 'freeze pause', run: () => handleToggleFreeze() },
      { id: 'ask', group: 'Керування', label: 'Ввести питання вручну', hint: 'Ctrl+K', keywords: 'ask manual input', run: () => { manualInputRef.current?.focus(); manualInputRef.current?.select(); } },
      isCapturing
        ? { id: 'stop', group: 'Сесія', label: 'Зупинити запис', hint: 'Ctrl+M', keywords: 'stop capture', run: () => handleStopRef.current() }
        : { id: 'start', group: 'Сесія', label: 'Почати запис', hint: 'Ctrl+M', keywords: 'start capture listen', run: () => handleStartCaptureRequestRef.current() },
      { id: 'soundcheck', group: 'Сесія', label: 'Перевірка звуку', keywords: 'sound check audio mic', run: () => setIsSoundCheckOpen(true) },
      { id: 'wizard', group: 'Сесія', label: 'Майстер налаштування аудіо', keywords: 'audio wizard onboarding setup', run: () => setIsAudioWizardOpen(true) },
      { id: 'history', group: 'Сесія', label: 'Історія питань', keywords: 'history', run: () => setIsHistoryOpen(true) },
      { id: 'profile', group: 'Сесія', label: 'Профіль кандидата та резюме', keywords: 'profile resume cv', run: () => setIsProfileOpen(true) },
      {
        id: 'clear',
        group: 'Сесія',
        label: 'Очистити чат',
        disabled: interviewQAs.length === 0 && dialogueMessages.length === 0,
        keywords: 'clear reset chat history',
        run: () => {
          setInterviewQAs([]);
          setDialogueMessages([]);
          resetTurnStateRef.current();
          toast.success('Чат очищено');
        },
      },
    ];
  }, [
    activeQA,
    isCopilotGenerating,
    isFrozen,
    isCapturing,
    interviewQAs.length,
    dialogueMessages.length,
    handleRefineQA,
    handleTriggerBridge,
    handleToggleFreeze,
    setInterviewQAs,
  ]);

  // Reset teleprompter scrollTop ONLY when switching to a genuinely different QA card
  useEffect(() => {
    const nextId = activeQA?.id ?? null;
    if (!nextId) {
      prevPrompterQaIdRef.current = null;
      return;
    }
    if (prevPrompterQaIdRef.current !== nextId) {
      prevPrompterQaIdRef.current = nextId;
      if (prompterRef.current) {
        prompterRef.current.scrollTop = 0;
      }
      if (typeof window !== 'undefined' && window.innerWidth < 1024 && !pinnedQAIdRef.current) {
        setMobileTab('prompter');
      }
    }
  }, [activeQA?.id, pinnedQAIdRef]);

  const lastDialogueSyncSigRef = useRef<string>('');

  // Synchronize incoming AI QA questions with dialogue messages without duplicating normalized transcripts
  useEffect(() => {
    if (interviewQAs.length === 0) {
      lastDialogueSyncSigRef.current = '';
      return;
    }
    const sig = interviewQAs
      .map((qa) => `${qa.id}:${qa.sourceMessageId ?? ''}:${qa.question}`)
      .join('|');
    if (sig === lastDialogueSyncSigRef.current) return;
    lastDialogueSyncSigRef.current = sig;

    const normSync = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const syncOverlap = (msgText: string, qaText: string) => {
      const a = normSync(msgText);
      const b = normSync(qaText);
      if (!a || !b) return false;
      if (a === b) return true;
      if (Math.min(a.length, b.length) < 12) return false;
      if (a.includes(b) || b.includes(a)) return true;
      const wa = new Set(a.split(' '));
      const wb = new Set(b.split(' '));
      let hit = 0;
      wa.forEach((w) => {
        if (wb.has(w)) hit += 1;
      });
      return hit / Math.max(1, Math.min(wa.size, wb.size)) >= 0.7;
    };

    setDialogueMessages((prev) => {
      const updated = [...prev];
      let changed = false;
      [...interviewQAs].reverse().forEach((qa) => {
        const qaTs = qa.timestamp || Date.now();
        const existingIdx = updated.findIndex(
          (m) =>
            (qa.sourceMessageId && m.id === qa.sourceMessageId) ||
            m.qaId === qa.id ||
            (m.speaker === 'interviewer' &&
              !m.qaId &&
              Math.abs(qaTs - m.timestamp) <= 45_000 &&
              syncOverlap(m.text, qa.question))
        );
        if (existingIdx !== -1) {
          if (updated[existingIdx].qaId !== qa.id) {
            updated[existingIdx] = { ...updated[existingIdx], qaId: qa.id };
            changed = true;
          }
        } else {
          updated.push({
            id: qa.sourceMessageId || `qa_${qa.id}`,
            speaker: 'interviewer',
            text: qa.question,
            timestamp: qaTs,
            qaId: qa.id,
          });
          changed = true;
        }
      });
      if (changed) {
        const sorted = updated.sort((a, b) => a.timestamp - b.timestamp);
        return sorted.length > MAX_DIALOGUE_MESSAGES ? sorted.slice(-MAX_DIALOGUE_MESSAGES) : sorted;
      }
      return prev;
    });
  }, [interviewQAs]);

  const handleSelectQA = useCallback(
    (qaId: string) => {
      selectQA(qaId);
    },
    [selectQA]
  );

  const handleAskAIFromMessage = useCallback(
    (text: string, msgId: string) => {
      processAggregatedQuestion(text, true, msgId);
    },
    [processAggregatedQuestion]
  );


  // Memoized O(1) lookup table for matching dialogue messages to QA items
  const qaLookup = useMemo(() => {
    const bySourceMsgId = new Map<string, { qa: InterviewQAItem; number: number }>();
    const byQaId = new Map<string, { qa: InterviewQAItem; number: number }>();
    const total = interviewQAs.length;
    interviewQAs.forEach((qa, idx) => {
      const entry = { qa, number: total - idx };
      if (qa.sourceMessageId) {
        bySourceMsgId.set(qa.sourceMessageId, entry);
      }
      byQaId.set(qa.id, entry);
    });
    return { bySourceMsgId, byQaId, items: interviewQAs };
  }, [interviewQAs]);

  const sampleQuestion = 'Explain optimistic vs pessimistic locking in databases and when to use each.';
  const sampleStory = 'У нашій компанії ми розробляємо високонавантажений банкінг і зараз шукаємо senior інженера...';

  const handleSampleQuestionClick = useCallback(() => {
    setDialogueMessages((prev) => {
      const next = [
        ...prev,
        {
          id: `msg_sample_${Date.now()}`,
          speaker: 'interviewer' as const,
          text: sampleQuestion,
          timestamp: Date.now(),
        },
      ];
      return next.length > MAX_DIALOGUE_MESSAGES ? next.slice(-MAX_DIALOGUE_MESSAGES) : next;
    });
    processAggregatedQuestion(sampleQuestion, true);
  }, [processAggregatedQuestion, sampleQuestion]);

  const handleSampleStoryClick = useCallback(() => {
    handleLiveTranscript(sampleStory, true, true, 'interviewer');
    toast.info('⏳ Класифікатор зафіксував розповідь: контекст буферизовано, запит до ШІ очікує фінального запитання.', { duration: 4000 });
  }, [handleLiveTranscript, sampleStory]);

  const handleCopy = useCallback(
    (text: string, id: string) => {
      navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success(hudToasts.copied);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedId((p) => (p === id ? null : p));
      }, 1500);
    },
    [hudToasts.copied]
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (bridgeTimerRef.current) clearTimeout(bridgeTimerRef.current);
    };
  }, []);

  const cleanMainAnswer = useMemo(
    () =>
      activeQA
        ? stripControlTagsAndPartialDelimiters(
            cleanStreamText(activeQA.startHook || activeQA.quickAnswer || '')
          ).trim()
        : '',
    [activeQA]
  );
  const cleanedHints = useMemo(
    () =>
      (activeQA?.hints || [])
        .map((h) => stripControlTagsAndPartialDelimiters(cleanStreamText(h)).trim())
        .filter(Boolean),
    [activeQA?.hints]
  );
  const cleanedDeepDive = useMemo(
    () =>
      activeQA?.codeSnippet
        ? stripControlTagsAndPartialDelimiters(cleanStreamText(activeQA.codeSnippet)).trim()
        : '',
    [activeQA?.codeSnippet]
  );

  // Stable callbacks & memoized prop bundles so React.memo HUD children never re-render needlessly
  const handleToggleCode = useCallback(() => setIsCodeExpanded((p) => !p), []);
  const handleRetryQuestion = useCallback((q: string) => processAggregatedQuestion(q, true), [processAggregatedQuestion]);
  const handleOpenProfileModal = useCallback(() => setIsProfileOpen(true), []);
  const handleOpenSoundModal = useCallback(() => setIsSoundCheckOpen(true), []);
  const handleOpenHistoryModal = useCallback(() => setIsHistoryOpen(true), []);
  const handleOpenCompanionModal = useCallback(() => setIsCompanionQROpen(true), []);
  const handleOpenPaletteModal = useCallback(() => setIsPaletteOpen(true), []);
  const handlePanicScreen = useCallback(() => setIsPanicHidden(true), []);
  const handleToggleFocusMode = useCallback(() => setIsFullTeleprompter((v) => !v), []);
  const handleToggleTriggerFromUi = useCallback(() => handleToggleTriggerModeRef.current(), []);
  const handleToggleMicFromUi = useCallback(() => { void toggleCandidateMic(); }, [toggleCandidateMic]);
  const handleExitHud = useCallback(() => {
    if (isCapturingRef.current) handleStopRef.current();
  }, [isCapturingRef]);
  const handleStartFromUi = useCallback(() => {
    handleStartCaptureRequestRef.current();
  }, []);
  const handleAnswerNowFromUi = useCallback(() => {
    handleManualEnterTriggerRef.current();
  }, []);
  const handleRefineStage = useCallback(
    (key: 'shorter' | 'simpler' | 'code' | 're_angle') => {
      if (key === 'code') setIsCodeExpanded(true);
      const curId = activeQAIdRef.current || interviewQAsRef.current[0]?.id;
      if (curId) handleRefineQA(curId, key);
    },
    [activeQAIdRef, handleRefineQA]
  );

  const answerContent = useMemo(
    () =>
      activeQA
        ? {
            mainAnswer: cleanMainAnswer,
            hints: cleanedHints,
            deepDive: cleanedDeepDive,
            isBilingual: isBilingualOutput,
            isCodeExpanded,
            onToggleCode: handleToggleCode,
            copiedId,
            translationLabel: luxT.translation,
            onCopy: handleCopy,
            onTogglePillar: togglePillarCompletion,
            onExplainLine: handleExplainLine,
            onRetry: handleRetryQuestion,
          }
        : null,
    [
      activeQA,
      cleanMainAnswer,
      cleanedDeepDive,
      cleanedHints,
      copiedId,
      handleCopy,
      handleExplainLine,
      handleRetryQuestion,
      handleToggleCode,
      isBilingualOutput,
      isCodeExpanded,
      luxT.translation,
      togglePillarCompletion,
    ]
  );

  const hudSettings = useMemo(
    () => ({
      level: candidateProfile?.level || 'senior',
      role: candidateProfile?.role || '',
      aiLanguageMode,
      onChangeLanguage: handleAiLanguageChange,
      hudOpacity,
      onChangeOpacity: setHudOpacity,
      fontSize,
      onChangeFontSize: setFontSize,
      isAnalyzingScreenshot,
      onScreenshot: handleTriggerScreenshot,
      onOpenProfile: handleOpenProfileModal,
      onOpenSound: handleOpenSoundModal,
      onOpenHistory: handleOpenHistoryModal,
      onOpenCompanion: handleOpenCompanionModal,
      onPanic: handlePanicScreen,
    }),
    [
      aiLanguageMode,
      candidateProfile?.level,
      candidateProfile?.role,
      fontSize,
      handleAiLanguageChange,
      handleOpenCompanionModal,
      handleOpenHistoryModal,
      handleOpenProfileModal,
      handleOpenSoundModal,
      handlePanicScreen,
      handleTriggerScreenshot,
      hudOpacity,
      isAnalyzingScreenshot,
    ]
  );

  const stageBridge = useMemo(
    () => ({ active: isBridgeActive, phrase: bridgePhrase }),
    [isBridgeActive, bridgePhrase]
  );
  const stagePip = useMemo(
    () => ({ supported: isPiPSupported, open: isPiPOpen, toggle: togglePiP }),
    [isPiPSupported, isPiPOpen, togglePiP]
  );

  const hasResume = Boolean(candidateProfile?.cvContext);
  const needsTabAudio = !hasTabAudio && audioSource === 'tab';

  const launchpadNode = useMemo(
    () => (
      <Launchpad
        hasResume={hasResume}
        role={candidateProfile?.role || ''}
        audioSource={audioSource}
        onProfile={handleOpenProfileModal}
        onSound={handleOpenSoundModal}
        onStart={handleStartFromUi}
        onDemoQuestion={handleSampleQuestionClick}
        onDemoMonologue={handleSampleStoryClick}
      />
    ),
    [
      audioSource,
      candidateProfile?.role,
      handleOpenProfileModal,
      handleOpenSoundModal,
      handleSampleQuestionClick,
      handleSampleStoryClick,
      handleStartFromUi,
      hasResume,
    ]
  );

  if (isAuthChecking) {
    return (
      <div className="min-h-[100dvh] bg-transparent px-3 sm:px-6 pt-16 pb-24">
        <div className="mx-auto max-w-[1560px] h-[calc(100dvh-7rem)] flex flex-col lg:flex-row gap-4">
          <div className="hidden lg:flex w-[38%] min-w-[260px] h-full rounded-2xl border border-white/[0.08] bg-[#0a0a0e]/75 p-4 flex-col gap-4 animate-pulse">
            <div className="h-8 w-40 rounded-lg bg-white/[0.06]" />
            <div className="h-24 w-full rounded-xl bg-white/[0.04]" />
            <div className="h-24 w-5/6 rounded-xl bg-white/[0.04]" />
          </div>
          <div className="flex-1 h-full rounded-2xl border border-white/[0.08] bg-[#0a0a0e]/75 p-6 flex flex-col gap-5 animate-pulse">
            <div className="h-9 w-56 rounded-lg bg-white/[0.06]" />
            <div className="h-32 w-full rounded-2xl bg-white/[0.04]" />
            <div className="h-48 w-full rounded-2xl bg-white/[0.03]" />
          </div>
        </div>
      </div>
    );
  }

  if (userPlan === 'free' && trialQuestionsUsed >= FREE_TRIAL_QUESTIONS) {
    return (
      <PaywallCard
        variant="trial"
        isAuthenticated={true}
        usedCount={trialQuestionsUsed}
        limitCount={FREE_TRIAL_QUESTIONS}
      />
    );
  }

  if (isPanicHidden) {
    return (
      <div className="fixed inset-0 z-[120] bg-[#08090a] flex flex-col items-center justify-center select-none">
        <p className="text-xs font-mono text-zinc-700 tracking-widest uppercase">
          Standby
        </p>
        <button
          type="button"
          onClick={() => setIsPanicHidden(false)}
          className="fixed bottom-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.06] text-[11px] font-mono text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
          title="Вернуть HUD (Alt+H или Shift+Esc)"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Alt+H</span>
        </button>
      </div>
    );
  }

  return (
    <SubpageStripesContainer
      pattern="blueprint"
      glowIntensity={0.032}
      interactive={!isCapturing}
      className="stealth-bg font-sans relative selection:bg-sky-500/25 selection:text-white overflow-x-hidden"
    >
      <div data-copilot-hud="true" className="relative z-10 flex h-[100dvh] w-full flex-col gap-3 p-2.5 sm:p-4">
        <HudTopBar
          isCapturing={isCapturing}
          isFrozen={isFrozen}
          pendingNewCount={pendingNewCount}
          sessionDuration={sessionDuration}
          subscribeSessionDuration={subscribeSessionDuration}
          getSessionDuration={getSessionDurationSnapshot}
          audioSource={audioSource}
          onChangeSource={setAudioSource}
          audioMode={audioMode}
          onToggleCandidateMic={handleToggleMicFromUi}
          triggerMode={triggerMode}
          onToggleTrigger={handleToggleTriggerFromUi}
          isFocus={isFullTeleprompter}
          onToggleFocus={handleToggleFocusMode}
          onOpenPalette={handleOpenPaletteModal}
          role={candidateProfile?.role || ''}
          onOpenProfile={handleOpenProfileModal}
          onExit={handleExitHud}
          vuRef={vuMeterRef}
          ttftMs={activeQA?.ttftMs}
          settings={hudSettings}
        />

        {/* Mobile pane switcher */}
        <div className="grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#0a0b0e]/80 p-1 text-xs font-medium lg:hidden" role="tablist">
          {(['hearing', 'prompter'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mobileTab === tab}
              onClick={() => setMobileTab(tab)}
              className={`cursor-pointer rounded-lg py-2 transition-colors ${mobileTab === tab ? 'bg-white text-zinc-950' : 'text-zinc-300'}`}
            >
              {tab === 'hearing' ? 'Діалог' : 'Суфлер'}
              {tab === 'prompter' && pendingNewCount > 0 && <span className="ml-1.5 rounded-full bg-sky-400 px-1.5 text-[11px] font-bold text-zinc-950">+{pendingNewCount}</span>}
            </button>
          ))}
        </div>

        <main
          className={`grid min-h-0 flex-1 grid-cols-1 gap-3 sm:gap-4 ${
            isFullTeleprompter ? 'lg:grid-cols-1' : 'lg:grid-cols-[clamp(300px,26vw,400px)_minmax(0,1fr)]'
          }`}
          style={{ opacity: hudOpacity / 100 }}
        >
          <div className={`min-h-0 ${mobileTab === 'hearing' ? 'block' : 'hidden'} ${isFullTeleprompter ? 'lg:hidden' : 'lg:block'}`}>
            <DialogueRail
              messages={dialogueMessages}
              qaLookup={qaLookup}
              activeQAId={activeQA?.id ?? null}
              liveTranscript={liveTranscript}
              candidateLiveTranscript={candidateLiveTranscript}
              subscribeLiveTranscripts={subscribeLiveTranscripts}
              getLiveTranscript={getLiveTranscriptSnapshot}
              getCandidateLiveTranscript={getCandidateLiveTranscriptSnapshot}
              isCapturing={isCapturing}
              audioMode={audioMode}
              vuRef={hearingVuRef}
              onSelectQA={handleSelectQA}
              onAskAI={handleAskAIFromMessage}
            />
          </div>
          <div className={`min-h-0 ${mobileTab === 'prompter' ? 'block' : 'hidden'} lg:block`}>
            <AnswerStage
              qas={interviewQAs}
              activeQA={activeQA}
              activeIndex={activeIndex}
              isCapturing={isCapturing}
              isGenerating={isCopilotGenerating}
              isFrozen={isFrozen}
              isViewingHistory={isViewingHistory}
              pendingNewCount={pendingNewCount}
              fontSize={fontSize}
              prompterRef={prompterRef}
              content={answerContent}
              isSpeculativeHit={isActiveSpeculativeHit}
              patchSlot={activePatchSlot}
              bridge={stageBridge}
              pip={stagePip}
              focusTicker={isFullTeleprompter ? activeQA?.question || '' : null}
              liveTranscript={liveTranscript}
              subscribeLiveTranscripts={subscribeLiveTranscripts}
              getLiveTranscript={getLiveTranscriptSnapshot}
              needsTabAudio={needsTabAudio}
              frozenBanner={hudAnswer.frozenBanner}
              listeningLabel={hudT.listeningPlaceholder}
              onRepickTab={repickTabAudio}
              onSelect={handleSelectQA}
              onUnfreeze={handleToggleFreeze}
              onReturnToLive={handleReturnToLive}
              onRefine={handleRefineStage}
              onBridge={handleTriggerBridge}
              launchpad={launchpadNode}
            />
          </div>
        </main>

        <ControlDeck
          isCapturing={isCapturing}
          sessionDuration={sessionDuration}
          subscribeSessionDuration={subscribeSessionDuration}
          getSessionDuration={getSessionDurationSnapshot}
          isFrozen={isFrozen}
          pendingNewCount={pendingNewCount}
          triggerMode={triggerMode}
          hasLiveTranscript={Boolean(liveTranscript)}
          subscribeLiveTranscripts={subscribeLiveTranscripts}
          getLiveTranscript={getLiveTranscriptSnapshot}
          inputRef={manualInputRef}
          onStart={handleStartFromUi}
          onStop={handleStop}
          onToggleFreeze={handleToggleFreeze}
          onAnswerNow={handleAnswerNowFromUi}
          onAsk={handleRetryQuestion}
        />

        {isHistoryOpen && (
          <StealthHistoryDrawer
            isOpen={isHistoryOpen}
            onClose={() => setIsHistoryOpen(false)}
            questions={interviewQAs}
            activeId={activeQAId}
            onSelectQA={(id) => selectQA(id)}
            onClearHistory={() => {
              setInterviewQAs([]);
              resetTurnState();
            }}
          />
        )}

        {isProfileOpen && (
          <CandidateProfileModal
            isOpen={isProfileOpen}
            onClose={() => setIsProfileOpen(false)}
            onSave={(p) => {
              setCandidateProfile(p);
              candidateProfileRef.current = p;
            }}
            locale={locale}
          />
        )}

        <SoundCheckModal
          isOpen={isSoundCheckOpen}
          onClose={() => setIsSoundCheckOpen(false)}
          isCapturing={isCapturing}
          liveVolume={liveVolume}
          liveTranscript={liveTranscript}
          onStartCapture={startCapture}
          onStopCapture={stopCapture}
          audioSource={audioSource}
          candidateLiveTranscript={candidateLiveTranscript}
        />

        <CommandPalette isOpen={isPaletteOpen} onClose={() => setIsPaletteOpen(false)} commands={paletteCommands} />

        <TrialLimitBanner
          isOpen={showTrialLimitModal}
          reason={trialLimitReason}
          onClose={() => setShowTrialLimitModal(false)}
          onUpgradeToPro={() => router.push('/pricing')}
          onPlanUpgraded={(plan) => {
            setUserPlan(plan);
            userPlanRef.current = plan;
            setShowTrialLimitModal(false);
          }}
          onActivateDemoPro={() => {
            if (process.env.NODE_ENV !== 'development') {
              router.push('/pricing');
              return;
            }
            setUserPlan('pro');
            userPlanRef.current = 'pro';
            setShowTrialLimitModal(false);
            toast.success(hudToasts.demoProActive);
          }}
        />

        <AudioSetupWizard
          isOpen={isAudioWizardOpen}
          onClose={() => {
            setIsAudioWizardOpen(false);
            try { localStorage.setItem('ghostboard_audio_setup_done', 'true'); } catch {}
          }}
          onComplete={() => {
            setIsAudioWizardOpen(false);
            try { localStorage.setItem('ghostboard_audio_setup_done', 'true'); } catch {}
            if (!isCapturingRef.current) {
              void startCapture(audioSource);
            }
          }}
          isCapturing={isCapturing}
          liveVolume={liveVolume}
          liveTranscript={liveTranscript}
          onStartCapture={(source) => startCapture(source)}
          onStopCapture={stopCapture}
        />

        <CompanionQRModal isOpen={isCompanionQROpen} onClose={() => setIsCompanionQROpen(false)} />

        {pipContainer && (
          <DocumentPiPPrompter
            container={pipContainer}
            activeQA={activeQA}
            onClose={closePiP}
            onTriggerBridge={handleTriggerBridge}
            isBridgeActive={isBridgeActive}
            bridgePhrase={bridgePhrase}
          />
        )}
      </div>
    </SubpageStripesContainer>
  );
};

export default DualStreamCopilot;
