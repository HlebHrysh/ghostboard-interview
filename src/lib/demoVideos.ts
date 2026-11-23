import type { SupportedLocale } from './geoLang';

export type DemoVideoTrackId = 'desktop' | 'web';

export interface DemoVideoChapter {
  id: string;
  number: string;
  timeLabel: string;
  seconds: number;
  title: string;
  desc: string;
}

export interface DemoVideoConfig {
  id: DemoVideoTrackId;
  mp4: string;
  webm: string;
  poster: string;
  dropInPath: string;
  width: number;
  height: number;
  chapters: Record<'ua' | 'en', DemoVideoChapter[]>;
}

export const DEMO_VIDEOS: Record<DemoVideoTrackId, DemoVideoConfig> = {
  desktop: {
    id: 'desktop',
    mp4: '/videos/demos/desktop-usage.mp4',
    webm: '/videos/demos/desktop-usage.webm',
    poster: '/videos/demos/desktop-poster.jpg',
    dropInPath: 'public/videos/demos/desktop-usage.mp4',
    width: 1920,
    height: 1080,
    chapters: {
      ua: [
        {
          id: 'desktop-stealth',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Невидимий оверлей (WDA_EXCLUDEFROMCAPTURE)',
          desc: 'Вікно суфлера фізично відсутнє в записі Zoom, Google Meet та Microsoft Teams навіть при шарингу всього екрана.',
        },
        {
          id: 'desktop-loopback',
          number: '02',
          timeLabel: '00:25',
          seconds: 25,
          title: 'Нативне Loopback-захоплення аудіо',
          desc: 'Перехоплює голос інтерв’юера без віртуальних кабелів чи ботів у дзвінку через WASAPI / CoreAudio / PipeWire.',
        },
        {
          id: 'desktop-hotkeys',
          number: '03',
          timeLabel: '00:50',
          seconds: 50,
          title: 'Click-Through & Глобальні клавіші',
          desc: 'Друкуйте код у VS Code крізь прозорий HUD, фіксуйте відповідь по Space і миттєво ховайте оверлей за Esc.',
        },
      ],
      en: [
        {
          id: 'desktop-stealth',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Invisible Overlay (WDA_EXCLUDEFROMCAPTURE)',
          desc: 'The teleprompter is physically excluded from Zoom, Google Meet, and Teams frame buffers even during full-screen sharing.',
        },
        {
          id: 'desktop-loopback',
          number: '02',
          timeLabel: '00:25',
          seconds: 25,
          title: 'Native System Loopback Audio',
          desc: 'Captures the interviewer voice directly from system output with zero virtual audio cables or meeting bots.',
        },
        {
          id: 'desktop-hotkeys',
          number: '03',
          timeLabel: '00:50',
          seconds: 50,
          title: 'Click-Through & Global Hotkeys',
          desc: 'Type directly in your IDE through the transparent HUD, freeze prompts with Space, and trigger Panic Shield on Esc.',
        },
      ],
    },
  },
  web: {
    id: 'web',
    mp4: '/videos/demos/web-usage.mp4',
    webm: '/videos/demos/web-usage.webm',
    poster: '/videos/demos/web-poster.jpg',
    dropInPath: 'public/videos/demos/web-usage.mp4',
    width: 1920,
    height: 1080,
    chapters: {
      ua: [
        {
          id: 'web-zero-install',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Web Copilot без інсталяції',
          desc: 'Відкрийте браузерну студію за 10 секунд і захопіть звук вкладки Google Meet або Zoom без встановлення програм.',
        },
        {
          id: 'web-cv-answers',
          number: '02',
          timeLabel: '00:20',
          seconds: 20,
          title: 'Структуровані відповіді під резюме',
          desc: 'Deepgram Nova-3 + Gemini Flash генерують Hook, ключові тези та чистий код з урахуванням вашого досвіду.',
        },
        {
          id: 'web-qr-sync',
          number: '03',
          timeLabel: '00:45',
          seconds: 45,
          title: 'QR-синхронізація під вебкамеру',
          desc: 'Підключіть смартфон за 2 секунди — читайте телесуфлер у True-Black режимі просто біля об’єктива камери.',
        },
      ],
      en: [
        {
          id: 'web-zero-install',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Zero-Install Browser Copilot',
          desc: 'Launch the web workspace in 10 seconds and capture meeting tab audio directly in Chrome or Edge.',
        },
        {
          id: 'web-cv-answers',
          number: '02',
          timeLabel: '00:20',
          seconds: 20,
          title: 'Resume-Tailored Structured Answers',
          desc: 'Deepgram Nova-3 + Gemini Flash stream your immediate Hook, STAR pillars, and runnable code tuned to your CV.',
        },
        {
          id: 'web-qr-sync',
          number: '03',
          timeLabel: '00:45',
          seconds: 45,
          title: 'QR Mobile Eyeline Sync',
          desc: 'Pair your phone via QR in 2 seconds for zero-glare AMOLED teleprompting positioned right beneath your webcam.',
        },
      ],
    },
  },
};

export interface DemoVideoUiCopy {
  badge: string;
  title: string;
  subtitle: string;
  tablistLabel: string;
  tabs: Record<
    DemoVideoTrackId,
    {
      label: string;
      shortLabel: string;
      badge: string;
      chromeTitle: string;
      chromeStatus: string;
      chromeMeta: string;
      posterHeadline: string;
      posterDesc: string;
      ctaLabel: string;
      ctaHref: string;
    }
  >;
  posterPreviewBtn: string;
  posterSelectBtn: string;
  posterDropHint: string;
  posterSpecs: string;
  copyPathLabel: string;
  copiedPathLabel: string;
  localPreviewBadge: string;
  replaceVideoLabel: string;
  resetVideoLabel: string;
  chaptersHeading: string;
  playLabel: string;
  pauseLabel: string;
  muteLabel: string;
  unmuteLabel: string;
  fullscreenLabel: string;
  dropActiveOverlay: string;
}

const COPY_UA: DemoVideoUiCopy = {
  badge: 'ВІДЕО-ДЕМО · DESKTOP & WEB',
  title: 'Подивіться Ghostboard у реальній роботі',
  subtitle:
    'Перемикайтеся між записом нативного Desktop HUD (невидимого для Zoom/Meet) та браузерної Web-версії з QR-синхронізацією.',
  tablistLabel: 'Оберіть відеодемо платформи',
  tabs: {
    desktop: {
      label: 'Desktop App (Stealth HUD)',
      shortLabel: 'Desktop HUD',
      badge: 'OS Kernel Stealth',
      chromeTitle: 'Ghostboard Desktop HUD · Zoom Screen Share Active',
      chromeStatus: 'WDA_EXCLUDEFROMCAPTURE · ON',
      chromeMeta: 'Eyeline Overlay · 0.8° Gaze',
      posterHeadline: 'Демонстрація Desktop HUD поверх Zoom / IDE',
      posterDesc:
        'Запишіть скрінкаст, де видно, як суфлер працює поверх коду, а в трансляції Zoom залишається 100% невидимим.',
      ctaLabel: 'Завантажити Desktop HUD',
      ctaHref: '/download',
    },
    web: {
      label: 'Web Workspace & Mobile Sync',
      shortLabel: 'Web-студія',
      badge: 'Zero Install',
      chromeTitle: 'ghostboard.app/interview',
      chromeStatus: 'Zero-Install Web Copilot',
      chromeMeta: '16kHz Tab Audio + QR Sync',
      posterHeadline: 'Демонстрація Web-студії та QR-суфлера',
      posterDesc:
        'Запишіть використання веб-інтерфейсу в браузері: швидкі відповіді за резюме та миттєву синхронізацію на телефон.',
      ctaLabel: 'Відкрити Web Copilot',
      ctaHref: '/interview',
    },
  },
  posterPreviewBtn: 'Вибрати відео для перегляду',
  posterSelectBtn: 'Обрати .mp4 / .webm',
  posterDropHint: 'Перетягніть записане відео сюди для миттєвого тест-перегляду або покладіть файл у:',
  posterSpecs: '16:9 · 1080p / 4K Ready · MP4 / WebM',
  copyPathLabel: 'Копіювати шлях',
  copiedPathLabel: 'Шлях скопійовано',
  localPreviewBadge: 'Локальне превʼю файлу',
  replaceVideoLabel: 'Замінити файл',
  resetVideoLabel: 'Скинути',
  chaptersHeading: 'Ключові моменти запису',
  playLabel: 'Відтворити відео',
  pauseLabel: 'Пауза',
  muteLabel: 'Вимкнути звук',
  unmuteLabel: 'Увімкнути звук',
  fullscreenLabel: 'На весь екран',
  dropActiveOverlay: 'Відпустіть відеофайл для миттєвого перегляду у плеєрі',
};

const COPY_EN: DemoVideoUiCopy = {
  badge: 'LIVE PRODUCT FILM · DESKTOP & WEB',
  title: 'See Ghostboard in Real Action',
  subtitle:
    'Switch between the native Desktop Stealth HUD walkthrough and the zero-install Web Workspace + Mobile QR Sync recording.',
  tablistLabel: 'Choose platform walkthrough video',
  tabs: {
    desktop: {
      label: 'Desktop App (Stealth HUD)',
      shortLabel: 'Desktop App',
      badge: 'OS Kernel Stealth',
      chromeTitle: 'Ghostboard Desktop HUD · Zoom Screen Share Active',
      chromeStatus: 'WDA_EXCLUDEFROMCAPTURE · ON',
      chromeMeta: 'Eyeline Overlay · 0.8° Gaze',
      posterHeadline: 'Desktop Stealth HUD Walkthrough (Zoom + IDE)',
      posterDesc:
        'Drop your screen recording showing the transparent overlay floating under the webcam while Zoom screen share stays 100% clean.',
      ctaLabel: 'Download Desktop HUD',
      ctaHref: '/download',
    },
    web: {
      label: 'Web Workspace & Mobile Sync',
      shortLabel: 'Web Workspace',
      badge: 'Zero Install',
      chromeTitle: 'ghostboard.app/interview',
      chromeStatus: 'Zero-Install Web Copilot',
      chromeMeta: '16kHz Tab Audio + QR Sync',
      posterHeadline: 'Web Copilot & Mobile QR Eyeline Walkthrough',
      posterDesc:
        'Drop your web workflow recording showing browser tab audio capture, structured AI bullets, and instant phone teleprompter sync.',
      ctaLabel: 'Open Web Copilot',
      ctaHref: '/interview',
    },
  },
  posterPreviewBtn: 'Preview Local Recording',
  posterSelectBtn: 'Select .mp4 / .webm',
  posterDropHint: 'Drag & drop your recorded file here for an instant preview, or place the final asset at:',
  posterSpecs: '16:9 · 1080p / 4K Ready · MP4 / WebM',
  copyPathLabel: 'Copy path',
  copiedPathLabel: 'Path copied',
  localPreviewBadge: 'Previewing local file',
  replaceVideoLabel: 'Replace',
  resetVideoLabel: 'Reset',
  chaptersHeading: 'Walkthrough Chapters',
  playLabel: 'Play video',
  pauseLabel: 'Pause video',
  muteLabel: 'Mute audio',
  unmuteLabel: 'Unmute audio',
  fullscreenLabel: 'Toggle fullscreen',
  dropActiveOverlay: 'Drop video file to preview immediately',
};

export function getDemoVideoCopy(locale: SupportedLocale): {
  ui: DemoVideoUiCopy;
  chapterLocale: 'ua' | 'en';
} {
  if (locale === 'ua') {
    return { ui: COPY_UA, chapterLocale: 'ua' };
  }
  return { ui: COPY_EN, chapterLocale: 'en' };
}
