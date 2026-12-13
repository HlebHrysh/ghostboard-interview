import React from "react";
import { resolveServerLocale } from "@/components/ui/ServerLocaleProvider";
import { getSettingsTranslations } from "@/lib/settingsI18n";
import { serializeI18n } from "@/lib/hydrateI18n";
import SettingsClient from "./SettingsClient";

export default async function SettingsPage() {
  const { locale } = await resolveServerLocale();
  const initialSettings = serializeI18n(getSettingsTranslations(locale));
  return <SettingsClient initialLocale={locale} initialSettings={initialSettings} />;
}
