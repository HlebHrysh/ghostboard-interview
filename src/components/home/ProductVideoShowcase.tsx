'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Upload,
  Check,
  Copy,
  Monitor,
  Globe,
  ShieldCheck,
  Webcam,
  Smartphone,
  Sparkles,
  ArrowRight,
  RotateCcw,
  Film,
} from 'lucide-react';
import { useLocale } from '@/contexts/LocaleContext';
import {
  DEMO_VIDEOS,
  getDemoVideoCopy,
  type DemoVideoChapter,
  type DemoVideoConfig,
  type DemoVideoTrackId,
  type DemoVideoUiCopy,
} from '@/lib/demoVideos';

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 350, damping: 28, mass: 0.6 };
const PLAYBACK_RATES = [1, 1.25, 1.5] as const;

function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface TrackStagePanelProps {
  track: DemoVideoTrackId;
  config: DemoVideoConfig;
  ui: DemoVideoUiCopy;
  chapters: DemoVideoChapter[];
  isSelected: boolean;
  serverSrc: string | null;
  serverPoster: string | null;
  localSrc: string | null;
  onSelectLocalFile: (track: DemoVideoTrackId, file: File) => void;
  onResetLocalFile: (track: DemoVideoTrackId) => void;
}

function CinemaPosterArtwork({ track }: { track: DemoVideoTrackId }) {
  if (track === 'desktop') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        {/* Subtle IDE layer behind */}
        <div className="absolute inset-x-8 top-10 bottom-14 rounded-2xl border border-white/[0.07] bg-[#070a11]/85 p-5 opacity-45">
          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 border-b border-white/[0.06] pb-2.5 mb-3">
            <span>src/engine/rate_limiter.ts — Visual Studio Code</span>
            <span className="text-emerald-300/80">Zoom Screen Share: Clean IDE</span>
          </div>
          <div className="space-y-2 font-mono text-xs text-zinc-400/75">
            <div>export class TokenBucketLimiter &#123;</div>
            <div className="pl-4 text-sky-300/60">private readonly luaAtomicScript = `...`;</div>
            <div className="pl-4">async allow(key: string): Promise&lt;boolean&gt; &#123;</div>
            <div className="pl-8 text-emerald-300/60">return await this.redis.evalsha(sha, 1, key);</div>
            <div className="pl-4">&#125;</div>
            <div>&#125;</div>
          </div>
        </div>

        {/* Floating Eyeline HUD silhouette */}
        <div className="hidden sm:flex absolute top-5 left-1/2 -translate-x-1/2 w-[min(540px,84%)] rounded-2xl border border-emerald-400/25 bg-[#090d16]/80 backdrop-blur-md p-3.5 items-center justify-between gap-4 opacity-60 shadow-[0_20px_50px_rgba(0,0,0,0.85)]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[10px] font-mono text-emerald-300 uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Stealth Eyeline HUD · Hidden from Zoom</span>
            </div>
            <div className="text-xs font-medium text-zinc-200">
              “We enforce atomic sliding-window limits in Redis via Lua scripts to eliminate race conditions…”
            </div>
          </div>
          <span className="shrink-0 px-2 py-1 rounded-md border border-white/10 bg-white/[0.05] text-[10px] font-mono text-zinc-300">
            180ms
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      <div className="hidden sm:grid grid-cols-12 gap-4 absolute inset-x-10 top-8 bottom-14 opacity-50">
        {/* Browser Copilot panel */}
        <div className="col-span-8 rounded-2xl border border-white/[0.08] bg-[#070a11]/85 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 border-b border-white/[0.06] pb-2.5">
            <span>Browser Audio Capture · 16kHz PCM</span>
            <span className="text-sky-300">Gemini Flash Stream</span>
          </div>
          <div className="space-y-2.5 my-auto">
            <div className="h-2.5 w-3/4 rounded-full bg-emerald-400/20" />
            <div className="h-2 w-full rounded-full bg-white/[0.08]" />
            <div className="h-2 w-5/6 rounded-full bg-white/[0.06]" />
            <div className="h-2 w-2/3 rounded-full bg-sky-400/15" />
          </div>
          <div className="text-[11px] font-mono text-zinc-400">
            SSE Live Companion Sync → 12ms LAN/Cloud
          </div>
        </div>

        {/* Paired OLED Phone frame */}
        <div className="col-span-4 rounded-2xl border border-white/15 bg-[#030407]/90 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300">
            <span className="inline-flex items-center gap-1">
              <Smartphone className="w-3 h-3" />
              <span>QR PAIRED</span>
            </span>
            <span>OLED</span>
          </div>
          <div className="space-y-2 border-l-2 border-emerald-400/70 pl-2.5">
            <div className="h-2 w-full rounded-full bg-white/20" />
            <div className="h-2 w-4/5 rounded-full bg-white/10" />
          </div>
          <div className="text-[10px] font-mono text-zinc-400 text-center">
            0.8° Webcam Gaze
          </div>
        </div>
      </div>
    </div>
  );
}

function TrackStagePanel({
  track,
  config,
  ui,
  chapters,
  isSelected,
  serverSrc,
  serverPoster,
  localSrc,
  onSelectLocalFile,
  onResetLocalFile,
}: TrackStagePanelProps) {
  const tabCopy = ui.tabs[track];
  const activeVideoSrc = localSrc || serverSrc;
  const isLocalPreview = Boolean(localSrc);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rateIndex, setRateIndex] = useState(0);
  const [copiedPath, setCopiedPath] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState(chapters[0]?.id ?? '');
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);

  // Lazy-loading fallback for browsers without native <video loading="lazy">
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeVideoSrc) return;

    setVideoLoadFailed(false);
    setIsPlaying(false);
    setCurrentTime(0);

    // Local blob previews or browsers supporting native loading="lazy" attach src directly
    const supportsNativeLazy =
      typeof HTMLMediaElement !== 'undefined' &&
      Object.hasOwn(HTMLMediaElement.prototype, 'loading');

    if (isLocalPreview || supportsNativeLazy) {
      if (!isLocalPreview && serverPoster) {
        video.poster = serverPoster;
      } else {
        video.removeAttribute('poster');
      }
      video.src = activeVideoSrc;
      video.load();
      return;
    }

    // Defer remote network fetch (including poster) until the video approaches the viewport
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          if (serverPoster) video.poster = serverPoster;
          video.src = activeVideoSrc;
          video.load();
          observer.unobserve(video);
        }
      },
      { rootMargin: '200px 0px' }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [activeVideoSrc, isLocalPreview, serverPoster]);

  // Pause video when switching to the other tab
  useEffect(() => {
    if (!isSelected && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  }, [isSelected]);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      try {
        await video.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    const video = videoRef.current;
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextIdx);
    if (video) {
      video.playbackRate = PLAYBACK_RATES[nextIdx];
    }
  }, [rateIndex]);

  const handleSeek = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seconds;
    setCurrentTime(seconds);
  }, []);

  const handleChapterClick = useCallback(
    async (chapter: DemoVideoChapter) => {
      setActiveChapterId(chapter.id);
      const video = videoRef.current;
      if (!video || !activeVideoSrc || videoLoadFailed) return;
      video.currentTime = chapter.seconds;
      setCurrentTime(chapter.seconds);
      try {
        await video.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    [activeVideoSrc, videoLoadFailed]
  );

  const handleFullscreen = useCallback(() => {
    const target = stageRef.current || videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (target.requestFullscreen) {
      target.requestFullscreen().catch(() => {});
    }
  }, []);

  const handleCopyPath = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(config.dropInPath).catch(() => {});
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 2000);
  }, [config.dropInPath]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDraggingOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file && file.type.startsWith('video/')) {
        onSelectLocalFile(track, file);
      }
    },
    [onSelectLocalFile, track]
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        onSelectLocalFile(track, file);
      }
      e.target.value = '';
    },
    [onSelectLocalFile, track]
  );

  const showRealPlayer = Boolean(activeVideoSrc) && !videoLoadFailed;

  return (
    <div className="space-y-5">
      {/* Outer Awwwards Cinema Frame */}
      <div className="cinema-stage rounded-3xl border border-white/[0.12] bg-[#05070c] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Adaptive Device Top Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-white/[0.025] text-xs font-mono">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400/80 shrink-0" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80 shrink-0" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80 shrink-0" />
            <span className="ml-2 text-zinc-200 truncate flex items-center gap-1.5">
              {track === 'desktop' ? (
                <Monitor className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              )}
              <span className="truncate">{tabCopy.chromeTitle}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{tabCopy.chromeStatus}</span>
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.1] text-zinc-300 text-[11px]">
              <Webcam className="w-3.5 h-3.5 text-sky-300" />
              <span>{tabCopy.chromeMeta}</span>
            </span>
          </div>
        </div>

        {/* Hidden File Picker for Instant Local Video Preview */}
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* 16:9 Video Cinema Viewport */}
        <div
          ref={stageRef}
          onDragEnter={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
          className={`relative w-full bg-[#04060b] overflow-hidden ${
            showRealPlayer ? 'aspect-video' : 'min-h-[440px] sm:min-h-0 sm:aspect-video'
          }`}
        >
          {/* Drag-and-Drop Overlay */}
          {isDraggingOver && (
            <div className="absolute inset-0 z-40 bg-emerald-950/80 backdrop-blur-md border-2 border-dashed border-emerald-400 flex flex-col items-center justify-center gap-3 text-center p-6">
              <div className="w-14 h-14 rounded-2xl bg-emerald-400/20 border border-emerald-300/40 flex items-center justify-center">
                <Upload className="w-7 h-7 text-emerald-300" />
              </div>
              <p className="font-display text-lg font-bold text-white">
                {ui.dropActiveOverlay}
              </p>
            </div>
          )}

          {showRealPlayer ? (
            <>
              <video
                ref={videoRef}
                width={config.width}
                height={config.height}
                preload="metadata"
                playsInline
                poster={isLocalPreview ? undefined : (serverPoster ?? undefined)}
                {...({ loading: 'lazy' } as Record<string, string>)}
                onClick={togglePlay}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setCurrentTime(t);
                  const matched = [...chapters].reverse().find((c) => t >= c.seconds);
                  if (matched) setActiveChapterId(matched.id);
                }}
                onLoadedMetadata={(e) => {
                  setDuration(e.currentTarget.duration || 0);
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onError={() => {
                  if (!isLocalPreview) setVideoLoadFailed(true);
                }}
                className="w-full h-full object-contain bg-black cursor-pointer"
              />

              {/* Top-Right Local Preview Badge & Replace */}
              {isLocalPreview && (
                <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/75 border border-white/15 backdrop-blur-xl text-xs font-mono">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span className="text-zinc-200">{ui.localPreviewBadge}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="ml-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  >
                    {ui.replaceVideoLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => onResetLocalFile(track)}
                    className="p-1 rounded-lg hover:bg-white/15 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                    aria-label={ui.resetVideoLabel}
                    title={ui.resetVideoLabel}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Center Play Button Overlay when Paused */}
              {!isPlaying && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={ui.playLabel}
                  className="absolute inset-0 m-auto w-20 h-20 rounded-full bg-white/95 hover:bg-white text-zinc-950 flex items-center justify-center shadow-[0_0_50px_rgba(255,255,255,0.35)] transition-transform hover:scale-105 active:scale-95 cursor-pointer z-20"
                >
                  <Play className="w-8 h-8 fill-zinc-950 ml-1" />
                </button>
              )}

              {/* Bottom Glass Cinema Control Dock */}
              <div className="absolute inset-x-3 bottom-3 z-20 rounded-2xl bg-black/75 border border-white/15 backdrop-blur-2xl px-3.5 py-2.5 flex items-center gap-3 text-xs font-mono text-white">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? ui.pauseLabel : ui.playLabel}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>

                <span className="tabular-nums text-zinc-200 shrink-0">
                  {formatMediaTime(currentTime)} <span className="text-zinc-500">/</span>{' '}
                  {formatMediaTime(duration)}
                </span>

                <input
                  type="range"
                  aria-label="Seek video timeline"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.1}
                  value={Math.min(currentTime, duration || 100)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="flex-1 accent-emerald-400 cursor-pointer h-1.5"
                />

                <button
                  type="button"
                  onClick={cyclePlaybackRate}
                  className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 hover:text-white transition-colors cursor-pointer tabular-nums shrink-0"
                  title="Playback speed"
                >
                  {PLAYBACK_RATES[rateIndex]}x
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? ui.unmuteLabel : ui.muteLabel}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={handleFullscreen}
                  aria-label={ui.fullscreenLabel}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            /* Finished Awwwards Product Cinema Poster when user hasn't dropped the .mp4 yet */
            <div className="relative w-full h-full flex flex-col justify-between p-4 sm:p-8">
              {/* Atmospheric Background Grid & Radial Mesh */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_60%_at_50%_40%,rgba(16,185,129,0.14),rgba(56,189,248,0.08)_45%,transparent_75%)]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-grid opacity-55"
              />

              <CinemaPosterArtwork track={track} />

              {/* Top Tag */}
              <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 border border-white/15 text-zinc-200 backdrop-blur-md">
                  <Film className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{ui.posterSpecs}</span>
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white transition-colors cursor-pointer backdrop-blur-md"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-300" />
                  <span>{ui.posterSelectBtn}</span>
                </button>
              </div>

              {/* Center Focal Point */}
              <div className="relative z-10 my-auto max-w-xl mx-auto text-center px-4 py-5 rounded-3xl bg-black/75 border border-white/15 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="group mx-auto mb-4 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white text-zinc-950 flex items-center justify-center shadow-[0_0_45px_rgba(52,211,153,0.35)] hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                  aria-label={ui.posterPreviewBtn}
                >
                  <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-zinc-950 ml-1" />
                </button>

                <h3 className="font-display text-lg sm:text-2xl font-bold text-white tracking-tight">
                  {tabCopy.posterHeadline}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {tabCopy.posterDesc}
                </p>

                <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-col items-center gap-2">
                  <span className="text-[11px] font-mono text-zinc-400">
                    {ui.posterDropHint}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPath}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-mono text-emerald-300 transition-colors cursor-pointer"
                    title={ui.copyPathLabel}
                  >
                    <code>{config.dropInPath}</code>
                    {copiedPath ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-zinc-300" />
                    )}
                    <span className="text-[11px] text-zinc-300">
                      {copiedPath ? ui.copiedPathLabel : ui.copyPathLabel}
                    </span>
                  </button>
                </div>
              </div>

              <div className="relative z-10 hidden sm:flex items-center justify-center text-[11px] font-mono text-zinc-400">
                <span>16:9 Cinema Frame · Drop .mp4 / .webm above to test immediately</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3-Column Interactive Chapter Strip */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3 px-1">
          <span className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>{ui.chaptersHeading}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {chapters.map((chapter) => {
            const isActiveChapter = activeChapterId === chapter.id;
            return (
              <button
                key={chapter.id}
                type="button"
                onClick={() => handleChapterClick(chapter)}
                className={`bento-card text-left rounded-2xl p-4 sm:p-5 transition-all cursor-pointer ${
                  isActiveChapter
                    ? 'bg-white/[0.06] border-emerald-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                    : 'bg-white/[0.025] border-white/[0.09] hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2 text-xs font-mono">
                  <span className="text-emerald-300 font-semibold">{chapter.number}</span>
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-zinc-300 tabular-nums">
                    {chapter.timeLabel}
                  </span>
                </div>
                <div className="font-display text-sm sm:text-base font-bold text-white tracking-tight mb-1">
                  {chapter.title}
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{chapter.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Platform Action Summary Bar */}
      <div className="bento-card rounded-2xl px-5 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs sm:text-sm text-zinc-300">
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 font-mono text-xs text-emerald-300 font-semibold">
            {tabCopy.badge}
          </span>
          <span>{tabCopy.chromeMeta}</span>
        </div>
        <Link
          href={tabCopy.ctaHref}
          data-magnetic
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 font-bold text-xs sm:text-sm transition-colors shadow-[0_0_24px_rgba(255,255,255,0.18)]"
        >
          <span>{tabCopy.ctaLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}

interface ServerVideoAvailability {
  src: string | null;
  poster: string | null;
}

export function ProductVideoShowcase() {
  const { locale } = useLocale();
  const { ui, chapterLocale } = getDemoVideoCopy(locale);

  const [activeTrack, setActiveTrack] = useState<DemoVideoTrackId>('desktop');
  const [serverVideos, setServerVideos] = useState<
    Record<DemoVideoTrackId, ServerVideoAvailability>
  >({
    desktop: { src: null, poster: null },
    web: { src: null, poster: null },
  });
  const [localVideos, setLocalVideos] = useState<Record<DemoVideoTrackId, string | null>>({
    desktop: null,
    web: null,
  });

  const localUrlsRef = useRef<Record<DemoVideoTrackId, string | null>>({
    desktop: null,
    web: null,
  });
  const tabRefs = useRef<Record<DemoVideoTrackId, HTMLButtonElement | null>>({
    desktop: null,
    web: null,
  });
  const panelRefs = useRef<Record<DemoVideoTrackId, HTMLDivElement | null>>({
    desktop: null,
    web: null,
  });

  // Auto-detect dropped files in public/videos/demos/ via API without triggering 404 errors
  useEffect(() => {
    let cancelled = false;

    async function loadDemoAvailability() {
      try {
        const res = await fetch('/api/demo-videos', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<
          Record<DemoVideoTrackId, Partial<ServerVideoAvailability>>
        >;
        if (cancelled) return;
        setServerVideos({
          desktop: {
            src: data.desktop?.src ?? null,
            poster: data.desktop?.poster ?? null,
          },
          web: {
            src: data.web?.src ?? null,
            poster: data.web?.poster ?? null,
          },
        });
      } catch {
        // Ignore transient network errors during availability check
      }
    }

    void loadDemoAvailability();

    return () => {
      cancelled = true;
    };
  }, []);

  // Revoke any local blob object URLs on unmount
  useEffect(() => {
    const urls = localUrlsRef.current;
    return () => {
      (['desktop', 'web'] as DemoVideoTrackId[]).forEach((track) => {
        if (urls[track]) {
          URL.revokeObjectURL(urls[track]!);
        }
      });
    };
  }, []);

  // Sync tab state when browser find-in-page matches inside a hidden="until-found" panel
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    (['desktop', 'web'] as DemoVideoTrackId[]).forEach((track) => {
      const el = panelRefs.current[track];
      if (!el) return;
      const onBeforeMatch = () => setActiveTrack(track);
      el.addEventListener('beforematch', onBeforeMatch);
      cleanups.push(() => el.removeEventListener('beforematch', onBeforeMatch));
    });
    return () => cleanups.forEach((fn) => fn());
  }, []);

  const handleSelectLocalFile = useCallback((track: DemoVideoTrackId, file: File) => {
    const previous = localUrlsRef.current[track];
    if (previous) URL.revokeObjectURL(previous);
    const nextUrl = URL.createObjectURL(file);
    localUrlsRef.current[track] = nextUrl;
    setLocalVideos((prev) => ({ ...prev, [track]: nextUrl }));
  }, []);

  const handleResetLocalFile = useCallback((track: DemoVideoTrackId) => {
    const previous = localUrlsRef.current[track];
    if (previous) URL.revokeObjectURL(previous);
    localUrlsRef.current[track] = null;
    setLocalVideos((prev) => ({ ...prev, [track]: null }));
  }, []);

  // Selection by activation keyboard support (ArrowLeft/Right/Home/End move focus; Enter/Space activate)
  const handleTabKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>, current: DemoVideoTrackId) => {
    const order: DemoVideoTrackId[] = ['desktop', 'web'];
    const idx = order.indexOf(current);
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = order.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      tabRefs.current[order[nextIdx]]?.focus();
    }
  }, []);

  const tracks: DemoVideoTrackId[] = ['desktop', 'web'];

  return (
    <section
      id="demo-video"
      className="relative py-16 sm:py-24 px-4 sm:px-6 border-t border-white/[0.06] scroll-mt-24"
    >
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.12] text-xs font-mono text-zinc-200 mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{ui.badge}</span>
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
            {ui.title}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed">
            {ui.subtitle}
          </p>

          {/* Accessible Single-Row Tablist (Desktop App vs Web Workspace) */}
          <div className="mt-7 flex justify-center">
            <div
              role="tablist"
              aria-label={ui.tablistLabel}
              {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
              className="inline-flex flex-nowrap overflow-x-auto max-w-full items-center gap-1 p-1.5 rounded-2xl bg-[#0b0d13]/90 border border-white/12 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)]"
            >
              {tracks.map((track) => {
                const isSelected = activeTrack === track;
                const tabId = `demo-video-tab-${track}`;
                return (
                  <button
                    key={track}
                    ref={(el) => {
                      tabRefs.current[track] = el;
                    }}
                    type="button"
                    role="tab"
                    id={tabId}
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    {...(isSelected ? ({ focusgroupstart: '' } as Record<string, string>) : {})}
                    onClick={() => setActiveTrack(track)}
                    onKeyDown={(e) => handleTabKeyDown(e, track)}
                    className={`gb-tab-trigger relative flex-none inline-flex items-center gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-mono transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected ? 'text-zinc-950 font-bold' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="video-showcase-tab-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-xl bg-white shadow-[0_0_24px_rgba(255,255,255,0.22)]"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-2">
                      {track === 'desktop' ? (
                        <Monitor className="w-4 h-4 shrink-0" />
                      ) : (
                        <Globe className="w-4 h-4 shrink-0" />
                      )}
                      <span className="sm:hidden">{ui.tabs[track].shortLabel}</span>
                      <span className="hidden sm:inline">{ui.tabs[track].label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Single-Cell Grid Containing Tabpanels (Zero styling on panel element itself) */}
        <div className="grid grid-cols-1">
          {tracks.map((track) => {
            const isSelected = activeTrack === track;
            const cfg = DEMO_VIDEOS[track];
            return (
              <div
                key={track}
                ref={(el) => {
                  panelRefs.current[track] = el;
                }}
                role="tabpanel"
                aria-labelledby={`demo-video-tab-${track}`}
                tabIndex={isSelected ? 0 : undefined}
                hidden={isSelected ? undefined : ('until-found' as unknown as boolean)}
                className="col-start-1 row-start-1"
              >
                <TrackStagePanel
                  track={track}
                  config={cfg}
                  ui={ui}
                  chapters={cfg.chapters[chapterLocale]}
                  isSelected={isSelected}
                  serverSrc={serverVideos[track].src}
                  serverPoster={serverVideos[track].poster}
                  localSrc={localVideos[track]}
                  onSelectLocalFile={handleSelectLocalFile}
                  onResetLocalFile={handleResetLocalFile}
                />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
