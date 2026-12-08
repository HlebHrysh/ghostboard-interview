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
  chapters: Record<'ua' | 'en' | 'pl', DemoVideoChapter[]>;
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
          title: 'Невидимий під час демонстрації екрана',
          desc: 'Вікно підказок бачите лише ви — під час шерингу в Zoom, Google Meet чи Teams співрозмовник бачить чистий екран.',
        },
        {
          id: 'desktop-loopback',
          number: '02',
          timeLabel: '00:25',
          seconds: 25,
          title: 'Слухає інтерв’юера та ігнорує ваш голос',
          desc: 'Перехоплює запитання прямо з системного аудіо без ботів у дзвінку і не реагує, коли відповідаєте ви.',
        },
        {
          id: 'desktop-hotkeys',
          number: '03',
          timeLabel: '00:50',
          seconds: 50,
          title: 'Миттєві кнопки та гарячі клавіші',
          desc: 'Ставте відповідь на паузу через Space, скорочуйте одним натисканням або приховуйте все миттєво на Esc.',
        },
      ],
      en: [
        {
          id: 'desktop-stealth',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Invisible to Screen Sharing',
          desc: 'Only you see the floating prompt card — Zoom, Google Meet, and Teams viewers see a 100% clean desktop.',
        },
        {
          id: 'desktop-loopback',
          number: '02',
          timeLabel: '00:25',
          seconds: 25,
          title: 'Listens to the Interviewer, Ignores You',
          desc: 'Captures questions directly from meeting audio with zero bots in the call and isolates your own voice.',
        },
        {
          id: 'desktop-hotkeys',
          number: '03',
          timeLabel: '00:50',
          seconds: 50,
          title: '1-Tap Controls & Global Shortcuts',
          desc: 'Freeze the active answer with Space, shorten on the fly, or hide everything instantly with Panic Shield.',
        },
      ],
      pl: [
        {
          id: 'desktop-stealth',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Niewidoczny przy udostępnianiu ekranu',
          desc: 'Tylko Ty widzisz pływającą kartę podpowiedzi — rozmówcy na Zoom, Google Meet i Teams widzą zupełnie czysty pulpit.',
        },
        {
          id: 'desktop-loopback',
          number: '02',
          timeLabel: '00:25',
          seconds: 25,
          title: 'Słucha rekrutera, ignoruje Twój głos',
          desc: 'Przechwytuje pytania bezpośrednio z dźwięku systemowego bez botów na spotkaniu i izoluje Twój własny mikrofon.',
        },
        {
          id: 'desktop-hotkeys',
          number: '03',
          timeLabel: '00:50',
          seconds: 50,
          title: 'Błyskawiczne sterowanie i skróty globalne',
          desc: 'Zamroź odpowiedź klawiszem Space, skróć jednym kliknięciem lub ukryj wszystko natychmiast pod Esc.',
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
          title: 'Запуск у браузері за 10 секунд',
          desc: 'Без встановлення програм: відкрийте веб-студію, оберіть вкладку дзвінка та отримуйте готові тези наживо.',
        },
        {
          id: 'web-cv-answers',
          number: '02',
          timeLabel: '00:20',
          seconds: 20,
          title: 'Персональні відповіді з вашого резюме',
          desc: 'Помічник формує швидкий вступ, 3 ключові аргументи та деталі саме під ваш реальний досвід і стек.',
        },
        {
          id: 'web-qr-sync',
          number: '03',
          timeLabel: '00:45',
          seconds: 45,
          title: 'Смартфон як суфлер під веб-камерою',
          desc: 'Відскануйте QR-код — і телефон під камерою миттєво показуватиме підказки, зберігаючи природний погляд.',
        },
      ],
      en: [
        {
          id: 'web-zero-install',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Ready in 10 Seconds, Zero Install',
          desc: 'Open the browser studio, pick your meeting tab audio, and get structured live guidance without installing anything.',
        },
        {
          id: 'web-cv-answers',
          number: '02',
          timeLabel: '00:20',
          seconds: 20,
          title: 'Answers Tailored to Your Resume',
          desc: 'Generates a natural opening sentence, 3 crisp talking points, and supporting details matched to your CV.',
        },
        {
          id: 'web-qr-sync',
          number: '03',
          timeLabel: '00:45',
          seconds: 45,
          title: 'Phone Teleprompter Under Webcam',
          desc: 'Scan a QR code to mirror the true-black teleprompter on your phone right beneath your webcam lens.',
        },
      ],
      pl: [
        {
          id: 'web-zero-install',
          number: '01',
          timeLabel: '00:00',
          seconds: 0,
          title: 'Gotowy w 10 sekund, zero instalacji',
          desc: 'Otwórz studio w przeglądarce, wybierz dźwięk karty ze spotkaniem i odbieraj podpowiedzi na żywo bez instalacji.',
        },
        {
          id: 'web-cv-answers',
          number: '02',
          timeLabel: '00:20',
          seconds: 20,
          title: 'Odpowiedzi dopasowane do Twojego CV',
          desc: 'Generuje naturalne zdanie otwierające, 3 konkretne punkty oraz szczegóły techniczne pod Twoje realne projekty.',
        },
        {
          id: 'web-qr-sync',
          number: '03',
          timeLabel: '00:45',
          seconds: 45,
          title: 'Telefon jako sufler pod kamerą',
          desc: 'Zeskanuj kod QR, aby wyświetlić czarny sufler OLED na telefonie dokładnie pod obiektywem kamery.',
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
  viewModes: {
    interactive: string;
    video: string;
  };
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
  badge: 'ЯК ПРАЦЮЄ GHOSTBOARD · DESKTOP & WEB',
  title: 'Зрозуміло з першого погляду',
  subtitle:
    'Перемикайтеся між інтерактивними сценаріями Desktop та Web: побачте, як додаток слухає запитання, формує впевнену відповідь і лишається невидимим на дзвінку.',
  tablistLabel: 'Оберіть платформу для перегляду',
  viewModes: {
    interactive: 'Інтерактивні сцени',
    video: 'Оглядове відео (16:9)',
  },
  tabs: {
    desktop: {
      label: 'Desktop App (Невидимий HUD)',
      shortLabel: 'Desktop App',
      badge: 'Приватний оверлей',
      chromeTitle: 'Ghostboard Desktop · Дзвінок у Zoom / Meet',
      chromeStatus: 'Приховано від запису екрана',
      chromeMeta: 'Прямо під веб-камерою',
      posterHeadline: 'Оглядове відео Desktop App',
      posterDesc:
        'Коротке відео демонстрації приватного оверлею та інтерактивних сценаріїв роботи.',
      ctaLabel: 'Завантажити Desktop App',
      ctaHref: '/download',
    },
    web: {
      label: 'Web-студія & Мобільний суфлер',
      shortLabel: 'Web-студія',
      badge: 'Без інсталяції',
      chromeTitle: 'ghostboard.app/interview · Браузерна студія',
      chromeStatus: 'Запуск за 10 секунд',
      chromeMeta: 'Звук вкладки + QR на телефон',
      posterHeadline: 'Оглядове відео Web-студії',
      posterDesc:
        'Демонстрація веб-копайлота, захоплення звуку вкладки та синхронізації з телефоном по QR.',
      ctaLabel: 'Відкрити Web-копайлот',
      ctaHref: '/interview',
    },
  },
  posterPreviewBtn: 'Обрати відео з диска',
  posterSelectBtn: 'Додати .mp4 / .webm',
  posterDropHint: 'Локальне превʼю відео (режим розробника):',
  posterSpecs: '16:9 · 1080p / 4K · MP4 / WebM',
  copyPathLabel: 'Копіювати шлях',
  copiedPathLabel: 'Скопійовано',
  localPreviewBadge: 'Локальне відео-превʼю',
  replaceVideoLabel: 'Замінити',
  resetVideoLabel: 'Скинути',
  chaptersHeading: 'Сценарії роботи',
  playLabel: 'Відтворити відео',
  pauseLabel: 'Пауза',
  muteLabel: 'Вимкнути звук',
  unmuteLabel: 'Увімкнути звук',
  fullscreenLabel: 'На весь екран',
  dropActiveOverlay: 'Відпустіть відеофайл для миттєвого перегляду у плеєрі',
};

const COPY_EN: DemoVideoUiCopy = {
  badge: 'HOW GHOSTBOARD WORKS · DESKTOP & WEB',
  title: 'See Ghostboard in Real Action',
  subtitle:
    'Switch between interactive Desktop and Web scenarios to see how Ghostboard isolates interviewer audio, structures clear answers, and stays invisible.',
  tablistLabel: 'Choose platform walkthrough',
  viewModes: {
    interactive: 'Interactive Walkthrough',
    video: 'Overview Video (16:9)',
  },
  tabs: {
    desktop: {
      label: 'Desktop App (Stealth HUD)',
      shortLabel: 'Desktop App',
      badge: 'Private Overlay',
      chromeTitle: 'Ghostboard Desktop · Active Video Call',
      chromeStatus: 'Hidden from Screen Share',
      chromeMeta: '0.8° Webcam Eyeline',
      posterHeadline: 'Desktop App Walkthrough Video',
      posterDesc:
        'Overview recording showcasing the private overlay alongside the interactive chapter rail below.',
      ctaLabel: 'Download Desktop App',
      ctaHref: '/download',
    },
    web: {
      label: 'Web Workspace & Mobile Sync',
      shortLabel: 'Web Workspace',
      badge: 'Zero Install',
      chromeTitle: 'ghostboard.app/interview · Browser Studio',
      chromeStatus: 'Zero-Install Copilot',
      chromeMeta: 'Tab Audio + QR Phone Sync',
      posterHeadline: 'Web Studio Walkthrough Video',
      posterDesc:
        'Overview clip of browser tab capture, structured recall prompts, and QR phone sync.',
      ctaLabel: 'Open Web Copilot',
      ctaHref: '/interview',
    },
  },
  posterPreviewBtn: 'Preview Local Video',
  posterSelectBtn: 'Select .mp4 / .webm',
  posterDropHint: 'Drop a local overview recording here to preview (dev mode):',
  posterSpecs: '16:9 · 1080p / 4K · MP4 / WebM',
  copyPathLabel: 'Copy path',
  copiedPathLabel: 'Copied',
  localPreviewBadge: 'Local file preview',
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

const COPY_PL: DemoVideoUiCopy = {
  badge: 'JAK DZIAŁA GHOSTBOARD · DESKTOP & WEB',
  title: 'Zobacz Ghostboard w działaniu',
  subtitle:
    'Przełączaj się między interaktywnymi scenariuszami Desktop i Web, aby zobaczyć, jak aplikacja słucha pytań, układa konkretne tezy i pozostaje niewidoczna.',
  tablistLabel: 'Wybierz platformę do podglądu',
  viewModes: {
    interactive: 'Interaktywne sceny',
    video: 'Wideo (16:9)',
  },
  tabs: {
    desktop: {
      label: 'Desktop App (Niewidoczny HUD)',
      shortLabel: 'Desktop App',
      badge: 'Prywatna nakładka',
      chromeTitle: 'Ghostboard Desktop · Aktywna rozmowa wideo',
      chromeStatus: 'Ukryte przed nagrywaniem ekranu',
      chromeMeta: 'Bezpośrednio pod kamerą',
      posterHeadline: 'Nagranie prezentujące Desktop App',
      posterDesc:
        'Krótkie wideo pokazujące prywatną nakładkę oraz interaktywne rozdziały poniżej.',
      ctaLabel: 'Pobierz Desktop App',
      ctaHref: '/download',
    },
    web: {
      label: 'Studio Web & Sufler mobilny',
      shortLabel: 'Studio Web',
      badge: 'Bez instalacji',
      chromeTitle: 'ghostboard.app/interview · Studio w przeglądarce',
      chromeStatus: 'Start w 10 sekund',
      chromeMeta: 'Dźwięk karty + QR na telefon',
      posterHeadline: 'Nagranie prezentujące Studio Web',
      posterDesc:
        'Prezentacja przechwytywania dźwięku z karty, podpowiedzi AI oraz synchronizacji QR na telefon.',
      ctaLabel: 'Otwórz Web Copilot',
      ctaHref: '/interview',
    },
  },
  posterPreviewBtn: 'Podgląd lokalnego wideo',
  posterSelectBtn: 'Wybierz .mp4 / .webm',
  posterDropHint: 'Upuść lokalne nagranie tutaj, aby podejrzeć (tryb dev):',
  posterSpecs: '16:9 · 1080p / 4K · MP4 / WebM',
  copyPathLabel: 'Kopiuj ścieżkę',
  copiedPathLabel: 'Skopiowano',
  localPreviewBadge: 'Lokalny podgląd wideo',
  replaceVideoLabel: 'Zamień',
  resetVideoLabel: 'Resetuj',
  chaptersHeading: 'Scenariusze działania',
  playLabel: 'Odtwórz wideo',
  pauseLabel: 'Pauza',
  muteLabel: 'Wycisz dźwięk',
  unmuteLabel: 'Włącz dźwięk',
  fullscreenLabel: 'Pełny ekran',
  dropActiveOverlay: 'Upuść plik wideo, aby odtworzyć podgląd',
};

export function getDemoVideoCopy(locale: SupportedLocale): {
  ui: DemoVideoUiCopy;
  chapterLocale: 'ua' | 'en' | 'pl';
} {
  if (locale === 'ua') {
    return { ui: COPY_UA, chapterLocale: 'ua' };
  }
  if (locale === 'pl') {
    return { ui: COPY_PL, chapterLocale: 'pl' };
  }
  return { ui: COPY_EN, chapterLocale: 'en' };
}
