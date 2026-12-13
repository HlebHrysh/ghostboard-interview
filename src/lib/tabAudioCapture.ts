import { DeepgramLiveClient, DeepgramTranscriptResult } from './deepgramLive';

export type SpeakerType = 'interviewer' | 'candidate';

export interface MicRoutingPlan {
  routeMicToInterviewer: boolean;
  startInterviewerStt: boolean;
  startCandidateStt: boolean;
}

export function resolveMicRoutingPlan(
  requestedSource: 'mic' | 'tab',
  hasTabAudio: boolean,
  isMicActive: boolean
): MicRoutingPlan {
  // Only route mic to interviewer when the user EXPLICITLY selected acoustic room-mic mode ('mic').
  // When 'tab' was requested and tab audio is unavailable/declined (fallback mic), keep candidate mic
  // strictly isolated on the 'candidate' channel so it is NEVER mislabeled as speaker: 'interviewer'.
  const routeMicToInterviewer = isMicActive && requestedSource === 'mic';
  return {
    routeMicToInterviewer,
    startInterviewerStt: hasTabAudio || routeMicToInterviewer,
    startCandidateStt: isMicActive && !routeMicToInterviewer,
  };
}

export interface TabCaptureOptions {
  source?: 'mic' | 'tab';
  onVolumeChange?: (volume: number, candidateVolume?: number) => void;
  onAudioChunk?: (blob: Blob) => void;
  chunkIntervalMs?: number;
  includeMic?: boolean;
  deepgramApiKey?: string;
  getDeepgramApiKey?: () => Promise<string>;
  speechLanguage?: string;
  onLiveTranscript?: (
    text: string,
    isFinal: boolean,
    speechFinal: boolean,
    speaker?: SpeakerType
  ) => void;
  onUtteranceEnd?: () => void;
  onConnectionStateChange?: (state: 'connected' | 'reconnecting' | 'disconnected') => void;
  customStackOrCv?: string | string[];
}

export interface TabCaptureResult {
  stream: MediaStream;
  tabTitle: string;
  isMicIncluded: boolean;
  hasTabAudio: boolean;
}

interface SpeechRecognitionResultItem {
  transcript: string;
  confidence?: number;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItem;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export class TabAudioCapture {
  public stream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  
  // Analysers for dual visual metering
  private analyser: AnalyserNode | null = null;
  private interviewerAnalyser: AnalyserNode | null = null;
  private candidateAnalyser: AnalyserNode | null = null;

  // Dedicated routing gain nodes to prevent cross-talk
  private interviewerGainNode: GainNode | null = null;
  private candidateGainNode: GainNode | null = null;
  private masterMixNode: GainNode | null = null;
  private silentGainNode: GainNode | null = null;

  private mediaRecorder: MediaRecorder | null = null;
  private mixedDestination: MediaStreamAudioDestinationNode | null = null;
  private tabSourceNode: MediaStreamAudioSourceNode | null = null;
  private micSourceNode: MediaStreamAudioSourceNode | null = null;

  // Dedicated STT instances
  private deepgramClient: DeepgramLiveClient | null = null;
  private candidateDeepgramClient: DeepgramLiveClient | null = null;
  private candidateSpeechRecognition: SpeechRecognitionLike | null = null;
  private webSpeechRecognition: SpeechRecognitionLike | null = null;

  private captureEpoch = 0;
  private micEpoch = 0;
  private isCapturing = false;
  private hasTabAudio = false;
  private isMicActive = false;
  private micConnectedToInterviewer = false;
  private isDeepgramConfigured = false;
  private currentOptions: TabCaptureOptions | null = null;
  private chunkVolumeObserver: ((interviewerVol: number, candidateVol?: number) => void) | null = null;
  private chunkTimeout: ReturnType<typeof setTimeout> | null = null;
  private volumeInterval: ReturnType<typeof setInterval> | null = null;
  private isLoopActive = false;
  private tabDataArray: Float32Array<ArrayBuffer> = new Float32Array(64);
  private micDataArray: Float32Array<ArrayBuffer> = new Float32Array(64);

  public getStream(): MediaStream | null {
    return this.stream;
  }

  public async updateLanguage(newLang: 'uk' | 'ru' | 'en' | 'auto'): Promise<void> {
    if (this.currentOptions) {
      this.currentOptions.speechLanguage = newLang;
    }
    if (this.deepgramClient) {
      console.log('[TabCapture] Dynamically switching speech recognition language to:', newLang);
      await this.deepgramClient.setLanguage(newLang);
    }
    if (this.candidateDeepgramClient) {
      await this.candidateDeepgramClient.setLanguage(newLang);
    }
  }

  public reconnect(): void {
    if (this.deepgramClient) {
      console.log('[TabCapture] Manual reconnect called (interviewer)');
      void this.deepgramClient.reconnect().catch((err) => {
        console.warn('[TabCapture] Interviewer reconnect failed:', err);
      });
    }
    if (this.candidateDeepgramClient) {
      console.log('[TabCapture] Manual reconnect called (candidate)');
      void this.candidateDeepgramClient.reconnect().catch((err) => {
        console.warn('[TabCapture] Candidate reconnect failed:', err);
      });
    }
  }

  public async startCapture(options?: TabCaptureOptions): Promise<TabCaptureResult> {
    if (
      this.isCapturing ||
      this.stream ||
      this.micStream ||
      this.audioContext ||
      this.deepgramClient ||
      this.candidateDeepgramClient
    ) {
      this.stopCapture();
    }

    const myEpoch = ++this.captureEpoch;
    this.currentOptions = options || null;
    const requestedSource = options?.source || 'mic';

    // 1. Create/resume AudioContext synchronously during user click to guarantee running state in Chrome
    if (typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!this.audioContext || this.audioContext.state === 'closed') {
        this.audioContext = new AudioCtx();
      }
      if (this.audioContext.state === 'suspended') {
        this.audioContext.resume().catch(() => {});
      }
    }

    const emptyAbortResult = (): TabCaptureResult => ({
      stream: (typeof MediaStream !== 'undefined' ? new MediaStream() : null) as unknown as MediaStream,
      tabTitle: '',
      isMicIncluded: false,
      hasTabAudio: false,
    });

    try {
      let acquiredDisplayStream: MediaStream | null = null;
      // If user explicitly requests tab audio (e.g. from soundcheck or default start), prompt getDisplayMedia
      if (requestedSource === 'tab') {
        try {
          // Tier 1: Modern Chromium on Windows, macOS, Linux
          acquiredDisplayStream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              displaySurface: 'browser',
              width: { ideal: 640, max: 1280 },
              height: { ideal: 360, max: 720 },
              frameRate: { ideal: 5, max: 10 },
            },
            audio: {
              suppressLocalAudioPlayback: false,
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
            preferCurrentTab: false,
            selfBrowserSurface: 'exclude',
            systemAudio: 'include',
            surfaceSwitching: 'include',
          } as unknown as DisplayMediaStreamOptions);
        } catch (displayErr: unknown) {
          const dErr = displayErr as { name?: string; message?: string };
          if (dErr.name === 'NotAllowedError' || dErr.name === 'AbortError') {
            console.warn('[TabCapture] User dismissed getDisplayMedia dialog. Falling back to default microphone.');
            if (this.captureEpoch === myEpoch && typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('ghostboard:audio_toast', {
                  detail: {
                    type: 'info',
                    message:
                      'Вкладку не вибрано. Підключено лише ваш мікрофон (канал кандидата); щоб чути інтервʼюера — натисніть «Share tab audio».',
                  },
                })
              );
            }
          } else {
            // Tier 2: Simpler constraints if browser rejected displaySurface or suppressLocalAudioPlayback
            try {
              acquiredDisplayStream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true,
              });
            } catch (retryErr: unknown) {
              console.warn('[TabCapture] Fallback getDisplayMedia cancelled or failed. Using mic on candidate channel only.', retryErr);
              if (this.captureEpoch === myEpoch && typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('ghostboard:audio_toast', {
                    detail: {
                      type: 'info',
                      message:
                        'Не вдалося захопити вкладку. Підключено лише мікрофон кандидата; оберіть вкладку з аудіо для інтервʼюера.',
                    },
                  })
                );
              }
            }
          }
        }
      }

      if (this.captureEpoch !== myEpoch) {
        acquiredDisplayStream?.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        return emptyAbortResult();
      }
      this.stream = acquiredDisplayStream;

      const audioTracks = this.stream ? this.stream.getAudioTracks() : [];
      const hasTabAudio = audioTracks.length > 0;
      this.hasTabAudio = hasTabAudio;

      if (requestedSource === 'tab') {
        if (!hasTabAudio) {
          console.warn('[TabCapture] Selected screen/window has no audio track.');
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('ghostboard:tab_audio_status', {
                detail: { hasTabAudio: false },
              })
            );
            window.dispatchEvent(
              new CustomEvent('ghostboard:audio_toast', {
                detail: {
                  type: 'warning',
                  message: 'Увага! У вікні вибору Chrome ви не поставили галочку «Поділитися аудіо вкладки». Для відповідей асистента потрібен звук співрозмовника.',
                },
              })
            );
          }
        } else if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('ghostboard:tab_audio_status', {
              detail: { hasTabAudio: true },
            })
          );
        }
      }

      // Capture default microphone directly ONLY if source is explicitly 'mic', or if includeMic was explicitly requested
      const shouldCaptureMic = requestedSource === 'mic' || Boolean(options?.includeMic);

      if (shouldCaptureMic) {
        try {
          const isSplitCandidateMic = requestedSource === 'tab';
          const micAudio = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: isSplitCandidateMic,
              noiseSuppression: true,
              autoGainControl: isSplitCandidateMic,
            },
          });
          if (this.captureEpoch !== myEpoch) {
            micAudio.getTracks().forEach((t) => { try { t.stop(); } catch {} });
            return emptyAbortResult();
          }
          this.micStream = micAudio;
          this.isMicActive = true;
          console.log('[TabCapture] Attached default microphone stream.');
        } catch (micErr) {
          if (this.captureEpoch !== myEpoch) {
            return emptyAbortResult();
          }
          console.warn('[TabCapture] Could not get default microphone audio:', micErr);
          if (!this.stream) {
            throw new Error('Не вдалося отримати доступ до мікрофона за замовчуванням. Перевірте дозволи браузера.');
          }
        }
      } else {
        // Strict Channel Isolation: Ensure any microphone tracks are physically stopped so user's own voice cannot be picked up
        if (this.micStream) {
          this.micStream.getTracks().forEach((track) => track.stop());
          this.micStream = null;
        }
        this.isMicActive = false;
      }

      // If no separate display stream, use micStream as the primary stream
      if (!this.stream && this.micStream) {
        this.stream = this.micStream;
      }

      if (!this.stream) {
        throw new Error('Не вдалося підключитися до аудіопристрою за замовчуванням.');
      }

      this.isCapturing = true;
      const tabTitle = this.stream.getVideoTracks()[0]?.label || 'Мікрофон за замовчуванням';

      // Set up Dual-Channel Web Audio pipeline for mixing, separate metering & isolated transcription
      if (typeof window !== 'undefined') {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!this.audioContext || this.audioContext.state === 'closed') {
          this.audioContext = new AudioCtx();
        }
        if (this.audioContext.state === 'suspended') {
          await this.audioContext.resume().catch((err) => console.warn('AudioContext resume deferred:', err));
          if (this.captureEpoch !== myEpoch) {
            return emptyAbortResult();
          }
        }

        this.mixedDestination = this.audioContext.createMediaStreamDestination();

        // 1. General master analyser
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 64;

        // 2. Dedicated Interviewer analyser & gain node
        this.interviewerAnalyser = this.audioContext.createAnalyser();
        this.interviewerAnalyser.fftSize = 64;
        this.interviewerGainNode = this.audioContext.createGain();
        this.interviewerGainNode.gain.value = 1.0;
        this.interviewerGainNode.connect(this.interviewerAnalyser);

        // 3. Dedicated Candidate analyser & gain node
        this.candidateAnalyser = this.audioContext.createAnalyser();
        this.candidateAnalyser.fftSize = 64;
        this.candidateGainNode = this.audioContext.createGain();
        this.candidateGainNode.gain.value = 1.0;
        this.candidateGainNode.connect(this.candidateAnalyser);

        // Silent destination pump (gain 0.0) keeps Web Audio pull active without speaker echo
        this.silentGainNode = this.audioContext.createGain();
        this.silentGainNode.gain.value = 0.0;
        this.silentGainNode.connect(this.audioContext.destination);
        this.interviewerGainNode.connect(this.silentGainNode);
        this.candidateGainNode.connect(this.silentGainNode);

        // Master mixing node that aggregates audio for MediaRecorder recording
        const masterMixNode = this.audioContext.createGain();
        masterMixNode.gain.value = 1.0;
        this.masterMixNode = masterMixNode;

        const routing = resolveMicRoutingPlan(
          requestedSource,
          hasTabAudio,
          Boolean(this.micStream && this.isMicActive)
        );

        // Route tab audio (Interviewer) strictly to interviewerGainNode
        if (hasTabAudio && this.stream && this.stream !== this.micStream) {
          this.tabSourceNode = this.audioContext.createMediaStreamSource(this.stream);
          this.tabSourceNode.connect(this.interviewerGainNode);
          this.tabSourceNode.connect(masterMixNode);
        }

        // Route mic audio (Candidate) strictly to candidateGainNode
        this.micConnectedToInterviewer = false;
        if (this.micStream && this.isMicActive) {
          this.micSourceNode = this.audioContext.createMediaStreamSource(this.micStream);
          this.micSourceNode.connect(this.candidateGainNode);

          // In Acoustic / Room Mic Mode (only when user explicitly chose 'mic'):
          // Connect mic to interviewerGainNode so the AI captures speech from laptop speakers.
          if (routing.routeMicToInterviewer) {
            this.micSourceNode.connect(this.interviewerGainNode);
            this.micConnectedToInterviewer = true;
          }
          this.micSourceNode.connect(masterMixNode);
        }

        masterMixNode.connect(this.mixedDestination);
        masterMixNode.connect(this.analyser);

        // Real-time volume loop measuring both Interviewer and Candidate separately
        // Uses background-safe setInterval to prevent freezing when tab is in background or minimized
        const tabDataArray = this.tabDataArray;
        const micDataArray = this.micDataArray;
        let lastDispatched = 0;
        let lastSentZero = false;

        const checkVolume = () => {
          if (!this.isCapturing || this.captureEpoch !== myEpoch) return;

          let interviewerVol = 0;
          if (this.interviewerAnalyser && (this.hasTabAudio || this.micConnectedToInterviewer)) {
            this.interviewerAnalyser.getFloatTimeDomainData(tabDataArray);
            let sumSquares = 0;
            for (let i = 0; i < tabDataArray.length; i++) {
              sumSquares += tabDataArray[i] * tabDataArray[i];
            }
            const rms = Math.sqrt(sumSquares / tabDataArray.length);
            interviewerVol = Math.min(100, Math.round(rms * 10 * 100));
          }

          let candidateVol = 0;
          if (this.candidateAnalyser && this.micStream && this.isMicActive) {
            this.candidateAnalyser.getFloatTimeDomainData(micDataArray);
            let sumSquares = 0;
            for (let i = 0; i < micDataArray.length; i++) {
              sumSquares += micDataArray[i] * micDataArray[i];
            }
            const rms = Math.sqrt(sumSquares / micDataArray.length);
            candidateVol = Math.min(100, Math.round(rms * 10 * 100));
          }

          // Combined volume for global visual indicator
          const combinedVol = Math.max(interviewerVol, candidateVol);
          const now = Date.now();

          if (now - lastDispatched >= 50) {
            lastDispatched = now;
            const isZero = combinedVol === 0 && interviewerVol === 0 && candidateVol === 0;
            if (!isZero || !lastSentZero) {
              lastSentZero = isZero;
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('ghostboard:audio_volume', {
                    detail: {
                      volume: combinedVol,
                      interviewer: interviewerVol,
                      candidate: candidateVol,
                    },
                  })
                );
              }
              if (options?.onVolumeChange) {
                options.onVolumeChange(interviewerVol, candidateVol);
              }
            }
            if (this.chunkVolumeObserver) {
              this.chunkVolumeObserver(interviewerVol, candidateVol);
            }
          }
        };

        if (this.volumeInterval) clearInterval(this.volumeInterval);
        this.volumeInterval = setInterval(checkVolume, 50);

        // ⚡ Deepgram Live Streaming: Ultra-low latency (~150-200ms) for INTERVIEWER SPEECH
        // STRICT RULE: Attaches ONLY to interviewerGainNode (Tab audio, or explicit acoustic mic mode).
        // NEVER falls back to candidate mic when tab audio was declined/unavailable!
        const hasKey = Boolean(options?.getDeepgramApiKey || options?.deepgramApiKey);
        if (routing.startInterviewerStt && hasKey && options?.onLiveTranscript && this.interviewerGainNode) {
          this.isDeepgramConfigured = true;
          await this.startInterviewerDeepgram(options, myEpoch);
          if (this.captureEpoch !== myEpoch) {
            return emptyAbortResult();
          }
        }

        // 🎙️ Candidate Microphone Speech Transcription (Dedicated Isolated Stream)
        // Runs whenever mic is active and NOT routed to interviewer (i.e. dual tab+mic OR tab-declined fallback mic).
        if (
          routing.startCandidateStt &&
          options?.onLiveTranscript &&
          this.candidateGainNode
        ) {
          await this.startCandidateSpeechRecognition(options);
          if (this.captureEpoch !== myEpoch) {
            return emptyAbortResult();
          }
        }
      }

      // Initialize MediaRecorder for streaming standalone audio chunks to AI
      if (options?.onAudioChunk && typeof MediaRecorder !== 'undefined') {
        const recordStream = this.mixedDestination
          ? this.mixedDestination.stream
          : new MediaStream(this.stream.getAudioTracks());

        let mimeType = 'audio/webm;codecs=opus';
        if (!MediaRecorder.isTypeSupported(mimeType)) {
          if (MediaRecorder.isTypeSupported('audio/webm')) {
            mimeType = 'audio/webm';
          } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
            mimeType = 'audio/mp4';
          } else {
            mimeType = '';
          }
        }

        const interval = options.chunkIntervalMs || 15000;
        this.isLoopActive = true;
        let activeRecorder: MediaRecorder | null = null;
        let chunkStartTime = Date.now();
        let hasSpeechInChunk = false;
        let lastSpeechTime = 0;

        const flushCurrentChunk = () => {
          if (this.chunkTimeout) {
            clearTimeout(this.chunkTimeout);
            this.chunkTimeout = null;
          }
          if (activeRecorder && activeRecorder.state === 'recording') {
            try {
              activeRecorder.stop();
            } catch {}
          }
        };

        this.chunkVolumeObserver = (interviewerVol: number) => {
          const now = Date.now();
          // Flush only when interviewer finishes speaking!
          if (interviewerVol > 6) {
            hasSpeechInChunk = true;
            lastSpeechTime = now;
          } else if (hasSpeechInChunk) {
            const speechDuration = lastSpeechTime - chunkStartTime;
            const silenceDuration = now - lastSpeechTime;
            if (speechDuration >= 1000 && silenceDuration >= 750) {
              hasSpeechInChunk = false;
              flushCurrentChunk();
            }
          }
        };

        const startChunkSession = () => {
          if (!this.isCapturing || !this.isLoopActive) return;

          try {
            const recorder = mimeType
              ? new MediaRecorder(recordStream, { mimeType })
              : new MediaRecorder(recordStream);

            this.mediaRecorder = recorder;
            activeRecorder = recorder;
            chunkStartTime = Date.now();
            hasSpeechInChunk = false;
            lastSpeechTime = 0;

            const collectedBlobs: Blob[] = [];

            recorder.ondataavailable = (event: BlobEvent) => {
              if (event.data && event.data.size > 0) {
                collectedBlobs.push(event.data);
              }
            };

            recorder.onstop = () => {
              if (collectedBlobs.length > 0 && this.isCapturing) {
                const completeBlob = new Blob(collectedBlobs, { type: recorder.mimeType || 'audio/webm' });
                if (completeBlob.size > 1500) {
                  options.onAudioChunk?.(completeBlob);
                }
              }
              if (this.isCapturing && this.isLoopActive) {
                startChunkSession();
              }
            };

            recorder.start();

            this.chunkTimeout = setTimeout(() => {
              flushCurrentChunk();
            }, interval);
          } catch (recErr) {
            console.warn('Could not initialize MediaRecorder on audio stream:', recErr);
          }
        };

        startChunkSession();
      }

      // Handle user stopping share via browser native banner or device disconnect
      const dispatchDisconnect = (reason: 'tab' | 'mic') => {
        if (typeof window !== 'undefined' && this.isCapturing) {
          window.dispatchEvent(
            new CustomEvent('ghostboard:audio_disconnected', { detail: { reason } })
          );
        }
        this.stopCapture();
      };

      if (this.stream.getVideoTracks()[0]) {
        this.stream.getVideoTracks()[0].onended = () => dispatchDisconnect('tab');
      }
      if (this.micStream && this.micStream.getAudioTracks()[0]) {
        this.micStream.getAudioTracks()[0].onended = () => {
          if (this.hasTabAudio) {
            // Optional candidate mic disconnected — keep interviewer tab capture running uninterrupted
            this.disableMicrophone();
          } else {
            dispatchDisconnect('mic');
          }
        };
      } else if (this.stream.getAudioTracks()[0] && requestedSource === 'mic') {
        this.stream.getAudioTracks()[0].onended = () => dispatchDisconnect('mic');
      }

      return {
        stream: this.stream,
        tabTitle,
        isMicIncluded: this.isMicActive,
        hasTabAudio,
      };
    } catch (err: unknown) {
      this.stopCapture();
      throw err;
    }
  }

  /**
   * Attaches the user's microphone strictly to the isolated `candidateGainNode` while
   * keeping the active interviewer tab capture & Deepgram socket warm and uninterrupted.
   */
  public async enableMicrophone(): Promise<boolean> {
    if (!this.isCapturing || !this.audioContext || !this.candidateGainNode) {
      return false;
    }

    if (this.micStream) {
      const tracks = this.micStream.getAudioTracks();
      const hasLiveTrack = tracks.some((t) => t.readyState !== 'ended');
      if (hasLiveTrack) {
        tracks.forEach((t) => {
          t.enabled = true;
        });
        this.isMicActive = true;
        if (this.currentOptions?.onLiveTranscript) {
          await this.startCandidateSpeechRecognition(this.currentOptions);
        }
        return true;
      }
      this.disableMicrophone();
    }

    const myMicEpoch = ++this.micEpoch;
    try {
      const micAudio = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!this.isCapturing || !this.audioContext || !this.candidateGainNode || this.micEpoch !== myMicEpoch) {
        micAudio.getTracks().forEach((t) => {
          try {
            t.onended = null;
            t.stop();
          } catch {}
        });
        return false;
      }

      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume().catch(() => {});
      }

      const track = micAudio.getAudioTracks()[0];
      if (track) {
        track.onended = () => {
          if (this.hasTabAudio) {
            this.disableMicrophone();
          } else {
            this.stopCapture();
          }
        };
      }

      this.micStream = micAudio;
      this.micConnectedToInterviewer = false;
      this.micSourceNode = this.audioContext.createMediaStreamSource(micAudio);
      // Strictly route ONLY to candidate branch (+ masterMixNode if recording) — NEVER interviewerGainNode!
      this.micSourceNode.connect(this.candidateGainNode);
      if (this.masterMixNode) {
        this.micSourceNode.connect(this.masterMixNode);
      }
      this.isMicActive = true;

      if (this.currentOptions?.onLiveTranscript) {
        await this.startCandidateSpeechRecognition(this.currentOptions);
      }
      return true;
    } catch (err) {
      console.warn('[TabCapture] Could not enable candidate microphone dynamically:', err);
      this.disableMicrophone();
      return false;
    }
  }

  public async toggleMicInMix(): Promise<boolean> {
    if (!this.isCapturing || !this.audioContext) {
      return false;
    }
    if (this.isMicActive && this.micStream) {
      this.disableMicrophone();
      return false;
    }
    return this.enableMicrophone();
  }

  public disableMicrophone(): void {
    this.micEpoch++;
    if (this.candidateDeepgramClient) {
      try {
        this.candidateDeepgramClient.stop();
      } catch {}
      this.candidateDeepgramClient = null;
    }
    if (this.candidateSpeechRecognition) {
      const rec = this.candidateSpeechRecognition;
      this.candidateSpeechRecognition = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {}
    }
    if (this.micStream) {
      this.micStream.getAudioTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {}
      });
      this.micStream = null;
    }
    if (this.micSourceNode) {
      try {
        this.micSourceNode.disconnect();
      } catch {}
      this.micSourceNode = null;
    }
    this.micConnectedToInterviewer = false;
    this.isMicActive = false;
  }

  public stopCapture(): void {
    this.captureEpoch++;
    this.micEpoch++;
    this.isCapturing = false;
    this.hasTabAudio = false;
    this.isLoopActive = false;
    this.isMicActive = false;
    this.micConnectedToInterviewer = false;
    this.currentOptions = null;
    this.chunkVolumeObserver = null;

    if (this.volumeInterval) {
      clearInterval(this.volumeInterval);
      this.volumeInterval = null;
    }

    if (this.deepgramClient) {
      try {
        this.deepgramClient.stop();
      } catch {}
      this.deepgramClient = null;
    }

    if (this.candidateDeepgramClient) {
      try {
        this.candidateDeepgramClient.stop();
      } catch {}
      this.candidateDeepgramClient = null;
    }

    if (this.chunkTimeout) {
      clearTimeout(this.chunkTimeout);
      this.chunkTimeout = null;
    }

    if (this.mediaRecorder) {
      try {
        this.mediaRecorder.ondataavailable = null;
        this.mediaRecorder.onstop = null;
        this.mediaRecorder.onerror = null;
        if (this.mediaRecorder.state !== 'inactive') {
          this.mediaRecorder.stop();
        }
      } catch {}
      this.mediaRecorder = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {}
      });
      this.stream = null;
    }

    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {}
      });
      this.micStream = null;
    }

    if (this.webSpeechRecognition) {
      const rec = this.webSpeechRecognition;
      this.webSpeechRecognition = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {}
    }

    if (this.candidateSpeechRecognition) {
      const rec = this.candidateSpeechRecognition;
      this.candidateSpeechRecognition = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {}
    }

    if (this.tabSourceNode) {
      try { this.tabSourceNode.disconnect(); } catch {}
      this.tabSourceNode = null;
    }

    if (this.micSourceNode) {
      try { this.micSourceNode.disconnect(); } catch {}
      this.micSourceNode = null;
    }

    if (this.interviewerGainNode) {
      try { this.interviewerGainNode.disconnect(); } catch {}
      this.interviewerGainNode = null;
    }

    if (this.candidateGainNode) {
      try { this.candidateGainNode.disconnect(); } catch {}
      this.candidateGainNode = null;
    }

    if (this.masterMixNode) {
      try { this.masterMixNode.disconnect(); } catch {}
      this.masterMixNode = null;
    }

    if (this.silentGainNode) {
      try { this.silentGainNode.disconnect(); } catch {}
      this.silentGainNode = null;
    }

    if (this.analyser) {
      try { this.analyser.disconnect(); } catch {}
      this.analyser = null;
    }

    if (this.interviewerAnalyser) {
      try { this.interviewerAnalyser.disconnect(); } catch {}
      this.interviewerAnalyser = null;
    }

    if (this.candidateAnalyser) {
      try { this.candidateAnalyser.disconnect(); } catch {}
      this.candidateAnalyser = null;
    }

    if (this.mixedDestination) {
      try { this.mixedDestination.disconnect(); } catch {}
      this.mixedDestination = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        void this.audioContext.close().catch(() => {});
      } catch {}
    }
    this.audioContext = null;
  }

  public async repickTabAudio(): Promise<boolean> {
    if (!this.audioContext || this.audioContext.state === 'closed') {
      return false;
    }
    const startEpoch = this.captureEpoch;
    try {
      const newDisplayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: 'browser',
          width: { ideal: 640, max: 1280 },
          height: { ideal: 360, max: 720 },
          frameRate: { ideal: 5, max: 10 },
        },
        audio: {
          suppressLocalAudioPlayback: false,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        preferCurrentTab: false,
        selfBrowserSurface: 'exclude',
        systemAudio: 'include',
        surfaceSwitching: 'include',
      } as unknown as DisplayMediaStreamOptions);

      if (this.captureEpoch !== startEpoch || !this.isCapturing || !this.audioContext || (this.audioContext.state as AudioContextState) === 'closed') {
        newDisplayStream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        return false;
      }

      const tracks = newDisplayStream.getAudioTracks();
      if (tracks.length === 0) {
        newDisplayStream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('ghostboard:audio_toast', {
              detail: {
                type: 'warning',
                message: 'В обраному вікні немає аудіодоріжки. Оберіть вкладку Chrome та поставте галочку «Поділитися аудіо вкладки».',
              },
            })
          );
        }
        return false;
      }

      // Stop old display tracks if any
      if (this.stream && this.stream !== this.micStream) {
        this.stream.getTracks().forEach((t) => t.stop());
      }
      this.stream = newDisplayStream;

      // Disconnect candidate mic from interviewer branch if it had been bridged while tab lacked audio
      if (this.micConnectedToInterviewer && this.micSourceNode && this.interviewerGainNode) {
        try {
          this.micSourceNode.disconnect(this.interviewerGainNode);
        } catch {}
        this.micConnectedToInterviewer = false;
      }

      if (this.tabSourceNode) {
        try { this.tabSourceNode.disconnect(); } catch {}
      }

      this.tabSourceNode = this.audioContext.createMediaStreamSource(newDisplayStream);
      this.hasTabAudio = true;
      if (this.interviewerGainNode) {
        this.tabSourceNode.connect(this.interviewerGainNode);
      }
      if (this.masterMixNode) {
        this.tabSourceNode.connect(this.masterMixNode);
      }

      if (!this.deepgramClient && this.currentOptions?.onLiveTranscript) {
        await this.startInterviewerDeepgram(this.currentOptions, startEpoch);
      }

      if (newDisplayStream.getVideoTracks()[0]) {
        newDisplayStream.getVideoTracks()[0].onended = () => {
          this.stopCapture();
        };
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('ghostboard:tab_audio_status', {
            detail: { hasTabAudio: true },
          })
        );
        window.dispatchEvent(
          new CustomEvent('ghostboard:audio_toast', {
            detail: {
              type: 'info',
              message: '✅ Аудіо вкладки співрозмовника успішно підключено!',
            },
          })
        );
      }
      return true;
    } catch (e) {
      console.warn('[TabAudioCapture] repickTabAudio error:', e);
      return false;
    }
  }

  private async startInterviewerDeepgram(options: TabCaptureOptions, myEpoch: number): Promise<void> {
    if (!this.audioContext || !this.interviewerGainNode || !options.onLiveTranscript || this.deepgramClient) {
      return;
    }
    const hasKey = Boolean(options.getDeepgramApiKey || options.deepgramApiKey);
    if (!hasKey) return;

    try {
      const client = new DeepgramLiveClient();
      this.deepgramClient = client;
      const getApiKeyProvider = options.getDeepgramApiKey || (async () => options.deepgramApiKey || '');
      await client.startWithNode(this.audioContext, this.interviewerGainNode, {
        getApiKey: getApiKeyProvider,
        language: options.speechLanguage || 'uk',
        customStackOrCv: options.customStackOrCv,
        onTranscript: (res: DeepgramTranscriptResult) => {
          options.onLiveTranscript?.(res.text, res.isFinal, res.speechFinal, 'interviewer');
        },
        onUtteranceEnd: options.onUtteranceEnd,
        onStateChange: (state) => {
          options.onConnectionStateChange?.(state);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('ghostboard:stt_state', { detail: state }));
          }
        },
        onError: (err) => {
          console.warn('[TabAudioCapture] Deepgram interviewer stream warning:', err);
        },
      });
      if (this.captureEpoch !== myEpoch) {
        client.stop();
        if (this.deepgramClient === client) this.deepgramClient = null;
      }
    } catch (dgErr: unknown) {
      if (this.captureEpoch !== myEpoch) {
        return;
      }
      const errObj = dgErr as { message?: string };
      const errMsg = errObj?.message || 'Помилка підключення до Deepgram';
      console.error('[TabAudioCapture] Could not start Deepgram interviewer client:', dgErr);
      options.onConnectionStateChange?.('disconnected');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ghostboard:stt_state', { detail: 'disconnected' }));
        window.dispatchEvent(
          new CustomEvent('ghostboard:audio_toast', {
            detail: {
              type: 'warning',
              message: `STT відключено: ${errMsg}`,
            },
          })
        );
      }
      throw new Error(`STT відключено: ${errMsg}`);
    }
  }

  private async startCandidateSpeechRecognition(options?: TabCaptureOptions) {
    if (typeof window === 'undefined' || this.candidateDeepgramClient || this.candidateSpeechRecognition) return;
    const myEpoch = this.captureEpoch;

    // 1. Primary: Dedicated Deepgram Nova-3 WebSocket for Candidate mic (works 100% reliably on Linux)
    const hasKey = Boolean(options?.getDeepgramApiKey || options?.deepgramApiKey);
    if (hasKey && this.audioContext && this.candidateGainNode) {
      try {
        console.log('[TabAudioCapture] Launching dedicated Deepgram Live client for Candidate microphone...');
        const candClient = new DeepgramLiveClient();
        this.candidateDeepgramClient = candClient;
        const getApiKeyProvider = options?.getDeepgramApiKey || (async () => options?.deepgramApiKey || '');
        await candClient.startWithNode(this.audioContext, this.candidateGainNode, {
          getApiKey: getApiKeyProvider,
          language: options?.speechLanguage || 'uk',
          customStackOrCv: options?.customStackOrCv,
          onTranscript: (res: DeepgramTranscriptResult) => {
            options?.onLiveTranscript?.(res.text, res.isFinal, res.speechFinal, 'candidate');
          },
          onStateChange: (state) => {
            if (this.captureEpoch !== myEpoch || !this.isCapturing) return;
            if (!this.deepgramClient) {
              options?.onConnectionStateChange?.(state);
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('ghostboard:stt_state', { detail: state }));
              }
            }
            if (state === 'connected' && this.candidateSpeechRecognition) {
              const rec = this.candidateSpeechRecognition;
              this.candidateSpeechRecognition = null;
              try {
                rec.onend = null;
                rec.stop();
              } catch {}
            } else if (state === 'disconnected' && this.isCapturing) {
              if (this.candidateDeepgramClient === candClient) {
                this.candidateDeepgramClient = null;
              }
              try { candClient.stop(); } catch {}
              this.startCandidateWebSpeechFallback(options);
            }
          },
          onError: (err) => {
            console.warn('[TabAudioCapture] Candidate Deepgram client warning:', err);
          },
        });
        if (this.captureEpoch !== myEpoch) {
          candClient.stop();
          if (this.candidateDeepgramClient === candClient) {
            this.candidateDeepgramClient = null;
          }
        }
        return;
      } catch (err) {
        console.warn('[TabAudioCapture] Candidate Deepgram client start error:', err);
        if (this.candidateDeepgramClient) {
          try { this.candidateDeepgramClient.stop(); } catch {}
          this.candidateDeepgramClient = null;
        }
        if (this.captureEpoch !== myEpoch || !this.isCapturing) return;
        this.startCandidateWebSpeechFallback(options);
        return;
      }
    }

    // 2. Secondary: Fallback to Web Speech API for candidate ONLY
    this.startCandidateWebSpeechFallback(options);
  }

  private startCandidateWebSpeechFallback(options?: TabCaptureOptions) {
    if (typeof window === 'undefined' || this.candidateSpeechRecognition || !this.isCapturing) return;
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (!SpeechRec) return;

    try {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      const langMap: Record<string, string> = {
        uk: 'uk-UA',
        en: 'en-US',
        pl: 'pl-PL',
        de: 'de-DE',
        fr: 'fr-FR',
        es: 'es-ES',
        pt: 'pt-PT',
        it: 'it-IT',
        cs: 'cs-CZ',
        nl: 'nl-NL',
        ru: 'ru-RU',
        auto: 'uk-UA',
      };
      recognition.lang = langMap[options?.speechLanguage || 'uk'] || 'uk-UA';

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (!this.isCapturing) return;
        let interim = '';
        let finalStr = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          if (item.isFinal) {
            finalStr += item[0].transcript + ' ';
          } else {
            interim += item[0].transcript;
          }
        }
        const text = (finalStr || interim).trim();
        if (text) {
          options?.onLiveTranscript?.(text, Boolean(finalStr), Boolean(finalStr), 'candidate');
        }
      };

      recognition.onerror = (e: { error: string }) => {
        if (e.error !== 'no-speech') {
          console.warn('[TabAudioCapture] Candidate Web Speech warning:', e);
        }
      };

      recognition.onend = () => {
        if (this.isCapturing && this.candidateSpeechRecognition === recognition) {
          try {
            recognition.start();
          } catch {}
        }
      };

      this.candidateSpeechRecognition = recognition;
      recognition.start();
      console.log('[TabAudioCapture] Candidate Web Speech fallback active (Isolated from AI)');
    } catch (e) {
      console.warn('[TabAudioCapture] Could not start candidate Web Speech fallback:', e);
    }
  }

  public isActive(): boolean {
    return this.isCapturing;
  }
}
