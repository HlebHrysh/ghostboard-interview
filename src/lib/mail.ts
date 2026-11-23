import { Resend } from 'resend';
import { assertSimulatorAllowed } from './envGuard';
import { logger } from './logger';

const resend = new Resend(process.env.RESEND_API_KEY || 're_dummy_key');
const log = logger.child({ component: 'mail' });

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendRetentionEmail(email: string, name: string = 'Кандидат') {
  if (!process.env.RESEND_API_KEY) {
    // Throws EnvConfigError in production unless ENABLE_PROD_SIMULATOR=true
    assertSimulatorAllowed('Email delivery (mock sender, RESEND_API_KEY is not set)');
    log.warn('RESEND_API_KEY is not set. Mocking email to recipient', { email });
    return { success: true };
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://ghostboard.pro';
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'hi@ghostboard.pro';
  const safeName = escapeHtml(name.slice(0, 120));

  try {
    const { data, error } = await resend.emails.send({
      from: `Ghostboard <${fromEmail}>`,
      to: [email],
      subject: '🔥 Твої конкуренти вже тренуються!',
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
          <h2>Привіт, ${safeName}! 👋</h2>
          <p>Ми помітили, що ти не заходив на Ghostboard вже кілька днів.</p>
          <p>Сьогодні <strong>142 кандидати</strong> успішно пройшли AI-співбесіди на твою позицію і покращили свої навички. Конкуренція на ринку дуже висока, тому важливо тримати себе в тонусі!</p>
          <p>Повертайся та пройди хоча б одне швидке мок-інтерв'ю на 3 запитання, щоб освіжити знання.</p>
          <a href="${baseUrl}/interview" style="display: inline-block; padding: 12px 24px; background-color: #2563eb; color: #fff; text-decoration: none; border-radius: 6px; font-weight: bold; margin-top: 16px;">Почати тренування</a>
          <p style="margin-top: 32px; font-size: 12px; color: #777;">Якщо ви не хочете отримувати ці листи, ви можете відписатися в налаштуваннях.</p>
        </div>
      `,
    });

    if (error) {
      log.error('Failed to send email via Resend', { email }, error);
      return { success: false, error };
    }

    return { success: true, data };
  } catch (error) {
    log.error('Resend Exception', { email }, error);
    return { success: false, error };
  }
}
