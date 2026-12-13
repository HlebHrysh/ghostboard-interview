import type { SupportedLocale } from './geoLang';

export interface ComparisonRow {
  feature: string;
  web: string;
  app: string;
  webHighlight?: boolean;
}

export interface DownloadComparisonData {
  title: string;
  subtitle: string;
  thFeature: string;
  thWeb: string;
  thApp: string;
  rows: ComparisonRow[];
}

export const DOWNLOAD_COMPARISON_I18N: Record<SupportedLocale, DownloadComparisonData> = {
  ua: {
    title: 'Чим додаток відрізняється від сайту?',
    subtitle: 'Сайт чудово підходить для підготовки та тренувань, а десктопний додаток створений спеціально для бойових співбесід.',
    thFeature: 'Можливість',
    thWeb: 'Веб-версія (у браузері)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Невидимість при шарингу «Всього екрана»',
        web: 'Потрібно відкривати ще один браузер або запускати на телефоні',
        app: '100% невидимий (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Захоплення звуку співрозмовника',
        web: 'Потрібно обирати вкладку Meet або віртуальний кабель',
        app: 'Автоматичне системне перехоплення динаміків',
      },
      {
        feature: 'Глобальні гарячі клавіші (Space, Esc)',
        web: 'Тільки коли вкладка у фокусі',
        app: 'Працюють скрізь (навіть у VS Code або терміналі)',
      },
      {
        feature: 'Скрізний клік миші (Click-Through)',
        web: 'Не підтримується браузером',
        app: 'Підтримується (мишка клікає прямо в код)',
      },
      {
        feature: 'Синхронізація з телефоном та акаунтом',
        web: 'Так, через єдину сесію',
        app: 'Так, моментальний стрім < 50 мс',
        webHighlight: true,
      },
    ],
  },
  en: {
    title: 'How is the Desktop App different from the Website?',
    subtitle: 'The web version is great for preparation and practice, while the desktop app is built specifically for live interviews.',
    thFeature: 'Feature',
    thWeb: 'Web Version (Browser)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Invisibility during "Entire Screen" sharing',
        web: 'Requires opening another browser or running on phone',
        app: '100% invisible (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Interviewer audio capture',
        web: 'Requires selecting Meet tab or virtual audio cable',
        app: 'Automatic system loopback speaker capture',
      },
      {
        feature: 'Global hotkeys (Space, Esc)',
        web: 'Only when tab is in focus',
        app: 'Work everywhere (even in VS Code or terminal)',
      },
      {
        feature: 'Mouse Click-Through',
        web: 'Not supported by browser',
        app: 'Supported (clicks pass directly through into code)',
      },
      {
        feature: 'Phone & account synchronization',
        web: 'Yes, via unified session',
        app: 'Yes, instant live stream < 50ms',
        webHighlight: true,
      },
    ],
  },
  pl: {
    title: 'Czym aplikacja różni się od wersji webowej?',
    subtitle: 'Wersja przeglądarkowa świetnie nadaje się do ćwiczeń, a aplikacja desktopowa została stworzona do prawdziwych rozmów.',
    thFeature: 'Funkcja',
    thWeb: 'Wersja przeglądarkowa',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Niewidoczność podczas udostępniania całego ekranu',
        web: 'Wymaga otwarcia kolejnej przeglądarki lub uruchomienia na telefonie',
        app: '100% niewidoczny (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Przechwytywanie dźwięku rozmówcy',
        web: 'Wymaga wyboru karty Meet lub kabla wirtualnego',
        app: 'Automatyczne przechwytywanie głośników systemowych',
      },
      {
        feature: 'Globalne skróty klawiszowe (Space, Esc)',
        web: 'Tylko gdy karta jest aktywna',
        app: 'Działają wszędzie (nawet w VS Code lub terminalu)',
      },
      {
        feature: 'Klikanie przez okno (Click-Through)',
        web: 'Brak obsługi w przeglądarce',
        app: 'Obsługiwane (klikasz bezpośrednio w kod)',
      },
      {
        feature: 'Synchronizacja z telefonem i kontem',
        web: 'Tak, przez wspólną sesję',
        app: 'Tak, błyskawiczny strumień < 50 ms',
        webHighlight: true,
      },
    ],
  },
  de: {
    title: 'Wie unterscheidet sich die App von der Website?',
    subtitle: 'Die Webversion eignet sich ideal zur Vorbereitung, die Desktop-App ist speziell für echte Vorstellungsgespräche konzipiert.',
    thFeature: 'Funktion',
    thWeb: 'Web-Version (Browser)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Unsichtbarkeit bei Freigabe des gesamten Bildschirms',
        web: 'Erfordert weiteren Browser oder Nutzung auf dem Smartphone',
        app: '100% unsichtbar (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Audioaufnahme des Gesprächspartners',
        web: 'Erfordert Auswahl des Meet-Tabs oder virtuelles Kabel',
        app: 'Automatische System-Audioerfassung',
      },
      {
        feature: 'Globale Tastenkombinationen (Space, Esc)',
        web: 'Nur wenn Tab fokussiert ist',
        app: 'Funktionieren überall (selbst in VS Code oder Terminal)',
      },
      {
        feature: 'Durchklicken mit der Maus (Click-Through)',
        web: 'Wird vom Browser nicht unterstützt',
        app: 'Unterstützt (Maus klickt direkt in den Code)',
      },
      {
        feature: 'Synchronisation mit Telefon und Account',
        web: 'Ja, über gemeinsame Sitzung',
        app: 'Ja, verzögerungsfreier Stream < 50 ms',
        webHighlight: true,
      },
    ],
  },
  fr: {
    title: 'Quelle est la différence entre l’application et le site ?',
    subtitle: 'Le site est parfait pour s’entraîner, tandis que l’application de bureau est conçue pour les vrais entretiens.',
    thFeature: 'Fonctionnalité',
    thWeb: 'Version web (navigateur)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Invisibilité lors du partage d’écran entier',
        web: 'Nécessite d’ouvrir un autre navigateur ou d’utiliser son téléphone',
        app: '100% invisible (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Capture audio de l’interviewer',
        web: 'Nécessite sélection de l’onglet Meet ou câble virtuel',
        app: 'Capture automatique du son système',
      },
      {
        feature: 'Raccourcis globaux (Space, Esc)',
        web: 'Uniquement quand l’onglet est actif',
        app: 'Fonctionnent partout (même dans VS Code ou le terminal)',
      },
      {
        feature: 'Clic transparent (Click-Through)',
        web: 'Non supporté par le navigateur',
        app: 'Supporté (clics directement dans le code)',
      },
      {
        feature: 'Synchronisation téléphone et compte',
        web: 'Oui, via session unique',
        app: 'Oui, flux instantané < 50 ms',
        webHighlight: true,
      },
    ],
  },
  es: {
    title: '¿En qué se diferencia la app del sitio web?',
    subtitle: 'El sitio web es ideal para practicar, mientras que la aplicación de escritorio está hecha específicamente para entrevistas reales.',
    thFeature: 'Característica',
    thWeb: 'Versión web (navegador)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Invisibilidad al compartir pantalla completa',
        web: 'Requiere abrir otro navegador o ejecutar en el teléfono',
        app: '100% invisible (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Captura de audio del entrevistador',
        web: 'Requiere seleccionar pestaña Meet o cable virtual',
        app: 'Captura automática del audio del sistema',
      },
      {
        feature: 'Atajos globales (Space, Esc)',
        web: 'Solo cuando la pestaña está enfocada',
        app: 'Funcionan en cualquier app (incluso en VS Code o terminal)',
      },
      {
        feature: 'Clic a través de la ventana (Click-Through)',
        web: 'No soportado por el navegador',
        app: 'Soportado (el cursor interactúa directo con el código)',
      },
      {
        feature: 'Sincronización con teléfono y cuenta',
        web: 'Sí, mediante sesión única',
        app: 'Sí, transmisión instantánea < 50 ms',
        webHighlight: true,
      },
    ],
  },
  pt: {
    title: 'Qual a diferença entre o aplicativo e o site?',
    subtitle: 'O site é ideal para preparação, enquanto o aplicativo de desktop foi criado especificamente para entrevistas reais.',
    thFeature: 'Recurso',
    thWeb: 'Versão web (navegador)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Invisibilidade ao compartilhar tela inteira',
        web: 'Requer abrir outro navegador ou executar no celular',
        app: '100% invisível (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Captura de áudio do entrevistador',
        web: 'Requer selecionar aba Meet ou cabo virtual',
        app: 'Captura automática do áudio do sistema',
      },
      {
        feature: 'Atalhos globais (Space, Esc)',
        web: 'Apenas quando a aba está em foco',
        app: 'Funcionam em qualquer app (inclusive VS Code ou terminal)',
      },
      {
        feature: 'Clique através da janela (Click-Through)',
        web: 'Não suportado pelo navegador',
        app: 'Suportado (o cursor clica direto no código)',
      },
      {
        feature: 'Sincronização com celular e conta',
        web: 'Sim, via sessão única',
        app: 'Sim, transmissão instantânea < 50 ms',
        webHighlight: true,
      },
    ],
  },
  it: {
    title: 'Come si differenzia l’app dal sito web?',
    subtitle: 'Il sito è ideale per esercitarsi, mentre l’applicazione desktop è progettata per i colloqui reali.',
    thFeature: 'Funzionalità',
    thWeb: 'Versione web (browser)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Invisibilità durante la condivisione dello schermo intero',
        web: 'Richiede di aprire un altro browser o avviare sul telefono',
        app: '100% invisibile (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Cattura audio dell’intervistatore',
        web: 'Richiede di selezionare scheda Meet o cavo virtuale',
        app: 'Cattura automatica audio degli altoparlanti',
      },
      {
        feature: 'Scorciatoie globali (Space, Esc)',
        web: 'Solo con scheda attiva',
        app: 'Funzionano ovunque (anche in VS Code o terminale)',
      },
      {
        feature: 'Click-through del mouse',
        web: 'Non supportato dal browser',
        app: 'Supportato (il mouse clicca direttamente nel codice)',
      },
      {
        feature: 'Sincronizzazione con telefono e account',
        web: 'Sì, tramite sessione unica',
        app: 'Sì, streaming istantaneo < 50 ms',
        webHighlight: true,
      },
    ],
  },
  cs: {
    title: 'V čem se aplikace liší od webu?',
    subtitle: 'Web je skvělý pro přípravu, zatímco desktopová aplikace je vytvořena pro ostré pohovory.',
    thFeature: 'Funkce',
    thWeb: 'Webová verze (prohlížeč)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Neviditelnost při sdílení celé obrazovky',
        web: 'Vyžaduje otevření dalšího prohlížeče nebo spuštění na telefonu',
        app: '100% neviditelný (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Záznam zvuku tazatele',
        web: 'Vyžaduje výběr karty Meet nebo virtuální kabel',
        app: 'Automatický systémový záznam reproduktorů',
      },
      {
        feature: 'Globální klávesové zkratky (Space, Esc)',
        web: 'Pouze když je karta aktivní',
        app: 'Fungují všude (i ve VS Code nebo terminálu)',
      },
      {
        feature: 'Kliknutí skrz okno (Click-Through)',
        web: 'Není podporováno prohlížečem',
        app: 'Podporováno (klikání přímo do kódu)',
      },
      {
        feature: 'Synchronizace s telefonem a účtem',
        web: 'Ano, přes společnou relaci',
        app: 'Ano, okamžitý stream < 50 ms',
        webHighlight: true,
      },
    ],
  },
  nl: {
    title: 'Wat is het verschil tussen de app en de website?',
    subtitle: 'De website is ideaal om te oefenen, terwijl de desktop-app speciaal is gebouwd voor echte interviews.',
    thFeature: 'Functie',
    thWeb: 'Webversie (browser)',
    thApp: 'Ghostboard Desktop App',
    rows: [
      {
        feature: 'Onzichtbaarheid bij delen van het volledige scherm',
        web: 'Vereist het openen van een extra browser of gebruik op telefoon',
        app: '100% onzichtbaar (WDA_EXCLUDEFROMCAPTURE)',
      },
      {
        feature: 'Audio-opname van gesprekspartner',
        web: 'Vereist selecteren van Meet-tabblad of virtuele kabel',
        app: 'Automatische opname van systeemgeluid',
      },
      {
        feature: 'Globale sneltoetsen (Space, Esc)',
        web: 'Alleen wanneer tabblad gefocust is',
        app: 'Werken overal (zelfs in VS Code of terminal)',
      },
      {
        feature: 'Doorklikken met de muis (Click-Through)',
        web: 'Niet ondersteund door browser',
        app: 'Ondersteund (muis klikt direct door naar de code)',
      },
      {
        feature: 'Synchronisatie met telefoon en account',
        web: 'Ja, via één sessie',
        app: 'Ja, directe stream < 50 ms',
        webHighlight: true,
      },
    ],
  },
};

const COMPARISON_RU: DownloadComparisonData = {
  title: 'Чем приложение отличается от сайта?',
  subtitle: 'Сайт отлично подходит для подготовки и тренировок, а десктопное приложение создано специально для реальных собеседований.',
  thFeature: 'Возможность',
  thWeb: 'Веб-версия (в браузере)',
  thApp: 'Ghostboard Desktop App',
  rows: [
    {
      feature: 'Невидимость при показе «Всего экрана»',
      web: 'Нужно открывать другой браузер или запускать на телефоне',
      app: '100% невидим (WDA_EXCLUDEFROMCAPTURE)',
    },
    {
      feature: 'Захват звука собеседника',
      web: 'Нужно выбирать вкладку Meet или виртуальный кабель',
      app: 'Автоматический системный перехват динамиков',
    },
    {
      feature: 'Глобальные горячие клавиши (Space, Esc)',
      web: 'Только когда вкладка в фокусе',
      app: 'Работают везде (даже в VS Code или терминале)',
    },
    {
      feature: 'Сквозной клик мыши (Click-Through)',
      web: 'Не поддерживается браузером',
      app: 'Поддерживается (мышь кликает прямо в код)',
    },
    {
      feature: 'Синхронизация с телефоном и аккаунтом',
      web: 'Да, через единую сессию',
      app: 'Да, мгновенный стрим < 50 мс',
      webHighlight: true,
    },
  ],
};

export function getDownloadComparison(locale: SupportedLocale | string): DownloadComparisonData {
  if (locale === 'ru') return COMPARISON_RU;
  if (locale === 'uk') return DOWNLOAD_COMPARISON_I18N.ua;
  return DOWNLOAD_COMPARISON_I18N[locale as SupportedLocale] || DOWNLOAD_COMPARISON_I18N.en;
}
