import React from "react";
import { resolveServerLocale } from "@/components/ui/ServerLocaleProvider";
import { getProfileTranslations } from "@/lib/profileI18n";
import { serializeI18n } from "@/lib/hydrateI18n";
import ProfileClient from "./ProfileClient";

export default async function ProfilePage() {
  const { locale } = await resolveServerLocale();
  const initialCopy = serializeI18n(getProfileTranslations(locale));
  return <ProfileClient initialLocale={locale} initialCopy={initialCopy} />;
}
