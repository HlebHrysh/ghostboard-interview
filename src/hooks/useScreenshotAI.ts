import { useState, useRef, useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { InterviewQAItem } from '@/types/interview';
import { CandidateProfile } from '@/components/CandidateProfileModal';
import type { TabAudioCapture } from '@/lib/tabAudioCapture';

interface UseScreenshotAIOptions {
  speechLanguageRef: React.MutableRefObject<string>;
  outputLanguageRef: React.MutableRefObject<string>;
  candidateProfileRef: React.MutableRefObject<CandidateProfile>;
  tabCaptureRef: React.RefObject<TabAudioCapture | { stream?: MediaStream | null; getStream?: () => MediaStream | null } | null>;
  setInterviewQAs: React.Dispatch<React.SetStateAction<InterviewQAItem[]>>;
  setActiveQAId: (id: string) => void;
  isFrozenRef: React.MutableRefObject<boolean>;
  activeQAIdRef: React.MutableRefObject<string | null>;
  setPendingNewCount: React.Dispatch<React.SetStateAction<number>>;
  hudBroadcastRef: React.MutableRefObject<BroadcastChannel | null>;
  sessionModeRef: React.MutableRefObject<'interview' | 'meeting'>;
  sessionDuration: number;
  sessionDurationRef?: React.MutableRefObject<number>;
}

/**
 * Grabs a single PNG frame from an active MediaStreamTrack and guarantees
 * `bitmap.close()` is called in a `finally` block to prevent GPU/memory leaks.
 */
export async function captureFrameFromVideoTrack(
  videoTrack: MediaStreamTrack
): Promise<string | null> {
  if (!videoTrack || videoTrack.readyState === 'ended') {
    return null;
  }

  const ImageCaptureCtor = (
    globalThis as unknown as {
      ImageCapture?: new (track: MediaStreamTrack) => { grabFrame: () => Promise<ImageBitmap> };
    }
  ).ImageCapture;
  if (!ImageCaptureCtor) {
    return null;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    const imageCapture = new ImageCaptureCtor(videoTrack);
    bitmap = await imageCapture.grabFrame();

    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);

    const dataUrl = canvas.toDataURL('image/png', 0.8);
    return dataUrl.split(',')[1] || null;
  } catch (err) {
    console.warn('Failed to capture local video frame:', err);
    return null;
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      try {
        bitmap.close();
      } catch {}
    }
  }
}

const MAX_SCREENSHOT_QAS = 80;

function formatScreenshotTime(secs: number): string {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function useScreenshotAI({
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
  sessionDurationRef: externalDurationRef,
}: UseScreenshotAIOptions) {
  const [isAnalyzingScreenshot, setIsAnalyzingScreenshot] = useState(false);
  const internalDurationRef = useRef(sessionDuration);
  if (!externalDurationRef) {
    internalDurationRef.current = sessionDuration;
  }
  const sessionDurationRef = externalDurationRef || internalDurationRef;

  const captureScreenFrame = useCallback(async (): Promise<string | null> => {
    const activeStream =
      tabCaptureRef.current?.stream ||
      (typeof tabCaptureRef.current?.getStream === 'function'
        ? tabCaptureRef.current.getStream()
        : null);
    const activeVideoTrack = activeStream?.getVideoTracks?.()[0];
    if (activeVideoTrack) {
      const captured = await captureFrameFromVideoTrack(activeVideoTrack);
      if (captured) return captured;
    }

    // One-shot fallback via browser getDisplayMedia when no active video track is bound
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia) {
      let tempStream: MediaStream | null = null;
      try {
        tempStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });
        const tempTrack = tempStream.getVideoTracks()[0];
        if (tempTrack) {
          return await captureFrameFromVideoTrack(tempTrack);
        }
      } catch (err) {
        console.warn('One-shot getDisplayMedia screenshot cancelled or failed:', err);
      } finally {
        tempStream?.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
      }
    }

    return null;
  }, [tabCaptureRef]);

  const analyzeScreenshotData = useCallback((data: {
    quickAnswer?: string;
    question?: string;
    startHook?: string;
    hints?: string[];
    tag?: string;
    codeSnippet?: string;
    deliveryTip?: string;
    [key: string]: unknown;
  }) => {
    if (data?.quickAnswer) {
      const now = Date.now();
      const finalQA: InterviewQAItem = {
        id: `qa_${now}`,
        timestamp: now,
        timecode: formatScreenshotTime(sessionDurationRef.current),
        question: data.question || 'Знімок екрана (Аналіз коду)',
        startHook: data.startHook || data.quickAnswer,
        quickAnswer: data.quickAnswer,
        hints: data.hints?.length ? data.hints : ['Опиши логіку', 'Оціни складність алгоритму'],
        tag: data.tag || '#VisionAI',
        codeSnippet: data.codeSnippet,
        deliveryTip: data.deliveryTip,
      };

      setInterviewQAs((prev) => [finalQA, ...prev.slice(0, MAX_SCREENSHOT_QAS - 1)]);

      if (isFrozenRef.current) {
        setPendingNewCount((prev) => prev + 1);
        toast.info('📸 Vision AI проаналізував код (+1 у черзі). [Space] для переходу.', {
          id: 'freeze-queue-toast',
          duration: 4000,
        });
      } else {
        setActiveQAId(finalQA.id);
        activeQAIdRef.current = finalQA.id;
      }

      fetch('/api/ai/interview-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD_OR_UPDATE_QA',
          qa: finalQA,
          activeId: isFrozenRef.current ? activeQAIdRef.current : finalQA.id,
        }),
      }).catch(() => {});

      hudBroadcastRef.current?.postMessage({
        type: 'NEW_QA',
        qa: finalQA,
      });
    }
  }, [activeQAIdRef, hudBroadcastRef, isFrozenRef, sessionDurationRef, setActiveQAId, setInterviewQAs, setPendingNewCount]);

  const handleTriggerScreenshot = useCallback(async () => {
    if (isAnalyzingScreenshot) return;
    setIsAnalyzingScreenshot(true);
    const toastId = toast.loading('📸 Роблю знімок екрана та аналізую код (Gemini Vision)...');

    try {
      const liveFrameBase64 = await captureScreenFrame();

      if (!liveFrameBase64) {
        const isEn =
          outputLanguageRef.current === 'en' || speechLanguageRef.current === 'en';
        toast.error(
          isEn
            ? 'Share a tab or screen with video access to capture and analyze a screenshot.'
            : 'Увімкніть шаринг вкладки чи екрана з відео, щоб зробити та проаналізувати знімок коду.',
          { id: toastId }
        );
        return;
      }

      const res = await fetch('/api/ai/screenshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: liveFrameBase64,
          mimeType: 'image/png',
          locale: speechLanguageRef.current,
          outputLanguage: outputLanguageRef.current,
          candidateProfile: candidateProfileRef.current,
          sessionMode: sessionModeRef.current,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Помилка аналізу знімка екрана');
      }

      const data = await res.json();
      analyzeScreenshotData(data);

      toast.success(
        data.codeFound
          ? `✅ Код (${data.language || 'Code'}) проаналізовано!`
          : '📸 Знімок екрана оброблено!',
        { id: toastId }
      );
    } catch (err: unknown) {
      console.error(err);
      toast.error((err as { message?: string })?.message || 'Помилка аналізу екрана', { id: toastId });
    } finally {
      setIsAnalyzingScreenshot(false);
    }
  }, [analyzeScreenshotData, candidateProfileRef, captureScreenFrame, isAnalyzingScreenshot, outputLanguageRef, sessionModeRef, speechLanguageRef]);

  const handleTriggerScreenshotRef = useRef(handleTriggerScreenshot);
  useEffect(() => {
    handleTriggerScreenshotRef.current = handleTriggerScreenshot;
  }, [handleTriggerScreenshot]);
  return {
    isAnalyzingScreenshot,
    handleTriggerScreenshot,
    handleTriggerScreenshotRef,
  };
}
