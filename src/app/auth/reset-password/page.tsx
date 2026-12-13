import React from 'react';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getAuthTranslations } from '@/lib/authI18n';
import { serializeI18n } from '@/lib/hydrateI18n';
import ResetPasswordClient from './ResetPasswordClient';

export default async function ResetPasswordPage() {
  const { locale } = await resolveServerLocale();
  const initialCopy = serializeI18n(getAuthTranslations(locale).resetPassword);
  return <ResetPasswordClient initialLocale={locale} initialCopy={initialCopy} />;
}
