import type { Metadata, Viewport } from "next";
import { Inter, Manrope, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ServerLocaleProvider } from '@/components/ui/ServerLocaleProvider';
import { GlobalOverlaysLoader } from '@/components/pwa/GlobalOverlaysLoader';
import { DeveloperDockLoader } from '@/components/dev/DeveloperDockLoader';
import dynamic from 'next/dynamic';

const QaTestDock = dynamic(
  () => import('@/components/qa/QaTestDock').then((mod) => mod.QaTestDock)
);

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  colorScheme: 'dark light',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
    { media: '(prefers-color-scheme: light)', color: '#f5f5f7' },
  ],
  viewportFit: 'cover',
};

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "cyrillic"],
  display: "swap",
  preload: true,
  adjustFontFallback: true,
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "cyrillic"],
  display: "swap",
  preload: true,
  adjustFontFallback: true,
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin", "cyrillic"],
  display: "swap",
  preload: false,
  adjustFontFallback: true,
});

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://ghostboard.ai').replace(/\/$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  alternates: {
    canonical: '/',
  },
  title: {
    default: 'Ghostboard — Stealth AI Teleprompter & Live Interview Copilot',
    template: '%s | Ghostboard',
  },
  description: 'AI-Powered Real-Time Teleprompter & Live Performance Coach for Technical Interviews & Daily Standups. Overcome language barriers, reduce interview anxiety, and structure responses with low-latency STT and hardware screen-share exclusion.',
  manifest: '/manifest.json',
  openGraph: {
    title: 'Ghostboard — Stealth AI Teleprompter & Live Interview Copilot',
    description: 'AI-Powered Real-Time Teleprompter & Live Performance Coach for Technical Interviews & Daily Standups. Low-latency STT, structured recall prompts, and hardware screen-share stealth.',
    url: '/',
    type: 'website',
    locale: 'en_US',
    siteName: 'Ghostboard',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Ghostboard — Stealth AI Teleprompter & Live Interview Copilot',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ghostboard — Stealth AI Teleprompter & Live Interview Copilot',
    description: 'AI-Powered Real-Time Teleprompter & Live Performance Coach for Technical Interviews & Daily Standups. Low-latency STT, structured recall prompts, and multi-device teleprompter HUD.',
    images: ['/opengraph-image'],
  },
  keywords: ['AI teleprompter', 'interview coach', 'technical interview', 'speech anxiety', 'language barrier', 'Deepgram STT', 'real-time AI', 'live teleprompter'],
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
    apple: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark min-h-full w-full ${inter.variable} ${manrope.variable} ${jetbrainsMono.variable}`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var d=document.documentElement;var m=document.cookie.match(/(?:^|; )gb_locale=([^;]+)/);var loc=m&&decodeURIComponent(m[1]);if(!loc){try{loc=localStorage.getItem("ghostboard_lang")}catch(e){}}if(loc==="ua"||loc==="uk"){d.lang="uk"}else if(loc==="en"||loc==="pl"||loc==="de"||loc==="fr"||loc==="es"||loc==="pt"||loc==="it"||loc==="cs"||loc==="nl"){d.lang=loc}var t=localStorage.getItem("gb-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}d.dataset.theme=t;d.classList.toggle("dark",t!=="light");var sync=function(){var cur=d.dataset.theme==="light"?"light":"dark";var c=cur==="light"?"#f5f5f7":"#000000";var csVal=cur==="light"?"light dark":"dark light";document.querySelectorAll('meta[name="theme-color"]').forEach(function(meta){if(meta.getAttribute("content")!==c)meta.setAttribute("content",c)});document.querySelectorAll('meta[name="color-scheme"]').forEach(function(meta){if(meta.getAttribute("content")!==csVal)meta.setAttribute("content",csVal)})};sync();if(typeof MutationObserver!=="undefined"&&document.head&&!window.__gbHeadThemeObs){window.__gbHeadThemeObs=true;var obs=new MutationObserver(sync);obs.observe(document.head,{childList:true});var done=function(){obs.disconnect()};if(document.readyState==="complete"){setTimeout(done,300)}else{window.addEventListener("load",function(){sync();setTimeout(done,300)},{once:true});setTimeout(done,4000)}}}catch(e){}})()`,
          }}
        />
      </head>
      <body className="gb-void-theme min-h-screen w-full overflow-x-clip antialiased bg-black text-[#FAFAFA] font-sans">
        <ServerLocaleProvider>
          <GlobalOverlaysLoader />
          {children}
        </ServerLocaleProvider>
        <DeveloperDockLoader />
        {process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_QA_MODE === 'true' && <QaTestDock />}
      </body>
    </html>
  );
}
