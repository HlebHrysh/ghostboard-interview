import React from 'react';
import { resolveServerLocale } from '@/components/ui/ServerLocaleProvider';
import { getSimulatorTranslations } from '@/lib/simulatorI18n';
import { serializeI18n } from '@/lib/hydrateI18n';
import SimulatorClient from './SimulatorClient';

export default async function SimulatorPage() {
  const { locale } = await resolveServerLocale();
  const initialCopy = serializeI18n(getSimulatorTranslations(locale));
  return <SimulatorClient initialLocale={locale} initialCopy={initialCopy} />;
}
