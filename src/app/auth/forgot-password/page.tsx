import React from 'react';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getAuthTranslations } from '@/lib/authI18n';
import { serializeI18n } from '@/lib/hydrateI18n';
import ForgotPasswordClient from './ForgotPasswordClient';

export default async function ForgotPasswordPage() {
  const { locale } = await resolveServerLocale();
  const initialCopy = serializeI18n(getAuthTranslations(locale).forgotPassword);
  return <ForgotPasswordClient initialLocale={locale} initialCopy={initialCopy} />;
}
