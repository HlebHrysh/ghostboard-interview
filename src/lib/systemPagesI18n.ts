export type UiLocaleKey = 'en' | 'ua' | 'ru' | 'pl';

const CYRILLIC_RE = /[\u0400-\u04FF]/;

export function resolveUiLocaleKey(locale?: string | null): UiLocaleKey {
  if (!locale) return 'en';
  const normalized = locale.trim().toLowerCase();
  if (normalized === 'ua' || normalized === 'uk') return 'ua';
  if (normalized === 'ru') return 'ru';
  if (normalized === 'pl') return 'pl';
  return 'en';
}

export type PaywallVariant = 'default' | 'trial' | 'arena';

export interface PaywallVariantCopy {
  badge: string;
  title: string;
  description: string;
}

export interface SystemPagesDictionary {
  errorPage: {
    statusText: string;
    badgeText: string;
    title: string;
    description: string;
    tryAgain: string;
    goBack: string;
    goHome: string;
    copyError: string;
    copied: string;
    copiedToast: string;
    footer: string;
  };
  notFoundPage: {
    statusText: string;
    badgeText: string;
    title: string;
    description: string;
    teleportBtn: string;
    goBack: string;
    platformSettings: string;
    guideLink: string;
    pricingLink: string;
    profileLink: string;
    footer: string;
  };
  paywallCard: {
    variants: Record<PaywallVariant, PaywallVariantCopy>;
    usedCountLabel: (used: number, limit: number) => string;
    viewPricing: string;
    signIn: string;
    toCabinet: string;
    pricingNav: string;
    footer: string;
  };
  smartDownloadButton: {
    downloadForOs: (os: string) => string;
    downloadGhostboard: string;
    getDesktopApp: string;
    selectOtherPlatforms: string;
    selectTargetPlatform: string;
    releaseMeta: string;
  };
  downloadPage: {
    heroBadge: string;
    heroTitle: string;
    heroSubtitle: string;
    block1Badge: string;
    block1Title: string;
    block1DescPrefix: string;
    block1DescSuffix: string;
    quickDownloadLabel: string;
    toastWin: string;
    toastMacArm: string;
    toastMacIntel: string;
    toastLinuxAppImage: string;
    toastLinuxDeb: string;
    sha256Summary: string;
    sha256Desc: string;
    copyCmdTitle: string;
    checksumCopiedToast: (os: string) => string;
    block2Badge: string;
    block2Title: string;
    block2Desc: string;
    extSetupTitle: string;
    extStep1BeforeCode: string;
    extStep1AfterCode: string;
    extStep2: string;
    extStep3: string;
    downloadZip: string;
    toastExtension: string;
    testInHud: string;
    block3Badge: string;
    block3Title: string;
    block3Desc: string;
    pairingTokenLabel: string;
    copyTokenTitle: string;
    tokenCopiedToast: string;
    loginToPairToast: string;
    openInBrowser: string;
    launchInApp: string;
    guestQrTitle: string;
    guestQrDesc: string;
    guestQrSignupCta: string;
    guestQrLoginCta: string;
    matrixBadge: string;
    compareHeading: string;
    showTableBtn: string;
    secGuide: {
      title: string;
      subtitle: string;
      badge: string;
      copyBtn: string;
      copiedBtn: string;
      macQuarantineNote: string;
      linuxChmodCopiedToast: string;
      linuxFuseCopiedToast: string;
      tabs: {
        win: string;
        mac: string;
        linux: string;
      };
      win: {
        alertBadge: string;
        alertTitle: string;
        alertDesc: string;
        steps: { step: string; desc: string }[];
        tipTitle: string;
        tipDesc: string;
      };
      mac: {
        alertBadge: string;
        alertTitle: string;
        alertDesc: string;
        opt1Title: string;
        opt1Steps: string[];
        opt2Title: string;
        cmd: string;
        cmdCopyToast: string;
        tipTitle: string;
        tipDesc: string;
      };
      linux: {
        alertBadge: string;
        alertTitle: string;
        alertDesc: string;
        step1Title: string;
        step1Cmd: string;
        step2Title: string;
        step2Cmd: string;
        tipTitle: string;
        tipDesc: string;
      };
    };
  };
  guideSections: {
    preFlightBadge: string;
    readinessTitle: string;
    readyCounter: (done: number, total: number) => string;
    audioStreamBadge: string;
    audioSetupTitle: string;
    audioSetupDesc: string;
    osTabs: {
      browser: string;
      windows: string;
      macos: string;
      linux: string;
    };
    browserTitle: string;
    browserStep1BeforeBold: string;
    browserStep1Bold: string;
    browserStep1AfterBold: string;
    browserStep2BeforeBold1: string;
    browserStep2Bold1: string;
    browserStep2BetweenBold: string;
    browserStep2Bold2: string;
    browserStep2AfterBold2: string;
    browserStep3: string;
    winTitle: string;
    winStep1BeforeCode: string;
    winStep1AfterCode: string;
    winStep2: string;
    winStep3: string;
    macTitle: string;
    macStep1BeforeCode: string;
    macStep1AfterCode: string;
    macStep2: string;
    macStep3: string;
    linuxTitle: string;
    linuxStep1BeforeCode: string;
    linuxStep1AfterCode: string;
    linuxStep2: string;
    troubleTitle: string;
    troubleItems: [
      { label: string; text: string },
      { label: string; text: string },
      { label: string; text: string },
    ];
    stealthBadge: string;
    stealthTitle: string;
    stealthDesc: string;
    rule1Title: string;
    rule1Desc: string;
    rule2Title: string;
    rule2BeforeCode: string;
    rule2AfterCode: string;
    rule3Title: string;
    rule3Desc: string;
    underHoodTitle: string;
    underHoodWinBeforeCode: string;
    underHoodWinAfterCode: string;
    underHoodMacBeforeCode: string;
    underHoodMacAfterCode: string;
    psychTitle: string;
    psychDesc: string;
    advice1Title: string;
    advice1Desc: string;
    advice2Title: string;
    advice2Desc: string;
    advice3Title: string;
    advice3Desc: string;
    diagnosticWidget: {
      defaultMic: string;
      badge: string;
      title: string;
      subtitle: string;
      runningBtn: string;
      runBtn: string;
      serverLatencyLabel: string;
      apiHealthLabel: string;
      readyStatus: string;
      degradedStatus: string;
      geminiLabel: string;
      aiConnected: string;
      aiEnvKey: string;
      deepgramLabel: string;
      sttReady: string;
      sttBridge: string;
      pingAgainBtn: string;
      micStreamLabel: string;
      micStatusActive: string;
      micStatusDenied: string;
      micStatusRequesting: string;
      micStatusStandby: string;
      inputVolumeLabel: string;
      voiceDetected: string;
      speakToTest: string;
      micDeniedTitle: string;
      micDeniedHint: string;
      micPromptHint: string;
      stopMicBtn: string;
      testMicBtn: string;
      tabAudioLabel: string;
      tabAudioStatusIdle: string;
      tabAudioStatusRequesting: string;
      tabAudioStatusActive: string;
      tabAudioStatusNoTrack: string;
      tabAudioStatusDenied: string;
      tabAudioHint: string;
      tabAudioNoTrackWarn: string;
      tabAudioDeniedHint: string;
      tabAudioLiveHint: string;
      tabAudioSoundDetected: string;
      testTabAudioBtn: string;
      stopTabAudioBtn: string;
      tabAudioLevelLabel: string;
      hotkeyTrainerLabel: string;
      practicedAll: string;
      pressKeysBadge: string;
      hotkeyHint: string;
      key1Label: string;
      key2Label: string;
      keySpaceLabel: string;
      hotkeyFooterNote: string;
      stealthBridgeNote: string;
      practiceArenaBtn: string;
      enterCopilotBtn: string;
    };
  };
}

export const SYSTEM_PAGES_I18N: Record<UiLocaleKey, SystemPagesDictionary> = {
  en: {
    errorPage: {
      statusText: 'STATUS: FAILSAFE_QUARANTINE (500)',
      badgeText: 'ENGINE_FAILSAFE_TRIGGERED',
      title: 'Internal failure isolated',
      description:
        'An unexpected error occurred in the interface. Your local settings are preserved. Try restarting the process.',
      tryAgain: 'Try again',
      goBack: 'Go back',
      goHome: 'Home',
      copyError: 'Copy error',
      copied: 'Copied',
      copiedToast: 'Error details copied to clipboard',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    notFoundPage: {
      statusText: 'STATUS: SIGNAL_LOST (404)',
      badgeText: 'DISCONNECTED_ROUTE_DETECTOR',
      title: 'Signal lost: Route does not exist',
      description:
        'This URL has been moved or removed. Your workspace profile, audio settings, and session history remain intact.',
      teleportBtn: 'Teleport to teleprompter [Enter]',
      goBack: 'Go back',
      platformSettings: 'Platform settings',
      guideLink: 'Guide',
      pricingLink: 'Pricing',
      profileLink: 'Profile',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    paywallCard: {
      variants: {
        default: {
          badge: 'PRO ACCESS REQUIRED',
          title: 'Free access limit reached',
          description:
            'You have used all available free requests. Upgrade to Pro or Lifetime to unlock unlimited AI teleprompter, Panic Shield, and Mock Interviews.',
        },
        trial: {
          badge: 'TRIAL LIMIT REACHED',
          title: 'Free trial session limit reached',
          description:
            'You have used all free AI teleprompter questions. Upgrade to Pro or Lifetime for unlimited interviews, Panic Shield, and screen OCR analysis.',
        },
        arena: {
          badge: 'PRO ARENA LOCKED',
          title: 'AI Mock Interview requires Pro',
          description:
            'Realistic technical interview simulation with a voice AI interviewer, response scoring, and 3D Scorecard is available on Pro and Lifetime plans.',
        },
      },
      usedCountLabel: (used, limit) => `Used: ${used} / ${limit}`,
      viewPricing: 'View Pricing',
      signIn: 'Sign In',
      toCabinet: 'To Dashboard',
      pricingNav: 'PRICING →',
      footer: '© 2026 Ghostboard · Secure Entitlements Gate',
    },
    smartDownloadButton: {
      downloadForOs: (os) => `Download for ${os}`,
      downloadGhostboard: 'Download Ghostboard',
      getDesktopApp: 'Get Desktop App',
      selectOtherPlatforms: 'Select other platforms',
      selectTargetPlatform: 'SELECT TARGET PLATFORM',
      releaseMeta: 'v1.2.0 • Signed Release & Checksum Ready • Instant Web Fallback',
    },
    downloadPage: {
      heroBadge: '100% INVISIBLE TO ZOOM, GOOGLE MEET, TEAMS & DISCORD',
      heroTitle: 'Ghostboard Install Center',
      heroSubtitle:
        'Choose your workflow: desktop client with hardware screen-share protection, LeetCode extension, or mobile Eyeline companion.',
      block1Badge: 'PILLAR 1: DESKTOP CLIENT • v1.2.0',
      block1Title: 'Ghostboard Desktop',
      block1DescPrefix: 'Hardware screen-capture exclusion (',
      block1DescSuffix:
        '), direct system audio loopback, and a floating stealth HUD.',
      quickDownloadLabel: 'Quick download for other platforms:',
      toastWin: 'Downloading for Windows...',
      toastMacArm: 'Downloading for Apple Silicon...',
      toastMacIntel: 'Downloading for Intel Mac...',
      toastLinuxAppImage: 'Downloading AppImage...',
      toastLinuxDeb: 'Downloading .deb package...',
      sha256Summary: 'Verify SHA-256 Release Checksums (GitHub Releases)',
      sha256Desc:
        'Every release build publishes an official SHA256SUMS.txt manifest on GitHub Releases. Verify your downloaded installer against the release checksum file:',
      copyCmdTitle: 'Copy command',
      checksumCopiedToast: (os) => `${os} checksum command copied`,
      block2Badge: 'PILLAR 2: CHROME EXTENSION',
      block2Title: 'LeetCode Copilot',
      block2Desc:
        'Instant parsing of problem statements, test cases, and function signatures directly from the DOM without OCR.',
      extSetupTitle: '30-second setup:',
      extStep1BeforeCode: 'Open ',
      extStep1AfterCode: ' and enable Developer Mode.',
      extStep2: 'Download and extract the Ghostboard extension archive.',
      extStep3: 'Click "Load unpacked" and select the extracted folder.',
      downloadZip: 'Download (.zip)',
      toastExtension: 'Downloading Chrome Extension...',
      testInHud: 'Test in HUD',
      block3Badge: 'PILLAR 3: EYELINE COMPANION',
      block3Title: 'Mobile Eyeline Display',
      block3Desc:
        'Place your smartphone directly below your webcam. Zero screen-share footprint, read hints without shifting your gaze.',
      pairingTokenLabel: 'Quick pairing token:',
      copyTokenTitle: 'Copy token',
      tokenCopiedToast: 'Token copied! Paste it into your Desktop App settings.',
      loginToPairToast: 'Please sign in to enable automatic pairing',
      openInBrowser: 'Open in browser',
      launchInApp: 'Launch in App',
      guestQrTitle: 'Sign in to pair your phone in 10s',
      guestQrDesc: 'Generate a personal QR pairing token synced to your encrypted session.',
      guestQrSignupCta: 'Create Free Account',
      guestQrLoginCta: 'Sign In',
      matrixBadge: 'Feature matrix',
      compareHeading: 'Compare Web and Desktop capabilities',
      showTableBtn: 'Show table',
      secGuide: {
        title: 'First-Launch OS Security Assistant',
        subtitle:
          'Operating systems often show security prompts for newly published desktop software. Here is how to launch Ghostboard cleanly in 5 seconds:',
        badge: '100% SAFE • OPEN ARCHITECTURE • ZERO MALWARE',
        copyBtn: 'Copy command',
        copiedBtn: 'Copied!',
        macQuarantineNote:
          'Removes the macOS quarantine attribute for smooth first launch.',
        linuxChmodCopiedToast: 'chmod command copied!',
        linuxFuseCopiedToast: 'libfuse2 command copied!',
        tabs: {
          win: 'Windows (SmartScreen)',
          mac: 'macOS (Gatekeeper)',
          linux: 'Linux (AppImage / .deb)',
        },
        win: {
          alertBadge: 'Microsoft Defender SmartScreen',
          alertTitle: '«Windows protected your PC»',
          alertDesc:
            'SmartScreen Defender warns about an unrecognized application because this build was recently released.',
          steps: [
            {
              step: '1',
              desc: 'Click the "More info" link located in the upper-left area of the blue warning dialog.',
            },
            {
              step: '2',
              desc: 'Click the "Run anyway" button that appears at the bottom right corner.',
            },
          ],
          tipTitle: 'Why does this happen?',
          tipDesc:
            'This is standard SmartScreen behavior for new release binaries accumulating download reputation. Ghostboard is completely clean and never transmits screen pixels externally.',
        },
        mac: {
          alertBadge: 'Apple Gatekeeper & Quarantine',
          alertTitle: '«App cannot be opened because developer cannot be verified»',
          alertDesc:
            'Apple places internet downloads into a security quarantine until developer certificates are verified.',
          opt1Title: 'Option 1: Via Finder (No terminal, 2 clicks)',
          opt1Steps: [
            'Drag Ghostboard into your Applications folder.',
            'Hold the Control key (or right-click) on Ghostboard → select "Open" → click "Open" in the dialog.',
          ],
          opt2Title: 'Option 2: 1-Click Terminal Command (Strip Quarantine)',
          cmd: 'xattr -cr /Applications/Ghostboard.app',
          cmdCopyToast:
            'Quarantine strip command copied! Paste into Terminal and press Enter.',
          tipTitle: 'Microphone Access',
          tipDesc:
            'On first launch, macOS will request microphone permissions for real-time speech-to-text. Click "Allow".',
        },
        linux: {
          alertBadge: 'Linux AppImage Execution',
          alertTitle: 'Grant executable permission for AppImage',
          alertDesc:
            'Browser-downloaded files on Linux do not have executable (+x) permissions enabled by default.',
          step1Title: 'Step 1: Make executable and launch',
          step1Cmd: 'chmod +x Ghostboard-*.AppImage && ./Ghostboard-*.AppImage',
          step2Title: 'Step 2: On Ubuntu 22.04 / 24.04 (if FUSE library is needed)',
          step2Cmd: 'sudo apt update && sudo apt install -y libfuse2',
          tipTitle: 'Debian / Ubuntu Package',
          tipDesc:
            'You can also download our native .deb package on this page — it automatically installs a desktop shortcut in your application launcher.',
        },
      },
    },
    guideSections: {
      preFlightBadge: 'Pre-flight checklist (5 minutes before start)',
      readinessTitle: 'Interview Readiness',
      readyCounter: (done, total) => `${done} / ${total} Ready to start`,
      audioStreamBadge: 'Audio Stream & Interviewer Capture',
      audioSetupTitle: '1-Click Voice Capture Setup',
      audioSetupDesc:
        'Select your setup for instant speech streaming to Deepgram Nova-3:',
      osTabs: {
        browser: 'Browser (Meet / Zoom)',
        windows: 'Windows (WASAPI)',
        macos: 'macOS (Loopback)',
        linux: 'Linux (PipeWire)',
      },
      browserTitle: 'Google Meet, Zoom Web, Microsoft Teams in Chrome / Brave:',
      browserStep1BeforeBold: 'Click ',
      browserStep1Bold: '"Launch in Browser"',
      browserStep1AfterBold:
        ' in your Ghostboard dashboard and grant microphone permission.',
      browserStep2BeforeBold1: 'Start screen/tab sharing: select the ',
      browserStep2Bold1: '"Chrome Tab"',
      browserStep2BetweenBold: ' running your call and check ',
      browserStep2Bold2: '"Share tab audio"',
      browserStep2AfterBold2: '.',
      browserStep3:
        'Ghostboard immediately separates your voice from the interviewer with 98%+ accuracy.',
      winTitle: 'Ghostboard Desktop on Windows 10 / 11:',
      winStep1BeforeCode: 'Launch ',
      winStep1AfterCode: '.',
      winStep2:
        'System WASAPI Loopback automatically listens to interviewer audio from your headphones or speakers.',
      winStep3:
        'Zero virtual audio cables (VB-Audio) required — latency stays under 14ms.',
      macTitle: 'Ghostboard Desktop on macOS (Apple Silicon M1-M4 / Intel):',
      macStep1BeforeCode: 'Open ',
      macStep1AfterCode: '.',
      macStep2:
        'The app integrates directly with CoreAudio to capture meeting output audio.',
      macStep3:
        'No BlackHole required — system-level stealth protection works out of the box.',
      linuxTitle: 'Ghostboard AppImage on Linux (Ubuntu, Arch, Fedora):',
      linuxStep1BeforeCode: 'Run ',
      linuxStep1AfterCode: '.',
      linuxStep2:
        'PipeWire monitor sink captures audio from any window with minimal CPU overhead (<0.5%).',
      troubleTitle: 'What to do if interviewer audio is missing (Troubleshooting)',
      troubleItems: [
        {
          label: 'In browser:',
          text: 'Make sure the "Share tab audio" checkbox is enabled when selecting the meeting tab.',
        },
        {
          label: 'Default output device:',
          text: 'Ensure your call audio routes through the same audio device configured as your OS default.',
        },
        {
          label: 'Sound Check:',
          text: 'Run the Sound Check wizard to verify Deepgram receives a clean 16kHz PCM stream.',
        },
      ],
      stealthBadge: 'Stealth Architecture & 100% Invisibility',
      stealthTitle: '3 Core Rules for Invisible Usage',
      stealthDesc:
        'How to read AI cues during full-screen sharing with zero suspicion:',
      rule1Title: 'Eyeline Positioning',
      rule1Desc:
        'Place the teleprompter window or phone right beneath your webcam lens. Your gaze stays locked toward the interviewer without darting eyes.',
      rule2Title: 'Freeze Mode',
      rule2BeforeCode: 'Pressing ',
      rule2AfterCode:
        ' locks the current answer on screen while background audio capture continues queueing incoming questions.',
      rule3Title: 'Click-through',
      rule3Desc:
        'Translucent glass lets you click and type inside VS Code directly underneath the HUD. Mouse events pass right through the overlay.',
      underHoodTitle: 'Under the hood: OS screen-capture exclusion flags',
      underHoodWinBeforeCode: 'Uses hardware flag ',
      underHoodWinAfterCode:
        ' — the window disappears completely from all screen recording and meeting software.',
      underHoodMacBeforeCode: '',
      underHoodMacAfterCode:
        ' blocks pixel capture across ScreenCaptureKit and Quartz Display Services.',
      psychTitle: '3 Rules for Natural Delivery',
      psychDesc:
        'How to sound like an authentic Staff engineer using AI as anchor points instead of reading a script:',
      advice1Title: '2-Second Pause',
      advice1Desc:
        'Never start speaking on millisecond zero. Take a calm breath, nod, and open with: "Great question—looking at the system trade-offs...".',
      advice2Title: 'In Your Own Words',
      advice2Desc:
        'Avoid reading verbatim in a monotone cadence. Scan the key concepts and phrase the answer in natural conversational speech.',
      advice3Title: 'Camera Eye Contact',
      advice3Desc:
        'Look directly into the webcam lens when delivering your conclusion. It projects deep personal expertise and composure.',
      diagnosticWidget: {
        defaultMic: 'Default Microphone',
        badge: '⚡ Live Diagnostic Pre-Flight',
        title: '10-Second Pre-Call Check',
        subtitle:
          'Verify AI stream ping latency, browser microphone clarity, and muscle-memory hotkeys before joining.',
        runningBtn: 'Testing...',
        runBtn: 'Run 1-Click Test',
        serverLatencyLabel: 'Server & Latency',
        apiHealthLabel: 'API Health:',
        readyStatus: 'Ready (200)',
        degradedStatus: 'Degraded',
        geminiLabel: 'Gemini 3.8 AI:',
        aiConnected: 'Connected',
        aiEnvKey: 'Env Key Ready',
        deepgramLabel: 'Deepgram Nova-3:',
        sttReady: '16kHz STT Ready',
        sttBridge: 'Bridge Active',
        pingAgainBtn: 'Ping Again',
        micStreamLabel: 'Microphone Stream',
        micStatusActive: 'Active',
        micStatusDenied: 'Denied',
        micStatusRequesting: 'Asking...',
        micStatusStandby: 'Standby',
        inputVolumeLabel: 'Input Volume:',
        voiceDetected: '✅ Voice clearly detected! Stream stable.',
        speakToTest: 'Speak into your mic to test levels.',
        micDeniedTitle: 'Microphone permission blocked in browser.',
        micDeniedHint:
          'Click the lock icon in your URL bar and allow microphone permissions.',
        micPromptHint:
          'Test your mic to guarantee accurate speech recognition during live calls.',
        stopMicBtn: 'Stop Mic',
        testMicBtn: 'Test Microphone',
        tabAudioLabel: 'Tab / System Audio',
        tabAudioStatusIdle: 'Standby',
        tabAudioStatusRequesting: 'Selecting...',
        tabAudioStatusActive: 'Capturing',
        tabAudioStatusNoTrack: 'No Audio',
        tabAudioStatusDenied: 'Cancelled',
        tabAudioHint:
          'Share your meeting tab or window and check "Share tab audio" to verify interviewer loopback capture.',
        tabAudioNoTrackWarn:
          'Screen shared without audio! Re-run and enable the "Share tab audio" checkbox.',
        tabAudioDeniedHint:
          'Screen selection cancelled. Click below when ready to test browser loopback audio.',
        tabAudioLiveHint: 'Audio track attached. Speak or play call audio to test levels.',
        tabAudioSoundDetected: 'Interviewer loopback signal detected! Ready.',
        testTabAudioBtn: 'Test Tab Audio',
        stopTabAudioBtn: 'Stop Loopback',
        tabAudioLevelLabel: 'Loopback Signal:',
        hotkeyTrainerLabel: 'Hotkey Muscle Trainer',
        practicedAll: '3/3 Practiced',
        pressKeysBadge: 'Press keys',
        hotkeyHint:
          'Press these keys on your physical keyboard to practice HUD controls:',
        key1Label: 'Stealth',
        key2Label: 'Freeze',
        keySpaceLabel: 'Voice',
        hotkeyFooterNote: 'Works globally during active interviews',
        stealthBridgeNote:
          'Ghostboard Stealth Bridge guarantees zero screen share footprint on Zoom/Meet.',
        practiceArenaBtn: 'Practice Arena',
        enterCopilotBtn: 'Enter Copilot',
      },
    },
  },

  ua: {
    errorPage: {
      statusText: 'STATUS: FAILSAFE_QUARANTINE (500)',
      badgeText: 'ENGINE_FAILSAFE_TRIGGERED',
      title: 'Внутрішній збій ізольовано',
      description:
        'Виникла непередбачена помилка під час роботи інтерфейсу. Ваші локальні налаштування збережено. Спробуйте перезапустити процес.',
      tryAgain: 'Спробувати знову',
      goBack: 'Повернутися назад',
      goHome: 'На головну',
      copyError: 'Скопіювати помилку',
      copied: 'Скопійовано',
      copiedToast: 'Код помилки скопійовано до буфера обміну',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    notFoundPage: {
      statusText: 'STATUS: SIGNAL_LOST (404)',
      badgeText: 'DISCONNECTED_ROUTE_DETECTOR',
      title: 'Сигнал втрачено: Маршрут не існує',
      description:
        'Цей URL було переміщено або видалено. Ваш робочий профіль, аудіо-налаштування та історія сесій збережені й не зачеплені.',
      teleportBtn: 'Телепорт у суфлер [Enter]',
      goBack: 'Повернутися назад',
      platformSettings: 'Налаштування платформи',
      guideLink: 'Посібник',
      pricingLink: 'Тарифи',
      profileLink: 'Профіль',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    paywallCard: {
      variants: {
        default: {
          badge: 'ПОТРІБЕН PRO-ДОСТУП',
          title: 'Ліміт безкоштовного доступу вичерпано',
          description:
            'Ви використали всі доступні безкоштовні запити. Оформіть підписку Pro або Lifetime, щоб розблокувати безлімітний AI-телесуфлер, Panic Shield та Mock-інтервʼю.',
        },
        trial: {
          badge: 'ЛІМІТ ТРІАЛУ ВИЧЕРПАНО',
          title: 'Безкоштовний ліміт сесій вичерпано',
          description:
            'Ви використали всі безкоштовні запитання AI-телесуфлера. Перейдіть на Pro або Lifetime для безлімітних інтервʼю, Panic Shield та OCR-аналізу екрана.',
        },
        arena: {
          badge: 'PRO ARENA ЗАБЛОКОВАНА',
          title: 'AI Mock-Інтервʼю доступне на Pro',
          description:
            'Реалістична симуляція технічної співбесіди з голосовим AI-інтервʼюером, розбором відповідей і 3D Scorecard доступна на тарифах Pro та Lifetime.',
        },
      },
      usedCountLabel: (used, limit) => `Використано: ${used} / ${limit}`,
      viewPricing: 'Перейти до тарифів',
      signIn: 'Увійти в акаунт',
      toCabinet: 'До кабінету',
      pricingNav: 'ТАРИФИ →',
      footer: '© 2026 Ghostboard · Secure Entitlements Gate',
    },
    smartDownloadButton: {
      downloadForOs: (os) => `Завантажити для ${os}`,
      downloadGhostboard: 'Завантажити Ghostboard',
      getDesktopApp: 'Завантажити Desktop App',
      selectOtherPlatforms: 'Обрати іншу платформу',
      selectTargetPlatform: 'ОБЕРІТЬ ЦІЛЬОВУ ПЛАТФОРМУ',
      releaseMeta: 'v1.2.0 • Підписаний реліз і SHA-256 • Миттєвий веб-фолбек',
    },
    downloadPage: {
      heroBadge: '100% НЕВИДИМИЙ ДЛЯ ZOOM, GOOGLE MEET, TEAMS ТА DISCORD',
      heroTitle: 'Ghostboard Центр встановлення',
      heroSubtitle:
        'Оберіть формат роботи: десктопний додаток із захистом від скріншерінгу, розширення для LeetCode або мобільний екран Eyeline.',
      block1Badge: 'БЛОК 1: ДЕСКТОПНИЙ КЛІЄНТ • v1.2.0',
      block1Title: 'Ghostboard Desktop',
      block1DescPrefix: 'Апаратне виключення із захоплення екрана (',
      block1DescSuffix:
        '), прямий системний loopback аудіо та плаваючий стелс-HUD.',
      quickDownloadLabel: 'Швидке завантаження для інших платформ:',
      toastWin: 'Завантаження для Windows...',
      toastMacArm: 'Завантаження для Apple Silicon...',
      toastMacIntel: 'Завантаження для Intel Mac...',
      toastLinuxAppImage: 'Завантаження AppImage...',
      toastLinuxDeb: 'Завантаження .deb...',
      sha256Summary: 'Перевірити контрольні суми SHA-256 (GitHub Releases)',
      sha256Desc:
        'Кожен реліз підписується та публікується з файлом SHA256SUMS.txt напряму в GitHub Releases. Звіряйте хеш завантаженого інсталятора з офіційним маніфестом релізу:',
      copyCmdTitle: 'Скопіювати команду',
      checksumCopiedToast: (os) => `Команду контрольної суми ${os} скопійовано`,
      block2Badge: 'БЛОК 2: CHROME EXTENSION',
      block2Title: 'LeetCode Copilot',
      block2Desc:
        'Миттєвий парсинг умови задачі, тест-кейсів та сигнатур функцій безпосередньо з DOM без потреби в OCR.',
      extSetupTitle: 'Встановлення за 30 секунд:',
      extStep1BeforeCode: 'Відкрийте ',
      extStep1AfterCode: ' та увімкніть «Режим розробника».',
      extStep2: 'Завантажте та розпакуйте архів розширення Ghostboard.',
      extStep3: 'Натисніть «Load unpacked» та вкажіть розпаковану папку.',
      downloadZip: 'Завантажити (.zip)',
      toastExtension: 'Завантаження Chrome Extension...',
      testInHud: 'Тестувати в HUD',
      block3Badge: 'БЛОК 3: EYELINE COMPANION',
      block3Title: 'Мобільний Eyeline-екран',
      block3Desc:
        'Поставте смартфон прямо під вебкамеру. Нуль підозр від скріншерінгу, читання підказок без відведення погляду.',
      pairingTokenLabel: 'Токен швидкого пейрінгу:',
      copyTokenTitle: 'Скопіювати токен',
      tokenCopiedToast:
        'Токен скопійовано! Вставте його в налаштування десктоп-додатка.',
      loginToPairToast: 'Будь ласка, увійдіть в акаунт для автоматичного пейрінгу',
      openInBrowser: 'Відкрити в браузері',
      launchInApp: 'Запустити в App',
      guestQrTitle: 'Увійдіть, щоб підключити телефон за 10с',
      guestQrDesc: 'Згенеруйте персональний QR-код пейрингу, привʼязаний до вашої захищеної сесії.',
      guestQrSignupCta: 'Створити акаунт',
      guestQrLoginCta: 'Увійти',
      matrixBadge: 'Матриця можливостей',
      compareHeading: 'Порівняти можливості Web та Desktop версій',
      showTableBtn: 'Показати таблицю',
      secGuide: {
        title: 'Помічник першого запуску & Захист ОС',
        subtitle:
          'Операційні системи іноді показують попередження для щойно завантажених утиліт без десятків тисяч завантажень. Ось як запустити Ghostboard за 5 секунд:',
        badge: '100% БЕЗПЕЧНО • ВІДКРИТА АРХІТЕКТУРА • БЕЗ ВІРУСІВ',
        copyBtn: 'Скопіювати',
        copiedBtn: 'Скопійовано!',
        macQuarantineNote:
          'Знімає атрибут карантину безпеки macOS для безперешкодного запуску.',
        linuxChmodCopiedToast: 'Команду chmod скопійовано!',
        linuxFuseCopiedToast: 'Команду libfuse2 скопійовано!',
        tabs: {
          win: 'Windows (SmartScreen)',
          mac: 'macOS (Gatekeeper)',
          linux: 'Linux (AppImage / .deb)',
        },
        win: {
          alertBadge: 'Microsoft Defender SmartScreen',
          alertTitle: '«Система Windows захистила ваш комп’ютер»',
          alertDesc:
            'Фільтр SmartScreen Defender попереджає про нерозпізнану програму, оскільки свіжий реліз щойно опубліковано.',
          steps: [
            {
              step: '1',
              desc: 'Натисніть на текстове посилання «Докладніше» (More info) у лівому верхньому кутку синього вікна попередження.',
            },
            {
              step: '2',
              desc: 'У правому нижньому кутку з’явиться нова кнопка «Виконати в будь-якому разі» (Run anyway) — натисніть її.',
            },
          ],
          tipTitle: 'Чому це відбувається?',
          tipDesc:
            'Це стандартна реакція SmartScreen на кожен новий білд без купленого дорогого EV-сертифіката. Ghostboard не містить прихованих процесів, а вихідний код модулів захисту публічний.',
        },
        mac: {
          alertBadge: 'Apple Gatekeeper & Quarantine',
          alertTitle:
            '«Програму не вдається відкрити, оскільки розробника не перевірено»',
          alertDesc:
            'Apple поміщає файли з інтернету в локальний карантин до накопичення нотаріальних сертифікатів.',
          opt1Title: 'Спосіб 1: Через Finder (без терміналу за 2 кліки)',
          opt1Steps: [
            'Перетягніть Ghostboard в системну папку «Програми» (Applications).',
            'Затисніть клавішу Control (або правий клік миші) по іконці Ghostboard → натисніть «Відкрити» (Open) → підтвердіть «Відкрити».',
          ],
          opt2Title: 'Спосіб 2: В 1 клік через Термінал (зняття карантину)',
          cmd: 'xattr -cr /Applications/Ghostboard.app',
          cmdCopyToast:
            'Команду для зняття карантину скопійовано! Вставте в Термінал і натисніть Enter.',
          tipTitle: 'Доступ до мікрофона',
          tipDesc:
            'При першому старті macOS запитає дозвіл на використання мікрофона для розпізнавання мови співрозмовника. Натисніть «Дозволити».',
        },
        linux: {
          alertBadge: 'Linux AppImage Execution',
          alertTitle: 'Надання прав на запуск для AppImage',
          alertDesc:
            'Завантажені браузером файли в Linux за замовчуванням не мають позначки виконання (+x).',
          step1Title: 'Крок 1: Дозволити запуск файлу в терміналі',
          step1Cmd: 'chmod +x Ghostboard-*.AppImage && ./Ghostboard-*.AppImage',
          step2Title:
            'Крок 2: Для Ubuntu 22.04 / 24.04 (якщо потрібна бібліотека FUSE)',
          step2Cmd: 'sudo apt update && sudo apt install -y libfuse2',
          tipTitle: 'Debian / Ubuntu пакунок',
          tipDesc:
            'Ви також можете завантажити пакет .deb на цій сторінці — він автоматично встановить ярлик у ваше головне меню додатків.',
        },
      },
    },
    guideSections: {
      preFlightBadge: 'Передпольотний чек-лист (5 хвилин до старту)',
      readinessTitle: 'Готовність до інтервʼю',
      readyCounter: (done, total) => `${done} / ${total} Готово до старту`,
      audioStreamBadge: 'Аудіопотік & Захоплення співрозмовника',
      audioSetupTitle: '1-клік налаштування перехоплення голосу',
      audioSetupDesc:
        'Оберіть вашу робочу конфігурацію для миттєвої передачі мови в Deepgram Nova-3:',
      osTabs: {
        browser: 'Браузер (Meet / Zoom)',
        windows: 'Windows (WASAPI)',
        macos: 'macOS (Loopback)',
        linux: 'Linux (PipeWire)',
      },
      browserTitle:
        'Google Meet, Zoom Web, Microsoft Teams у браузері Chrome / Brave:',
      browserStep1BeforeBold: 'Натисніть ',
      browserStep1Bold: '«Запустити в браузері»',
      browserStep1AfterBold:
        ' у кабінеті Ghostboard та надайте доступ до мікрофона.',
      browserStep2BeforeBold1: 'Під час початку дзвінка запустіть шеринг: оберіть ',
      browserStep2Bold1: '«Вкладка Chrome»',
      browserStep2BetweenBold: ' із дзвінком та поставте прапорець ',
      browserStep2Bold2: '«Ділитися аудіо вкладки»',
      browserStep2AfterBold2: '.',
      browserStep3:
        'Ghostboard миттєво розділить ваш голос та репліки інтервʼюера з точністю 98%+.',
      winTitle: 'Ghostboard Desktop на Windows 10 / 11:',
      winStep1BeforeCode: 'Запустіть ',
      winStep1AfterCode: '.',
      winStep2:
        'Системний WASAPI Loopback автоматично слухає звук співрозмовника з навушників чи колонок.',
      winStep3:
        'Жодних віртуальних кабелів (VB-Audio) не потрібно — затримка становить менше 14мс.',
      macTitle: 'Ghostboard Desktop на macOS (Apple Silicon M1-M4 / Intel):',
      macStep1BeforeCode: 'Запустіть ',
      macStep1AfterCode: '.',
      macStep2:
        'Додаток автоматично інтегрується з CoreAudio для прямого перехоплення вихідного сигналу дзвінка.',
      macStep3:
        'BlackHole не потрібен — захист від виявлення працює автоматично на системному рівні.',
      linuxTitle: 'Ghostboard AppImage на Linux (Ubuntu, Arch, Fedora):',
      linuxStep1BeforeCode: 'Запустіть ',
      linuxStep1AfterCode: '.',
      linuxStep2:
        'PipeWire monitor sink вловлює звук із будь-якого вікна без навантаження на CPU (<0.5%).',
      troubleTitle:
        'Що робити, якщо не чути співрозмовника (Troubleshooting)',
      troubleItems: [
        {
          label: 'У браузері:',
          text: 'переконайтеся, що під час вибору вкладки встановлено галочку «Поділитися аудіо вкладки» (Share tab audio).',
        },
        {
          label: 'Пристрій за замовчуванням:',
          text: 'звук конференції має виводитися на той самий аудіопристрій, який встановлено основним у системі.',
        },
        {
          label: 'Sound Check:',
          text: 'запустіть перевірку звуку, щоб переконатися, що Deepgram отримує стабільний PCM-потік.',
        },
      ],
      stealthBadge: 'Стелс-архітектура & 100% невидимість',
      stealthTitle: '3 головні правила непомітного використання',
      stealthDesc:
        'Як зчитувати підказки під час демонстрації всього екрана без найменших підозр:',
      rule1Title: 'Eyeline-позиція',
      rule1Desc:
        'Розмістіть вікно суфлера або телефон впритул під вічком вебкамери. Погляд спрямований прямо на інтервʼюера, без бігаючих очей.',
      rule2Title: 'Freeze Mode',
      rule2BeforeCode: 'Натискання ',
      rule2AfterCode:
        ' фіксує поточну відповідь на екрані, поки фоновий аудіопотік продовжує збирати нові запитання в чергу.',
      rule3Title: 'Click-through',
      rule3Desc:
        'Напівпрозоре скло дозволяє взаємодіяти з кодом у VS Code прямо під суфлером. Кліки миші проходять крізь інтерфейс підказок.',
      underHoodTitle:
        'Під капотом: системні прапорці виключення з показу екрана',
      underHoodWinBeforeCode: 'Використовує апаратний прапорець ',
      underHoodWinAfterCode:
        ' — вікно стає чорною або прозорою діркою для будь-якого софту запису екрана.',
      underHoodMacBeforeCode: '',
      underHoodMacAfterCode:
        ' блокує зчитування пікселів через ScreenCaptureKit та Quartz Display Services.',
      psychTitle: '3 правила природної подачі відповіді',
      psychDesc:
        'Як звучати як впевнений Staff-інженер, використовуючи AI як опорні тези, а не сценарій для начитки:',
      advice1Title: 'Пауза 2 секунди',
      advice1Desc:
        'Не починайте говорити в ту ж мілісекунду. Зробіть плавний вдих, кивніть і почніть: «Гарне запитання, якщо глянути на системні компроміси...».',
      advice2Title: 'Своїми словами',
      advice2Desc:
        'Не зачитуйте текст дослівно монотонним тоном. Вихоплюйте поглядом ключові концепції та формулюйте відповідь живою розмовною мовою.',
      advice3Title: 'Погляд у камеру',
      advice3Desc:
        'Під час озвучення висновків дивіться прямо в обʼєктив вебкамери. Це створює відчуття глибокої особистої експертизи та впевненості.',
      diagnosticWidget: {
        defaultMic: 'Вбудований мікрофон',
        badge: '⚡ Інтерактивна діагностика',
        title: 'Перевірка готовності за 10 секунд',
        subtitle:
          'Протестуйте пінг до серверів ШІ, активність мікрофона браузера та реакцію гарячих клавіш перед дзвінком.',
        runningBtn: 'Виконується перевірка...',
        runBtn: 'Запустити тест за 1 клік',
        serverLatencyLabel: 'Сервер & Затримка',
        apiHealthLabel: 'API Health:',
        readyStatus: 'Ready (200)',
        degradedStatus: 'Degraded',
        geminiLabel: 'Gemini 3.8 AI:',
        aiConnected: 'Підключено',
        aiEnvKey: 'Ключ з середовища',
        deepgramLabel: 'Deepgram Nova-3:',
        sttReady: '16kHz STT Ready',
        sttBridge: 'Bridge Active',
        pingAgainBtn: 'Перевірити пінг знову',
        micStreamLabel: 'Мікрофон браузера',
        micStatusActive: 'Активний',
        micStatusDenied: 'Заблоковано',
        micStatusRequesting: 'Запит...',
        micStatusStandby: 'Очікує',
        inputVolumeLabel: 'Рівень вхідного сигналу:',
        voiceDetected: '✅ Голос чітко розпізнається! Аудіопотік стабільний.',
        speakToTest: 'Говоріть у мікрофон, щоб побачити амплітуду.',
        micDeniedTitle: 'Доступ до мікрофона заблоковано в браузері.',
        micDeniedHint:
          'Натисніть на іконку замка в адресному рядку браузера та увімкніть мікрофон.',
        micPromptHint:
          'Перевірте роботу мікрофона, щоб гарантувати точне розпізнавання питань інтервʼюера.',
        stopMicBtn: 'Зупинити мікрофон',
        testMicBtn: 'Увімкнути мікрофон',
        tabAudioLabel: 'Звук вкладки / системи',
        tabAudioStatusIdle: 'Очікує',
        tabAudioStatusRequesting: 'Вибір...',
        tabAudioStatusActive: 'Захоплюється',
        tabAudioStatusNoTrack: 'Без аудіо',
        tabAudioStatusDenied: 'Скасовано',
        tabAudioHint:
          'Поділіться вкладкою дзвінка та встановіть прапорець «Ділитися аудіо вкладки», щоб перевірити захоплення звуку інтервʼюера.',
        tabAudioNoTrackWarn:
          'Вкладку вибрано без звуку! Повторіть тест і обовʼязково поставте прапорець «Ділитися аудіо вкладки».',
        tabAudioDeniedHint:
          'Вибір екрана скасовано. Натисніть нижче, коли будете готові перевірити аудіо вкладки.',
        tabAudioLiveHint: 'Аудіодоріжку підключено! Увімкніть відео або мову дзвінка для тесту рівня.',
        tabAudioSoundDetected: 'Сигнал вкладки виявлено! Готово до перехоплення інтервʼюера.',
        testTabAudioBtn: 'Тест аудіо вкладки',
        stopTabAudioBtn: 'Зупинити вкладку',
        tabAudioLevelLabel: 'Сигнал loopback:',
        hotkeyTrainerLabel: 'Тренажер гарячих клавіш',
        practicedAll: '3 з 3 засвоєно',
        pressKeysBadge: 'Натисніть клавіші',
        hotkeyHint:
          'Натисніть клавіші на клавіатурі прямо зараз, щоб випробувати перемикання HUD:',
        key1Label: 'Стелс HUD',
        key2Label: 'Пауза HUD',
        keySpaceLabel: 'Голос',
        hotkeyFooterNote: 'Працює без перехоплення фокусу в інпутах',
        stealthBridgeNote:
          'Ghostboard Stealth Bridge гарантує нульову видимість для Zoom / Google Meet.',
        practiceArenaBtn: 'Тренувати арену',
        enterCopilotBtn: 'Увійти в Copilot',
      },
    },
  },

  ru: {
    errorPage: {
      statusText: 'STATUS: FAILSAFE_QUARANTINE (500)',
      badgeText: 'ENGINE_FAILSAFE_TRIGGERED',
      title: 'Внутренний сбой изолирован',
      description:
        'Произошла непредвиденная ошибка во время работы интерфейса. Ваши локальные настройки сохранены. Попробуйте перезапустить процесс.',
      tryAgain: 'Попробовать снова',
      goBack: 'Вернуться назад',
      goHome: 'На главную',
      copyError: 'Скопировать ошибку',
      copied: 'Скопировано',
      copiedToast: 'Код ошибки скопирован в буфер обмена',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    notFoundPage: {
      statusText: 'STATUS: SIGNAL_LOST (404)',
      badgeText: 'DISCONNECTED_ROUTE_DETECTOR',
      title: 'Сигнал потерян: Маршрут не существует',
      description:
        'Этот URL был перемещен или удален. Ваш рабочий профиль, аудио-настройки и история сессий сохранены и не затронуты.',
      teleportBtn: 'Телепорт в суфлер [Enter]',
      goBack: 'Вернуться назад',
      platformSettings: 'Настройки платформы',
      guideLink: 'Руководство',
      pricingLink: 'Тарифы',
      profileLink: 'Профиль',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    paywallCard: {
      variants: {
        default: {
          badge: 'ТРЕБУЕТСЯ PRO-ДОСТУП',
          title: 'Лимит бесплатного доступа исчерпан',
          description:
            'Вы использовали все доступные бесплатные запросы. Оформите подписку Pro или Lifetime, чтобы разблокировать безлимитный AI-телесуфлер, Panic Shield и Mock-интервью.',
        },
        trial: {
          badge: 'TRIAL LIMIT REACHED',
          title: 'Бесплатный лимит сессий исчерпан',
          description:
            'Вы использовали все бесплатные вопросы AI-телесуфлера. Перейдите на Pro или Lifetime для безлимитных интервью, Panic Shield и OCR-анализа экрана.',
        },
        arena: {
          badge: 'PRO ARENA LOCKED',
          title: 'AI Mock-Интервью доступно на Pro',
          description:
            'Реалистичная симуляция технического собеседования с голосовым AI-интервьюером, разбором ответов и 3D Scorecard доступна только на тарифах Pro и Lifetime.',
        },
      },
      usedCountLabel: (used, limit) => `Использовано: ${used} / ${limit}`,
      viewPricing: 'Перейти к тарифам',
      signIn: 'Войти в аккаунт',
      toCabinet: 'В кабинет',
      pricingNav: 'ТАРИФЫ →',
      footer: '© 2026 Ghostboard · Secure Entitlements Gate',
    },
    smartDownloadButton: {
      downloadForOs: (os) => `Скачать для ${os}`,
      downloadGhostboard: 'Скачать Ghostboard',
      getDesktopApp: 'Скачать Desktop App',
      selectOtherPlatforms: 'Выбрать другую платформу',
      selectTargetPlatform: 'ВЫБЕРИТЕ ЦЕЛЕВУЮ ПЛАТФОРМУ',
      releaseMeta: 'v1.2.0 • Подписанный релиз и SHA-256 • Мгновенный веб-фолбек',
    },
    downloadPage: {
      heroBadge: '100% НЕВИДИМ ДЛЯ ZOOM, GOOGLE MEET, TEAMS И DISCORD',
      heroTitle: 'Ghostboard Центр установки',
      heroSubtitle:
        'Выберите формат работы: десктопное приложение с защитой от скриншеринга, расширение для LeetCode или мобильный экран Eyeline.',
      block1Badge: 'БЛОК 1: ДЕСКТОПНЫЙ КЛИЕНТ • v1.2.0',
      block1Title: 'Ghostboard Desktop',
      block1DescPrefix: 'Аппаратное исключение из захвата экрана (',
      block1DescSuffix:
        '), прямой системный loopback аудио и плавающий стелс-HUD.',
      quickDownloadLabel: 'Быстрая загрузка для других платформ:',
      toastWin: 'Загрузка для Windows...',
      toastMacArm: 'Загрузка для Apple Silicon...',
      toastMacIntel: 'Загрузка для Intel Mac...',
      toastLinuxAppImage: 'Загрузка AppImage...',
      toastLinuxDeb: 'Загрузка .deb...',
      sha256Summary: 'Проверить контрольные суммы SHA-256 (GitHub Releases)',
      sha256Desc:
        'Каждый релиз подписывается и публикуется с файлом SHA256SUMS.txt напрямую в GitHub Releases. Сверьте хеш скачанного установщика с официальным манифестом релиза:',
      copyCmdTitle: 'Скопировать команду',
      checksumCopiedToast: (os) => `Команда контрольной суммы ${os} скопирована`,
      block2Badge: 'БЛОК 2: CHROME EXTENSION',
      block2Title: 'LeetCode Copilot',
      block2Desc:
        'Мгновенный парсинг условия задачи, тест-кейсов и сигнатур функций напрямую из DOM без OCR.',
      extSetupTitle: 'Установка за 30 секунд:',
      extStep1BeforeCode: 'Откройте ',
      extStep1AfterCode: ' и включите «Режим разработчика».',
      extStep2: 'Скачайте и распакуйте архив расширения Ghostboard.',
      extStep3: 'Нажмите «Load unpacked» и укажите распакованную папку.',
      downloadZip: 'Скачать (.zip)',
      toastExtension: 'Загрузка Chrome Extension...',
      testInHud: 'Тестировать в HUD',
      block3Badge: 'БЛОК 3: EYELINE COMPANION',
      block3Title: 'Мобильный Eyeline-экран',
      block3Desc:
        'Поставьте смартфон прямо под веб-камеру. Ноль подозрений при скриншеринге, чтение подсказок без отвода взгляда.',
      pairingTokenLabel: 'Токен быстрого пейринга:',
      copyTokenTitle: 'Скопировать токен',
      tokenCopiedToast:
        'Токен скопирован! Вставьте его в настройки десктоп-приложения.',
      loginToPairToast: 'Пожалуйста, войдите в аккаунт для автоматического пейринга',
      openInBrowser: 'Открыть в браузере',
      launchInApp: 'Запустить в App',
      guestQrTitle: 'Войдите, чтобы подключить телефон за 10с',
      guestQrDesc: 'Сгенерируйте персональный QR-код пейринга, привязанный к вашей защищенной сессии.',
      guestQrSignupCta: 'Создать аккаунт',
      guestQrLoginCta: 'Войти',
      matrixBadge: 'Матрица возможностей',
      compareHeading: 'Сравнить возможности Web и Desktop версий',
      showTableBtn: 'Показать таблицу',
      secGuide: {
        title: 'Помощник первого запуска & Защита ОС',
        subtitle:
          'Операционные системы иногда показывают предупреждения для недавно выпущенных утилит. Вот как запустить Ghostboard за 5 секунд:',
        badge: '100% БЕЗОПАСНО • ОТКРЫТАЯ АРХИТЕКТУРА • БЕЗ ВИРУСОВ',
        copyBtn: 'Скопировать',
        copiedBtn: 'Скопировано!',
        macQuarantineNote:
          'Снимает атрибут карантина безопасности macOS для беспрепятственного запуска.',
        linuxChmodCopiedToast: 'Команда chmod скопирована!',
        linuxFuseCopiedToast: 'Команда libfuse2 скопирована!',
        tabs: {
          win: 'Windows (SmartScreen)',
          mac: 'macOS (Gatekeeper)',
          linux: 'Linux (AppImage / .deb)',
        },
        win: {
          alertBadge: 'Microsoft Defender SmartScreen',
          alertTitle: '«Система Windows защитила ваш компьютер»',
          alertDesc:
            'Фильтр SmartScreen Defender предупреждает о неизвестном приложении, так как свежий релиз недавно опубликован.',
          steps: [
            {
              step: '1',
              desc: 'Нажмите на ссылку «Подробнее» (More info) в левом верхнем углу синего окна предупреждения.',
            },
            {
              step: '2',
              desc: 'В правом нижнем углу появится кнопка «Выполнить в любом случае» (Run anyway) — нажмите ее.',
            },
          ],
          tipTitle: 'Почему это происходит?',
          tipDesc:
            'Это стандартная реакция SmartScreen на новые сборки без дорогостоящего EV-сертификата. Ghostboard полностью безопасен и не передает пиксели экрана наружу.',
        },
        mac: {
          alertBadge: 'Apple Gatekeeper & Quarantine',
          alertTitle:
            '«Программу не удается открыть, так как разработчик не проверен»',
          alertDesc:
            'Apple помещает файлы из интернета в локальный карантин до накопления нотариальных сертификатов.',
          opt1Title: 'Способ 1: Через Finder (без терминала, 2 клика)',
          opt1Steps: [
            'Перетащите Ghostboard в системную папку «Программы» (Applications).',
            'Удерживая Control (или правый клик) по иконке Ghostboard → нажмите «Открыть» (Open) → подтвердите «Открыть».',
          ],
          opt2Title: 'Способ 2: В 1 клик через Терминал (снятие карантина)',
          cmd: 'xattr -cr /Applications/Ghostboard.app',
          cmdCopyToast:
            'Команда снятия карантина скопирована! Вставьте в Терминал и нажмите Enter.',
          tipTitle: 'Доступ к микрофону',
          tipDesc:
            'При первом запуске macOS запросит разрешение на микрофон для распознавания речи собеседника. Нажмите «Разрешить».',
        },
        linux: {
          alertBadge: 'Linux AppImage Execution',
          alertTitle: 'Выдача прав на запуск для AppImage',
          alertDesc:
            'Скачанные браузером файлы в Linux по умолчанию не имеют права на выполнение (+x).',
          step1Title: 'Шаг 1: Разрешить запуск файла в терминале',
          step1Cmd: 'chmod +x Ghostboard-*.AppImage && ./Ghostboard-*.AppImage',
          step2Title:
            'Шаг 2: Для Ubuntu 22.04 / 24.04 (если нужна библиотека FUSE)',
          step2Cmd: 'sudo apt update && sudo apt install -y libfuse2',
          tipTitle: 'Пакет Debian / Ubuntu',
          tipDesc:
            'Вы также можете скачать пакет .deb на этой странице — он автоматически добавит ярлык в главное меню приложений.',
        },
      },
    },
    guideSections: {
      preFlightBadge: 'Предполетный чек-лист (5 минут до старта)',
      readinessTitle: 'Готовность к интервью',
      readyCounter: (done, total) => `${done} / ${total} Готово к старту`,
      audioStreamBadge: 'Аудиопоток & Захват собеседника',
      audioSetupTitle: 'Настройка перехвата голоса в 1 клик',
      audioSetupDesc:
        'Выберите вашу конфигурацию для мгновенной передачи речи в Deepgram Nova-3:',
      osTabs: {
        browser: 'Браузер (Meet / Zoom)',
        windows: 'Windows (WASAPI)',
        macos: 'macOS (Loopback)',
        linux: 'Linux (PipeWire)',
      },
      browserTitle:
        'Google Meet, Zoom Web, Microsoft Teams в браузере Chrome / Brave:',
      browserStep1BeforeBold: 'Нажмите ',
      browserStep1Bold: '«Запустить в браузере»',
      browserStep1AfterBold:
        ' в кабинете Ghostboard и предоставьте доступ к микрофону.',
      browserStep2BeforeBold1: 'При старте звонка запустите шеринг: выберите ',
      browserStep2Bold1: '«Вкладка Chrome»',
      browserStep2BetweenBold: ' со звонком и поставьте галочку ',
      browserStep2Bold2: '«Делиться аудио вкладки»',
      browserStep2AfterBold2: '.',
      browserStep3:
        'Ghostboard мгновенно разделит ваш голос и реплики интервьюера с точностью 98%+.',
      winTitle: 'Ghostboard Desktop на Windows 10 / 11:',
      winStep1BeforeCode: 'Запустите ',
      winStep1AfterCode: '.',
      winStep2:
        'Системный WASAPI Loopback автоматически слушает звук собеседника из наушников или колонок.',
      winStep3:
        'Никаких виртуальных кабелей (VB-Audio) не нужно — задержка менее 14 мс.',
      macTitle: 'Ghostboard Desktop на macOS (Apple Silicon M1-M4 / Intel):',
      macStep1BeforeCode: 'Запустите ',
      macStep1AfterCode: '.',
      macStep2:
        'Приложение автоматически интегрируется с CoreAudio для прямого перехвата выходного сигнала звонка.',
      macStep3:
        'BlackHole не нужен — защита от обнаружения работает автоматически на системном уровне.',
      linuxTitle: 'Ghostboard AppImage на Linux (Ubuntu, Arch, Fedora):',
      linuxStep1BeforeCode: 'Запустите ',
      linuxStep1AfterCode: '.',
      linuxStep2:
        'PipeWire monitor sink захватывает звук из любого окна без нагрузки на CPU (<0.5%).',
      troubleTitle:
        'Что делать, если не слышно собеседника (Troubleshooting)',
      troubleItems: [
        {
          label: 'В браузере:',
          text: 'убедитесь, что при выборе вкладки установлена галочка «Поделиться аудио вкладки» (Share tab audio).',
        },
        {
          label: 'Устройство по умолчанию:',
          text: 'звук конференции должен выводиться на то же аудиоустройство, которое выбрано основным в системе.',
        },
        {
          label: 'Sound Check:',
          text: 'запустите проверку звука, чтобы убедиться, что Deepgram получает стабильный PCM-поток.',
        },
      ],
      stealthBadge: 'Стелс-архитектура & 100% невидимость',
      stealthTitle: '3 главных правила незаметного использования',
      stealthDesc:
        'Как считывать подсказки во время демонстрации всего экрана без малейших подозрений:',
      rule1Title: 'Eyeline-позиция',
      rule1Desc:
        'Разместите окно суфлера или телефон вплотную под глазком веб-камеры. Взгляд направлен прямо на интервьюера, без бегающих глаз.',
      rule2Title: 'Freeze Mode',
      rule2BeforeCode: 'Нажатие ',
      rule2AfterCode:
        ' фиксирует текущий ответ на экране, пока фоновый аудиопоток продолжает собирать новые вопросы в очередь.',
      rule3Title: 'Click-through',
      rule3Desc:
        'Полупрозрачное стекло позволяет взаимодействовать с кодом в VS Code прямо под суфлером. Клики мыши проходят сквозь интерфейс подсказок.',
      underHoodTitle:
        'Под капотом: системные флаги исключения из показа экрана',
      underHoodWinBeforeCode: 'Использует аппаратный флаг ',
      underHoodWinAfterCode:
        ' — окно становится невидимой областью для любого софта записи экрана.',
      underHoodMacBeforeCode: '',
      underHoodMacAfterCode:
        ' блокирует чтение пикселей через ScreenCaptureKit и Quartz Display Services.',
      psychTitle: '3 правила естественной подачи ответа',
      psychDesc:
        'Как звучать как уверенный Staff-инженер, используя AI как опорные тезисы, а не сценарий для зачитывания:',
      advice1Title: 'Пауза 2 секунды',
      advice1Desc:
        'Не начинайте говорить в ту же миллисекунду. Сделайте плавный вдох, кивните и начните: «Хороший вопрос, если смотреть на системные компромиссы...».',
      advice2Title: 'Своими словами',
      advice2Desc:
        'Не зачитывайте текст дословно монотонным тоном. Выхватывайте взглядом ключевые концепции и формулируйте ответ живой разговорной речью.',
      advice3Title: 'Взгляд в камеру',
      advice3Desc:
        'Во время озвучивания выводов смотрите прямо в объектив веб-камеры. Это создает ощущение глубокой личной экспертизы и уверенности.',
      diagnosticWidget: {
        defaultMic: 'Встроенный микрофон',
        badge: '⚡ Интерактивная диагностика',
        title: 'Проверка готовности за 10 секунд',
        subtitle:
          'Протестируйте пинг до серверов ИИ, активность микрофона браузера и реакцию горячих клавиш перед звонком.',
        runningBtn: 'Выполняется проверка...',
        runBtn: 'Запустить тест в 1 клик',
        serverLatencyLabel: 'Сервер & Задержка',
        apiHealthLabel: 'API Health:',
        readyStatus: 'Ready (200)',
        degradedStatus: 'Degraded',
        geminiLabel: 'Gemini 3.8 AI:',
        aiConnected: 'Подключено',
        aiEnvKey: 'Ключ из окружения',
        deepgramLabel: 'Deepgram Nova-3:',
        sttReady: '16kHz STT Ready',
        sttBridge: 'Bridge Active',
        pingAgainBtn: 'Проверить пинг снова',
        micStreamLabel: 'Микрофон браузера',
        micStatusActive: 'Активен',
        micStatusDenied: 'Заблокирован',
        micStatusRequesting: 'Запрос...',
        micStatusStandby: 'Ожидает',
        inputVolumeLabel: 'Уровень входного сигнала:',
        voiceDetected: '✅ Голос четко распознается! Аудиопоток стабилен.',
        speakToTest: 'Говорите в микрофон, чтобы увидеть амплитуду.',
        micDeniedTitle: 'Доступ к микрофону заблокирован в браузере.',
        micDeniedHint:
          'Нажмите на иконку замка в адресной строке браузера и включите микрофон.',
        micPromptHint:
          'Проверьте работу микрофона, чтобы гарантировать точное распознавание вопросов интервьюера.',
        stopMicBtn: 'Остановить микрофон',
        testMicBtn: 'Проверить микрофон',
        tabAudioLabel: 'Звук вкладки / системы',
        tabAudioStatusIdle: 'Ожидает',
        tabAudioStatusRequesting: 'Выбор...',
        tabAudioStatusActive: 'Захватывается',
        tabAudioStatusNoTrack: 'Нет аудио',
        tabAudioStatusDenied: 'Отменено',
        tabAudioHint:
          'Выберите вкладку звонка и отметьте «Поделиться аудио вкладки» для проверки захвата звука интервьюера.',
        tabAudioNoTrackWarn:
          'Вкладка выбрана без звука! Повторите тест и обязательно поставьте галочку «Поделиться аудио вкладки».',
        tabAudioDeniedHint:
          'Выбор экрана отменен. Нажмите ниже, когда будете готовы проверить звук вкладки.',
        tabAudioLiveHint: 'Аудиодорожка подключена! Включите видео или речь звонка для проверки уровня.',
        tabAudioSoundDetected: 'Сигнал вкладки обнаружен! Готово к захвату интервьюера.',
        testTabAudioBtn: 'Тест аудио вкладки',
        stopTabAudioBtn: 'Остановить вкладку',
        tabAudioLevelLabel: 'Сигнал loopback:',
        hotkeyTrainerLabel: 'Тренажер горячих клавиш',
        practicedAll: '3 из 3 освоено',
        pressKeysBadge: 'Нажмите клавиши',
        hotkeyHint:
          'Нажмите клавиши на клавиатуре прямо сейчас, чтобы проверить переключение HUD:',
        key1Label: 'Стелс HUD',
        key2Label: 'Пауза HUD',
        keySpaceLabel: 'Голос',
        hotkeyFooterNote: 'Работает без перехвата фокуса в полях ввода',
        stealthBridgeNote:
          'Ghostboard Stealth Bridge гарантирует нулевую видимость для Zoom / Google Meet.',
        practiceArenaBtn: 'Тренировать арену',
        enterCopilotBtn: 'Войти в Copilot',
      },
    },
  },

  pl: {
    errorPage: {
      statusText: 'STATUS: FAILSAFE_QUARANTINE (500)',
      badgeText: 'ENGINE_FAILSAFE_TRIGGERED',
      title: 'Błąd wewnętrzny odizolowany',
      description:
        'Wystąpił nieoczekiwany błąd interfejsu. Twoje ustawienia lokalne zostały zachowane. Spróbuj uruchomić proces ponownie.',
      tryAgain: 'Spróbuj ponownie',
      goBack: 'Wróć',
      goHome: 'Strona główna',
      copyError: 'Kopiuj błąd',
      copied: 'Skopiowano',
      copiedToast: 'Szczegóły błędu skopiowane do schowka',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    notFoundPage: {
      statusText: 'STATUS: SIGNAL_LOST (404)',
      badgeText: 'DISCONNECTED_ROUTE_DETECTOR',
      title: 'Utracono sygnał: trasa nie istnieje',
      description:
        'Ten adres URL został przeniesiony lub usunięty. Twój profil, ustawienia audio i historia sesji pozostały nienaruszone.',
      teleportBtn: 'Przejdź do suflera [Enter]',
      goBack: 'Wróć',
      platformSettings: 'Ustawienia platformy',
      guideLink: 'Przewodnik',
      pricingLink: 'Cennik',
      profileLink: 'Profil',
      footer: '© 2026 Ghostboard · Autonomous In-Flight Resilience',
    },
    paywallCard: {
      variants: {
        default: {
          badge: 'WYMAGANY DOSTĘP PRO',
          title: 'Osiągnięto limit darmowego dostępu',
          description:
            'Wykorzystano wszystkie darmowe zapytania. Przejdź na plan Pro lub Lifetime, aby odblokować nielimitowany teleprompter AI, Panic Shield i Mock Interview.',
        },
        trial: {
          badge: 'LIMIT PRÓBNY WYCZERPANY',
          title: 'Wyczerpano darmowy limit sesji',
          description:
            'Wykorzystano wszystkie bezpłatne odpowiedzi AI. Ulepsz plan do Pro lub Lifetime, aby korzystać bez limitów wraz z analizą kodu OCR.',
        },
        arena: {
          badge: 'PRO ARENA ZABLOKOWANA',
          title: 'Symulator AI Mock Interview wymaga Pro',
          description:
            'Realistyczna symulacja rozmowy technicznej z głosowym AI, oceną odpowiedzi i kartą 3D Scorecard jest dostępna w planach Pro i Lifetime.',
        },
      },
      usedCountLabel: (used, limit) => `Wykorzystano: ${used} / ${limit}`,
      viewPricing: 'Zobacz cennik',
      signIn: 'Zaloguj się',
      toCabinet: 'Do panelu',
      pricingNav: 'CENNIK →',
      footer: '© 2026 Ghostboard · Secure Entitlements Gate',
    },
    smartDownloadButton: {
      downloadForOs: (os) => `Pobierz dla ${os}`,
      downloadGhostboard: 'Pobierz Ghostboard',
      getDesktopApp: 'Pobierz Desktop App',
      selectOtherPlatforms: 'Wybierz inną platformę',
      selectTargetPlatform: 'WYBIERZ PLATFORMĘ DOCELOWĄ',
      releaseMeta: 'v1.2.0 • Podpisane wydanie i SHA-256 • Natychmiastowa wersja Web',
    },
    downloadPage: {
      heroBadge: '100% NIEWIDOCZNY W ZOOM, GOOGLE MEET, TEAMS ORAZ DISCORD',
      heroTitle: 'Centrum instalacji Ghostboard',
      heroSubtitle:
        'Wybierz sposób pracy: aplikacja desktopowa z ochroną przed udostępnianiem ekranu, rozszerzenie LeetCode lub mobilny ekran Eyeline.',
      block1Badge: 'FILAR 1: KLIENT DESKTOP • v1.2.0',
      block1Title: 'Ghostboard Desktop',
      block1DescPrefix: 'Sprzętowe wykluczenie z nagrywania ekranu (',
      block1DescSuffix:
        '), bezpośredni systemowy loopback audio oraz pływający HUD.',
      quickDownloadLabel: 'Szybkie pobieranie na inne systemy:',
      toastWin: 'Pobieranie dla Windows...',
      toastMacArm: 'Pobieranie dla Apple Silicon...',
      toastMacIntel: 'Pobieranie dla Intel Mac...',
      toastLinuxAppImage: 'Pobieranie AppImage...',
      toastLinuxDeb: 'Pobieranie pakietu .deb...',
      sha256Summary: 'Zweryfikuj sumy kontrolne SHA-256 (GitHub Releases)',
      sha256Desc:
        'Każde wydanie publikuje oficjalny manifest SHA256SUMS.txt w GitHub Releases. Porównaj sumę pobranego instalatora:',
      copyCmdTitle: 'Kopiuj polecenie',
      checksumCopiedToast: (os) => `Skopiowano polecenie sumy kontrolnej dla ${os}`,
      block2Badge: 'FILAR 2: CHROME EXTENSION',
      block2Title: 'LeetCode Copilot',
      block2Desc:
        'Natychmiastowe odczytywanie treści zadań, testów i sygnatur funkcji bezpośrednio z drzewa DOM bez OCR.',
      extSetupTitle: 'Instalacja w 30 sekund:',
      extStep1BeforeCode: 'Otwórz ',
      extStep1AfterCode: ' i włącz Tryb programisty (Developer mode).',
      extStep2: 'Pobierz i rozpakuj archiwum rozszerzenia Ghostboard.',
      extStep3: 'Kliknij „Rozpakowane” (Load unpacked) i wskaż rozpakowany folder.',
      downloadZip: 'Pobierz (.zip)',
      toastExtension: 'Pobieranie Chrome Extension...',
      testInHud: 'Testuj w HUD',
      block3Badge: 'FILAR 3: EYELINE COMPANION',
      block3Title: 'Mobilny ekran Eyeline',
      block3Desc:
        'Umieść smartfon bezpośrednio pod kamerą. Zero śladu podczas udostępniania ekranu, czytaj wskazówki bez odrywania wzroku.',
      pairingTokenLabel: 'Token szybkiego parowania:',
      copyTokenTitle: 'Kopiuj token',
      tokenCopiedToast: 'Token skopiowany! Wklej go w ustawieniach aplikacji desktopowej.',
      loginToPairToast: 'Zaloguj się, aby włączyć automatyczne parowanie',
      openInBrowser: 'Otwórz w przeglądarce',
      launchInApp: 'Uruchom w aplikacji',
      guestQrTitle: 'Zaloguj się, aby sparować telefon w 10s',
      guestQrDesc: 'Wygeneruj osobisty kod QR parowania powiązany z Twoją bezpieczną sesją.',
      guestQrSignupCta: 'Załóż darmowe konto',
      guestQrLoginCta: 'Zaloguj się',
      matrixBadge: 'Porównanie funkcji',
      compareHeading: 'Porównaj wersję Web i Desktop App',
      showTableBtn: 'Pokaż tabelę',
      secGuide: {
        title: 'Asystent pierwszego uruchomienia OS',
        subtitle:
          'Systemy operacyjne wyświetlają czasem komunikaty ostrzegawcze dla nowych aplikacji desktopowych. Oto jak uruchomić Ghostboard w 5 sekund:',
        badge: '100% BEZPIECZNE • OTWARTA ARCHITEKTURA • ZERO WIRUSÓW',
        copyBtn: 'Kopiuj polecenie',
        copiedBtn: 'Skopiowano!',
        macQuarantineNote:
          'Usuwa atrybut kwarantanny macOS dla płynnego pierwszego uruchomienia.',
        linuxChmodCopiedToast: 'Polecenie chmod skopiowane!',
        linuxFuseCopiedToast: 'Polecenie libfuse2 skopiowane!',
        tabs: {
          win: 'Windows (SmartScreen)',
          mac: 'macOS (Gatekeeper)',
          linux: 'Linux (AppImage / .deb)',
        },
        win: {
          alertBadge: 'Microsoft Defender SmartScreen',
          alertTitle: '«System Windows ochronił ten komputer»',
          alertDesc:
            'Filtr SmartScreen ostrzega przed nowo opublikowanymi plikami instalacyjnymi.',
          steps: [
            {
              step: '1',
              desc: 'Kliknij link „Więcej informacji” (More info) w lewej górnej części okna.',
            },
            {
              step: '2',
              desc: 'Kliknij przycisk „Uruchom mimo to” (Run anyway) w prawym dolnym rogu.',
            },
          ],
          tipTitle: 'Dlaczego tak się dzieje?',
          tipDesc:
            'To standardowe zachowanie SmartScreen dla nowych wydań. Ghostboard nie przesyła zrzutów ekranu ani pikseli na zewnątrz.',
        },
        mac: {
          alertBadge: 'Apple Gatekeeper & Quarantine',
          alertTitle: '«Nie można otworzyć aplikacji, ponieważ deweloper nie został zweryfikowany»',
          alertDesc:
            'Apple umieszcza pobrane z internetu aplikacje w kwarantannie do momentu pełnej notoryzacji.',
          opt1Title: 'Opcja 1: Przez Finder (2 kliknięcia)',
          opt1Steps: [
            'Przeciągnij Ghostboard do folderu Aplikacje (Applications).',
            'Przytrzymaj Control (lub kliknij prawym przyciskiem) na Ghostboard → wybierz „Otwórz” → potwierdź „Otwórz”.',
          ],
          opt2Title: 'Opcja 2: Polecenie Terminala (1 klik)',
          cmd: 'xattr -cr /Applications/Ghostboard.app',
          cmdCopyToast:
            'Skopiowano polecenie usunięcia kwarantanny! Wklej w Terminal i naciśnij Enter.',
          tipTitle: 'Dostęp do mikrofonu',
          tipDesc:
            'Przy pierwszym uruchomieniu macOS poprosi o dostęp do mikrofonu do rozpoznawania mowy. Kliknij „Pozwól”.',
        },
        linux: {
          alertBadge: 'Linux AppImage Execution',
          alertTitle: 'Nadawanie uprawnień wykonywania dla AppImage',
          alertDesc:
            'Pobrane pliki w systemie Linux nie mają domyślnie flagi wykonywalności (+x).',
          step1Title: 'Krok 1: Nadaj uprawnienia i uruchom',
          step1Cmd: 'chmod +x Ghostboard-*.AppImage && ./Ghostboard-*.AppImage',
          step2Title: 'Krok 2: W Ubuntu 22.04 / 24.04 (jeśli wymagane FUSE)',
          step2Cmd: 'sudo apt update && sudo apt install -y libfuse2',
          tipTitle: 'Pakiet Debian / Ubuntu',
          tipDesc:
            'Możesz także pobrać natywny pakiet .deb z tej strony, który automatycznie doda skrót w menu aplikacji.',
        },
      },
    },
    guideSections: {
      preFlightBadge: 'Checklista przed rozmową (5 minut przed startem)',
      readinessTitle: 'Gotowość do rozmowy',
      readyCounter: (done, total) => `${done} / ${total} Gotowe`,
      audioStreamBadge: 'Strumień audio i głos rozmówcy',
      audioSetupTitle: 'Konfiguracja przechwytywania głosu',
      audioSetupDesc:
        'Wybierz środowisko dla natychmiastowej transkrypcji Deepgram Nova-3:',
      osTabs: {
        browser: 'Przeglądarka (Meet / Zoom)',
        windows: 'Windows (WASAPI)',
        macos: 'macOS (Loopback)',
        linux: 'Linux (PipeWire)',
      },
      browserTitle: 'Google Meet, Zoom Web, Microsoft Teams w Chrome / Brave:',
      browserStep1BeforeBold: 'Kliknij ',
      browserStep1Bold: '„Uruchom w przeglądarce”',
      browserStep1AfterBold:
        ' w panelu Ghostboard i zezwól na dostęp do mikrofonu.',
      browserStep2BeforeBold1: 'Udostępnij kartę: wybierz ',
      browserStep2Bold1: '„Karta Chrome”',
      browserStep2BetweenBold: ' ze spotkaniem i zaznacz ',
      browserStep2Bold2: '„Udostępnij dźwięk karty”',
      browserStep2AfterBold2: '.',
      browserStep3:
        'Ghostboard natychmiast odseparuje Twój głos od pytań rekrutera.',
      winTitle: 'Ghostboard Desktop na Windows 10 / 11:',
      winStep1BeforeCode: 'Uruchom ',
      winStep1AfterCode: '.',
      winStep2:
        'Systemowy WASAPI Loopback automatycznie słucha głosu rekrutera ze słuchawek lub głośników.',
      winStep3:
        'Nie wymaga wirtualnych kabli audio — opóźnienie poniżej 14 ms.',
      macTitle: 'Ghostboard Desktop na macOS (Apple Silicon M1-M4 / Intel):',
      macStep1BeforeCode: 'Otwórz ',
      macStep1AfterCode: '.',
      macStep2:
        'Aplikacja integruje się bezpośrednio z CoreAudio do przechwytywania dźwięku rozmowy.',
      macStep3:
        'Nie wymaga BlackHole — ochrona przed nagrywaniem działa od razu.',
      linuxTitle: 'Ghostboard AppImage na Linuxie (Ubuntu, Arch, Fedora):',
      linuxStep1BeforeCode: 'Uruchom ',
      linuxStep1AfterCode: '.',
      linuxStep2:
        'PipeWire monitor sink przechwytuje dźwięk z dowolnego okna przy zużyciu CPU poniżej 0.5%.',
      troubleTitle: 'Rozwiązywanie problemów z dźwiękiem (Troubleshooting)',
      troubleItems: [
        {
          label: 'W przeglądarce:',
          text: 'Upewnij się, że zaznaczono pole „Udostępnij dźwięk karty” przy wyborze karty spotkania.',
        },
        {
          label: 'Domyślne wyjście audio:',
          text: 'Upewnij się, że dźwięk spotkania wychodzi na to samo urządzenie domyślne w OS.',
        },
        {
          label: 'Sound Check:',
          text: 'Uruchom test powyżej, aby sprawdzić strumień 16kHz PCM do Deepgram.',
        },
      ],
      stealthBadge: 'Architektura Stealth & 100% Niewidoczności',
      stealthTitle: '3 zasady dyskretnego korzystania',
      stealthDesc:
        'Jak czytać wskazówki AI podczas udostępniania całego ekranu:',
      rule1Title: 'Pozycja Eyeline',
      rule1Desc:
        'Umieść okno suflera lub telefon dokładnie pod kamerą internetową, aby utrzymywać naturalny kontakt wzrokowy.',
      rule2Title: 'Freeze Mode',
      rule2BeforeCode: 'Naciśnięcie ',
      rule2AfterCode:
        ' zamraża bieżącą odpowiedź na ekranie, podczas gdy w tle kolejne pytania trafiają do kolejki.',
      rule3Title: 'Click-through',
      rule3Desc:
        'Półprzezroczysta nakładka przepuszcza kliknięcia myszy bezpośrednio do VS Code lub terminala pod spodem.',
      underHoodTitle: 'Pod maską: flagi wykluczenia przechwytywania OS',
      underHoodWinBeforeCode: 'Używa sprzętowej flagi ',
      underHoodWinAfterCode:
        ' — okno całkowicie znika z programów do nagrywania i udostępniania ekranu.',
      underHoodMacBeforeCode: '',
      underHoodMacAfterCode:
        ' blokuje odczyt pikseli w ScreenCaptureKit oraz Quartz Display Services.',
      psychTitle: '3 zasady naturalnej wypowiedzi',
      psychDesc:
        'Jak brzmieć jak pewny siebie Staff Engineer, używając AI jako punktów odniesienia zamiast czytania z kartki:',
      advice1Title: 'Pauza 2 sekund',
      advice1Desc:
        'Nie zaczynaj mówić w zerowej milisekundzie. Weź spokojny oddech i zacznij naturalnym wprowadzeniem.',
      advice2Title: 'Własnymi słowami',
      advice2Desc:
        'Nie czytaj słowo w słowo. Złap kluczowe koncepcje i ubierz je w swój naturalny styl wypowiedzi.',
      advice3Title: 'Wzrok w kamerę',
      advice3Desc:
        'Podsumowując odpowiedź, spójrz prosto w obiektyw kamery — buduje to autorytet i spokój.',
      diagnosticWidget: {
        defaultMic: 'Domyślny mikrofon',
        badge: '⚡ Diagnostyka na żywo przed rozmową',
        title: '10-sekundowy test przed połączeniem',
        subtitle:
          'Sprawdź opóźnienie AI, mikrofon przeglądarki, przechwytywanie dźwięku karty oraz skróty klawiszowe.',
        runningBtn: 'Testowanie...',
        runBtn: 'Uruchom test 1-Click',
        serverLatencyLabel: 'Serwer & Ping',
        apiHealthLabel: 'API Health:',
        readyStatus: 'Gotowy (200)',
        degradedStatus: 'Ograniczony',
        geminiLabel: 'Gemini 3.8 AI:',
        aiConnected: 'Połączono',
        aiEnvKey: 'Klucz gotowy',
        deepgramLabel: 'Deepgram Nova-3:',
        sttReady: '16kHz STT Ready',
        sttBridge: 'Bridge Active',
        pingAgainBtn: 'Sprawdź ponownie',
        micStreamLabel: 'Strumień mikrofonu',
        micStatusActive: 'Aktywny',
        micStatusDenied: 'Zablokowany',
        micStatusRequesting: 'Prośba...',
        micStatusStandby: 'Gotowy',
        inputVolumeLabel: 'Poziom sygnału:',
        voiceDetected: '✅ Wykryto głos! Strumień stabilny.',
        speakToTest: 'Powiedz coś do mikrofonu, aby sprawdzić poziom.',
        micDeniedTitle: 'Dostęp do mikrofonu zablokowany w przeglądarce.',
        micDeniedHint:
          'Kliknij ikonę kłódki na pasku adresu i zezwól na dostęp do mikrofonu.',
        micPromptHint:
          'Przetestuj mikrofon, aby zapewnić precyzyjne rozpoznawanie mowy.',
        stopMicBtn: 'Zatrzymaj mikrofon',
        testMicBtn: 'Testuj mikrofon',
        tabAudioLabel: 'Dźwięk karty / systemu',
        tabAudioStatusIdle: 'Gotowy',
        tabAudioStatusRequesting: 'Wybieranie...',
        tabAudioStatusActive: 'Przechwytywanie',
        tabAudioStatusNoTrack: 'Brak audio',
        tabAudioStatusDenied: 'Anulowano',
        tabAudioHint:
          'Udostępnij kartę spotkania i zaznacz „Udostępnij dźwięk karty”, aby zweryfikować loopback rozmówcy.',
        tabAudioNoTrackWarn:
          'Udostępniono ekran bez ścieżki audio! Powtórz test i zaznacz pole „Udostępnij dźwięk karty”.',
        tabAudioDeniedHint:
          'Wybór ekranu anulowany. Kliknij poniżej, aby przetestować audio karty.',
        tabAudioLiveHint: 'Wykryto ścieżkę audio! Włącz wideo lub mowę na karcie.',
        tabAudioSoundDetected: 'Sygnał loopback wykryty! Gotowe do pracy.',
        testTabAudioBtn: 'Testuj dźwięk karty',
        stopTabAudioBtn: 'Zatrzymaj loopback',
        tabAudioLevelLabel: 'Poziom loopback:',
        hotkeyTrainerLabel: 'Trener skrótów HUD',
        practicedAll: '3/3 Przećwiczone',
        pressKeysBadge: 'Naciśnij klawisze',
        hotkeyHint:
          'Naciśnij te klawisze na klawiaturze, aby przetestować sterowanie HUD:',
        key1Label: 'Stealth',
        key2Label: 'Freeze',
        keySpaceLabel: 'Głos',
        hotkeyFooterNote: 'Działa globalnie w trakcie aktywnej sesji',
        stealthBridgeNote:
          'Ghostboard Stealth Bridge gwarantuje brak widoczności nakładki w Zoom/Meet.',
        practiceArenaBtn: 'Mock Arena',
        enterCopilotBtn: 'Otwórz Copilot',
      },
    },
  },
};

export function getSystemPagesI18n(
  locale?: string | null
): SystemPagesDictionary {
  return SYSTEM_PAGES_I18N[resolveUiLocaleKey(locale)];
}

const KNOWN_LEGACY_PAYWALL_TITLES = new Set([
  'Лимит бесплатного доступа исчерпан',
  'Бесплатный лимит сессий исчерпан',
  'AI Mock-Интервью доступно на Pro',
]);

const KNOWN_LEGACY_PAYWALL_DESCRIPTIONS = new Set([
  'Вы использовали все доступные бесплатные запросы. Оформите подписку Pro или Lifetime, чтобы разблокировать безлимитный AI-телесуфлер, Panic Shield и Mock-интервью.',
  'Вы использовали все бесплатные вопросы AI-телесуфлера. Перейдите на Pro или Lifetime для безлимитных интервью, Panic Shield и OCR-анализа экрана.',
  'Реалистичная симуляция технического собеседования с голосовым AI-интервьюером, разбором ответов и 3D Scorecard доступна только на тарифах Pro и Lifetime.',
]);

const KNOWN_LEGACY_PAYWALL_BADGES = new Set([
  'PRO ACCESS REQUIRED',
  'TRIAL LIMIT REACHED',
  'PRO ARENA LOCKED',
]);

function inferPaywallVariant(props: {
  variant?: PaywallVariant;
  title?: string;
  badge?: string;
}): PaywallVariant {
  if (props.variant) return props.variant;
  if (
    props.badge === 'TRIAL LIMIT REACHED' ||
    props.title === 'Бесплатный лимит сессий исчерпан'
  ) {
    return 'trial';
  }
  if (
    props.badge === 'PRO ARENA LOCKED' ||
    props.title === 'AI Mock-Интервью доступно на Pro'
  ) {
    return 'arena';
  }
  return 'default';
}

export function resolvePaywallCopy(
  locale: string | undefined | null,
  props: {
    variant?: PaywallVariant;
    title?: string;
    description?: string;
    badge?: string;
  }
): PaywallVariantCopy {
  const key = resolveUiLocaleKey(locale);
  const dict = SYSTEM_PAGES_I18N[key].paywallCard;
  const variant = inferPaywallVariant(props);
  const localized = dict.variants[variant];

  const stripLegacyCyrillic = key === 'en' || key === 'pl';

  const useLocalizedTitle =
    !props.title ||
    KNOWN_LEGACY_PAYWALL_TITLES.has(props.title) ||
    (stripLegacyCyrillic && CYRILLIC_RE.test(props.title));

  const useLocalizedDesc =
    !props.description ||
    KNOWN_LEGACY_PAYWALL_DESCRIPTIONS.has(props.description) ||
    (stripLegacyCyrillic && CYRILLIC_RE.test(props.description));

  const useLocalizedBadge =
    !props.badge ||
    KNOWN_LEGACY_PAYWALL_BADGES.has(props.badge) ||
    (stripLegacyCyrillic && CYRILLIC_RE.test(props.badge));

  return {
    title: useLocalizedTitle ? localized.title : props.title!,
    description: useLocalizedDesc ? localized.description : props.description!,
    badge: useLocalizedBadge ? localized.badge : props.badge!,
  };
}
