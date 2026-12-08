'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Download,
  EyeOff,
  Zap,
  Smartphone,
  Laptop,
  Monitor,
  Copy,
  ExternalLink,
  Sparkles,
  Lock,
  Terminal,
  ShieldCheck,
  AlertCircle,
  Check,
  ChevronDown,
  UserPlus,
  LogIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { UnifiedNavbar } from '@/components/ui/UnifiedNavbar';
import { UnifiedFooter } from '@/components/ui/UnifiedFooter';
import { SubpageStripesContainer } from '@/components/ui/SubpageStripesContainer';
import { useLocale } from '@/contexts/LocaleContext';
import type { SupportedLocale } from '@/lib/geoLang';
import { getSystemPagesI18n } from '@/lib/systemPagesI18n';
import QRCode from 'qrcode';
import { SmartDownloadButton } from '@/components/download/SmartDownloadButton';

interface ComparisonRow {
  feature: string;
  web: string;
  app: string;
  webHighlight?: boolean;
}

interface ComparisonData {
  title: string;
  subtitle: string;
  thFeature: string;
  thWeb: string;
  thApp: string;
  rows: ComparisonRow[];
}

const COMPARISON_I18N: Record<SupportedLocale, ComparisonData> = {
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

const COMPARISON_RU: ComparisonData = {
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

interface DownloadClientProps {
  sha256SumsUrl: string;
}

export function DownloadClient({ sha256SumsUrl }: DownloadClientProps) {
  const { locale } = useLocale();
  const d = getSystemPagesI18n(locale).downloadPage;
  const secGuide = d.secGuide;
  const comp: ComparisonData =
    (locale as string) === 'ru'
      ? COMPARISON_RU
      : (locale as string) === 'uk'
        ? COMPARISON_I18N.ua
        : COMPARISON_I18N[locale] || COMPARISON_I18N.en;

  const [pairingToken, setPairingToken] = useState<string>('');
  const [companionUrl, setCompanionUrl] = useState<string>('');
  const [qrCodeDataUri, setQrCodeDataUri] = useState<string>('');
  const [pairingState, setPairingState] = useState<
    'loading' | 'ready' | 'unauthenticated' | 'error'
  >('loading');
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [activeGuideTab, setActiveGuideTab] = useState<'win' | 'mac' | 'linux'>('win');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopyCommand = (cmd: string, successMsg: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    toast.success(successMsg);
    setTimeout(() => setCopiedCmd(null), 2500);
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const ua = navigator.userAgent.toLowerCase();
      if (ua.includes('mac')) {
        setActiveGuideTab('mac');
      } else if (ua.includes('linux')) {
        setActiveGuideTab('linux');
      } else {
        setActiveGuideTab('win');
      }
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchPairing = async () => {
      try {
        const res = await fetch('/api/companion/pair', { method: 'POST' });
        if (res.status === 401 || res.status === 403) {
          if (isMounted) setPairingState('unauthenticated');
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!isMounted) return;
          if (data.token && data.companionUrl) {
            setPairingToken(data.token);
            setCompanionUrl(data.companionUrl);
            const uri = await QRCode.toDataURL(data.companionUrl, {
              width: 220,
              margin: 1,
              color: { dark: '#09090b', light: '#ffffff' },
            });
            if (isMounted) {
              setQrCodeDataUri(uri);
              setPairingState('ready');
            }
            return;
          }
        }
        if (isMounted) setPairingState('error');
      } catch {
        if (isMounted) setPairingState('error');
      }
    };

    void fetchPairing();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleCopyToken = () => {
    if (pairingToken) {
      navigator.clipboard.writeText(pairingToken);
      setIsCopied(true);
      toast.success(d.tokenCopiedToast);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleLaunchApp = () => {
    if (pairingToken) {
      window.location.href = `ghostboard://pair?token=${encodeURIComponent(pairingToken)}`;
    } else {
      toast.error(d.loginToPairToast);
    }
  };

  return (
    <div className="gb-page-canvas min-h-screen bg-[#050507] text-[#FAFAFA] font-sans selection:bg-sky-500/25 selection:text-white">
      <UnifiedNavbar />

      <SubpageStripesContainer pattern="blueprint" className="flex-1 pt-20 pb-20 px-4 sm:px-6">
        <main className="max-w-6xl mx-auto space-y-16">
          {/* Hero Section */}
          <section className="text-center space-y-4 max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/[0.08] border border-sky-400/25 text-sky-200 text-xs font-mono font-semibold">
              <EyeOff className="w-3.5 h-3.5 text-sky-400" />
              {d.heroBadge}
            </div>

            <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-[-0.035em] gb-display-heading leading-tight">
              {d.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl mx-auto">
              {d.heroSubtitle}
            </p>
          </section>

          {/* First-Screen Ecosystem Grid: 3 Pillars */}
          <section className="space-y-6">
            {/* Block 1: Ghostboard Desktop Hero Card */}
            <div className="surface-specular rounded-3xl p-6 sm:p-8 relative overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-3 max-w-xl">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-emerald-200 font-mono text-xs font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{d.block1Badge}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold gb-display-heading tracking-tight">
                    {d.block1Title}
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {d.block1DescPrefix}
                    <code className="font-mono text-zinc-200">WDA_EXCLUDEFROMCAPTURE</code> /{' '}
                    <code className="font-mono text-zinc-200">NSWindowSharingNone</code>
                    {d.block1DescSuffix}
                  </p>
                </div>

                <div className="shrink-0 flex flex-col items-start md:items-end gap-2">
                  <SmartDownloadButton />
                </div>
              </div>

              {/* Architecture Quick Switcher */}
              <div className="mt-6 pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                <span className="text-zinc-400 font-medium">{d.quickDownloadLabel}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/download?os=win"
                    onClick={() => toast.success(d.toastWin)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    Windows (.exe)
                  </a>
                  <a
                    href="/api/download?os=mac-arm64"
                    onClick={() => toast.success(d.toastMacArm)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    macOS Apple Silicon (.dmg)
                  </a>
                  <a
                    href="/api/download?os=mac-intel"
                    onClick={() => toast.success(d.toastMacIntel)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    macOS Intel (.dmg)
                  </a>
                  <a
                    href="/api/download?os=linux"
                    onClick={() => toast.success(d.toastLinuxAppImage)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    Linux (.AppImage)
                  </a>
                  <a
                    href="/api/download?os=linux-deb"
                    onClick={() => toast.success(d.toastLinuxDeb)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/25 text-zinc-300 hover:text-white transition-colors"
                  >
                    Debian/Ubuntu (.deb)
                  </a>
                </div>
              </div>

              {/* SHA-256 Release Verification Accordion */}
              <details className="group/hashes mt-4 pt-3 border-t border-white/[0.06]">
                <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-mono text-zinc-400 hover:text-zinc-200 transition-colors">
                  <span className="flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-sky-400" />
                    <span>{d.sha256Summary}</span>
                  </span>
                  <ChevronDown className="w-4 h-4 text-zinc-500 transition-transform group-open/hashes:rotate-180" />
                </summary>
                <div className="mt-3 space-y-3 font-mono text-xs text-zinc-400 pt-2">
                  <p className="text-[11px] text-zinc-400 leading-relaxed font-sans">
                    {d.sha256Desc}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={sha256SumsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 text-sky-200 text-[11px] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                      <span>SHA256SUMS.txt (Latest Release)</span>
                    </a>
                    <a
                      href="https://github.com/HlebHrysh/ghostboard-interview/releases/latest"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-zinc-300 text-[11px] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>GitHub Releases</span>
                    </a>
                  </div>
                  <div className="space-y-1.5">
                    {[
                      { os: 'macOS', cmd: 'shasum -a 256 Ghostboard-*.dmg' },
                      { os: 'Linux', cmd: 'sha256sum Ghostboard-*.AppImage' },
                      { os: 'Windows', cmd: 'certutil -hashfile Ghostboard-Setup-*.exe SHA256' },
                    ].map((item) => (
                      <div
                        key={item.os}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-black/40 border border-white/[0.06]"
                      >
                        <div className="min-w-0 truncate">
                          <span className="text-zinc-500 mr-2">{item.os}:</span>
                          <code className="text-[11px] text-zinc-300">{item.cmd}</code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyCommand(item.cmd, d.checksumCopiedToast(item.os))}
                          className="p-1 rounded bg-white/[0.05] hover:bg-white/[0.12] text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                          title={d.copyCmdTitle}
                        >
                          {copiedCmd === item.cmd ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            </div>

            {/* Block 2 & Block 3: 2-Column Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Block 2: Chrome Extension for LeetCode */}
              <div
                id="extension"
                className="surface-specular rounded-3xl p-6 sm:p-7 flex flex-col justify-between scroll-mt-24"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/12 border border-sky-400/30 text-sky-200 font-mono text-xs font-semibold">
                      <Zap className="w-3.5 h-3.5 text-sky-400" />
                      <span>{d.block2Badge}</span>
                    </div>
                    <kbd className="kbd-obsidian text-sky-200 font-mono text-xs">
                      Alt + Shift + G
                    </kbd>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold gb-display-heading font-mono">
                      {d.block2Title}
                    </h3>
                    <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{d.block2Desc}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-black/40 border border-white/[0.08] space-y-2">
                    <span className="text-[11px] font-mono text-zinc-400 uppercase font-semibold block">
                      {d.extSetupTitle}
                    </span>
                    <ol className="space-y-1.5 text-xs text-zinc-300 list-decimal pl-4 font-sans">
                      <li>
                        {d.extStep1BeforeCode}
                        <code className="text-sky-200 font-mono bg-white/5 px-1 py-0.5 rounded">
                          chrome://extensions
                        </code>
                        {d.extStep1AfterCode}
                      </li>
                      <li>{d.extStep2}</li>
                      <li>{d.extStep3}</li>
                    </ol>
                  </div>
                </div>

                <div className="pt-5 mt-4 border-t border-white/[0.08] flex items-center gap-3">
                  <a
                    href="/api/download?os=extension"
                    onClick={() => toast.success(d.toastExtension)}
                    className="btn-resend-glass !py-2.5 !px-4 text-xs font-mono flex items-center gap-2 cursor-pointer flex-1 justify-center"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>{d.downloadZip}</span>
                  </a>
                  <Link
                    href="/interview"
                    className="btn-resend-primary !py-2.5 !px-4 text-xs font-mono flex items-center gap-2 cursor-pointer flex-1 justify-center"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{d.testInHud}</span>
                  </Link>
                </div>
              </div>

              {/* Block 3: Mobile Eyeline Companion */}
              <div className="surface-specular rounded-3xl p-6 sm:p-7 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-emerald-200 font-mono text-xs font-semibold">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{d.block3Badge}</span>
                    </div>
                    <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-white/[0.06] text-zinc-200 border border-white/[0.14]">
                      OLED Black
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold gb-display-heading font-mono">
                      {d.block3Title}
                    </h3>
                    <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{d.block3Desc}</p>
                  </div>

                  {pairingState === 'unauthenticated' ? (
                    <div className="p-4 rounded-xl bg-black/50 border border-sky-400/25 space-y-3">
                      <div className="text-xs font-bold text-[#FAFAFA] font-mono">
                        {d.guestQrTitle}
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">{d.guestQrDesc}</p>
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <Link
                          href="/auth/signup?from=%2Fdownload"
                          className="gb-apple-primary px-3.5 py-2 rounded-xl text-xs font-mono gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{d.guestQrSignupCta}</span>
                        </Link>
                        <Link
                          href="/auth/login?from=%2Fdownload"
                          className="gb-apple-pill px-3.5 py-2 rounded-xl text-xs font-mono gap-1.5"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>{d.guestQrLoginCta}</span>
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-xl bg-black/40 border border-white/[0.08]">
                      <div className="gb-qr-surface p-2 rounded-xl shrink-0 shadow-lg">
                        {qrCodeDataUri ? (
                          <img src={qrCodeDataUri} alt="Phone QR Pairing" className="w-20 h-20" />
                        ) : (
                          <div className="w-20 h-20 flex items-center justify-center text-zinc-600 text-[11px] font-mono">
                            {pairingState === 'loading' ? '...' : 'QR'}
                          </div>
                        )}
                      </div>
                      <div className="space-y-1.5 text-xs text-zinc-300 w-full">
                        <span className="text-[11px] font-mono text-zinc-400 uppercase font-semibold block">
                          {d.pairingTokenLabel}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            readOnly
                            value={pairingToken || '—'}
                            className="bg-white/5 border border-white/10 rounded-lg font-mono text-[11px] text-zinc-300 px-2 py-1 w-full outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleCopyToken}
                            disabled={!pairingToken}
                            className="btn-resend-glass !py-1 !px-2.5 text-xs shrink-0 cursor-pointer disabled:opacity-40"
                            title={d.copyTokenTitle}
                          >
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-5 mt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
                  <Link
                    href={companionUrl || '/companion/live'}
                    target="_blank"
                    className="text-xs font-mono text-zinc-400 hover:text-white flex items-center gap-1 hover:underline"
                  >
                    <span>{d.openInBrowser}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleLaunchApp}
                    className="btn-resend-primary !py-2.5 !px-4 text-xs font-mono flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{d.launchInApp}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* First-Launch OS Security Assistant */}
          <section className="surface-specular rounded-3xl p-6 sm:p-8 space-y-6 relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-mono text-sky-200 font-bold uppercase">
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  <span>{secGuide.badge}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight">
                  {secGuide.title}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
                  {secGuide.subtitle}
                </p>
              </div>

              <div className="flex items-center p-1 rounded-2xl bg-white/[0.04] border border-white/10 shrink-0 self-stretch sm:self-auto">
                {[
                  { id: 'win' as const, label: 'Windows', Icon: Laptop },
                  { id: 'mac' as const, label: 'macOS', Icon: Monitor },
                  { id: 'linux' as const, label: 'Linux', Icon: Terminal },
                ].map(({ id, label, Icon }) => {
                  const active = activeGuideTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveGuideTab(id)}
                      className={`relative flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer z-10 ${
                        active ? 'text-[#050507] font-semibold' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="download-os-tab"
                          transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                          className="absolute inset-0 rounded-xl bg-[#FAFAFA] shadow-md -z-10"
                        />
                      )}
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeGuideTab === 'win' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-sky-500/[0.06] border border-sky-400/25 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-mono text-sky-200 font-semibold">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      {secGuide.win.alertBadge}: {secGuide.win.alertTitle}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed pl-6">{secGuide.win.alertDesc}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {secGuide.win.steps.map((s, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] flex items-start gap-3"
                    >
                      <span className="w-6 h-6 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-200 font-mono text-xs flex items-center justify-center shrink-0 font-bold">
                        {s.step}
                      </span>
                      <p className="text-xs text-zinc-200 leading-relaxed">{s.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-zinc-400 font-mono flex items-start gap-2">
                  <span className="text-zinc-500 uppercase font-bold shrink-0">
                    {secGuide.win.tipTitle}:
                  </span>
                  <span>{secGuide.win.tipDesc}</span>
                </div>
              </div>
            )}

            {activeGuideTab === 'mac' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-sky-500/[0.06] border border-sky-400/25 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-mono text-sky-200 font-semibold">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      {secGuide.mac.alertBadge}: {secGuide.mac.alertTitle}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed pl-6">{secGuide.mac.alertDesc}</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <span className="text-xs font-mono font-bold text-white block">
                      {secGuide.mac.opt1Title}
                    </span>
                    <ol className="space-y-2 text-xs text-zinc-300 list-decimal pl-4 leading-relaxed font-sans">
                      {secGuide.mac.opt1Steps.map((st, i) => (
                        <li key={i}>{st}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-white">
                        {secGuide.mac.opt2Title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(secGuide.mac.cmd, secGuide.mac.cmdCopyToast)
                        }
                        className="gb-apple-pill py-1 px-2.5 rounded-lg text-[11px] font-mono gap-1.5"
                      >
                        {copiedCmd === secGuide.mac.cmd ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-200">{secGuide.copiedBtn}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{secGuide.copyBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono text-xs text-sky-200 select-all overflow-x-auto">
                      <code>{secGuide.mac.cmd}</code>
                    </div>
                    <p className="text-[11px] text-zinc-400 font-sans">
                      {secGuide.macQuarantineNote}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-zinc-400 font-mono flex items-start gap-2">
                  <span className="text-zinc-500 uppercase font-bold shrink-0">
                    {secGuide.mac.tipTitle}:
                  </span>
                  <span>{secGuide.mac.tipDesc}</span>
                </div>
              </div>
            )}

            {activeGuideTab === 'linux' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-sky-500/[0.06] border border-sky-400/25 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-mono text-sky-200 font-semibold">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      {secGuide.linux.alertBadge}: {secGuide.linux.alertTitle}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed pl-6">{secGuide.linux.alertDesc}</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-white">
                        {secGuide.linux.step1Title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(secGuide.linux.step1Cmd, secGuide.linuxChmodCopiedToast)
                        }
                        className="btn-resend-glass !py-1 !px-2.5 text-[11px] font-mono gap-1.5 cursor-pointer"
                      >
                        {copiedCmd === secGuide.linux.step1Cmd ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-200">{secGuide.copiedBtn}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{secGuide.copyBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono text-xs text-sky-200 select-all overflow-x-auto">
                      <code>{secGuide.linux.step1Cmd}</code>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-white">
                        {secGuide.linux.step2Title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(secGuide.linux.step2Cmd, secGuide.linuxFuseCopiedToast)
                        }
                        className="btn-resend-glass !py-1 !px-2.5 text-[11px] font-mono gap-1.5 cursor-pointer"
                      >
                        {copiedCmd === secGuide.linux.step2Cmd ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-200">{secGuide.copiedBtn}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{secGuide.copyBtn}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono text-xs text-sky-200 select-all overflow-x-auto">
                      <code>{secGuide.linux.step2Cmd}</code>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px] text-zinc-400 font-mono flex items-start gap-2">
                  <span className="text-zinc-500 uppercase font-bold shrink-0">
                    {secGuide.linux.tipTitle}:
                  </span>
                  <span>{secGuide.linux.tipDesc}</span>
                </div>
              </div>
            )}
          </section>

          {/* Feature Comparison Table: Web vs App Collapsible */}
          <section className="pt-4">
            <details className="group/table surface-specular p-6 sm:p-8 space-y-4 rounded-3xl transition-colors">
              <summary className="cursor-pointer list-none flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-xs font-mono text-zinc-400 font-semibold uppercase">
                    <span>{d.matrixBadge}</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold gb-display-heading tracking-tight flex items-center gap-2">
                    <span>{d.compareHeading}</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400">{comp.subtitle}</p>
                </div>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-xs font-mono text-zinc-300 shrink-0">
                  <span className="hidden sm:inline">{d.showTableBtn}</span>
                  <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open/table:rotate-180" />
                </div>
              </summary>

              <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-black/60 mt-6 pt-2">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-zinc-900/80 text-zinc-400 font-mono text-[11px] uppercase border-b border-white/[0.08]">
                    <tr>
                      <th className="py-3.5 px-4 sm:px-6">{comp.thFeature}</th>
                      <th className="py-3.5 px-4 sm:px-6">{comp.thWeb}</th>
                      <th className="py-3.5 px-4 sm:px-6 text-white font-bold">{comp.thApp}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-zinc-300">
                    {comp.rows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-3.5 px-4 sm:px-6 font-medium text-white">
                          {row.feature}
                        </td>
                        <td
                          className={`py-3.5 px-4 sm:px-6 ${
                            row.webHighlight ? 'text-zinc-200 font-semibold' : 'text-zinc-500'
                          }`}
                        >
                          {row.web}
                        </td>
                        <td className="py-3.5 px-4 sm:px-6 text-white font-bold">{row.app}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        </main>
      </SubpageStripesContainer>

      <UnifiedFooter />
    </div>
  );
}
export default DownloadClient;
