import { callGeminiWithFallback, FLASH_MODELS, getCleanGeminiKey } from '@/lib/geminiApi';
import {
  buildGhostboardSystemPrompt,
  buildGhostboardUserPrompt,
  parseStructuredGhostboardOutput,
  type AiModifier,
  type CandidateContext,
} from '@/lib/aiPromptCore';
import type { SyncQAItem } from '@/lib/interviewSyncStore';

export const COMPANION_MODIFIER_ACTIONS = [
  'MAKE_CONCISE',
  'shorter',
  'SIMPLIFY',
  'simpler',
  'SHOW_CODE',
  'code',
  'RE_ANGLE',
  're_angle',
] as const;

export type CompanionModifierAction = (typeof COMPANION_MODIFIER_ACTIONS)[number];

interface ModifierDescriptor {
  aiModifier: AiModifier;
  deliveryTip: string;
}

const MODIFIER_MAP: Record<CompanionModifierAction, ModifierDescriptor> = {
  MAKE_CONCISE: {
    aiModifier: 'shorter',
    deliveryTip: '⚡ Режим "Коротше": говори тільки хук і 2 тези, уникай води.',
  },
  shorter: {
    aiModifier: 'shorter',
    deliveryTip: '⚡ Режим "Коротше": говори тільки хук і 2 тези, уникай води.',
  },
  SIMPLIFY: {
    aiModifier: 'simpler',
    deliveryTip: '💡 Пояснюй на побутовій аналогії, уникай важкого академічного жаргону.',
  },
  simpler: {
    aiModifier: 'simpler',
    deliveryTip: '💡 Пояснюй на побутовій аналогії, уникай важкого академічного жаргону.',
  },
  SHOW_CODE: {
    aiModifier: 'code',
    deliveryTip: '💻 Акцент на код: зверни увагу на структуру алгоритму та асимптотику.',
  },
  code: {
    aiModifier: 'code',
    deliveryTip: '💻 Акцент на код: зверни увагу на структуру алгоритму та асимптотику.',
  },
  RE_ANGLE: {
    aiModifier: 're_angle',
    deliveryTip: '🔄 Інший ракурс: підійди до питання через архітектурні trade-offs та альтернативи.',
  },
  re_angle: {
    aiModifier: 're_angle',
    deliveryTip: '🔄 Інший ракурс: підійди до питання через архітектурні trade-offs та альтернативи.',
  },
};

export function isCompanionModifierAction(action: unknown): action is CompanionModifierAction {
  return typeof action === 'string' && action in MODIFIER_MAP;
}

export async function applyCompanionModifier(params: {
  action: CompanionModifierAction;
  activeQA: SyncQAItem;
  outputLanguage?: string;
  helperLanguage?: string;
  candidateProfile?: CandidateContext | null;
}): Promise<{
  updatedQA: SyncQAItem;
  regenerated: boolean;
  modifierDispatched: AiModifier;
  modelUsed?: string;
}> {
  const { aiModifier, deliveryTip } = MODIFIER_MAP[params.action];
  const { activeQA } = params;
  const apiKey = getCleanGeminiKey();

  if (apiKey && activeQA.question) {
    try {
      const { systemPrompt } = buildGhostboardSystemPrompt({
        question: activeQA.question,
        modifier: aiModifier,
        profile: params.candidateProfile || undefined,
        outputLanguage: params.outputLanguage || 'uk',
        helperLanguage: params.helperLanguage || 'uk',
        patchSlot: 'full',
      });

      const previousSummary = activeQA.quickAnswer || activeQA.startHook || '';
      const userPrompt = buildGhostboardUserPrompt(
        activeQA.question,
        previousSummary ? [{ question: activeQA.question, shortHook: previousSummary, answer: previousSummary }] : undefined
      );

      const res = await callGeminiWithFallback({
        apiKey,
        models: FLASH_MODELS,
        systemInstruction: systemPrompt,
        prompt: userPrompt,
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 750,
        },
        timeoutMs: 8000,
      });

      if (res.ok && res.text && !res.text.includes('<<<IGNORE>>>')) {
        const parsed = parseStructuredGhostboardOutput(res.text);
        const cleanHook = (parsed.hook || '').trim();
        const cleanPillars = parsed.pillars.filter((p) => p.trim().length > 0);
        const cleanDeepDive = (parsed.deepDive || '').trim();

        if (cleanHook || cleanPillars.length > 0 || cleanDeepDive) {
          const updatedQA: SyncQAItem = {
            ...activeQA,
            startHook: cleanHook || activeQA.startHook,
            quickAnswer: cleanHook || activeQA.quickAnswer,
            hints: cleanPillars.length > 0 ? cleanPillars : activeQA.hints,
            pillars: cleanPillars.length > 0 ? cleanPillars : activeQA.pillars,
            codeSnippet: cleanDeepDive || activeQA.codeSnippet,
            deepDive: cleanDeepDive || activeQA.deepDive,
            followUpTrap: parsed.followUpTrap || activeQA.followUpTrap,
            deliveryTip,
            timestamp: Date.now(),
          };
          return {
            updatedQA,
            regenerated: true,
            modifierDispatched: aiModifier,
            modelUsed: res.modelUsed,
          };
        }
      }
    } catch {
      // Fall through cleanly without mutating or truncating original answer prose
    }
  }

  // Honest fallback when LLM key is absent or provider is offline:
  // Dispatch the delivery modifier & preserve original answer intact (no .slice(0, 160) or prefix hacks).
  return {
    updatedQA: {
      ...activeQA,
      deliveryTip,
      timestamp: Date.now(),
    },
    regenerated: false,
    modifierDispatched: aiModifier,
  };
}
