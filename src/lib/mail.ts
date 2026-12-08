import { Resend } from 'resend';
import { assertSimulatorAllowed } from './envGuard';
import { logger } from './logger';

const log = logger.child({ component: 'mail' });

export type MailLocale = 'en' | 'uk' | 'ru';

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  return new Resend(apiKey);
}

function normalizeLocale(locale?: string | null): MailLocale {
  const lower = (locale || '').toLowerCase();
  if (lower.startsWith('ru')) return 'ru';
  if (lower.startsWith('uk') || lower.startsWith('ua')) return 'uk';
  return 'en';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getMailConfig() {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://ghostboard.pro').replace(/\/+$/, '');
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'hi@ghostboard.pro';
  return { baseUrl, fromEmail };
}

export async function sendRetentionEmail(
  email: string,
  name: string = 'Candidate',
  locale?: string
) {
  const resend = getResendClient();
  if (!resend) {
    // Throws EnvConfigError in production unless ENABLE_PROD_SIMULATOR=true
    assertSimulatorAllowed('Email delivery (mock sender, RESEND_API_KEY is not set)');
    log.warn('RESEND_API_KEY is not set. Mocking retention email', { email });
    return { success: true };
  }

  const { baseUrl, fromEmail } = getMailConfig();
  const safeName = escapeHtml(name.slice(0, 120));
  const lang = normalizeLocale(locale);
  const unsubscribeUrl = `${baseUrl}/profile?tab=notifications`;

  const copy = {
    en: {
      subject: 'Ready for your next mock interview on Ghostboard?',
      greeting: `Hi ${safeName},`,
      p1: 'It has been a few days since your last interview practice session on Ghostboard.',
      p2: 'Short, focused mock drills help keep your technical explanations sharp and concise under real interview pressure.',
      p3: 'Jump back in for a quick 3-question warm-up whenever you have 5 minutes.',
      cta: 'Start Practice Session',
      footer: 'You can opt out of practice reminders anytime in your profile notification settings.',
    },
    uk: {
      subject: 'Час освіжити форму перед наступною співбесідою на Ghostboard',
      greeting: `Привіт, ${safeName}!`,
      p1: 'Ми помітили, що ти не заходив на Ghostboard вже кілька днів.',
      p2: 'Короткі регулярні мок-тренування допомагають тримати технічні пояснення чіткими та впевненими під тиском реальної співбесіди.',
      p3: 'Повертайся та пройди швидку розминку на 3 запитання, коли матимеш 5 вільних хвилин.',
      cta: 'Почати тренування',
      footer: 'Ти можеш вимкнути листи-нагадування будь-коли в налаштуваннях профілю.',
    },
    ru: {
      subject: 'Время освежить навыки перед следующим собеседованием в Ghostboard',
      greeting: `Привет, ${safeName}!`,
      p1: 'Мы заметили, что вы не заходили в Ghostboard уже несколько дней.',
      p2: 'Короткие регулярные мок-тренировки помогают держать технические формулировки точными и уверенными на реальном интервью.',
      p3: 'Загляните на быструю разминку из 3 вопросов, когда появится 5 свободных минут.',
      cta: 'Начать тренировку',
      footer: 'Вы можете отключить напоминания в любой момент в настройках профиля.',
    },
  }[lang];

  try {
    const { data, error } = await resend.emails.send({
      from: `Ghostboard <${fromEmail}>`,
      to: [email],
      subject: copy.subject,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; color: #18181b; line-height: 1.6;">
          <h2 style="margin-bottom: 12px;">${copy.greeting}</h2>
          <p>${copy.p1}</p>
          <p>${copy.p2}</p>
          <p>${copy.p3}</p>
          <a href="${baseUrl}/interview" style="display: inline-block; padding: 12px 24px; background-color: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; margin-top: 12px;">${copy.cta}</a>
          <p style="margin-top: 28px; font-size: 12px; color: #71717a;">${copy.footer} <a href="${unsubscribeUrl}" style="color: #52525b;">Unsubscribe</a></p>
        </div>
      `,
    });

    if (error) {
      log.error('Failed to send retention email via Resend', { email }, error);
      return { success: false, error };
    }

    return { success: true, data };
  } catch (error) {
    log.error('Resend exception during retention email', { email }, error);
    return { success: false, error };
  }
}

export async function sendWelcomeEmail(
  email: string,
  name: string = 'Candidate',
  locale?: string
) {
  const resend = getResendClient();
  if (!resend) {
    log.warn('RESEND_API_KEY not set; skipping welcome email', { email });
    return { success: false, skipped: true };
  }

  const { baseUrl, fromEmail } = getMailConfig();
  const safeName = escapeHtml(name.slice(0, 120));
  const lang = normalizeLocale(locale);

  const copy = {
    en: {
      subject: 'Welcome to Ghostboard',
      greeting: `Welcome to Ghostboard, ${safeName}!`,
      p1: 'Your account is ready. Upload your CV or start a quick mock interview to tailor live answer prompts to your exact stack.',
      cta: 'Open Workspace',
    },
    uk: {
      subject: 'Ласкаво просимо до Ghostboard',
      greeting: `Вітаємо у Ghostboard, ${safeName}!`,
      p1: 'Твій акаунт готовий. Додай резюме або запусти коротке мок-інтерв’ю, щоб підказки підлаштувалися під твій стек.',
      cta: 'Відкрити кабінет',
    },
    ru: {
      subject: 'Добро пожаловать в Ghostboard',
      greeting: `Добро пожаловать в Ghostboard, ${safeName}!`,
      p1: 'Ваш аккаунт готов. Загрузите резюме или запустите короткое мок-интервью, чтобы подсказки подстроились под ваш стек.',
      cta: 'Открыть кабинет',
    },
  }[lang];

  try {
    const { data, error } = await resend.emails.send({
      from: `Ghostboard <${fromEmail}>`,
      to: [email],
      subject: copy.subject,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; color: #18181b; line-height: 1.6;">
          <h2>${copy.greeting}</h2>
          <p>${copy.p1}</p>
          <a href="${baseUrl}/interview" style="display: inline-block; padding: 12px 24px; background-color: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; margin-top: 12px;">${copy.cta}</a>
        </div>
      `,
    });

    if (error) {
      log.error('Failed to send welcome email via Resend', { email }, error);
      return { success: false, error };
    }

    return { success: true, data };
  } catch (error) {
    log.error('Resend exception during welcome email', { email }, error);
    return { success: false, error };
  }
}

export async function sendPasswordResetEmail(
  email: string,
  resetUrl: string,
  locale?: string
) {
  const resend = getResendClient();
  if (!resend) {
    assertSimulatorAllowed('Password reset email delivery (RESEND_API_KEY is not set)');
    log.warn('RESEND_API_KEY not set; mocking password reset email', { email });
    return { success: true, mocked: true };
  }

  const { fromEmail } = getMailConfig();
  const safeUrl = escapeHtml(resetUrl);
  const lang = normalizeLocale(locale);

  const copy = {
    en: {
      subject: 'Reset your Ghostboard password',
      title: 'Password Reset Request',
      p1: 'We received a request to reset your Ghostboard password. This single-use link is valid for 30 minutes.',
      cta: 'Reset Password',
      p2: 'If you did not request a password reset, you can safely ignore this email.',
    },
    uk: {
      subject: 'Скидання пароля Ghostboard',
      title: 'Запит на скидання пароля',
      p1: 'Ми отримали запит на скидання вашого пароля у Ghostboard. Одноразове посилання дійсне протягом 30 хвилин.',
      cta: 'Скинути пароль',
      p2: 'Якщо ви не надсилали цей запит, просто проігноруйте цей лист.',
    },
    ru: {
      subject: 'Сброс пароля Ghostboard',
      title: 'Запрос на сброс пароля',
      p1: 'Мы получили запрос на сброс вашего пароля в Ghostboard. Одноразовая ссылка действительна 30 минут.',
      cta: 'Сбросить пароль',
      p2: 'Если вы не отправляли этот запрос, просто проигнорируйте это письмо.',
    },
  }[lang];

  try {
    const { data, error } = await resend.emails.send({
      from: `Ghostboard Security <${fromEmail}>`,
      to: [email],
      subject: copy.subject,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; color: #18181b; line-height: 1.6;">
          <h2>${copy.title}</h2>
          <p>${copy.p1}</p>
          <a href="${safeUrl}" style="display: inline-block; padding: 12px 24px; background-color: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; margin-top: 12px;">${copy.cta}</a>
          <p style="margin-top: 24px; font-size: 12px; color: #71717a;">${copy.p2}</p>
        </div>
      `,
    });

    if (error) {
      log.error('Failed to send password reset email via Resend', { email }, error);
      return { success: false, error };
    }

    return { success: true, data };
  } catch (error) {
    log.error('Resend exception during password reset email', { email }, error);
    return { success: false, error };
  }
}
