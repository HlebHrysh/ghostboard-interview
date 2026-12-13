import type { SupportedLocale } from './geoLang';

export interface AuthLoginTranslations {
  badge: string;
  heroQuote: string;
  heroAccent: string;
  heroDesc: string;
  statLatency: string;
  statLatencyLabel: string;
  statShield: string;
  statShieldLabel: string;
  statKeys: string;
  statKeysLabel: string;
  statEngineers: string;
  portalTitle: string;
  portalDesc: string;
  googleBtn: string;
  githubBtn: string;
  authorizingGithub: string;
  oauthConfigError: (provider: string) => string;
  orEmail: string;
  emailLabel: string;
  emailPlaceholder: string;
  magicLinkBtn: string;
  privacyTitle: string;
  privacyDesc: string;
  noAccount: string;
  signUpLink: string;
  authorizingGoogle: string;
  invalidEmail: string;
  signInSuccess: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  signInBtn: string;
  userNotFoundTitle: string;
  userNotFoundDesc: (email: string) => string;
  registerNowBtn: string;
  tryAgainBtn: string;
  wrongPassword: string;
  passwordNotSet: string;
  passwordRequired: string;
  rateLimited: string;
  authCancelled: string;
  authError: (provider: string) => string;
  copilotSignInPrompt: string;
  forgotPasswordLink: string;
}

export interface AuthSignupRole {
  key: string;
  label: string;
  desc: string;
  icon: string;
}

export interface AuthSignupLevel {
  key: string;
  label: string;
  exp: string;
}

export interface AuthSignupTranslations {
  subHeader: string;
  badge: string;
  title: string;
  desc: string;
  step1Title: string;
  step2Title: string;
  step3Title: string;
  includedNotice: string;
  stepIndicator: (step: number, total: number) => string;
  roleStepTitle: string;
  roleStepDesc: string;
  levelStepTitle: string;
  levelStepDesc: string;
  finalStepTitle: string;
  finalStepDesc: string;
  roles: AuthSignupRole[];
  levels: AuthSignupLevel[];
  btnNextExp: string;
  btnNextStart: string;
  btnBack: string;
  selectedProfileLabel: string;
  btnChange: string;
  btnGoogle: string;
  btnGithub: string;
  orEmail: string;
  emailPlaceholder: string;
  btnStartTrial: string;
  haveAccount: string;
  loginLink: string;
  toastSuccess: (role: string) => string;
  passwordLabel: string;
  passwordPlaceholder: string;
  confirmPasswordLabel: string;
  confirmPasswordPlaceholder: string;
  passwordsMismatch: string;
  passwordMinLength: string;
  emailTaken: string;
  missingCredentials: (provider: string) => string;
  regCancelled: string;
  regError: (provider: string) => string;
  customRoleLabel: string;
  customRoleDesc: string;
  customRolePlaceholder: string;
}

export interface AuthForgotPasswordTranslations {
  badge: string;
  title: string;
  subtitle: string;
  emailLabel: string;
  emailPlaceholder: string;
  submitBtn: string;
  sendingBtn: string;
  successTitle: string;
  successDesc: (email: string) => string;
  backToLogin: string;
  invalidEmail: string;
  errorFallback: string;
}

export interface AuthResetPasswordTranslations {
  badge: string;
  title: string;
  subtitle: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  submitBtn: string;
  savingBtn: string;
  successTitle: string;
  successDesc: string;
  missingTokenTitle: string;
  missingTokenDesc: string;
  requestNewLinkBtn: string;
  backToLogin: string;
  passwordMinLength: string;
  errorFallback: string;
}

export interface AuthTranslations {
  login: AuthLoginTranslations;
  signup: AuthSignupTranslations;
  forgotPassword: AuthForgotPasswordTranslations;
  resetPassword: AuthResetPasswordTranslations;
}

export type AuthLocale = SupportedLocale;

export const AUTH_EN_TRANSLATIONS: AuthTranslations = {
  login: {
    badge: 'STEALTH INTERVIEW TELEPROMPTER',
    heroQuote: 'Confidence in every answer.',
    heroAccent: 'Zero stress, zero delays.',
    heroDesc:
      'Real-time speech transcription, screen code OCR analysis, and intuitive teleprompter interface designed to overcome language barriers and boost interview confidence.',
    statLatency: '~300ms–1.2s',
    statLatencyLabel: 'AI Latency',
    statShield: '100%',
    statShieldLabel: 'Privacy Shield',
    statKeys: '0',
    statKeysLabel: 'API Keys Needed',
    statEngineers: 'OS-Level Stealth · Zero API Keys',
    portalTitle: 'Sign In',
    portalDesc: 'Sign in to access your real-time interview teleprompter & live performance coach',
    googleBtn: 'Continue with Google',
    githubBtn: 'Continue with GitHub',
    authorizingGithub: 'Authorizing with GitHub...',
    oauthConfigError: (p) => `${p} OAuth credentials not configured in .env`,
    orEmail: 'or with email',
    emailLabel: 'Your Email Address',
    emailPlaceholder: 'developer@gmail.com',
    magicLinkBtn: 'Sign In with Magic Link',
    privacyTitle: 'Private & RAM-Only Processing',
    privacyDesc: 'Deepgram & Gemini pipelines pre-configured. No API keys or complex setup required.',
    noAccount: "Don't have an account yet?",
    signUpLink: 'Sign Up →',
    authorizingGoogle: 'Authorizing via Google...',
    invalidEmail: 'Please enter a valid email address',
    signInSuccess: 'Signed in successfully!',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter your password',
    signInBtn: 'Sign In',
    userNotFoundTitle: 'Account Not Found',
    userNotFoundDesc: (email) =>
      `No account exists for ${email}. Would you like to create a new one now?`,
    registerNowBtn: 'Create Account →',
    tryAgainBtn: 'Try another email',
    wrongPassword: 'Incorrect password. Please verify and try again.',
    passwordNotSet: 'No password is set for this account. Please sign in via Google or GitHub.',
    passwordRequired: 'Please enter your password',
    rateLimited: 'Too many attempts. Please wait a minute before trying again.',
    authCancelled: 'Authentication cancelled',
    authError: (p: string) => `Authentication error with ${p}`,
    copilotSignInPrompt: 'Please sign in to access the Interview Copilot',
    forgotPasswordLink: 'Forgot password?',
  },
  signup: {
    subHeader: 'CANDIDATE DOSSIER ONBOARDING',
    badge: 'Coach Onboarding Wizard',
    title: '3 Steps to Ace Your Technical Interview',
    desc: 'AI automatically adapts explanation depth, code patterns, and engineering terminology to your stack and seniority.',
    step1Title: '1. Specialization & Stack',
    step2Title: '2. Seniority & Experience',
    step3Title: '3. Create Workspace',
    includedNotice: '✓ All Gemini & Deepgram keys included. Instant access.',
    stepIndicator: (step, total) => `Step ${step} of ${total}`,
    roleStepTitle: 'Select Your Engineering Role',
    roleStepDesc: 'AI models are fine-tuned on interview questions specific to this path',
    levelStepTitle: 'Your Seniority Level',
    levelStepDesc: 'Sets phrasing precision, architectural depth, and internal mechanics focus',
    finalStepTitle: 'Final Touch',
    finalStepDesc: 'All profile parameters saved. Launch your private workspace.',
    roles: [
      { key: 'python_backend', label: 'Python Backend', desc: 'FastAPI, Celery, PostgreSQL, Redis, Docker', icon: '🐍' },
      { key: 'frontend', label: 'Frontend (React / TS)', desc: 'Next.js, Tailwind, WebSockets, State Management', icon: '⚛️' },
      { key: 'fullstack', label: 'Full-Stack Engineer', desc: 'Python / Node.js + React / TypeScript + Cloud', icon: '🚀' },
      { key: 'devops', label: 'DevOps & Cloud', desc: 'Kubernetes, Terraform, AWS/GCP, CI/CD, Linux', icon: '☁️' },
      { key: 'data_science', label: 'Data Science & AI', desc: 'PyTorch, LLM, Pandas, MLOps, SQL Optimization', icon: '📊' },
    ],
    levels: [
      { key: 'junior', label: 'Junior', exp: '1–2 years commercial experience' },
      { key: 'middle', label: 'Middle', exp: '2–4 years dev, autonomous ownership' },
      { key: 'senior', label: 'Senior', exp: '4+ years, architecture & system design' },
      { key: 'lead', label: 'Lead / Staff', exp: 'Tech leadership, strategy, team mentoring' },
    ],
    btnNextExp: 'Next: Experience',
    btnNextStart: 'Next: Launch',
    btnBack: 'Back',
    selectedProfileLabel: 'Selected Profile:',
    btnChange: 'Change',
    btnGoogle: 'Sign Up with Google',
    btnGithub: 'Sign Up with GitHub',
    orEmail: 'or via email',
    emailPlaceholder: 'you@email.com',
    btnStartTrial: 'Start Interview',
    haveAccount: 'Already have an account?',
    loginLink: 'Sign In →',
    toastSuccess: (role) => `Welcome! Your account and ${role} profile are ready.`,
    passwordLabel: 'Password',
    passwordPlaceholder: 'Minimum 8 characters',
    confirmPasswordLabel: 'Confirm Password',
    confirmPasswordPlaceholder: 'Repeat password',
    passwordsMismatch: 'Passwords do not match',
    passwordMinLength: 'Password must be at least 8 characters long',
    emailTaken: 'This email is already registered. Please sign in.',
    missingCredentials: (p: string) => `${p} OAuth credentials not configured in .env`,
    regCancelled: 'Registration cancelled',
    regError: (p: string) => `Authentication error with ${p}`,
    customRoleLabel: 'Custom Target Role / Vacancy',
    customRoleDesc: 'Type the exact job title or company you are preparing to interview for',
    customRolePlaceholder: 'e.g. Senior Backend Engineer (Go / AWS) at Grammarly',
  },
  forgotPassword: {
    badge: 'ACCOUNT RECOVERY',
    title: 'Reset your password',
    subtitle:
      'Enter the email associated with your Ghostboard workspace and we will send a secure one-time reset link.',
    emailLabel: 'Email address',
    emailPlaceholder: 'developer@gmail.com',
    submitBtn: 'Send reset link',
    sendingBtn: 'Sending...',
    successTitle: 'Check your inbox',
    successDesc: (email) =>
      `If an account exists for ${email}, we have sent password reset instructions.`,
    backToLogin: '← Back to Sign In',
    invalidEmail: 'Please enter a valid email address',
    errorFallback: 'Could not send reset email. Please try again.',
  },
  resetPassword: {
    badge: 'UPDATE CREDENTIALS',
    title: 'Create a new password',
    subtitle:
      'Choose a strong password of at least 8 characters to secure your Ghostboard workspace.',
    passwordLabel: 'New password',
    passwordPlaceholder: 'Minimum 8 characters',
    submitBtn: 'Update password',
    savingBtn: 'Updating...',
    successTitle: 'Password updated',
    successDesc: 'Your password has been updated cleanly. You can now sign in to your workspace.',
    missingTokenTitle: 'Invalid or missing reset link',
    missingTokenDesc:
      'This password reset token is missing or expired. Request a fresh link to continue.',
    requestNewLinkBtn: 'Request new reset link',
    backToLogin: 'Go to Sign In →',
    passwordMinLength: 'Password must be at least 8 characters long',
    errorFallback: 'Reset link invalid or expired. Please request a new link.',
  },
};
