import type { ScorecardData } from '@/components/arena/HologramScorecard3D';
import type { ArenaCriteriaScores } from '@/components/arena/SpiderRadarChart';

export interface ScorecardItem {
  id?: string;
  question?: string;
  tag?: string;
  quickAnswer?: string;
  hints?: string[];
  codeSnippet?: string;
  confidenceScore?: number;
  score?: number;
  scores?: Partial<ArenaCriteriaScores>;
  feedback?: string;
  meta?: {
    domain?: string;
    level?: string;
    language?: string;
  };
}

export interface ScorecardSessionLike {
  id?: string;
  title?: string | null;
  timestamp: number;
  durationSec?: number | null;
  questionsCount?: number | null;
  items?: unknown;
  scorecardData?: Partial<ScorecardData> & {
    scores?: Partial<ArenaCriteriaScores>;
  };
}

const KNOWN_LEVEL_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\bstaff\b/i, label: 'Staff' },
  { re: /\bprincipal\b/i, label: 'Principal' },
  { re: /\blead\b/i, label: 'Lead' },
  { re: /\bsenior\b/i, label: 'Senior' },
  { re: /\b(middle|mid[- ]level|mid)\b/i, label: 'Middle' },
  { re: /\bjunior\b/i, label: 'Junior' },
];

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function extractKnownLevel(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (const { re, label } of KNOWN_LEVEL_PATTERNS) {
    if (re.test(trimmed)) return label;
  }
  return null;
}

function normalizeLevel(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return extractKnownLevel(trimmed) || trimmed.slice(0, 32);
}

function inferTrackFromItemsOrTitle(
  items: ScorecardItem[],
  title?: string | null
): string {
  for (const it of items) {
    const domain = it.meta?.domain?.trim();
    if (domain && domain.toLowerCase() !== 'general') {
      return domain;
    }
  }

  const tagCounts = new Map<string, number>();
  for (const it of items) {
    const rawTag = (it.tag || '').replace(/^#/, '').trim();
    if (
      !rawTag ||
      rawTag.toLowerCase() === 'interviewqa' ||
      rawTag.toLowerCase() === 'copilot'
    ) {
      continue;
    }
    tagCounts.set(rawTag, (tagCounts.get(rawTag) || 0) + 1);
  }
  if (tagCounts.size > 0) {
    const topTag = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1])[0][0];
    return topTag;
  }

  if (title && title.trim()) {
    const cleaned = title
      .replace(/^Співбесіда від\s*/i, '')
      .replace(/\s*[•|]\s*\d+\/100$/i, '')
      .trim();
    if (cleaned && !/^\d{1,4}[./-]\d{1,2}/.test(cleaned)) {
      return cleaned.slice(0, 64);
    }
  }

  return 'Technical Interview';
}

export function buildScorecardFromSession(
  slug: string,
  session: ScorecardSessionLike
): {
  scorecardData: ScorecardData;
  rawItems: ScorecardItem[];
  hasStoredEvaluation: boolean;
} {
  const rawItems = (Array.isArray(session.items) ? session.items : []) as ScorecardItem[];
  const storedScorecard = session.scorecardData;
  const questionsCount = session.questionsCount || rawItems.length || 0;

  // 1. Resolve per-dimension scores strictly from stored evaluation data (never fake offsets)
  let resolvedScores: ArenaCriteriaScores | null = null;
  let hasStoredEvaluation = false;

  if (storedScorecard?.scores) {
    const s = storedScorecard.scores;
    const vals = [
      s.technicalAccuracy,
      s.architecturalVision,
      s.communication,
      s.stressResilience,
      s.thinkingSpeed,
    ];
    if (vals.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      resolvedScores = {
        technicalAccuracy: clampScore(s.technicalAccuracy as number),
        architecturalVision: clampScore(s.architecturalVision as number),
        communication: clampScore(s.communication as number),
        stressResilience: clampScore(s.stressResilience as number),
        thinkingSpeed: clampScore(s.thinkingSpeed as number),
      };
      hasStoredEvaluation = true;
    }
  }

  if (!resolvedScores) {
    const itemsWithDimensions = rawItems.filter(
      (it) =>
        it.scores &&
        typeof it.scores.technicalAccuracy === 'number' &&
        typeof it.scores.architecturalVision === 'number' &&
        typeof it.scores.communication === 'number'
    );
    if (itemsWithDimensions.length > 0) {
      const avgDim = (key: keyof ArenaCriteriaScores) => {
        const vals = itemsWithDimensions
          .map((it) => it.scores?.[key])
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        if (vals.length === 0) return 0;
        return clampScore(vals.reduce((a, b) => a + b, 0) / vals.length);
      };
      resolvedScores = {
        technicalAccuracy: avgDim('technicalAccuracy'),
        architecturalVision: avgDim('architecturalVision'),
        communication: avgDim('communication'),
        stressResilience: avgDim('stressResilience'),
        thinkingSpeed: avgDim('thinkingSpeed'),
      };
      hasStoredEvaluation = true;
    }
  }

  let overallScore = 0;
  if (typeof storedScorecard?.overallScore === 'number' && Number.isFinite(storedScorecard.overallScore)) {
    overallScore = clampScore(storedScorecard.overallScore);
    hasStoredEvaluation = true;
  } else if (resolvedScores) {
    const sum =
      resolvedScores.technicalAccuracy +
      resolvedScores.architecturalVision +
      resolvedScores.communication +
      resolvedScores.stressResilience +
      resolvedScores.thinkingSpeed;
    overallScore = clampScore(sum / 5);
  } else {
    const numericItemScores = rawItems
      .map((it) =>
        typeof it.score === 'number'
          ? it.score
          : typeof it.confidenceScore === 'number'
            ? it.confidenceScore
            : null
      )
      .filter((v): v is number => v !== null && Number.isFinite(v));

    if (numericItemScores.length > 0) {
      overallScore = clampScore(
        numericItemScores.reduce((a, b) => a + b, 0) / numericItemScores.length
      );
      resolvedScores = {
        technicalAccuracy: overallScore,
        architecturalVision: overallScore,
        communication: overallScore,
        stressResilience: overallScore,
        thinkingSpeed: overallScore,
      };
      hasStoredEvaluation = true;
    }
  }

  if (!resolvedScores) {
    resolvedScores = {
      technicalAccuracy: 0,
      architecturalVision: 0,
      communication: 0,
      stressResilience: 0,
      thinkingSpeed: 0,
    };
  }

  const trackName =
    (typeof storedScorecard?.trackName === 'string' && storedScorecard.trackName.trim()) ||
    inferTrackFromItemsOrTitle(rawItems, session.title);

  const metaLevel = rawItems.map((it) => it.meta?.level).find((l) => typeof l === 'string' && l.trim());
  const level =
    normalizeLevel(storedScorecard?.level) ||
    normalizeLevel(metaLevel) ||
    extractKnownLevel(session.title) ||
    'Not Specified';

  const percentile =
    typeof storedScorecard?.percentile === 'number' && Number.isFinite(storedScorecard.percentile)
      ? clampScore(storedScorecard.percentile)
      : hasStoredEvaluation
        ? clampScore(overallScore)
        : 0;

  const feedbackSnippets = rawItems
    .map((it) => (typeof it.feedback === 'string' ? it.feedback.trim() : ''))
    .filter(Boolean);

  const summaryFeedback =
    (typeof storedScorecard?.summaryFeedback === 'string' && storedScorecard.summaryFeedback.trim()) ||
    (feedbackSnippets.length > 0
      ? feedbackSnippets.slice(0, 2).join(' ')
      : hasStoredEvaluation
        ? `Session evaluated across ${questionsCount} question(s) in ${trackName} (${level}) with an overall score of ${overallScore}/100.`
        : `Recorded ${questionsCount} question(s) in ${trackName}. Automated rubric evaluation is not attached to this live copilot transcript.`);

  const verifiedBadge =
    (typeof storedScorecard?.verifiedBadge === 'string' && storedScorecard.verifiedBadge.trim()) ||
    (hasStoredEvaluation ? `Evaluated ${trackName} Session` : 'Recorded Interview Transcript');

  const candidateName =
    (typeof storedScorecard?.candidateName === 'string' && storedScorecard.candidateName.trim()) ||
    (session.title ? session.title.replace(/^Співбесіда від\s*/i, 'Кандидат ') : 'Ghostboard Candidate');

  const scorecardData: ScorecardData = {
    slug,
    candidateName,
    trackName,
    level,
    verifiedBadge,
    overallScore,
    percentile,
    scores: resolvedScores,
    dateStr: new Date(session.timestamp).toLocaleDateString('uk-UA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
    durationSec: session.durationSec || 0,
    totalQuestions: questionsCount,
    summaryFeedback,
  };

  return {
    scorecardData,
    rawItems,
    hasStoredEvaluation,
  };
}
