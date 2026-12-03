import type { Metadata, Viewport } from "next";
import { Inter, Manrope, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemedToaster } from '@/components/ui/ThemedToaster';
import { BlackHoleCanvas } from '@/components/singularity/BlackHoleCanvas';
import { FloatingThemeToggle } from '@/components/singularity/FloatingThemeToggle';
import { CommandPalette } from '@/components/singularity/CommandPalette';
import { GhostFx } from '@/components/ui/GhostFx';
import { LocaleProvider } from '@/contexts/LocaleContext';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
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
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "cyrillic"],
  weight: ["500", "600", "700", "800"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin", "cyrillic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: 'Ghostboard — AI Real-Time Teleprompter & Live Performance Coach',
  description: 'AI-Powered Real-Time Teleprompter & Live Performance Coach for Technical Interviews & Daily Standups. Overcome language barriers, reduce interview anxiety, and structure your responses with low-latency STT and smart recall prompts.',
  manifest: '/manifest.json',
  openGraph: {
    title: 'Ghostboard — AI Real-Time Teleprompter & Live Performance Coach',
    description: 'AI-Powered Real-Time Teleprompter & Live Performance Coach for Technical Interviews & Daily Standups. Overcome language barriers, reduce anxiety, and excel with live speech transcription and teleprompter HUD.',
    type: 'website',
    locale: 'en_US',
    siteName: 'Ghostboard',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ghostboard — AI Real-Time Teleprompter & Live Performance Coach',
    description: 'AI-Powered Real-Time Teleprompter & Live Performance Coach for Technical Interviews & Daily Standups. Low-latency STT, structured recall prompts, and multi-device teleprompter HUD.',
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
            __html: `(function(){try{var t=localStorage.getItem("gb-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}var d=document.documentElement;d.dataset.theme=t;d.classList.toggle("dark",t!=="light");var sync=function(){var cur=d.dataset.theme==="light"?"light":"dark";var c=cur==="light"?"#f5f5f7":"#000000";var csVal=cur==="light"?"light dark":"dark light";document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){if(m.getAttribute("content")!==c)m.setAttribute("content",c)});document.querySelectorAll('meta[name="color-scheme"]').forEach(function(m){if(m.getAttribute("content")!==csVal)m.setAttribute("content",csVal)})};sync();if(typeof MutationObserver!=="undefined"&&document.head&&!window.__gbHeadThemeObs){window.__gbHeadThemeObs=true;new MutationObserver(sync).observe(document.head,{childList:true,subtree:true,attributes:true,attributeFilter:["content"]})}}catch(e){}})()`,
          }}
        />
      </head>
      <body className="gb-void-theme min-h-screen w-full overflow-x-clip antialiased bg-black text-[#FAFAFA] font-sans">
        <LocaleProvider>
          <BlackHoleCanvas />
          <CommandPalette />
          <FloatingThemeToggle />
          <GhostFx />
          {children}
        </LocaleProvider>
        <ServiceWorkerRegister />
        <ThemedToaster />
        <DeveloperDockLoader />
        {process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_QA_MODE === 'true' && <QaTestDock />}
      </body>
    </html>
  );
}
