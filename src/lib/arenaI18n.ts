import type { SupportedLocale } from './geoLang';

export interface ArenaTrack {
  id: string;
  title: string;
  icon: string;
  badge: string;
  description: string;
  tech: string[];
}

export interface ArenaI18n {
  headerBackTitle: string;
  headerTitle: string;
  headerBadge: string;
  navHome: string;
  navMock: string;
  navCopilot: string;
  muteInterviewer: string;
  unmuteInterviewer: string;
  silenceNarrator: string;
  narratorSpeaking: string;
  narratorMuted: string;
  narratorPlay: string;
  // Stage 1: Setup
  setupBadge: string;
  setupTitle: string;
  setupSubtitle: string;
  nameLabel: string;
  namePlaceholder: string;
  step1TrackLabel: string;
  step2LevelLabel: string;
  startBtn: string;
  generatingQuestions: string;
  tracks: ArenaTrack[];
  levels: string[];
  // Stage 2: Battle
  roundHeader: (curr: number, total: number) => string;
  archCaseBadge: string;
  techBlitzBadge: string;
  answerTimerLabel: (sec: number) => string;
  topicLabel: string;
  replayQuestionAudio: string;
  hintLabel: string;
  candidateAnswerLabel: string;
  micListening: string;
  micStop: string;
  micDictate: string;
  answerPlaceholder: string;
  thinkingSpeedHint: string;
  evaluatingAnswer: string;
  submitAnswerBtn: string;
  // Stage 3: Round Review
  roundResultTitle: (curr: number, total: number) => string;
  verdictLabel: string;
  outOf100: string;
  metricAccuracy: string;
  metricArchitecture: string;
  metricSpeed: string;
  metricCommunication: string;
  metricResilience: string;
  keyStrengthsTitle: string;
  gapsTitle: string;
  staffAnswerTitle: string;
  nextRoundBtn: string;
  viewScorecardBtn: string;
  // Stage 4: Finished
  assessmentPassedBadge: string;
  finishedTitle: string;
  finishedSubtitle: string;
  tryAnotherTrackBtn: string;
  launchCopilotBtn: string;
  footerText: string;
  // Toasts
  voiceNotSupported: string;
  voiceListeningToast: string;
  emptyAnswerWarning: string;
  sessionCreateError: string;
  serverConnectError: string;
  evalReceiveError: string;
  evalGeneralError: string;
  scorecardFinalizedSuccess: string;
  scorecardFinalizeError: string;
  reportCreateError: string;
  scorecardGenerateError?: string;
  scorecardConnectionError?: string;
  subHeaderLabel?: string;
  heroBadge?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  modePresets?: string;
  modeVacancy?: string;
  candidateNameLabel?: string;
  levelLabel?: string;
  selectTrackHeading?: string;
  startingArena?: string;
  startArenaButton?: string;
  vacancyHeading?: string;
}

export const ARENA_I18N: Record<SupportedLocale, ArenaI18n> = {
  ua: {
    headerBackTitle: "Назад до інтерв'ю копілота",
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: '3D Scorecard Simulator',
    navHome: 'Головна',
    navMock: 'Mock Тренажер',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Вимкнути голос інтервʼюера',
    unmuteInterviewer: 'Увімкнути голос інтервʼюера',
    silenceNarrator: 'Заглушити диктора',
    narratorSpeaking: 'Диктор розповідає...',
    narratorMuted: 'Диктор вимкнений',
    narratorPlay: 'Озвучити запитання',
    setupBadge: 'Пісочниця технічних співбесід',
    setupTitle: 'Отримай свій верифікований 3D Скоркард',
    setupSubtitle: 'Пройди 6 раундів (5 бліц-питань + 1 архітектурний кейс). ШІ оцінить твою швидкість, технічну глибину та мислення, створивши інтерактивну 3D-картку для твого LinkedIn.',
    nameLabel: "Ваше ім'я або нікнейм (для Скоркарду):",
    namePlaceholder: 'Наприклад: Alex K., Senior Developer',
    step1TrackLabel: '1. Оберіть інженерний трек:',
    step2LevelLabel: '2. Оберіть цільовий грейд:',
    startBtn: 'РОЗПОЧАТИ АРЕНУ СПІВБЕСІДИ →',
    generatingQuestions: 'ГЕНЕРУЮ ЗАПИТАННЯ АРЕНИ...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Компонентна архітектура, Server Components, Web Vitals, оптимізація рендеру, стан та CSS-системи.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'ACID транзакції, блокування в базах даних, Redis кешування, захист API, черги та безпека.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architecture',
        icon: '🏛️',
        badge: 'Microservices & Scalability',
        description: 'Шардування баз даних, черги Kafka/RabbitMQ, High Availability, відмовостійкість і балансування.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Middle', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `РАУНД ${curr} / ${total}`,
    archCaseBadge: '🏛️ АРХІТЕКТУРНИЙ КЕЙС',
    techBlitzBadge: '⚡ ТЕХНІЧНИЙ БЛІЦ',
    answerTimerLabel: (sec) => `Таймер відповіді: ${sec}с`,
    topicLabel: 'Тема:',
    replayQuestionAudio: 'Озвучити запитання ще раз',
    hintLabel: 'Підказка до відповіді:',
    candidateAnswerLabel: 'Ваша відповідь (голосом або текстом):',
    micListening: '🎙️ Слухаємо вашу відповідь...',
    micStop: 'Зупинити мікрофон',
    micDictate: 'Диктувати голосом',
    answerPlaceholder: 'Поясніть логіку, наведіть конкретні приклади, вкажіть на можливі trade-offs...',
    thinkingSpeedHint: '⏱️ Швидкість відповіді впливає на критерій «Швидкість мислення»',
    evaluatingAnswer: 'ОЦІНЮЮ ВІДПОВІДЬ (GEMINI)...',
    submitAnswerBtn: 'ОЦІНИТИ ВІДПОВІДЬ →',
    roundResultTitle: (curr, total) => `Результат раунду ${curr} з ${total}`,
    verdictLabel: 'Вердикт:',
    outOf100: 'з 100',
    metricAccuracy: 'Точність',
    metricArchitecture: 'Архітектура',
    metricSpeed: 'Швидкість',
    metricCommunication: 'Комунікація',
    metricResilience: 'Стресостійкість',
    keyStrengthsTitle: 'Що було правильно:',
    gapsTitle: 'Що упущено або можна покращити:',
    staffAnswerTitle: 'Еталонна відповідь Staff Engineer:',
    nextRoundBtn: 'НАСТУПНИЙ РАУНД →',
    viewScorecardBtn: 'ПЕРЕГЛЯНУТИ 3D СКОРКАРД 🏆',
    assessmentPassedBadge: 'Оцінку успішно пройдено',
    finishedTitle: 'Твій персональний 3D Скоркард',
    finishedSubtitle: 'Рухайте мишкою або пальцем по картці для 3D-голографічного ефекту.',
    tryAnotherTrackBtn: 'Пройти інший трек',
    launchCopilotBtn: "ПЕРЕЙТИ ДО ЖИВОГО ІНТЕРВ'Ю-КОПІЛОТА",
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Голосове введення браузера не підтримується. Ви можете вводити відповідь текстом.',
    voiceListeningToast: '🎙️ Слухаємо вашу відповідь...',
    emptyAnswerWarning: 'Будь ласка, озвучте або напишіть відповідь перед надсиланням.',
    sessionCreateError: 'Не вдалося створити сесію арени.',
    serverConnectError: 'Помилка підключення до сервера арени.',
    evalReceiveError: 'Не вдалося отримати оцінку.',
    evalGeneralError: 'Помилка оцінювання.',
    scorecardFinalizedSuccess: '🎉 Вітаємо! Ваш 3D Скоркард готовий!',
    scorecardFinalizeError: 'Помилка фіналізації скоркарду.',
    reportCreateError: 'Помилка створення фінального звіту.',
  },

  en: {
    headerBackTitle: 'Back to interview copilot',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: '3D Scorecard Simulator',
    navHome: 'Home',
    navMock: 'Mock Simulator',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Mute interviewer voice',
    unmuteInterviewer: 'Unmute interviewer voice',
    silenceNarrator: 'Silence Narrator',
    narratorSpeaking: 'Narrator speaking...',
    narratorMuted: 'Narrator muted',
    narratorPlay: 'Narrate question',
    setupBadge: 'Technical Interview Sandbox',
    setupTitle: 'Earn Your Verified 3D Scorecard',
    setupSubtitle: 'Complete 6 rounds (5 rapid-fire questions + 1 architecture case). AI evaluates your speed, technical depth, and vision, generating an interactive 3D card for your LinkedIn.',
    nameLabel: 'Your name or handle (for Scorecard):',
    namePlaceholder: 'e.g. Alex K., Senior Developer',
    step1TrackLabel: '1. Choose engineering track:',
    step2LevelLabel: '2. Choose target seniority level:',
    startBtn: 'START INTERVIEW ARENA →',
    generatingQuestions: 'GENERATING ARENA QUESTIONS...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Component architecture, React 19 Server Components, Web Vitals, render optimization, state & CSS systems.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'ACID transactions, DB locking primitives, Redis caching, API resilience, background workers & security.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architecture',
        icon: '🏛️',
        badge: 'Microservices & Scalability',
        description: 'Database sharding, Kafka/RabbitMQ streams, High Availability, fault tolerance, and load balancing.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Middle', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `ROUND ${curr} / ${total}`,
    archCaseBadge: '🏛️ ARCHITECTURE CASE',
    techBlitzBadge: '⚡ TECHNICAL BLITZ',
    answerTimerLabel: (sec) => `Answer Timer: ${sec}s`,
    topicLabel: 'Topic:',
    replayQuestionAudio: 'Replay question audio',
    hintLabel: 'Hint:',
    candidateAnswerLabel: 'Your Answer (voice or text):',
    micListening: '🎙️ Listening to your answer...',
    micStop: 'Stop Mic',
    micDictate: 'Dictate with Voice',
    answerPlaceholder: 'Explain your reasoning, cite real-world patterns, and discuss trade-offs...',
    thinkingSpeedHint: '⏱️ Latency directly impacts your Thinking Speed rating',
    evaluatingAnswer: 'EVALUATING ANSWER (GEMINI)...',
    submitAnswerBtn: 'SUBMIT ANSWER →',
    roundResultTitle: (curr, total) => `Round ${curr} of ${total} Results`,
    verdictLabel: 'Verdict:',
    outOf100: '/ 100',
    metricAccuracy: 'Accuracy',
    metricArchitecture: 'Architecture',
    metricSpeed: 'Speed',
    metricCommunication: 'Communication',
    metricResilience: 'Resilience',
    keyStrengthsTitle: 'Key Strengths:',
    gapsTitle: 'Gaps or Areas to Refine:',
    staffAnswerTitle: 'Staff Engineer Gold Standard:',
    nextRoundBtn: 'NEXT ROUND →',
    viewScorecardBtn: 'VIEW 3D SCORECARD 🏆',
    assessmentPassedBadge: 'Assessment Completed',
    finishedTitle: 'Your Verified 3D Scorecard',
    finishedSubtitle: 'Hover and move your mouse over the card for interactive 3D holographic tilt.',
    tryAnotherTrackBtn: 'Try Another Track',
    launchCopilotBtn: 'LAUNCH LIVE INTERVIEW COPILOT',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Browser voice recognition not supported. You can type your answers manually.',
    voiceListeningToast: '🎙️ Listening to your answer...',
    emptyAnswerWarning: 'Please speak or write an answer before submitting.',
    sessionCreateError: 'Failed to create arena session.',
    serverConnectError: 'Failed to connect to arena server.',
    evalReceiveError: 'Failed to receive evaluation.',
    evalGeneralError: 'Evaluation error.',
    scorecardFinalizedSuccess: '🎉 Congratulations! Your 3D Scorecard is ready!',
    scorecardFinalizeError: 'Error finalizing scorecard.',
    reportCreateError: 'Error creating final report.',
  },

  pl: {
    headerBackTitle: 'Powrót do copilota rozmów',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: 'Symulator Karty Wyników 3D',
    navHome: 'Start',
    navMock: 'Symulator Mock',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Wycisz głos rekrutera',
    unmuteInterviewer: 'Włącz głos rekrutera',
    silenceNarrator: 'Wycisz lektora',
    narratorSpeaking: 'Lektor czyta...',
    narratorMuted: 'Lektor wyłączony',
    narratorPlay: 'Odtwórz pytanie',
    setupBadge: 'Piaskownica Rozmów Technicznych',
    setupTitle: 'Zdobądź Zweryfikowaną Kartę Wyników 3D',
    setupSubtitle: 'Przejdź 6 rund (5 pytań błyskawicznych + 1 case architektoniczny). AI oceni Twoją szybkość, wiedzę i myślenie inżynierskie, generując kartę 3D na LinkedIn.',
    nameLabel: 'Twoje imię lub nick (do Karty Wyników):',
    namePlaceholder: 'Np.: Alex K., Senior Developer',
    step1TrackLabel: '1. Wybierz ścieżkę inżynieryjną:',
    step2LevelLabel: '2. Wybierz poziom docelowy:',
    startBtn: 'ROZPOCZNIJ ARENĘ ROZMOWY →',
    generatingQuestions: 'GENEROWANIE PYTAŃ ARENY...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Architektura komponentów, React 19 Server Components, Web Vitals, optymalizacja renderowania, stan i CSS.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'Transakcje ACID, blokady w bazach danych, Redis cache, odporność API, kolejki zadań i bezpieczeństwo.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architektura',
        icon: '🏛️',
        badge: 'Mikrousługi i Skalowalność',
        description: 'Shardowanie baz danych, strumienie Kafka/RabbitMQ, High Availability, odporność na awarie i load balancing.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Middle', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `RUNDA ${curr} / ${total}`,
    archCaseBadge: '🏛️ CASE ARCHITEKTONICZNY',
    techBlitzBadge: '⚡ BLITZ TECHNICZNY',
    answerTimerLabel: (sec) => `Czas odpowiedzi: ${sec}s`,
    topicLabel: 'Temat:',
    replayQuestionAudio: 'Odtwórz pytanie ponownie',
    hintLabel: 'Podpowiedź do odpowiedzi:',
    candidateAnswerLabel: 'Twoja odpowiedź (głosem lub tekstem):',
    micListening: '🎙️ Słuchamy Twojej odpowiedzi...',
    micStop: 'Zatrzymaj mikrofon',
    micDictate: 'Dyktuj głosem',
    answerPlaceholder: 'Wyjaśnij swój tok rozumowania, przytocz wzorce architektoniczne i kompromisy (trade-offs)...',
    thinkingSpeedHint: '⏱️ Szybkość odpowiedzi bezpośrednio wpływa na ocenę szybkości myślenia',
    evaluatingAnswer: 'OCENIANIE ODPOWIEDZI (GEMINI)...',
    submitAnswerBtn: 'PRZEŚLIJ ODPOWIEDŹ →',
    roundResultTitle: (curr, total) => `Wynik rundy ${curr} z ${total}`,
    verdictLabel: 'Werdykt:',
    outOf100: '/ 100',
    metricAccuracy: 'Dokładność',
    metricArchitecture: 'Architektura',
    metricSpeed: 'Szybkość',
    metricCommunication: 'Komunikacja',
    metricResilience: 'Odporność na stres',
    keyStrengthsTitle: 'Mocne strony:',
    gapsTitle: 'Braki lub obszary do poprawy:',
    staffAnswerTitle: 'Wzorcowa odpowiedź Staff Engineera:',
    nextRoundBtn: 'NASTĘPNA RUNDA →',
    viewScorecardBtn: 'ZOBACZ KARTĘ WYNIKÓW 3D 🏆',
    assessmentPassedBadge: 'Ocena zakończona sukcesem',
    finishedTitle: 'Twoja Zweryfikowana Karta Wyników 3D',
    finishedSubtitle: 'Poruszaj kursorem po karcie, aby zobaczyć interaktywny efekt holograficzny 3D.',
    tryAnotherTrackBtn: 'Wypróbuj inną ścieżkę',
    launchCopilotBtn: 'URUCHOM LIVE INTERVIEW COPILOT',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Rozpoznawanie mowy nie jest obsługiwane w Twojej przeglądarce. Wpisz odpowiedź ręcznie.',
    voiceListeningToast: '🎙️ Słuchamy Twojej odpowiedzi...',
    emptyAnswerWarning: 'Przekaż lub wpisz odpowiedź przed jej wysłaniem.',
    sessionCreateError: 'Nie udało się utworzyć sesji areny.',
    serverConnectError: 'Błąd połączenia z serwerem areny.',
    evalReceiveError: 'Nie udało się pobrać oceny.',
    evalGeneralError: 'Błąd podczas ewaluacji odpowiedzi.',
    scorecardFinalizedSuccess: '🎉 Gratulacje! Twoja Karta Wyników 3D jest gotowa!',
    scorecardFinalizeError: 'Błąd podczas finalizowania karty wyników.',
    reportCreateError: 'Błąd podczas tworzenia raportu końcowego.',
  },

  de: {
    headerBackTitle: 'Zurück zum Interview-Copilot',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: '3D-Scorecard-Simulator',
    navHome: 'Startseite',
    navMock: 'Mock-Simulator',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Interviewer-Stimme stummschalten',
    unmuteInterviewer: 'Interviewer-Stimme einschalten',
    silenceNarrator: 'Sprecher stummschalten',
    narratorSpeaking: 'Sprecher liest vor...',
    narratorMuted: 'Sprecher stummgeschaltet',
    narratorPlay: 'Frage vorlesen',
    setupBadge: 'Technik-Interview Sandbox',
    setupTitle: 'Hol dir deine verifizierte 3D-Scorecard',
    setupSubtitle: 'Absolviere 6 Runden (5 Schnellfragen + 1 Architektur-Case). KI bewertet dein Tempo, deine Tiefe und dein Denken für deine interaktive LinkedIn-Karte.',
    nameLabel: 'Dein Name oder Nickname (für die Scorecard):',
    namePlaceholder: 'Z.B.: Alex K., Senior Developer',
    step1TrackLabel: '1. Wähle deinen Engineering-Track:',
    step2LevelLabel: '2. Wähle dein Senioritätslevel:',
    startBtn: 'INTERVIEW-ARENA STARTEN →',
    generatingQuestions: 'ARENA-FRAGEN WERDEN GENERIERT...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Komponentenarchitektur, React 19 Server Components, Web Vitals, Render-Optimierung, State und CSS.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'ACID-Transaktionen, DB-Locking, Redis-Caching, API-Resilienz, Worker-Queues und Absicherung.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architektur',
        icon: '🏛️',
        badge: 'Microservices & Skalierbarkeit',
        description: 'Datenbank-Sharding, Kafka/RabbitMQ-Streams, Hochverfügbarkeit, Fehlertoleranz und Lastverteilung.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Middle', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `RUNDE ${curr} / ${total}`,
    archCaseBadge: '🏛️ ARCHITEKTUR-FALL',
    techBlitzBadge: '⚡ TECHNIK-BLITZ',
    answerTimerLabel: (sec) => `Antwort-Timer: ${sec}s`,
    topicLabel: 'Thema:',
    replayQuestionAudio: 'Frage erneut vorlesen',
    hintLabel: 'Hinweis zur Antwort:',
    candidateAnswerLabel: 'Deine Antwort (Sprache oder Text):',
    micListening: '🎙️ Wir hören dir zu...',
    micStop: 'Mikrofon stoppen',
    micDictate: 'Per Sprache diktieren',
    answerPlaceholder: 'Erkläre deine Logik, nenne reale Patterns und diskutiere Trade-offs...',
    thinkingSpeedHint: '⏱️ Deine Antwortlatenz beeinflusst direkt die Denkgeschwindigkeits-Bewertung',
    evaluatingAnswer: 'ANTWORT WIRD GEPRÜFT (GEMINI)...',
    submitAnswerBtn: 'ANTWORT ABSENDEN →',
    roundResultTitle: (curr, total) => `Ergebnis von Runde ${curr} von ${total}`,
    verdictLabel: 'Urteil:',
    outOf100: '/ 100',
    metricAccuracy: 'Genauigkeit',
    metricArchitecture: 'Architektur',
    metricSpeed: 'Geschwindigkeit',
    metricCommunication: 'Kommunikation',
    metricResilience: 'Belastbarkeit',
    keyStrengthsTitle: 'Wichtigste Stärken:',
    gapsTitle: 'Lücken oder Verbesserungspotenziale:',
    staffAnswerTitle: 'Staff Engineer Referenz-Antwort:',
    nextRoundBtn: 'NÄCHSTE RUNDE →',
    viewScorecardBtn: '3D-SCORECARD ANSEHEN 🏆',
    assessmentPassedBadge: 'Bewertung erfolgreich abgeschlossen',
    finishedTitle: 'Deine verifizierte 3D-Scorecard',
    finishedSubtitle: 'Bewege den Cursor über die Karte für den interaktiven 3D-Hologramm-Effekt.',
    tryAnotherTrackBtn: 'Anderen Track ausprobieren',
    launchCopilotBtn: 'LIVE-INTERVIEW-COPILOT STARTEN',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Spracherkennung wird vom Browser nicht unterstützt. Tippe die Antwort manuell ein.',
    voiceListeningToast: '🎙️ Wir hören dir zu...',
    emptyAnswerWarning: 'Bitte antworte per Sprache oder Text vor dem Absenden.',
    sessionCreateError: 'Arena-Sitzung konnte nicht erstellt werden.',
    serverConnectError: 'Verbindungsfehler zum Arena-Server.',
    evalReceiveError: 'Bewertung konnte nicht empfangen werden.',
    evalGeneralError: 'Fehler bei der Auswertung.',
    scorecardFinalizedSuccess: '🎉 Glückwunsch! Deine 3D-Scorecard ist fertig!',
    scorecardFinalizeError: 'Fehler beim Finalisieren der Scorecard.',
    reportCreateError: 'Fehler beim Erstellen des Abschlussberichts.',
  },

  fr: {
    headerBackTitle: "Retour au copilote d'entretien",
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: 'Simulateur de Scorecard 3D',
    navHome: 'Accueil',
    navMock: 'Simulateur Blanc',
    navCopilot: 'Copilot →',
    muteInterviewer: "Couper la voix de l'interviewer",
    unmuteInterviewer: "Activer la voix de l'interviewer",
    silenceNarrator: 'Couper le narrateur',
    narratorSpeaking: 'Le narrateur lit...',
    narratorMuted: 'Narrateur en sourdine',
    narratorPlay: 'Lire la question',
    setupBadge: "Bac à Sable d'Entretiens Techniques",
    setupTitle: 'Obtenez Votre Scorecard 3D Vérifiée',
    setupSubtitle: 'Passez 6 manches (5 questions éclair + 1 cas architecture). L’IA évalue votre rapidité, votre profondeur technique et votre vision pour générer une carte LinkedIn 3D.',
    nameLabel: 'Votre nom ou pseudo (pour la Scorecard) :',
    namePlaceholder: 'Ex. : Alex K., Développeur Senior',
    step1TrackLabel: '1. Choisissez votre filière technique :',
    step2LevelLabel: '2. Choisissez votre niveau ciblé :',
    startBtn: "DÉMARRER L'ARÈNE D'ENTRETIEN →",
    generatingQuestions: 'GÉNÉRATION DES QUESTIONS EN COURS...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Architecture des composants, Server Components React 19, Web Vitals, optimisation du rendu, état et CSS.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'Transactions ACID, verrous de bases de données, cache Redis, résilience des API, files et sécurité.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architecture',
        icon: '🏛️',
        badge: 'Microservices et Scalabilité',
        description: 'Sharding de base de données, flux Kafka/RabbitMQ, haute disponibilité, tolérance aux pannes et équilibrage.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Confirmé', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `MANCHE ${curr} / ${total}`,
    archCaseBadge: '🏛️ CAS ARCHITECTURE',
    techBlitzBadge: '⚡ BLITZ TECHNIQUE',
    answerTimerLabel: (sec) => `Chronomètre : ${sec}s`,
    topicLabel: 'Sujet :',
    replayQuestionAudio: 'Réécouter la question',
    hintLabel: 'Indice de réponse :',
    candidateAnswerLabel: 'Votre réponse (voix ou texte) :',
    micListening: '🎙️ Écoute de votre réponse...',
    micStop: 'Arrêter le micro',
    micDictate: 'Dicter à la voix',
    answerPlaceholder: 'Expliquez votre raisonnement, citez des modèles réels et discutez des compromis (trade-offs)...',
    thinkingSpeedHint: '⏱️ La latence influence directement votre note de vitesse de réflexion',
    evaluatingAnswer: 'ÉVALUATION EN COURS (GEMINI)...',
    submitAnswerBtn: 'SOUMETTRE LA RÉPONSE →',
    roundResultTitle: (curr, total) => `Résultat de la manche ${curr} sur ${total}`,
    verdictLabel: 'Verdict :',
    outOf100: '/ 100',
    metricAccuracy: 'Précision',
    metricArchitecture: 'Architecture',
    metricSpeed: 'Vitesse',
    metricCommunication: 'Communication',
    metricResilience: 'Résilience au stress',
    keyStrengthsTitle: 'Points forts :',
    gapsTitle: 'Lacunes ou points à perfectionner :',
    staffAnswerTitle: 'Réponse modèle du Staff Engineer :',
    nextRoundBtn: 'MANCHE SUIVANTE →',
    viewScorecardBtn: 'VOIR LA SCORECARD 3D 🏆',
    assessmentPassedBadge: 'Évaluation réussie',
    finishedTitle: 'Votre Scorecard 3D Vérifiée',
    finishedSubtitle: 'Survolez la carte avec votre souris pour apprécier l’effet holographique 3D interactif.',
    tryAnotherTrackBtn: 'Essayer une autre filière',
    launchCopilotBtn: "LANCER LE COPILOTE D'ENTRETIEN EN DIRECT",
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'La reconnaissance vocale n’est pas gérée par votre navigateur. Saisissez votre réponse au clavier.',
    voiceListeningToast: '🎙️ Écoute de votre réponse...',
    emptyAnswerWarning: 'Veuillez dicter ou écrire une réponse avant de valider.',
    sessionCreateError: 'Impossible d’initialiser la session de l’arène.',
    serverConnectError: 'Erreur de connexion au serveur de l’arène.',
    evalReceiveError: 'Impossible de récupérer l’évaluation.',
    evalGeneralError: 'Erreur lors de l’évaluation de la réponse.',
    scorecardFinalizedSuccess: '🎉 Félicitations ! Votre Scorecard 3D est prête !',
    scorecardFinalizeError: 'Erreur lors de la finalisation de la scorecard.',
    reportCreateError: 'Erreur lors de la génération du rapport final.',
  },

  es: {
    headerBackTitle: 'Volver al copiloto de entrevistas',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: 'Simulador de Scorecard 3D',
    navHome: 'Inicio',
    navMock: 'Simulador Mock',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Silenciar voz del entrevistador',
    unmuteInterviewer: 'Activar voz del entrevistador',
    silenceNarrator: 'Silenciar narrador',
    narratorSpeaking: 'El narrador está leyendo...',
    narratorMuted: 'Narrador silenciado',
    narratorPlay: 'Reproducir pregunta',
    setupBadge: 'Laboratorio de Entrevistas Técnicas',
    setupTitle: 'Obtén tu Scorecard 3D Verificada',
    setupSubtitle: 'Completa 6 rondas (5 preguntas rápidas + 1 caso de arquitectura). La IA califica tu velocidad, profundidad técnica y visión para crear una tarjeta interactiva para LinkedIn.',
    nameLabel: 'Tu nombre o usuario (para la Scorecard):',
    namePlaceholder: 'Ej.: Alex K., Senior Developer',
    step1TrackLabel: '1. Elige tu especialidad de ingeniería:',
    step2LevelLabel: '2. Elige tu nivel de experiencia:',
    startBtn: 'INICIAR ARENA DE ENTREVISTA →',
    generatingQuestions: 'GENERANDO PREGUNTAS DE LA ARENA...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Arquitectura de componentes, React 19 Server Components, Web Vitals, optimización de render, estado y CSS.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'Transacciones ACID, bloqueos en base de datos, caché Redis, resiliencia en APIs, colas y seguridad.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Arquitectura',
        icon: '🏛️',
        badge: 'Microservicios y Escalabilidad',
        description: 'Sharding de base de datos, streams de Kafka/RabbitMQ, alta disponibilidad, tolerancia a fallos y balanceo.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Middle', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `RONDA ${curr} / ${total}`,
    archCaseBadge: '🏛️ CASO DE ARQUITECTURA',
    techBlitzBadge: '⚡ BLITZ TÉCNICO',
    answerTimerLabel: (sec) => `Tiempo de respuesta: ${sec}s`,
    topicLabel: 'Tema:',
    replayQuestionAudio: 'Escuchar la pregunta de nuevo',
    hintLabel: 'Pista para responder:',
    candidateAnswerLabel: 'Tu respuesta (voz o texto):',
    micListening: '🎙️ Escuchando tu respuesta...',
    micStop: 'Detener micrófono',
    micDictate: 'Dictar por voz',
    answerPlaceholder: 'Explica tu lógica, cita patrones reales y analiza los trade-offs...',
    thinkingSpeedHint: '⏱️ Tu rapidez influye directamente en la métrica de Velocidad de Pensamiento',
    evaluatingAnswer: 'EVALUANDO RESPUESTA (GEMINI)...',
    submitAnswerBtn: 'ENVIAR RESPUESTA →',
    roundResultTitle: (curr, total) => `Resultado de la ronda ${curr} de ${total}`,
    verdictLabel: 'Veredicto:',
    outOf100: '/ 100',
    metricAccuracy: 'Precisión',
    metricArchitecture: 'Arquitectura',
    metricSpeed: 'Velocidad',
    metricCommunication: 'Comunicación',
    metricResilience: 'Resiliencia al estrés',
    keyStrengthsTitle: 'Puntos fuertes:',
    gapsTitle: 'Áreas de mejora o aspectos omitidos:',
    staffAnswerTitle: 'Respuesta modelo de Staff Engineer:',
    nextRoundBtn: 'SIGUIENTE RONDA →',
    viewScorecardBtn: 'VER SCORECARD 3D 🏆',
    assessmentPassedBadge: 'Evaluación completada con éxito',
    finishedTitle: 'Tu Scorecard 3D Verificada',
    finishedSubtitle: 'Mueve el cursor sobre la tarjeta para disfrutar del efecto holográfico 3D.',
    tryAnotherTrackBtn: 'Probar otra especialidad',
    launchCopilotBtn: 'LANZAR COPILOTO EN VIVO',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'El reconocimiento de voz no está soportado en tu navegador. Puedes escribir tu respuesta.',
    voiceListeningToast: '🎙️ Escuchando tu respuesta...',
    emptyAnswerWarning: 'Por favor, dicta o escribe una respuesta antes de enviarla.',
    sessionCreateError: 'No se pudo crear la sesión de la arena.',
    serverConnectError: 'Error al conectar con el servidor de la arena.',
    evalReceiveError: 'No se pudo recibir la evaluación.',
    evalGeneralError: 'Error al evaluar la respuesta.',
    scorecardFinalizedSuccess: '🎉 ¡Felicidades! ¡Tu Scorecard 3D está lista!',
    scorecardFinalizeError: 'Error al finalizar la scorecard.',
    reportCreateError: 'Error al crear el informe final.',
  },

  pt: {
    headerBackTitle: 'Voltar ao copiloto de entrevistas',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: 'Simulador de Scorecard 3D',
    navHome: 'Início',
    navMock: 'Simulador Mock',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Mutar voz do entrevistador',
    unmuteInterviewer: 'Ativar voz do entrevistador',
    silenceNarrator: 'Silenciar narrador',
    narratorSpeaking: 'O narrador está lendo...',
    narratorMuted: 'Narrador silenciado',
    narratorPlay: 'Ler pergunta',
    setupBadge: 'Laboratório de Entrevistas Técnicas',
    setupTitle: 'Conquiste seu Scorecard 3D Verificado',
    setupSubtitle: 'Conclua 6 rodadas (5 perguntas rápidas + 1 caso de arquitetura). A IA avalia sua velocidade, domínio técnico e clareza, gerando um cartão 3D para seu LinkedIn.',
    nameLabel: 'Seu nome ou apelido (para o Scorecard):',
    namePlaceholder: 'Ex.: Alex K., Senior Developer',
    step1TrackLabel: '1. Escolha a trilha de engenharia:',
    step2LevelLabel: '2. Escolha o nível de senioridade pretendido:',
    startBtn: 'INICIAR ARENA DE ENTREVISTA →',
    generatingQuestions: 'GERANDO PERGUNTAS DA ARENA...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Arquitetura de componentes, React 19 Server Components, Web Vitals, otimização de renderização, estado e CSS.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'Transações ACID, locks em bancos de dados, cache Redis, resiliência de API, filas e segurança.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Arquitetura',
        icon: '🏛️',
        badge: 'Microsserviços e Escalabilidade',
        description: 'Sharding de banco de dados, fluxos Kafka/RabbitMQ, High Availability, tolerância a falhas e balanceamento.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Pleno', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `RODADA ${curr} / ${total}`,
    archCaseBadge: '🏛️ CASO DE ARQUITETURA',
    techBlitzBadge: '⚡ BLITZ TÉCNICO',
    answerTimerLabel: (sec) => `Cronômetro: ${sec}s`,
    topicLabel: 'Tópico:',
    replayQuestionAudio: 'Ouvir pergunta novamente',
    hintLabel: 'Dica para a resposta:',
    candidateAnswerLabel: 'Sua resposta (voz ou texto):',
    micListening: '🎙️ Ouvindo sua resposta...',
    micStop: 'Parar microfone',
    micDictate: 'Ditar por voz',
    answerPlaceholder: 'Explique seu raciocínio, cite padrões reais e discuta os trade-offs...',
    thinkingSpeedHint: '⏱️ A agilidade influencia diretamente sua métrica de Velocidade de Raciocínio',
    evaluatingAnswer: 'AVALIANDO RESPOSTA (GEMINI)...',
    submitAnswerBtn: 'ENVIAR RESPOSTA →',
    roundResultTitle: (curr, total) => `Resultado da rodada ${curr} de ${total}`,
    verdictLabel: 'Veredito:',
    outOf100: '/ 100',
    metricAccuracy: 'Precisão',
    metricArchitecture: 'Arquitetura',
    metricSpeed: 'Velocidade',
    metricCommunication: 'Comunicação',
    metricResilience: 'Resiliência ao estresse',
    keyStrengthsTitle: 'Pontos fortes:',
    gapsTitle: 'Lacunas ou pontos a melhorar:',
    staffAnswerTitle: 'Resposta padrão Staff Engineer:',
    nextRoundBtn: 'PRÓXIMA RODADA →',
    viewScorecardBtn: 'VER SCORECARD 3D 🏆',
    assessmentPassedBadge: 'Avaliação concluída com sucesso',
    finishedTitle: 'Seu Scorecard 3D Verificado',
    finishedSubtitle: 'Passe o mouse sobre o cartão para ver o efeito holográfico 3D.',
    tryAnotherTrackBtn: 'Tentar outra trilha',
    launchCopilotBtn: 'ABRIR COPILOTO AO VIVO',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Reconhecimento de voz não suportado pelo seu navegador. Digite sua resposta manualmente.',
    voiceListeningToast: '🎙️ Ouvindo sua resposta...',
    emptyAnswerWarning: 'Por favor, fale ou digite uma resposta antes de enviar.',
    sessionCreateError: 'Não foi possível criar a sessão da arena.',
    serverConnectError: 'Erro de conexão com o servidor da arena.',
    evalReceiveError: 'Não foi possível obter a avaliação.',
    evalGeneralError: 'Erro na avaliação da resposta.',
    scorecardFinalizedSuccess: '🎉 Parabéns! Seu Scorecard 3D está pronto!',
    scorecardFinalizeError: 'Erro ao finalizar o scorecard.',
    reportCreateError: 'Erro ao gerar o relatório final.',
  },

  it: {
    headerBackTitle: 'Torna al copilot di intervista',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: 'Simulatore Scorecard 3D',
    navHome: 'Home',
    navMock: 'Simulatore Mock',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Disattiva voce intervistatore',
    unmuteInterviewer: 'Attiva voce intervistatore',
    silenceNarrator: 'Silenzia narratore',
    narratorSpeaking: 'Il narratore sta leggendo...',
    narratorMuted: 'Narratore disattivato',
    narratorPlay: 'Ascolta la domanda',
    setupBadge: 'Sandbox per Colloqui Tecnici',
    setupTitle: 'Ottieni la tua Scorecard 3D Verificata',
    setupSubtitle: 'Completa 6 round (5 domande veloci + 1 caso di architettura). L’IA valuta velocità, profondità tecnica e visione, creando una card 3D per LinkedIn.',
    nameLabel: 'Il tuo nome o nickname (per la Scorecard):',
    namePlaceholder: 'Es.: Alex K., Senior Developer',
    step1TrackLabel: '1. Scegli il track ingegneristico:',
    step2LevelLabel: '2. Scegli il livello di seniority desiderato:',
    startBtn: 'INIZIA ARENA DI COLLOQUIO →',
    generatingQuestions: 'GENERAZIONE DELLE DOMANDE...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Architettura dei componenti, Server Components React 19, Web Vitals, ottimizzazione del render, stato e CSS.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'Transazioni ACID, lock sul database, cache Redis, resilienza API, code di worker e sicurezza.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architettura',
        icon: '🏛️',
        badge: 'Microservizi e Scalabilità',
        description: 'Sharding database, stream Kafka/RabbitMQ, High Availability, fault tolerance e bilanciamento del carico.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Middle', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `ROUND ${curr} / ${total}`,
    archCaseBadge: '🏛️ CASO DI ARCHITETTURA',
    techBlitzBadge: '⚡ BLITZ TECNICO',
    answerTimerLabel: (sec) => `Timer risposta: ${sec}s`,
    topicLabel: 'Argomento:',
    replayQuestionAudio: 'Riascolta la domanda',
    hintLabel: 'Suggerimento per la risposta:',
    candidateAnswerLabel: 'La tua risposta (a voce o testo):',
    micListening: '🎙️ Ascolto della risposta...',
    micStop: 'Ferma microfono',
    micDictate: 'Detta a voce',
    answerPlaceholder: 'Spiega il tuo ragionamento, cita pattern reali e discuti i trade-off...',
    thinkingSpeedHint: '⏱️ La prontezza influisce direttamente sul punteggio di Velocità di Pensiero',
    evaluatingAnswer: 'VALUTAZIONE IN CORSO (GEMINI)...',
    submitAnswerBtn: 'INVIA RISPOSTA →',
    roundResultTitle: (curr, total) => `Risultato round ${curr} di ${total}`,
    verdictLabel: 'Verdetto:',
    outOf100: '/ 100',
    metricAccuracy: 'Accuratezza',
    metricArchitecture: 'Architettura',
    metricSpeed: 'Velocità',
    metricCommunication: 'Comunicazione',
    metricResilience: 'Resilienza allo stress',
    keyStrengthsTitle: 'Punti di forza:',
    gapsTitle: 'Aree da migliorare o aspetti tralasciati:',
    staffAnswerTitle: 'Risposta modello dello Staff Engineer:',
    nextRoundBtn: 'PROSSIMO ROUND →',
    viewScorecardBtn: 'GUARDA SCORECARD 3D 🏆',
    assessmentPassedBadge: 'Valutazione superata con successo',
    finishedTitle: 'La tua Scorecard 3D Verificata',
    finishedSubtitle: 'Muovi il cursore sopra la card per visualizzare l’effetto olografico 3D.',
    tryAnotherTrackBtn: 'Prova un altro percorso',
    launchCopilotBtn: 'APRI IL COPILOTA IN TEMPO REALE',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Riconoscimento vocale non supportato dal tuo browser. Scrivi la risposta manualmente.',
    voiceListeningToast: '🎙️ Ascolto della risposta...',
    emptyAnswerWarning: 'Per favore, esprimi o scrivi una risposta prima di inviare.',
    sessionCreateError: 'Impossibile avviare la sessione nell’arena.',
    serverConnectError: 'Errore di connessione con il server dell’arena.',
    evalReceiveError: 'Impossibile ricevere la valutazione.',
    evalGeneralError: 'Errore durante la valutazione.',
    scorecardFinalizedSuccess: '🎉 Congratulazioni! La tua Scorecard 3D è pronta!',
    scorecardFinalizeError: 'Errore nella finalizzazione della scorecard.',
    reportCreateError: 'Errore nella generazione del report finale.',
  },

  cs: {
    headerBackTitle: 'Zpět k asistentovi pohovorů',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: '3D Scorecard Simulátor',
    navHome: 'Domů',
    navMock: 'Mock Simulátor',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Ztlumit hlas tazatele',
    unmuteInterviewer: 'Zapnout hlas tazatele',
    silenceNarrator: 'Ztišit předčítajícího',
    narratorSpeaking: 'Předčítání otázky...',
    narratorMuted: 'Předčítání vypnuto',
    narratorPlay: 'Přečíst otázku',
    setupBadge: 'Pískoviště technických pohovorů',
    setupTitle: 'Získejte svou ověřenou 3D Scorecard',
    setupSubtitle: 'Absolvujte 6 kol (5 rychlých otázek + 1 architektonický case). AI zhodnotí vaši rychlost, technickou hloubku a uvažování a vytvoří 3D kartu na LinkedIn.',
    nameLabel: 'Vaše jméno nebo přezdívka (pro Scorecard):',
    namePlaceholder: 'Např.: Alex K., Senior Developer',
    step1TrackLabel: '1. Vyberte inženýrský směr:',
    step2LevelLabel: '2. Vyberte cílovou úroveň seniority:',
    startBtn: 'SPUSTIT ARENU POHOVORU →',
    generatingQuestions: 'GENEROVÁNÍ OTÁZEK PRO ARÉNU...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Komponentová architektura, React 19 Server Components, Web Vitals, optimalizace renderu, stav a CSS.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'ACID transakce, zamykání v databázích, Redis cache, odolnost API, fronty procesů a zabezpečení.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architektura',
        icon: '🏛️',
        badge: 'Mikroslužby a Škálovatelnost',
        description: 'Sharding databází, Kafka/RabbitMQ streamy, vysoká dostupnost, odolnost vůči chybám a balancování zátěže.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Medior', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `KOLO ${curr} / ${total}`,
    archCaseBadge: '🏛️ ARCHITEKTONICKÝ CASE',
    techBlitzBadge: '⚡ TECHNICKÝ BLITZ',
    answerTimerLabel: (sec) => `Časomíra odpovědi: ${sec}s`,
    topicLabel: 'Téma:',
    replayQuestionAudio: 'Znovu přehrát otázku',
    hintLabel: 'Nápověda k odpovědi:',
    candidateAnswerLabel: 'Vaše odpověď (hlasem nebo textem):',
    micListening: '🎙️ Posloucháme vaši odpověď...',
    micStop: 'Zastavit mikrofon',
    micDictate: 'Diktovat hlasem',
    answerPlaceholder: 'Vysvětlete své uvažování, uveďte reálné vzory a rozeberte kompromisy (trade-offs)...',
    thinkingSpeedHint: '⏱️ Rychlost odpovědi přímo ovlivňuje hodnocení rychlosti myšlení',
    evaluatingAnswer: 'HODNOCENÍ ODPOVĚDI (GEMINI)...',
    submitAnswerBtn: 'ODESLAT ODPOVĚĎ →',
    roundResultTitle: (curr, total) => `Výsledek kola ${curr} z ${total}`,
    verdictLabel: 'Verdikt:',
    outOf100: '/ 100',
    metricAccuracy: 'Přesnost',
    metricArchitecture: 'Architektura',
    metricSpeed: 'Rychlost',
    metricCommunication: 'Komunikace',
    metricResilience: 'Odolnost vůči stresu',
    keyStrengthsTitle: 'Silné stránky:',
    gapsTitle: 'Mezery nebo prostor pro zlepšení:',
    staffAnswerTitle: 'Vzorová odpověď Staff Engineera:',
    nextRoundBtn: 'DALŠÍ KOLO →',
    viewScorecardBtn: 'ZOBRAZIT 3D SCORECARD 🏆',
    assessmentPassedBadge: 'Hodnocení úspěšně dokončeno',
    finishedTitle: 'Vaše ověřená 3D Scorecard',
    finishedSubtitle: 'Přejeďte kurzorem přes kartu pro interaktivní 3D holografický efekt.',
    tryAnotherTrackBtn: 'Vyzkoušet jiný směr',
    launchCopilotBtn: 'SPUSTIT ŽIVÝ INTERVIEW COPILOT',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Váš prohlížeč nepodporuje rozpoznávání hlasu. Napište odpověď textem.',
    voiceListeningToast: '🎙️ Posloucháme vaši odpověď...',
    emptyAnswerWarning: 'Před odesláním prosím zadejte nebo nadiktujte odpověď.',
    sessionCreateError: 'Nepodařilo se vytvořit relaci arény.',
    serverConnectError: 'Chyba připojení k serveru arény.',
    evalReceiveError: 'Nepodařilo se získat hodnocení.',
    evalGeneralError: 'Chyba při vyhodnocení odpovědi.',
    scorecardFinalizedSuccess: '🎉 Gratulujeme! Vaše 3D Scorecard je připravena!',
    scorecardFinalizeError: 'Chyba při finalizaci scorecard.',
    reportCreateError: 'Chyba při generování závěrečné zprávy.',
  },

  nl: {
    headerBackTitle: 'Terug naar interviewcopilot',
    headerTitle: 'GHOSTBOARD ARENA',
    headerBadge: '3D Scorecard Simulator',
    navHome: 'Home',
    navMock: 'Mock Simulator',
    navCopilot: 'Copilot →',
    muteInterviewer: 'Interviewer-stem dempen',
    unmuteInterviewer: 'Interviewer-stem aanzetten',
    silenceNarrator: 'Verteller dempen',
    narratorSpeaking: 'Verteller leest voor...',
    narratorMuted: 'Verteller gedempt',
    narratorPlay: 'Vraag voorlezen',
    setupBadge: 'Technische Interview Sandbox',
    setupTitle: 'Verdien je geverifieerde 3D Scorecard',
    setupSubtitle: 'Doorloop 6 rondes (5 snelle vragen + 1 architectuurcase). AI beoordeelt je snelheid, diepgang en inzicht en bouwt een 3D-kaart voor je LinkedIn.',
    nameLabel: 'Je naam of gebruikersnaam (voor de Scorecard):',
    namePlaceholder: 'Bijv.: Alex K., Senior Developer',
    step1TrackLabel: '1. Kies een technisch leertraject:',
    step2LevelLabel: '2. Kies je beoogde ervaringsniveau:',
    startBtn: 'INTERVIEW-ARENA STARTEN →',
    generatingQuestions: 'ARENAVRAGEN WORDEN GEGENEREERD...',
    tracks: [
      {
        id: 'frontend',
        title: 'Frontend Core',
        icon: '⚛️',
        badge: 'React 19 / Next.js / TypeScript',
        description: 'Componentarchitectuur, React 19 Server Components, Web Vitals, renderoptimalisatie, state en CSS-systemen.',
        tech: ['React 19', 'Next.js App Router', 'TypeScript', 'Tailwind', 'Performance'],
      },
      {
        id: 'backend',
        title: 'Backend Engineering',
        icon: '⚡',
        badge: 'Node.js / Go / PostgreSQL',
        description: 'ACID-transacties, DB-vergrendeling, Redis-caching, API-veerkracht, achtergrondqueues en beveiliging.',
        tech: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'JWT & Auth', 'Rate Limiting'],
      },
      {
        id: 'system_design',
        title: 'System Design & Architectuur',
        icon: '🏛️',
        badge: 'Microservices & Schaalbaarheid',
        description: 'Database sharding, Kafka/RabbitMQ-streams, High Availability, fouttolerantie en load balancing.',
        tech: ['Microservices', 'Kafka', 'DB Sharding', 'Event-Driven', 'High Load'],
      },
    ],
    levels: ['Junior', 'Medior', 'Senior', 'Staff / Lead'],
    roundHeader: (curr, total) => `RONDE ${curr} / ${total}`,
    archCaseBadge: '🏛️ ARCHITECTUURCASE',
    techBlitzBadge: '⚡ TECHNISCHE BLITZ',
    answerTimerLabel: (sec) => `Antwoordtimer: ${sec}s`,
    topicLabel: 'Onderwerp:',
    replayQuestionAudio: 'Vraag opnieuw afspelen',
    hintLabel: 'Hint voor je antwoord:',
    candidateAnswerLabel: 'Jouw antwoord (stem of tekst):',
    micListening: '🎙️ We luisteren naar je antwoord...',
    micStop: 'Microfoon stoppen',
    micDictate: 'Inspreken met stem',
    answerPlaceholder: 'Licht je redenering toe, benoem reële patronen en bespreek trade-offs...',
    thinkingSpeedHint: '⏱️ Je reactietijd beïnvloedt direct je score voor Denksnelheid',
    evaluatingAnswer: 'ANTWOORD WORDT BEOORDEELD (GEMINI)...',
    submitAnswerBtn: 'ANTWOORD VERSTUREN →',
    roundResultTitle: (curr, total) => `Resultaat ronde ${curr} van ${total}`,
    verdictLabel: 'Oordeel:',
    outOf100: '/ 100',
    metricAccuracy: 'Nauwkeurigheid',
    metricArchitecture: 'Architectuur',
    metricSpeed: 'Snelheid',
    metricCommunication: 'Communicatie',
    metricResilience: 'Stressbestendigheid',
    keyStrengthsTitle: 'Sterke punten:',
    gapsTitle: 'Verbeterpunten of gemiste aspecten:',
    staffAnswerTitle: 'Modelantwoord Staff Engineer:',
    nextRoundBtn: 'VOLGENDE RONDE →',
    viewScorecardBtn: 'BEKIJK 3D SCORECARD 🏆',
    assessmentPassedBadge: 'Beoordeling succesvol afgerond',
    finishedTitle: 'Jouw Geverifieerde 3D Scorecard',
    finishedSubtitle: 'Beweeg met je muis over de kaart voor het interactieve 3D-hologram-effect.',
    tryAnotherTrackBtn: 'Ander traject proberen',
    launchCopilotBtn: 'LIVE INTERVIEW COPILOT STARTEN',
    footerText: 'Ghostboard Interview Arena • Real-time AI Evaluation Architecture',
    voiceNotSupported: 'Spraakherkenning wordt niet ondersteund door je browser. Typ je antwoord in het tekstveld.',
    voiceListeningToast: '🎙️ We luisteren naar je antwoord...',
    emptyAnswerWarning: 'Spreek of typ eerst een antwoord in voordat je het verstuurt.',
    sessionCreateError: 'Kan de arenasessie niet starten.',
    serverConnectError: 'Fout bij het verbinden met de arenaserver.',
    evalReceiveError: 'Kon de beoordeling niet ophalen.',
    evalGeneralError: 'Fout bij de beoordeling.',
    scorecardFinalizedSuccess: '🎉 Gefeliciteerd! Je 3D Scorecard is gereed!',
    scorecardFinalizeError: 'Fout bij het afronden van de scorecard.',
    reportCreateError: 'Fout bij het genereren van het eindrapport.',
  },
};

export interface ArenaUiI18n {
  vacancyEmptyWarning: string;
  vacancyGenerateError: string;
  skippedCandidateAnswer: string;
  skipEvalError: string;
  voiceSetupTooltip: string;
  muteTooltip: string;
  unmuteTooltip: string;
  vacancyPlaceholder: string;
  vacancyAnalyzing: string;
  calibrateVacancyBtn: string;
  roundCounter: (current: number, total: number) => string;
  answerTimeLabel: string;
  totalTimeLabel: string;
  skipVoiceTooltip: string;
  skipVoiceBtn: string;
  replayAudioBtn: string;
  topicPrefix: string;
  engineeringFocusPrefix: string;
  showFocusHint: string;
  yourAnswerLabel: string;
  hotkeySpace: string;
  hotkeyMic: string;
  hotkeyCtrlEnter: string;
  hotkeySubmit: string;
  stopMicBtn: string;
  voiceInputBtn: string;
  battleAnswerPlaceholder: string;
  skipRoundBtn: string;
  evaluatingBtn: string;
  submitArenaBtn: string;
  assessmentFinishedBadge: string;
  scorecardReadyTitle: string;
  scorecardReadyDesc: string;
  retryArenaBtn: string;
  enterLiveCopilotBtn: string;
  defaultCandidateFallback: string;
  copiedToast: string;
  copyLabel: string;
  copiedLabel: string;
  copyAllLabel: string;
  trapDefendedToast: string;
  trapTriggeredToast: string;
  trapEvalErrorToast: string;
  defaultPillars: [string, string, string];
  roundVerdict: (curr: number, total: number) => string;
  metrics: {
    accuracy: string;
    architecture: string;
    speed: string;
    communication: string;
    resilience: string;
  };
  questionAskedLabel: string;
  tabReview: string;
  tabBenchmark: string;
  sideBySideOn: string;
  sideBySideOff: string;
  yourSpokenAnswer: string;
  silentCandidate: string;
  whatWorked: string;
  weakSpots: string;
  idealBenchmarkTitle: string;
  phase1HookTitle: string;
  listenHookTooltip: string;
  phase2PillarsTitle: string;
  phase3ProductionTitle: string;
  trapTitle: string;
  trapDesc: string;
  hideTrapBtn: string;
  fireTrapBtn: string;
  trapQuestionLabel: string;
  probingTargetLabel: string;
  defenseInputLabel: string;
  defensePlaceholder: string;
  defenseShortcutHint: string;
  testingDefense: string;
  defendTrapBtn: string;
  recommendedCounterLabel: string;
  nextRoundProceed: string;
  generateScorecardProceed: string;
}

const EN_ARENA_UI: ArenaUiI18n = {
  vacancyEmptyWarning: 'Please paste a job description or requirements first.',
  vacancyGenerateError: 'Failed to generate arena session from job description.',
  skippedCandidateAnswer: 'Candidate skipped this question (no answer provided).',
  skipEvalError: 'Failed to evaluate skipped round.',
  voiceSetupTooltip: 'Configure AI interviewer voice',
  muteTooltip: 'Unmute audio',
  unmuteTooltip: 'Mute audio',
  vacancyPlaceholder: 'Paste job description (Senior Backend Engineer, React 19, Kafka, Highload)...',
  vacancyAnalyzing: 'Analyzing vacancy via Gemini...',
  calibrateVacancyBtn: 'Calibrate arena to vacancy →',
  roundCounter: (curr, total) => `Round ${curr} of ${total}`,
  answerTimeLabel: 'Answer time:',
  totalTimeLabel: 'Total:',
  skipVoiceTooltip: 'Skip voice narration and answer now',
  skipVoiceBtn: 'Skip Narration → Answer',
  replayAudioBtn: 'Replay Question',
  topicPrefix: 'Topic:',
  engineeringFocusPrefix: 'Engineering Focus:',
  showFocusHint: '💡 Show answer focus',
  yourAnswerLabel: 'Your Answer:',
  hotkeySpace: 'Space',
  hotkeyMic: 'microphone,',
  hotkeyCtrlEnter: 'Ctrl+Enter',
  hotkeySubmit: 'submit',
  stopMicBtn: 'Stop Microphone',
  voiceInputBtn: 'Voice Input (Space)',
  battleAnswerPlaceholder: 'Structure your answer covering architectural trade-offs, reliability, complexity, and real production cases...',
  skipRoundBtn: 'Skip round',
  evaluatingBtn: 'Evaluating answer via AI...',
  submitArenaBtn: 'Submit Answer (Ctrl+Enter)',
  assessmentFinishedBadge: 'Assessment Complete',
  scorecardReadyTitle: 'Your 3D Hologram Scorecard',
  scorecardReadyDesc: 'Verified holographic badge ready to share on LinkedIn or attach to your CV',
  retryArenaBtn: 'Take Another Run',
  enterLiveCopilotBtn: 'Open Live Copilot',
  defaultCandidateFallback: 'Candidate',
  copiedToast: 'Copied',
  copyLabel: 'Copy',
  copiedLabel: 'Copied',
  copyAllLabel: 'Copy all',
  trapDefendedToast: '🎯 Trap successfully defended!',
  trapTriggeredToast: 'Trap triggered — review the counter-defense below',
  trapEvalErrorToast: 'Failed to evaluate defense',
  defaultPillars: [
    'Architectural invariant and system reliability',
    'Thread/event-loop safety and memory optimization',
    'Failure handling with exponential backoff retries and jitter',
  ],
  roundVerdict: (curr, total) => `Round Verdict ${curr} of ${total}`,
  metrics: {
    accuracy: 'Accuracy',
    architecture: 'Architecture',
    speed: 'Speed',
    communication: 'Communication',
    resilience: 'Resilience',
  },
  questionAskedLabel: 'Question asked:',
  tabReview: '1. Your Answer',
  tabBenchmark: '2. Senior Benchmark',
  sideBySideOn: 'Side-by-Side ON',
  sideBySideOff: 'Side-by-Side',
  yourSpokenAnswer: 'Your Spoken Answer',
  silentCandidate: '(No answer provided or candidate skipped)',
  whatWorked: 'What Worked',
  weakSpots: 'Weak Spots',
  idealBenchmarkTitle: 'Ideal 3-Phase Senior Answer',
  phase1HookTitle: 'Phase 1: Spoken Opener (Hook)',
  listenHookTooltip: 'Listen to how this sounds out loud',
  phase2PillarsTitle: 'Phase 2: 3 Core Architectural Anchors',
  phase3ProductionTitle: 'Phase 3: Production Example / Code',
  trapTitle: 'Stress Drill: Follow-Up Trap',
  trapDesc: 'Test your composure under pressure against the toughest interviewer follow-up.',
  hideTrapBtn: 'Hide Trap',
  fireTrapBtn: '🎯 Fire Trap Drill',
  trapQuestionLabel: 'Interviewer Follow-Up Trap:',
  probingTargetLabel: 'Probing target:',
  defenseInputLabel: 'State your architectural defense:',
  defensePlaceholder: 'Explain how invariants hold under failure (idempotency, transactional outbox, timeouts)...',
  defenseShortcutHint: 'Ctrl + Enter to submit quickly',
  testingDefense: 'Evaluating defense...',
  defendTrapBtn: 'Defend Trap',
  recommendedCounterLabel: 'Staff Engineer Counter-Defense:',
  nextRoundProceed: 'Next Round →',
  generateScorecardProceed: 'Generate 3D Scorecard →',
};

const UA_ARENA_UI: ArenaUiI18n = {
  vacancyEmptyWarning: 'Будь ласка, вставте текст вакансії або вимоги.',
  vacancyGenerateError: 'Помилка генерації арени за вакансією.',
  skippedCandidateAnswer: 'Кандидат пропустив запитання (відповіді не надано).',
  skipEvalError: 'Помилка оцінки пропущеного питання.',
  voiceSetupTooltip: 'Налаштувати ШІ-голос інтервʼюера',
  muteTooltip: 'Увімкнути звук',
  unmuteTooltip: 'Вимкнути звук',
  vacancyPlaceholder: 'Вставте опис вакансії (Senior Backend Engineer, React 19, Kafka, Highload)...',
  vacancyAnalyzing: 'Аналіз вакансії через Gemini...',
  calibrateVacancyBtn: 'Калібрувати арену за вакансією →',
  roundCounter: (curr, total) => `Раунд ${curr} з ${total}`,
  answerTimeLabel: 'Час відповіді:',
  totalTimeLabel: 'Всього:',
  skipVoiceTooltip: 'Пропустити озвучку та перейти до відповіді',
  skipVoiceBtn: 'Пропустити озвучку → Відповідати',
  replayAudioBtn: 'Озвучити знову',
  topicPrefix: 'Тема:',
  engineeringFocusPrefix: 'Інженерний фокус:',
  showFocusHint: '💡 Показати фокус відповіді',
  yourAnswerLabel: 'Ваша відповідь:',
  hotkeySpace: 'Space',
  hotkeyMic: 'мікрофон,',
  hotkeyCtrlEnter: 'Ctrl+Enter',
  hotkeySubmit: 'відправити',
  stopMicBtn: 'Зупинити мікрофон',
  voiceInputBtn: 'Голосове введення (Space)',
  battleAnswerPlaceholder: 'Сформулюйте вашу відповідь, торкаючись архітектурних компромісів, надійності, складності та практичних кейсів...',
  skipRoundBtn: 'Пропустити раунд',
  evaluatingBtn: 'Оцінка відповіді через AI...',
  submitArenaBtn: 'Відповісти на арені (Ctrl+Enter)',
  assessmentFinishedBadge: 'Атестацію завершено',
  scorecardReadyTitle: 'Ваш 3D Hologram Scorecard',
  scorecardReadyDesc: 'Голографічний бейдж верифікації готовий до поширення в LinkedIn або додавання до CV',
  retryArenaBtn: 'Пройти ще раз',
  enterLiveCopilotBtn: 'Увійти в Live Copilot',
  defaultCandidateFallback: 'Кандидат',
  copiedToast: 'Скопійовано',
  copyLabel: 'Копіювати',
  copiedLabel: 'Скопійовано',
  copyAllLabel: 'Копіювати все',
  trapDefendedToast: '🎯 Пастку успішно відбито!',
  trapTriggeredToast: 'Пастка спрацювала — перегляньте контр-відповідь',
  trapEvalErrorToast: 'Помилка перевірки захисту',
  defaultPillars: [
    'Архітектурний інваріант та надійність',
    'Запобігання блокуванню потоку та оптимізація пам’яті',
    'Обробка відмов та експоненційні ретраї з jitter',
  ],
  roundVerdict: (curr, total) => `Вердикт за раунд ${curr} з ${total}`,
  metrics: {
    accuracy: 'Точність',
    architecture: 'Архітектура',
    speed: 'Швидкість',
    communication: 'Комунікація',
    resilience: 'Стійкість',
  },
  questionAskedLabel: 'Запитання раунду:',
  tabReview: '1. Аналіз відповіді',
  tabBenchmark: '2. Senior-еталон (3 фази)',
  sideBySideOn: 'Порівняння пліч-о-пліч',
  sideBySideOff: 'Пліч-о-пліч',
  yourSpokenAnswer: 'Ваша озвучена відповідь',
  silentCandidate: '(Відповідь була порожньою або кандидат промовчав)',
  whatWorked: 'Що спрацювало',
  weakSpots: 'Зони росту',
  idealBenchmarkTitle: 'Еталонна 3-фазна Senior відповідь',
  phase1HookTitle: 'Фаза 1: Перша фраза вголос (Hook)',
  listenHookTooltip: 'Послухати як звучить вголос',
  phase2PillarsTitle: 'Фаза 2: 3 Ключові архітектурні якорі',
  phase3ProductionTitle: 'Фаза 3: Продакшен-приклад / Код',
  trapTitle: 'Стрес-тренажер: Перевірка на пастку',
  trapDesc: 'Перевірте вашу стійкість під тиском проти найскладнішого follow-up запитання інтервʼюера.',
  hideTrapBtn: 'Згорнути пастку',
  fireTrapBtn: '🎯 Перевірка на пастку',
  trapQuestionLabel: 'Каверзне Follow-Up питання інтервʼюера:',
  probingTargetLabel: 'Фокус перевірки:',
  defenseInputLabel: 'Сформулюйте вашу лінію захисту:',
  defensePlaceholder: 'Поясніть, як система збереже узгодженість при збої (напр. ідемпотентність, Transactional Outbox, тайм-аути)...',
  defenseShortcutHint: 'Ctrl + Enter для швидкої відправки',
  testingDefense: 'Перевірка захисту...',
  defendTrapBtn: 'Відбити пастку',
  recommendedCounterLabel: 'Рекомендований контр-аргумент Staff-інженера:',
  nextRoundProceed: 'Наступний раунд →',
  generateScorecardProceed: 'Згенерувати 3D Скоркард →',
};

export const ARENA_UI_I18N: Record<SupportedLocale, ArenaUiI18n> = {
  ua: UA_ARENA_UI,
  en: EN_ARENA_UI,
  pl: EN_ARENA_UI,
  de: EN_ARENA_UI,
  fr: EN_ARENA_UI,
  es: EN_ARENA_UI,
  pt: EN_ARENA_UI,
  it: EN_ARENA_UI,
  cs: EN_ARENA_UI,
  nl: EN_ARENA_UI,
};

export function getArenaUiTranslations(locale: string): ArenaUiI18n {
  if (locale === 'uk' || locale === 'ua') return ARENA_UI_I18N.ua;
  return ARENA_UI_I18N[locale as SupportedLocale] || ARENA_UI_I18N.en;
}

export function getArenaTranslations(locale: SupportedLocale): ArenaI18n {
  return ARENA_I18N[locale] || ARENA_I18N.en;
}
