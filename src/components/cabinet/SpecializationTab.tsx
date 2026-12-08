"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { Check, Plus, X, FileText, Upload, Trash2, RotateCcw, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { CandidateProfile } from "@/components/CandidateProfileModal";

interface SpecializationTabProps {
  candidateProfile: CandidateProfile | null;
  selectedRoleKey: string;
  newProfileTag: string;
  isSavingProfile: boolean;
  resumeContext: string;
  isSavingContext: boolean;
  locale: string;
  onProfileChange: (profile: CandidateProfile) => void;
  onSelectPreset: (key: string) => void;
  onNewTagChange: (val: string) => void;
  onAddTag: () => void;
  onRemoveTag: (tag: string) => void;
  onSaveProfile: () => void;
  onResumeContextChange: (val: string) => void;
  onSaveResumeContext: () => void;
}

function Card({
  id,
  n,
  title,
  desc,
  done,
  optional,
  isUa,
  children,
}: {
  id: string;
  n: number;
  title: string;
  desc: string;
  done: boolean;
  optional?: boolean;
  isUa: boolean;
  children: React.ReactNode;
}) {
  return (
  <section
    id={id}
    className="scroll-mt-28 rounded-3xl border border-white/[0.08] bg-zinc-950/75 p-5 backdrop-blur-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] sm:p-7"
  >
    <header className="mb-5 flex items-start gap-3.5">
      <span
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
          done ? "bg-[#00d294] text-black" : "border border-white/20 text-zinc-400"
        }`}
      >
        {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold tracking-tight text-white">
          {title}
          {optional && (
            <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-normal text-zinc-500">
              {isUa ? "необов'язково" : "optional"}
            </span>
          )}
        </h3>
        <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{desc}</p>
      </div>
    </header>
    <div className="space-y-5">{children}</div>
  </section>
  );
}

function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
  <div className="mb-1.5 flex items-baseline justify-between gap-3">
    <span className="text-xs font-medium text-zinc-200">{children}</span>
    {hint && <span className="text-[11px] text-zinc-500">{hint}</span>}
  </div>
  );
}


export function SpecializationTab({
  candidateProfile,
  selectedRoleKey,
  newProfileTag,
  isSavingProfile,
  resumeContext,
  isSavingContext,
  locale,
  onProfileChange,
  onSelectPreset,
  onNewTagChange,
  onAddTag,
  onRemoveTag,
  onSaveProfile,
  onResumeContextChange,
  onSaveResumeContext,
}: SpecializationTabProps) {
  const isUa = locale === "ua";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasHydratedRef = useRef(false);

  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [uploadScanStep, setUploadScanStep] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  // Hydrate unified CandidateProfile & ResumeContext from server (matching Desktop)
  useEffect(() => {
    if (hasHydratedRef.current) return;
    hasHydratedRef.current = true;
    fetch("/api/profile/context", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const serverProfile =
          data.candidateProfile && typeof data.candidateProfile === "object"
            ? (data.candidateProfile as Partial<CandidateProfile>)
            : null;
        if (serverProfile && (serverProfile.role || Array.isArray(serverProfile.techStack))) {
          const merged: CandidateProfile = {
            role: serverProfile.role || candidateProfile?.role || "Software Engineer",
            level: serverProfile.level || candidateProfile?.level || "middle",
            age: serverProfile.age || candidateProfile?.age || 25,
            techStack: Array.isArray(serverProfile.techStack)
              ? serverProfile.techStack
              : candidateProfile?.techStack || [],
            petProjects: Array.isArray(serverProfile.petProjects)
              ? serverProfile.petProjects
              : candidateProfile?.petProjects || [],
            customContext:
              serverProfile.customContext ?? candidateProfile?.customContext ?? "",
            cvContext:
              serverProfile.cvContext ??
              (typeof data.resumeContext === "string" ? data.resumeContext : undefined) ??
              candidateProfile?.cvContext ??
              "",
            jobDescription:
              serverProfile.jobDescription ?? candidateProfile?.jobDescription ?? "",
          };
          onProfileChange(merged);
          try {
            localStorage.setItem("ghostboard_candidate_profile", JSON.stringify(merged));
          } catch {}
        }
        if (typeof data.resumeContext === "string" && data.resumeContext.trim() && !resumeContext) {
          onResumeContextChange(data.resumeContext);
        }
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncCandidateProfileToServer = (profileToSave: CandidateProfile | null, contextToSave?: string) => {
    if (!profileToSave && !contextToSave) return;
    fetch("/api/profile/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(profileToSave ? { candidateProfile: profileToSave } : {}),
        ...(typeof contextToSave === "string" ? { resumeContext: contextToSave } : {}),
      }),
    }).catch(() => {});
  };

  const snapshot = useMemo(
    () => JSON.stringify({ p: candidateProfile, r: resumeContext }),
    [candidateProfile, resumeContext]
  );
  const savedRef = useRef<{ p: CandidateProfile | null; r: string } | null>(null);

  useEffect(() => {
    if (hydrated && baseline === null) {
      setBaseline(snapshot);
      savedRef.current = { p: candidateProfile, r: resumeContext };
    }
  }, [hydrated, baseline, snapshot, candidateProfile, resumeContext]);

  const isDirty = baseline !== null && baseline !== snapshot;

  // Single, awaited save for the whole page: server first, then local copy.
  const handleSaveAll = async () => {
    if (!candidateProfile) return;
    setIsSyncing(true);
    try {
      const res = await fetch("/api/profile/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateProfile, resumeContext }),
      });
      if (!res.ok) throw new Error("save failed");
      onSaveProfile();
      setBaseline(snapshot);
      savedRef.current = { p: candidateProfile, r: resumeContext };
    } catch {
      toast.error(isUa ? "Не вдалося зберегти. Спробуйте ще раз" : "Couldn't save. Please try again");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDiscard = () => {
    const saved = savedRef.current;
    if (!saved) return;
    if (saved.p) onProfileChange(saved.p);
    onResumeContextChange(saved.r);
  };

  const ensureProfile = (): CandidateProfile =>
    candidateProfile || { role: "", level: "middle", age: 24, techStack: [], petProjects: [], customContext: "", cvContext: "", jobDescription: "" };
  const patch = (changes: Partial<CandidateProfile>) => onProfileChange({ ...ensureProfile(), ...changes });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (isDirty && !isSyncing) void handleSaveAll();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirty, isSyncing, candidateProfile, resumeContext]);


  const rolePresets = [
    { key: "fullstack", label: "Full-Stack" },
    { key: "frontend", label: "React / Frontend" },
    { key: "python_backend", label: "Python Backend" },
    { key: "nodejs_backend", label: "Node.js / TS" },
    { key: "golang_backend", label: "Go / HighLoad" },
    { key: "java_backend", label: "Java / Spring" },
    { key: "devops", label: "DevOps / Cloud" },
    { key: "dotnet_backend", label: ".NET / C#" },
    { key: "ios_mobile", label: "iOS (Swift)" },
    { key: "data_engineer", label: "Data Engineer" },
  ];

  const levels = [
    { id: "junior", label: "Junior", sub: isUa ? "1–2 роки" : "1–2 yrs" },
    { id: "middle", label: "Middle", sub: isUa ? "2–4 роки" : "2–4 yrs" },
    { id: "senior", label: "Senior", sub: isUa ? "5+ років" : "5+ yrs" },
    { id: "lead", label: "Lead", sub: "Architect" },
  ];

  const hasRole = Boolean(candidateProfile?.role?.trim());
  const stackCount = candidateProfile?.techStack?.length || 0;
  const hasCv = Boolean(resumeContext?.trim() || candidateProfile?.cvContext?.trim());
  const hasJd = Boolean(candidateProfile?.jobDescription?.trim());
  const cvChars = resumeContext.trim().length;

  // PDF Upload & Extraction Handler (backend enforces PDF magic bytes, max 10MB)
  const processPdfFile = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    const isPdf = lowerName.endsWith(".pdf") || file.type === "application/pdf";
    if (!isPdf) {
      toast.error(isUa ? "Підтримуються лише файли PDF (до 10 МБ)" : "Only PDF files are supported (up to 10MB)");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error(isUa ? "Розмір файлу перевищує 10 МБ" : "File exceeds 10MB limit");
      return;
    }

    setIsUploadingPdf(true);
    setUploadScanStep(isUa ? "Зчитування бінарного потоку PDF..." : "Reading document binary stream...");

    const t1 = setTimeout(() => {
      setUploadScanStep(isUa ? "Видобування досвіду та контексту..." : "Extracting experience & candidate background...");
    }, 600);
    const t2 = setTimeout(() => {
      setUploadScanStep(isUa ? "Аналіз стеку технологій та проєктів..." : "Detecting tech stack & competencies...");
    }, 1400);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/resume/parse", {
        method: "POST",
        body: formData,
      });

      clearTimeout(t1);
      clearTimeout(t2);

      const data = await res.json();
      if (res.ok && data.success) {
        const parsed =
          data.profile && typeof data.profile === "object"
            ? (data.profile as {
                role?: string;
                level?: string;
                techStack?: string[];
                summary?: string;
                petProjects?: Array<{
                  id?: string;
                  name?: string;
                  title?: string;
                  description?: string;
                  keyHighlight?: string;
                  keyAchievement?: string;
                }>;
                customContext?: string;
                cvContext?: string;
              })
            : (data as {
                role?: string;
                level?: string;
                techStack?: string[];
                summary?: string;
                petProjects?: Array<{
                  id?: string;
                  name?: string;
                  title?: string;
                  description?: string;
                  keyHighlight?: string;
                  keyAchievement?: string;
                }>;
                customContext?: string;
                cvContext?: string;
              });

        const incomingStack = Array.isArray(parsed.techStack) ? parsed.techStack : [];
        const mergedStack = Array.from(
          new Set([...(candidateProfile?.techStack || []), ...incomingStack])
        );
        const mappedProjects =
          Array.isArray(parsed.petProjects) && parsed.petProjects.length > 0
            ? parsed.petProjects.map((item, idx) => ({
                id: item.id || `parsed_proj_${Date.now()}_${idx}`,
                name: item.name || item.title || `Project #${idx + 1}`,
                description: item.description || "",
                keyHighlight: item.keyHighlight || item.keyAchievement || "",
              }))
            : candidateProfile?.petProjects || [];

        const validLevels = new Set(["junior", "middle", "senior", "lead"]);
        const normalizedLevel =
          typeof parsed.level === "string" && validLevels.has(parsed.level.toLowerCase())
            ? (parsed.level.toLowerCase() as "junior" | "middle" | "senior" | "lead")
            : candidateProfile?.level || "middle";

        const extractedContext = parsed.cvContext || parsed.summary || data.fullText || parsed.customContext || "";

        const updatedProfile: CandidateProfile = {
          ...(candidateProfile || {
            role: "Software Engineer",
            techStack: [],
            petProjects: [],
            customContext: "",
          }),
          age: candidateProfile?.age || 25,
          level: normalizedLevel,
          role: parsed.role || candidateProfile?.role || "Software Engineer",
          techStack: mergedStack.length > 0 ? mergedStack : (candidateProfile?.techStack || []),
          petProjects: mappedProjects,
          customContext: parsed.customContext || candidateProfile?.customContext || "",
          cvContext: extractedContext || candidateProfile?.cvContext || "",
          jobDescription: candidateProfile?.jobDescription || "",
        };

        onProfileChange(updatedProfile);

        const nextResumeContext = extractedContext || resumeContext;
        if (extractedContext) {
          onResumeContextChange(extractedContext);
        }

        // Sync both structured CandidateProfile and resumeContext to /api/profile/context
        syncCandidateProfileToServer(updatedProfile, extractedContext || undefined);
        setBaseline(JSON.stringify({ p: updatedProfile, r: nextResumeContext }));
        savedRef.current = { p: updatedProfile, r: nextResumeContext };

        // Auto-save to localStorage
        try {
          localStorage.setItem("ghostboard_candidate_profile", JSON.stringify(updatedProfile));
        } catch {}

        toast.success(
          isUa
            ? `Резюме успішно розпізнано! Роль: ${parsed.role || updatedProfile.role}, знайдено навичок: ${incomingStack.length}`
            : `CV parsed! Role: ${parsed.role || updatedProfile.role}, skills: ${incomingStack.length}`
        );
      } else {
        toast.error(data.error || (isUa ? "Не вдалося розпізнати PDF" : "Failed to parse PDF"));
      }
    } catch {
      toast.error(isUa ? "Помилка завантаження файлу" : "Error uploading file");
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      setIsUploadingPdf(false);
      setUploadScanStep("");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processPdfFile(e.dataTransfer.files[0]);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-white/10 bg-zinc-900/60 px-4 py-2.5 text-sm text-white placeholder-zinc-500 transition-colors focus:border-red-500/40 focus:outline-none focus:ring-2 focus:ring-red-500/10";

  const sections = [
    { id: "sp-cv", n: 1, title: isUa ? "Резюме" : "Resume", done: hasCv },
    { id: "sp-role", n: 2, title: isUa ? "Роль і грейд" : "Role & level", done: hasRole },
    { id: "sp-stack", n: 3, title: isUa ? "Стек" : "Stack", done: stackCount >= 3 },
    { id: "sp-job", n: 4, title: isUa ? "Вакансія" : "Target job", done: hasJd },
  ];

  return (
    <div className="space-y-5 pb-28">
      {/* Step navigator */}
      <div className="flex flex-wrap gap-2">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors ${
              s.done
                ? "border-[#00d294]/25 bg-[#00d294]/[0.06] text-zinc-200"
                : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
            }`}
          >
            <span className={s.done ? "text-[#00d294]" : "text-zinc-600"}>{s.done ? "✓" : s.n}</span>
            {s.title}
          </button>
        ))}
      </div>

      {/* 1. Resume */}
      <Card
        isUa={isUa}
        id="sp-cv"
        n={1}
        done={hasCv}
        title={isUa ? "Ваше резюме" : "Your resume"}
        desc={
          isUa
            ? "Завантажте файл — ми самі витягнемо роль, стек і проєкти. Або вставте текст вручну. Копілот відповідатиме з вашого реального досвіду."
            : "Upload a file and we'll extract role, stack and projects. Or paste text manually. Copilot answers from your real experience."
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files[0]) processPdfFile(e.target.files[0]);
            e.target.value = "";
          }}
        />
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border border-dashed p-5 transition-colors ${
            isDragging ? "border-red-400 bg-red-500/10" : "border-white/15 bg-white/[0.02]"
          }`}
        >
          {isUploadingPdf ? (
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-red-400" />
              <div>
                <p className="text-sm font-medium text-white">{isUa ? "Аналізуємо резюме…" : "Analyzing your resume…"}</p>
                <p className="text-xs text-zinc-400">{uploadScanStep || "…"}</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300">
                  <FileText className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-medium text-white">
                    {hasCv
                      ? isUa
                        ? `Резюме збережено · ${cvChars.toLocaleString()} символів`
                        : `Resume on file · ${cvChars.toLocaleString()} characters`
                      : isUa
                      ? "Перетягніть PDF-резюме сюди"
                      : "Drop a PDF resume here"}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {isUa ? "Лише PDF до 10 МБ · файл обробляється в пам'яті й не зберігається" : "PDF only up to 10 MB · processed in memory, the file itself is not stored"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-all hover:bg-zinc-200 active:scale-[0.97]"
              >
                <Upload className="h-3.5 w-3.5" />
                {hasCv ? (isUa ? "Замінити файл" : "Replace file") : isUa ? "Обрати файл" : "Choose file"}
              </button>
            </div>
          )}
        </div>

        <div>
          <Label hint={`${cvChars.toLocaleString()} ${isUa ? "симв." : "chars"}`}>
            {isUa ? "Текст резюме (можна редагувати)" : "Resume text (editable)"}
          </Label>
          <textarea
            value={resumeContext}
            onChange={(e) => onResumeContextChange(e.target.value)}
            placeholder={
              isUa
                ? "5 років з Go, Kubernetes, Kafka. Вів міграцію платіжного шлюзу на 40k RPS…"
                : "5 years with Go, Kubernetes, Kafka. Led a payment gateway migration at 40k RPS…"
            }
            className={`${inputCls} min-h-[160px] resize-y text-[13px] leading-relaxed`}
          />
          {hasCv && (
            <button
              type="button"
              onClick={() => onResumeContextChange("")}
              className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-500 transition-colors hover:text-red-300"
            >
              <Trash2 className="h-3 w-3" />
              {isUa ? "Очистити текст" : "Clear text"}
            </button>
          )}
        </div>
      </Card>

      {/* 2. Role & level */}
      <Card
        isUa={isUa}
        id="sp-role"
        n={2}
        done={hasRole}
        title={isUa ? "Роль і грейд" : "Role & seniority"}
        desc={
          isUa
            ? "Від цього залежить глибина відповідей: системний дизайн, термінологія, складність коду."
            : "Sets the depth of answers: system design, terminology and code complexity."
        }
      >
        <div>
          <Label>{isUa ? "Швидкий вибір" : "Quick pick"}</Label>
          <div className="flex flex-wrap gap-1.5">
            {rolePresets.map((item) => {
              const isSelected = selectedRoleKey === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectPreset(item.key)}
                  aria-pressed={isSelected}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? "border-red-500/40 bg-red-500/15 font-semibold text-white"
                      : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <Label hint={isUa ? "Змінює пресет — можна відредагувати" : "Overrides the preset — edit freely"}>
            {isUa ? "Назва посади" : "Job title"}
          </Label>
          <input
            type="text"
            value={candidateProfile?.role || ""}
            onChange={(e) => patch({ role: e.target.value })}
            placeholder={isUa ? "Senior Backend Engineer (Python / FastAPI)" : "Senior Backend Engineer (Python / FastAPI)"}
            className={inputCls}
          />
        </div>

        <div>
          <Label>{isUa ? "Грейд" : "Seniority"}</Label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
            {levels.map((lvl) => {
              const isSelected = (candidateProfile?.level || "middle") === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() =>
                    patch({
                      level: lvl.id as "junior" | "middle" | "senior" | "lead",
                      age: lvl.id === "junior" ? 21 : lvl.id === "middle" ? 24 : lvl.id === "senior" ? 28 : 33,
                    })
                  }
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center transition-all ${
                    isSelected
                      ? "border-white bg-white text-zinc-950 shadow-[0_0_20px_rgba(255,255,255,0.12)]"
                      : "border-white/[0.08] bg-zinc-900/40 text-zinc-300 hover:bg-zinc-900/80"
                  }`}
                >
                  <span className="block text-xs font-semibold">{lvl.label}</span>
                  <span className={`block text-[10px] ${isSelected ? "text-zinc-600" : "text-zinc-500"}`}>{lvl.sub}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* 3. Stack */}
      <Card
        isUa={isUa}
        id="sp-stack"
        n={3}
        done={stackCount >= 3}
        title={isUa ? "Стек технологій" : "Tech stack"}
        desc={
          isUa
            ? "Додайте мінімум 3 технології — Копілот говоритиме саме ними. Enter або кома додає тег."
            : "Add at least 3 technologies — Copilot will speak in them. Press Enter or comma to add."
        }
      >
        <div className="min-h-[44px] rounded-2xl border border-white/[0.06] bg-zinc-900/40 p-3">
          {stackCount === 0 ? (
            <p className="py-1 text-xs text-zinc-500">{isUa ? "Поки порожньо — оберіть роль або додайте вручну" : "Nothing yet — pick a role or add manually"}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {candidateProfile?.techStack?.map((tech) => (
                <span
                  key={tech}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs text-zinc-100"
                >
                  {tech}
                  <button
                    type="button"
                    onClick={() => onRemoveTag(tech)}
                    aria-label={`${isUa ? "Видалити" : "Remove"} ${tech}`}
                    className="cursor-pointer text-zinc-500 transition-colors hover:text-red-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newProfileTag}
            onChange={(e) => onNewTagChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                onAddTag();
              }
            }}
            placeholder={isUa ? "Redis, Docker, Kafka…" : "Redis, Docker, Kafka…"}
            className={`${inputCls} flex-1 !py-2 !text-xs`}
          />
          <button
            type="button"
            onClick={onAddTag}
            disabled={!newProfileTag.trim()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            {isUa ? "Додати" : "Add"}
          </button>
        </div>
        <p className={`text-[11px] ${stackCount >= 3 ? "text-[#00d294]" : "text-zinc-500"}`}>
          {stackCount >= 3
            ? isUa ? `✓ ${stackCount} технологій — достатньо` : `✓ ${stackCount} technologies — good to go`
            : isUa ? `Ще ${3 - stackCount} до мінімуму` : `${3 - stackCount} more to reach the minimum`}
        </p>
      </Card>

      {/* 4. Target job */}
      <Card
        isUa={isUa}
        id="sp-job"
        n={4}
        done={hasJd}
        optional
        title={isUa ? "Вакансія, на яку йдете" : "The job you're targeting"}
        desc={
          isUa
            ? "Вставте опис вакансії — Копілот підсвітить те, що хоче почути рекрутер, і підлаштує відповіді."
            : "Paste the job description — Copilot emphasises what the recruiter wants to hear."
        }
      >
        <div>
          <Label>{isUa ? "Компанія" : "Company"}</Label>
          <input
            type="text"
            value={candidateProfile?.targetCompany || ""}
            onChange={(e) => patch({ targetCompany: e.target.value })}
            placeholder="Revolut, Stripe, Grammarly…"
            className={inputCls}
          />
        </div>
        <div>
          <Label hint={`${(candidateProfile?.jobDescription || "").length.toLocaleString()} ${isUa ? "симв." : "chars"}`}>
            {isUa ? "Опис вакансії" : "Job description"}
          </Label>
          <textarea
            value={candidateProfile?.jobDescription || ""}
            onChange={(e) => patch({ jobDescription: e.target.value })}
            placeholder={isUa ? "Вставте текст вакансії з LinkedIn, DOU або сайту компанії…" : "Paste the posting from LinkedIn or the company site…"}
            className={`${inputCls} min-h-[140px] resize-y text-[13px] leading-relaxed`}
          />
        </div>
      </Card>

      {/* Sticky save bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 lg:bottom-6">
        <div
          className={`pointer-events-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-[0_16px_48px_rgba(0,0,0,0.7)] backdrop-blur-xl transition-all duration-300 ${
            isDirty
              ? "translate-y-0 border-red-500/30 bg-zinc-950/95 opacity-100"
              : "pointer-events-none translate-y-4 border-white/10 bg-zinc-950/80 opacity-0"
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="flex items-center gap-2 text-xs text-zinc-200">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]" />
            {isUa ? "Є незбережені зміни" : "Unsaved changes"}
            <kbd className="hidden rounded border border-white/10 px-1.5 font-mono text-[10px] text-zinc-500 sm:inline">Ctrl/⌘ S</kbd>
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDiscard}
              disabled={isSyncing}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-400 transition-colors hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isUa ? "Скасувати" : "Discard"}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAll()}
              disabled={isSyncing || !isDirty}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-all hover:bg-zinc-200 active:scale-[0.97] disabled:opacity-60"
            >
              {isSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {isSyncing ? (isUa ? "Зберігаємо…" : "Saving…") : isUa ? "Зберегти" : "Save"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
