import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  EyeOff,
  Keyboard,
  Loader2,
  Minus,
  Monitor,
  MousePointerClick,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
} from 'lucide-react';
import { FONT_RANGE, OPACITY_RANGE, type DesktopSettings } from '../lib/desktopSettings';
import { subscribeHudEvents } from '../lib/hudBus';
import {
  OS_LABEL,
  SHORTCUTS,
  useEnvironmentInfo,
  useOsFamily,
  type ShortcutSpec,
} from '../lib/platform';
import {
  checkForUpdates,
  installUpdateDetailed,
  isTauriEnvironment,
  listenTauriEvent,
  openBrowser,
  setScreenShareStealth,
  setWindowOpacity,
  toggleClickThrough,
} from '../lib/tauriBridge';
import type { UpdateStatusPayload } from '../types/hud';
import type { UpdateCheckResult } from '../types/tauri';
import { CatalogHeaderBadge } from '../ui/CatalogHeaderBadge';
import { Shortcut, Slider, Toggle } from '../ui/primitives';

const RELEASES_URL = 'https://github.com/HlebHrysh/ghostboard-interview/releases';

type UpdaterUiPhase =
  | 'idle'
  | 'checking'
  | 'upToDate'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'installed'
  | 'error';

interface UpdaterUiState {
  phase: UpdaterUiPhase;
  availableInfo: UpdateCheckResult | null;
  progress: number | null;
  message: string | null;
}

interface StealthTabProps {
  settings: DesktopSettings;
  updateSettings: (patch: Partial<DesktopSettings>) => void;
}

export const StealthTab: React.FC<StealthTabProps> = ({ settings, updateSettings }) => {
  const os = useOsFamily();
  const env = useEnvironmentInfo();
  const opacityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTauri = isTauriEnvironment();

  const stealthSupported = env ? env.stealthSupported : true;
  const stealthEffective = settings.stealth && stealthSupported;
  const stealthUnsupported = settings.stealth && Boolean(env && !env.stealthSupported);

  const [updater, setUpdater] = useState<UpdaterUiState>({
    phase: 'idle',
    availableInfo: null,
    progress: null,
    message: null,
  });

  useEffect(() => {
    const applyStatus = (payload: UpdateStatusPayload) => {
      if (!payload?.status) return;
      setUpdater((prev) => {
        if (payload.status === 'downloading') {
          return {
            ...prev,
            phase: 'downloading',
            progress: typeof payload.progress === 'number' ? payload.progress : prev.progress,
            message: payload.message ?? prev.message,
          };
        }
        if (payload.status === 'installing') {
          return {
            ...prev,
            phase: 'installing',
            progress: 1,
            message: payload.message ?? 'Перевірка підпису та встановлення...',
          };
        }
        if (payload.status === 'installed') {
          return {
            ...prev,
            phase: 'installed',
            progress: 1,
            message: payload.message ?? 'Оновлення встановлено. Перезапустіть застосунок.',
          };
        }
        if (payload.status === 'upToDate') {
          return {
            ...prev,
            phase: 'upToDate',
            progress: null,
            message: payload.message ?? 'Встановлено актуальну версію.',
          };
        }
        if (payload.status === 'error') {
          return {
            ...prev,
            phase: 'error',
            progress: null,
            message: payload.message ?? 'Помилка оновлення',
          };
        }
        return prev;
      });
    };

    const offEvent = listenTauriEvent<UpdateStatusPayload>('updater:status', applyStatus);
    const offBus = subscribeHudEvents((ev) => {
      if (ev.type === 'updateStatus') {
        applyStatus(ev.payload);
      }
    });
    return () => {
      offEvent();
      offBus();
    };
  }, []);

  const handleCheckUpdates = useCallback(async () => {
    if (!isTauri) {
      setUpdater({
        phase: 'error',
        availableInfo: null,
        progress: null,
        message: 'Автооновлення працює лише у встановленому нативному застосунку Ghostboard.',
      });
      return;
    }
    setUpdater({
      phase: 'checking',
      availableInfo: null,
      progress: null,
      message: 'Перевіряємо наявність оновлень...',
    });
    const res = await checkForUpdates();
    if (res.available && res.version) {
      setUpdater({
        phase: 'available',
        availableInfo: res,
        progress: null,
        message: `Доступна нова версія v${res.version}`,
      });
    } else {
      setUpdater({
        phase: 'upToDate',
        availableInfo: null,
        progress: null,
        message: `Використовується актуальна версія v${env?.appVersion || '1.2.0'}`,
      });
    }
  }, [env?.appVersion, isTauri]);

  const handleInstallUpdate = useCallback(async () => {
    if (!isTauri) return;
    setUpdater((prev) => ({
      ...prev,
      phase: 'downloading',
      progress: 0,
      message: 'Завантаження та перевірка цифрового підпису...',
    }));
    const res = await installUpdateDetailed();
    if (!res.ok) {
      setUpdater((prev) => ({
        ...prev,
        phase: 'error',
        progress: null,
        message: res.error || 'Не вдалося встановити оновлення',
      }));
    }
  }, [isTauri]);

  const handleStealthToggle = async (val: boolean) => {
    updateSettings({ stealth: val });
    await setScreenShareStealth(val);
  };

  const handleClickThroughToggle = async (val: boolean) => {
    updateSettings({ clickThrough: val });
    await toggleClickThrough(val);
  };

  const handleOpacityChange = (val: number) => {
    updateSettings({ hudOpacity: val });
    if (opacityTimerRef.current) clearTimeout(opacityTimerRef.current);
    opacityTimerRef.current = setTimeout(() => {
      void setWindowOpacity(val);
    }, 60);
  };

  const stepFontSize = (delta: number) => {
    const next = Math.min(FONT_RANGE.max, Math.max(FONT_RANGE.min, settings.hudFontSize + delta));
    updateSettings({ hudFontSize: next });
  };

  const HOTKEY_ROWS: Array<{
    title: string;
    desc: string;
    spec: ShortcutSpec;
  }> = [
    {
      title: 'Запуск Копайлота',
      desc: 'Миттєво відкриває Stealth HUD',
      spec: SHORTCUTS.launch,
    },
    {
      title: 'Click-Through режим',
      desc: 'Мишка клікає крізь HUD',
      spec: SHORTCUTS.clickThrough,
    },
    {
      title: 'Скріншот задачі (OCR)',
      desc: 'Аналіз коду з екрана',
      spec: SHORTCUTS.screenshot,
    },
    {
      title: 'Пауза / Старт аудіо',
      desc: 'Миттєво вимикає/вмикає мікрофон',
      spec: SHORTCUTS.pause,
    },
    {
      title: 'Split / Eyeline Notch',
      desc: 'Перемикання формату вікна',
      spec: SHORTCUTS.layout,
    },
  ];

  return (
    <div className="space-y-5 pb-4 select-none">
      {/* Catalog Section Header with Ghost Squircle Badge (Stealth Invisibility) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-0.5">
        <div className="flex items-center gap-3.5">
          <CatalogHeaderBadge
            src="./badges/ghost-stealth-monolith.jpg"
            label="Невидимість та гарячі клавіші"
            tone={stealthEffective ? 'emerald' : 'violet'}
            fallbackIcon={<Shield className="h-5 w-5 text-emerald-400" />}
          />
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight text-white">
              Стелс, Вікно та Гарячі Клавіші
            </h1>
            <p className="text-xs text-zinc-400">
              Апаратна невидимість у шарингу екрану, прозорість вікна, хоткеї та оновлення
            </p>
          </div>
        </div>

        <span
          title={env?.stealthNote}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.09em] ${
            stealthEffective
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              stealthEffective
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                : 'bg-amber-400'
            }`}
          />
          {stealthUnsupported ? 'STEALTH UNSUPPORTED' : stealthEffective ? 'STEALTH ACTIVE' : 'STEALTH OFF'}
        </span>
      </div>

      {/* Hardware Protection Toggles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          className={`gb-hairline-top relative rounded-2xl border p-4 flex items-center justify-between gap-4 transition-colors shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)] ${
            stealthEffective
              ? 'border-emerald-500/30 bg-[#121514]'
              : stealthUnsupported
                ? 'border-amber-500/30 bg-[#151411]'
                : 'border-white/[0.08] bg-[#111114]'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                stealthEffective
                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
                  : stealthUnsupported
                    ? 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                    : 'border-white/12 bg-[#0a0a0d] text-zinc-400'
              }`}
            >
              <EyeOff className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">Screen Share Stealth</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                {env && !env.stealthSupported
                  ? env.stealthNote
                  : 'Невидимість у Zoom, Meet, Teams, Slack, Discord та OBS.'}
              </p>
            </div>
          </div>
          <Toggle
            checked={settings.stealth}
            onChange={(val) => void handleStealthToggle(val)}
            label="Screen Share Stealth"
          />
        </div>

        <div
          className={`gb-hairline-top relative rounded-2xl border p-4 flex items-center justify-between gap-4 transition-colors shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)] ${
            settings.clickThrough
              ? 'border-emerald-500/30 bg-[#121514]'
              : 'border-white/[0.08] bg-[#111114]'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                settings.clickThrough
                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
                  : 'border-white/12 bg-[#0a0a0d] text-zinc-400'
              }`}
            >
              <MousePointerClick className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">Click-Through режим</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                Кліки проходять крізь HUD у ваш редактор коду чи браузер.
              </p>
            </div>
          </div>
          <Toggle
            checked={settings.clickThrough}
            onChange={(val) => void handleClickThroughToggle(val)}
            label="Click-Through режим"
          />
        </div>
      </div>

      {/* Environment Windowing Info */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] px-3.5 py-2 text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-2">
        <span>Операційна система: {OS_LABEL[os]}</span>
        <span
          className={`font-mono ${
            env && !env.stealthSupported ? 'text-amber-300' : 'text-zinc-300'
          }`}
        >
          {env?.stealthMethod === 'hyprland_noscreenshare'
            ? 'Hyprland · noscreenshare active'
            : env?.hyprland
              ? 'Hyprland · noscreenshare unavailable'
              : env?.wayland
                ? 'Wayland · capture visibility depends on compositor'
                : env?.stealthMethod === 'wda_excludefromcapture'
                  ? 'Windows DWM · WDA_EXCLUDEFROMCAPTURE'
                  : env?.stealthMethod === 'nssharingnone'
                    ? 'macOS Quartz · NSWindowSharingNone'
                    : env?.stealthSupported
                      ? 'Native Overlay'
                      : 'No OS capture-exclusion API'}
        </span>
      </div>

      {/* Opacity Slider (30-100%) + Font Scale (A- / A+) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]">
          <div className="flex min-h-6 items-center gap-1.5 text-xs font-semibold text-white">
            <Sliders className="h-3.5 w-3.5 text-zinc-400" />
            Прозорість HUD (30%–100%)
          </div>
          <Slider
            label="Прозорість вікна"
            value={settings.hudOpacity}
            min={OPACITY_RANGE.min}
            max={OPACITY_RANGE.max}
            step={0.05}
            onChange={(v) => void handleOpacityChange(v)}
            format={(v) => `${Math.round(v * 100)}%`}
          />
          <p className="text-[11px] text-zinc-400">
            Прозорість вікна копайлота застосовується миттєво під час співбесіди.
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Monitor className="h-3.5 w-3.5 text-zinc-400" />
              Масштаб шрифту
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepFontSize(-1)}
                disabled={settings.hudFontSize <= FONT_RANGE.min}
                aria-label="Зменшити шрифт (A-)"
                className="inline-flex h-6 items-center gap-0.5 rounded-md border border-white/10 bg-[#09090b] px-2 text-[11px] font-mono text-zinc-200 hover:border-white/25 disabled:opacity-40 cursor-pointer"
              >
                <Minus className="h-2.5 w-2.5" />A
              </button>
              <button
                type="button"
                onClick={() => stepFontSize(1)}
                disabled={settings.hudFontSize >= FONT_RANGE.max}
                aria-label="Збільшити шрифт (A+)"
                className="inline-flex h-6 items-center gap-0.5 rounded-md border border-white/10 bg-[#09090b] px-2 text-[11px] font-mono text-zinc-200 hover:border-white/25 disabled:opacity-40 cursor-pointer"
              >
                A<Plus className="h-2.5 w-2.5" />
              </button>
            </div>
          </div>

          <Slider
            label="Розмір тексту HUD"
            value={settings.hudFontSize}
            min={FONT_RANGE.min}
            max={FONT_RANGE.max}
            step={1}
            onChange={(hudFontSize) => updateSettings({ hudFontSize })}
            format={(v) => `${v}px`}
          />
        </div>
      </div>

      {/* OS Hotkeys Cheatsheet */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Keyboard className="h-4 w-4 text-zinc-300" />
            Гарячі клавіші ({OS_LABEL[os]})
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {HOTKEY_ROWS.map((row) => (
            <div
              key={row.title}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#09090b] p-2.5"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-100">{row.title}</div>
                <div className="truncate text-[10.5px] text-zinc-500">{row.desc}</div>
              </div>
              <Shortcut spec={row.spec} />
            </div>
          ))}
        </div>
      </div>

      {/* About & Auto-Updater */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Download className="h-4 w-4 text-emerald-400" />
              <span>Оновлення та Про програму</span>
              <span className="rounded border border-white/10 bg-[#09090b] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                v{env?.appVersion || '1.2.0'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              Ghostboard Desktop · ghostboard.ai · криптографічно підписані релізи Tauri v2
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void openBrowser(RELEASES_URL)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090b] px-3 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Релізи</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCheckUpdates()}
              disabled={
                updater.phase === 'checking' ||
                updater.phase === 'downloading' ||
                updater.phase === 'installing'
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#18181f] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:border-emerald-400/45 disabled:opacity-50 cursor-pointer"
            >
              {updater.phase === 'checking' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>Перевірити оновлення</span>
            </button>
          </div>
        </div>

        {updater.phase !== 'idle' && (
          <div
            className={`rounded-xl border p-3 text-xs space-y-2 ${
              updater.phase === 'error'
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                : updater.phase === 'available' || updater.phase === 'installed'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                  : 'border-white/[0.08] bg-[#09090b] text-zinc-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {updater.phase === 'checking' ||
                updater.phase === 'downloading' ||
                updater.phase === 'installing' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" />
                ) : updater.phase === 'error' ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                )}
                <span className="font-medium break-words">
                  {updater.message || 'Оновлення готове'}
                </span>
              </div>

              {updater.phase === 'available' && (
                <button
                  type="button"
                  onClick={() => void handleInstallUpdate()}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1 text-[11px] font-semibold text-zinc-950 transition-colors hover:bg-emerald-300 cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  <span>Встановити v{updater.availableInfo?.version}</span>
                </button>
              )}

              {updater.phase === 'error' && (
                <button
                  type="button"
                  onClick={() => void handleCheckUpdates()}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500/20 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Спробувати ще</span>
                </button>
              )}
            </div>

            {updater.phase === 'available' && updater.availableInfo?.body && (
              <p className="text-[11px] leading-relaxed text-zinc-300 whitespace-pre-line">
                {updater.availableInfo.body}
                {updater.availableInfo.date ? ` (${updater.availableInfo.date})` : ''}
              </p>
            )}

            {(updater.phase === 'downloading' || updater.phase === 'installing') && (
              <div className="space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                    style={{
                      width: `${Math.round((updater.progress ?? 0) * 100)}%`,
                    }}
                  />
                </div>
                {typeof updater.progress === 'number' && (
                  <div className="text-right font-mono text-[10px] tabular-nums text-zinc-400">
                    {Math.round(updater.progress * 100)}%
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
