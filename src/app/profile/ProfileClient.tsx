"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Sparkles, Shield, Activity, Flame, LayoutDashboard } from "lucide-react";
import {
  ROLE_PRESETS,
  CandidateProfile,
  getStoredCandidateProfile,
} from "@/lib/candidateProfile";
import { UnifiedNavbar } from "@/components/ui/UnifiedNavbar";
import { SubpageStripesContainer } from "@/components/ui/SubpageStripesContainer";
import { useLocale } from "@/contexts/LocaleContext";
import type { SupportedLocale } from "@/lib/i18n";
import type { ProfileTranslations } from "@/lib/profileI18n";
import { hydrateI18n, type SerializedI18n } from "@/lib/hydrateI18n";
import type { DeviceSession } from "@/components/cabinet/DeviceManager";
import { ProfileSidebar, ProfileNavItem } from "@/components/cabinet/ProfileSidebar";
import { ProfileOverview } from "@/components/cabinet/ProfileOverview";

const TabSkeleton = () => (
  <div className="h-56 rounded-3xl bg-white/[0.02] border border-white/[0.06] animate-pulse" />
);

const SubscriptionStatusCard = dynamic(
  () => import("./SubscriptionStatusCard").then((m) => m.SubscriptionStatusCard),
  { ssr: false, loading: TabSkeleton }
);
const DeviceManager = dynamic(
  () => import("@/components/cabinet/DeviceManager").then((m) => m.DeviceManager),
  { ssr: false, loading: TabSkeleton }
);
const SecuritySettings = dynamic(
  () => import("@/components/cabinet/SecuritySettings").then((m) => m.SecuritySettings),
  { ssr: false, loading: TabSkeleton }
);
const SpecializationTab = dynamic(
  () => import("@/components/cabinet/SpecializationTab").then((m) => m.SpecializationTab),
  { ssr: false, loading: TabSkeleton }
);
const SessionHistoryTab = dynamic(
  () => import("@/components/cabinet/SessionHistoryTab").then((m) => m.SessionHistoryTab),
  { ssr: false, loading: TabSkeleton }
);
const BattleCheatSheetTab = dynamic(
  () => import("@/components/cabinet/BattleCheatSheetTab").then((m) => m.BattleCheatSheetTab),
  { ssr: false, loading: TabSkeleton }
);
const CVBattleCards = dynamic(
  () => import("./CVBattleCards").then((m) => m.CVBattleCards),
  { ssr: false, loading: TabSkeleton }
);

interface UserAccount {
  id: string;
  email: string;
  name?: string | null;
  plan: "free" | "pro" | "lifetime";
  role?: string | null;
}

type TabType = "overview" | "specialization" | "cheat_sheet" | "sessions" | "security_billing";

interface ProfileClientProps {
  initialLocale: SupportedLocale;
  initialCopy: SerializedI18n<ProfileTranslations>;
}

export default function ProfileClient({ initialLocale, initialCopy }: ProfileClientProps) {
  const router = useRouter();
  const { locale } = useLocale();
  const hydratedInitial = useMemo(() => hydrateI18n(initialCopy), [initialCopy]);
  const [t, setT] = useState<ProfileTranslations>(hydratedInitial);

  useEffect(() => {
    if (locale === initialLocale) {
      setT(hydratedInitial);
      return;
    }
    let cancelled = false;
    void import("@/lib/profileI18n").then((m) => {
      if (!cancelled) setT(m.getProfileTranslations(locale));
    });
    return () => {
      cancelled = true;
    };
  }, [locale, initialLocale, hydratedInitial]);

  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [candidateProfile, setCandidateProfile] = useState<CandidateProfile | null>(null);
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>("fullstack");
  const [sessionCount, setSessionCount] = useState<number>(0);
  const [totalQuestions, setTotalQuestions] = useState<number>(0);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [resumeContext, setResumeContext] = useState<string>("");
  const [isSavingContext, setIsSavingContext] = useState<boolean>(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [newProfileTag, setNewProfileTag] = useState("");

  // Connected Devices state
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);

  // Load Unified Profile & Resume Context from server and sync to localStorage
  useEffect(() => {
    fetch("/api/profile/context", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const local = getStoredCandidateProfile();
        const serverProf =
          data.candidateProfile && typeof data.candidateProfile === "object"
            ? (data.candidateProfile as Partial<CandidateProfile>)
            : null;

        if (typeof data.resumeContext === "string" && data.resumeContext) {
          setResumeContext(data.resumeContext);
        } else if (serverProf?.cvContext) {
          setResumeContext(serverProf.cvContext);
        }

        if (serverProf && (serverProf.role || Array.isArray(serverProf.techStack) || serverProf.cvContext)) {
          const merged: CandidateProfile = {
            ...local,
            ...serverProf,
            techStack: Array.isArray(serverProf.techStack) ? serverProf.techStack : local.techStack,
            petProjects: Array.isArray(serverProf.petProjects) ? serverProf.petProjects : local.petProjects,
            cvContext:
              serverProf.cvContext ??
              (typeof data.resumeContext === "string" && data.resumeContext ? data.resumeContext : local.cvContext),
          };
          setCandidateProfile(merged);
          try {
            localStorage.setItem("ghostboard_candidate_profile", JSON.stringify(merged));
          } catch {}
          const matchingKey = Object.keys(ROLE_PRESETS).find(
            (key) => ROLE_PRESETS[key].role === merged.role
          );
          if (matchingKey) {
            setSelectedRoleKey(matchingKey);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveResumeContext = async () => {
    setIsSavingContext(true);
    try {
      const res = await fetch("/api/profile/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeContext }),
      });
      if (res.ok) {
        toast.success(t.toastContextSaved);
      } else {
        toast.error("Failed to save context");
      }
    } catch {
      toast.error("Failed to save context");
    } finally {
      setIsSavingContext(false);
    }
  };

  const loadDevices = async () => {
    setLoadingDevices(true);
    try {
      const res = await fetch("/api/sessions/devices");
      if (res.ok) {
        const data = await res.json();
        if (data.sessions && Array.isArray(data.sessions)) {
          setDevices(data.sessions);
        }
      }
    } catch {}
    finally {
      setLoadingDevices(false);
    }
  };

  const handleRevokeDevice = async (sessionId: string) => {
    try {
      const res = await fetch("/api/sessions/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REVOKE", sessionId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(t.revokeSuccess);
        loadDevices();
      } else {
        toast.error(data.error || "Failed to revoke device");
      }
    } catch {
      toast.error("Failed to revoke device");
    }
  };

  const handleRevokeAllOthers = async () => {
    try {
      const res = await fetch("/api/sessions/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REVOKE_ALL_OTHERS" }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(
          locale === "ua"
            ? "Усі інші сесії успішно деавторизовано"
            : "All other sessions terminated successfully"
        );
        loadDevices();
      } else {
        toast.error(data.error || "Failed to terminate other sessions");
      }
    } catch {
      toast.error("Failed to terminate other sessions");
    }
  };

  const handlePasswordChange = async (currentPassword: string, newPassword: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(t.passwordChangedSuccess);
        return true;
      } else {
        toast.error(data.error || t.toastPasswordError);
        return false;
      }
    } catch {
      toast.error(t.toastPasswordError);
      return false;
    }
  };

  // Auth Clearance & Data Loading
  useEffect(() => {
    let isMounted = true;

    fetch("/api/sessions/me")
      .then((res) => {
        if (!res.ok) throw new Error("Unauthorized");
        return res.json();
      })
      .then((data) => {
        if (!isMounted) return;
        if (data?.authenticated && data?.user) {
          setUser(data.user);
          setLoading(false);
        } else {
          router.replace("/auth/login?from=/profile");
        }
      })
      .catch(() => {
        router.replace("/auth/login?from=/profile");
      });

    // Load Candidate Career Profile
    try {
      const stored = getStoredCandidateProfile();
      setCandidateProfile(stored);

      const matchingPresetKey = Object.keys(ROLE_PRESETS).find(
        (key) => ROLE_PRESETS[key].role === stored.role
      );
      if (matchingPresetKey) {
        setSelectedRoleKey(matchingPresetKey);
      }
    } catch {}

    reloadStats();
    loadDevices();

    // Check query params for deep-linked tab
    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "overview" || tabParam === "sessions" || tabParam === "security_billing" || tabParam === "specialization" || tabParam === "cheat_sheet") {
        setActiveTab(tabParam as TabType);
      }
    } catch {}

    return () => {
      isMounted = false;
    };
  }, [router]);

  const selectTab = (id: string) => {
    setActiveTab(id as TabType);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", id);
      window.history.replaceState(null, "", url.toString());
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {}
  };

  const reloadStats = () => {
    fetch("/api/sessions/history")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.history && Array.isArray(data.history)) {
          setSessionCount(data.history.length);
          const qCount = data.history.reduce(
            (acc: number, s: { questionsCount?: number; items?: unknown[] }) => acc + (s.questionsCount || (s.items?.length || 0)),
            0
          );
          setTotalQuestions(qCount);
        }
      })
      .catch(() => {});
  };

  // Role Preset Selection
  const handleSelectPreset = (presetKey: string) => {
    setSelectedRoleKey(presetKey);
    const preset = ROLE_PRESETS[presetKey];
    if (!preset) return;

    const updated: CandidateProfile = {
      age: candidateProfile?.age || 24,
      level: candidateProfile?.level || "middle",
      role: preset.role || "Software Engineer",
      techStack: Array.isArray(preset.techStack) ? [...preset.techStack] : [],
      petProjects: Array.isArray(preset.petProjects) ? [...preset.petProjects] : [],
      customContext: preset.customContext || "",
      cvContext: candidateProfile?.cvContext || "",
      jobDescription: candidateProfile?.jobDescription || "",
    };
    setCandidateProfile(updated);
  };

  const handleAddProfileTag = () => {
    const clean = newProfileTag.trim();
    if (!clean || !candidateProfile) return;
    if (!candidateProfile.techStack.includes(clean)) {
      setCandidateProfile({
        ...candidateProfile,
        techStack: [...candidateProfile.techStack, clean],
      });
    }
    setNewProfileTag("");
  };

  const handleRemoveProfileTag = (tag: string) => {
    if (!candidateProfile) return;
    setCandidateProfile({
      ...candidateProfile,
      techStack: candidateProfile.techStack.filter((t) => t !== tag),
    });
  };

  const handleSaveProfile = async () => {
    if (!candidateProfile) return;
    setIsSavingProfile(true);

    try {
      localStorage.setItem("ghostboard_candidate_profile", JSON.stringify(candidateProfile));
      await fetch("/api/profile/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateProfile,
          ...(resumeContext ? { resumeContext } : {}),
        }),
      }).catch(() => {});
      try {
        window.dispatchEvent(new CustomEvent("ghostboard:profile-updated", { detail: candidateProfile }));
      } catch {}
      toast.success(t.toastProfileSaved(candidateProfile.role));
    } catch {
      toast.error(t.toastSaveError);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleManageBilling = async () => {
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        router.push("/pricing");
      }
    } catch {
      router.push("/pricing");
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      try {
        localStorage.removeItem("ghostboard_session");
      } catch {}
      toast.success(t.toastLoggedOut);
      router.replace("/auth/login");
    } catch {
      toast.error(t.toastLogoutError);
      setIsLoggingOut(false);
    }
  };

  useEffect(() => {
    const order: TabType[] = ["overview", "specialization", "cheat_sheet", "sessions", "security_billing"];
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < order.length) selectTab(order[idx]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen gb-page-canvas flex flex-col items-center justify-center font-sans text-zinc-400 gap-4 selection:bg-red-500/30 selection:text-white">
        <div className="relative flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-2 border-red-500/20 border-t-red-500 animate-spin shadow-[0_0_20px_rgba(239,68,68,0.3)]" />
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <span className="text-xs font-semibold tracking-wider text-zinc-200 uppercase">
            Ghostboard Clearance
          </span>
          <span className="text-xs text-zinc-500">
            {t.loadingProfile}
          </span>
        </div>
      </div>
    );
  }


  const ua = locale === "ua";
  const hasCv = Boolean(resumeContext.trim() || candidateProfile?.cvContext);
  const navItems: ProfileNavItem[] = [
    { id: "overview", label: ua ? "Огляд" : "Overview", hint: ua ? "Готовність та live-монітор" : "Readiness & live monitor", icon: LayoutDashboard },
    { id: "specialization", label: ua ? "ШІ-профіль" : "AI Profile", hint: ua ? "Роль, стек, резюме" : "Role, stack, resume", icon: Sparkles, badge: hasCv ? "✓" : null },
    { id: "cheat_sheet", label: ua ? "Шпаргалка" : "Cheat-Sheet", hint: ua ? "Батл-карти перед боєм" : "Battle cards before the call", icon: Flame },
    { id: "sessions", label: ua ? "Сесії" : "Sessions", hint: ua ? "Історія та скоркарди" : "History & scorecards", icon: Activity, badge: sessionCount || null },
    { id: "security_billing", label: ua ? "Акаунт" : "Account", hint: ua ? "Підписка та безпека" : "Billing & security", icon: Shield },
  ];
  const current = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  return (
    <div className="min-h-screen gb-page-canvas text-[#F7EFF1] flex flex-col selection:bg-red-500/30 selection:text-white font-sans antialiased">
      <UnifiedNavbar />

      <SubpageStripesContainer pattern="blueprint" className="flex-1 py-6 sm:py-10 px-4 sm:px-6">
        <main className="mx-auto grid w-full max-w-6xl gap-6 pb-24 lg:grid-cols-[288px_minmax(0,1fr)] lg:gap-8 lg:pb-0">
          <ProfileSidebar
            user={user}
            locale={locale}
            items={navItems}
            active={activeTab}
            onSelect={selectTab}
            isLoggingOut={isLoggingOut}
            onLogout={handleLogout}
          />

          <section className="min-w-0 space-y-6">
            <div className="hidden items-end justify-between lg:flex">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight gb-crimson-display">{current.label}</h1>
                <p className="mt-0.5 text-sm text-zinc-500">{current.hint}</p>
              </div>
              <span className="font-mono text-[11px] text-zinc-600">{ua ? "Клавіші 1–5 перемикають розділи" : "Press 1–5 to switch sections"}</span>
            </div>

            {/* Kept mounted so unsaved edits and the save bar survive tab switches */}
            <div hidden={activeTab !== "specialization"} className="animate-in fade-in duration-200">
              <SpecializationTab
                    candidateProfile={candidateProfile}
                    selectedRoleKey={selectedRoleKey}
                    newProfileTag={newProfileTag}
                    isSavingProfile={isSavingProfile}
                    resumeContext={resumeContext}
                    isSavingContext={isSavingContext}
                    locale={locale}
                    onProfileChange={(p) => setCandidateProfile(p)}
                    onSelectPreset={handleSelectPreset}
                    onNewTagChange={(val) => setNewProfileTag(val)}
                    onAddTag={handleAddProfileTag}
                    onRemoveTag={handleRemoveProfileTag}
                    onSaveProfile={handleSaveProfile}
                    onResumeContextChange={(val) => setResumeContext(val)}
                    onSaveResumeContext={handleSaveResumeContext}
                  />
            </div>

            <div
              key={activeTab}
              className="animate-in fade-in slide-in-from-bottom-2 duration-200 motion-reduce:animate-none"
            >
              {activeTab === "overview" && (
                  <ProfileOverview
                    candidateProfile={candidateProfile}
                    resumeContext={resumeContext}
                    sessionCount={sessionCount}
                    totalQuestions={totalQuestions}
                    plan={user?.plan || "free"}
                    userEmail={user?.email}
                    locale={locale}
                    onNavigate={selectTab}
                  />
                )}

                {activeTab === "cheat_sheet" && (
                  <div className="space-y-8">
                    <CVBattleCards candidateProfile={candidateProfile} resumeContext={resumeContext} locale={locale} />
                    <div className="pt-6 border-t border-white/10">
                      <BattleCheatSheetTab candidateProfile={candidateProfile} resumeContext={resumeContext} locale={locale} />
                    </div>
                  </div>
                )}

                {activeTab === "sessions" && <SessionHistoryTab locale={locale} onRefreshStats={reloadStats} />}

                {activeTab === "security_billing" && (
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
                    <div className="xl:col-span-5 space-y-6">
                      <SubscriptionStatusCard
                        plan={user?.plan || "free"}
                        locale={locale}
                        onManageBilling={handleManageBilling}
                        onStatusChange={(nextPlan) => {
                          setUser((prev) =>
                            prev ? { ...prev, plan: nextPlan as UserAccount["plan"] } : prev
                          );
                        }}
                      />
                    </div>
                    <div className="xl:col-span-7 space-y-6">
                      <DeviceManager
                        devices={devices}
                        loading={loadingDevices}
                        locale={locale}
                        onRefresh={loadDevices}
                        onRevokeDevice={handleRevokeDevice}
                        onRevokeAllOthers={handleRevokeAllOthers}
                      />
                      <SecuritySettings
                        locale={locale}
                        userEmail={user?.email}
                        onPasswordChange={handlePasswordChange}
                      />
                    </div>
                  </div>
                )}
            </div>
          </section>
        </main>
      </SubpageStripesContainer>
    </div>
  );
}
