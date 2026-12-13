/**
 * Teleprompter answer parsing: raw LLM stream -> render-ready structure.
 * Pure, self-contained TypeScript module shared across Web and Desktop.
 *
 * Guarantees:
 *  - `<<<META>>>`, `<<<PHASE_n:...>>>`, `<<<END>>>` and half-received tags never reach the screen;
 *  - markdown emphasis is converted to structure (`strong` / `code` tokens) so raw `**` never shows;
 *  - plain answers without phase tags (screenshot analysis, legacy server) degrade gracefully;
 *  - `<<<IGNORE>>>` (not a question) is reported so the caller can drop the card.
 */

export {
  highlightCode,
  TOKEN_CLASS,
  type CodeToken,
  type CodeTokenKind,
} from './highlight';

export interface MetaTagInfo {
  domain: string;
  level: string;
  language: string;
  raw: string;
}

export type PatchTargetSlot =
  | 'full'
  | 'speculative_hook'
  | 'rest_after_hook'
  | 'hook_and_pillars'
  | 'deep_dive'
  | 'trap';

export interface StructuredAnswerSlots {
  meta?: string;
  hook: string;
  pillars: string[];
  deepDive: string;
  followUpTrap?: {
    question: string;
    answer: string;
  };
}

const MULTI_NEWLINE_RE = /\n{3,}/g;

// Module-level compiled RegExps for delimiter stripping & phase cleanup
const TRAILING_SENTINEL_RE = /(?:\r?\n|\s)*(?:<<<\s*END\s*>>>|\[DONE\])\s*$/gi;
const UNCLOSED_TRIPLE_ANGLE_RE = /(?:\r?\n|\s)*<{3,}[^\n<>]*>{0,2}$/i;
const LONE_OPEN_ANGLE_LINE_RE = /(?:^|\r?\n)[ \t]*<{1,2}$/;
const PARTIAL_TAG_KEYWORD_RE =
  /(?:\r?\n|\s)*<{1,2}[ \t]*(?:M(?:E(?:T(?:A[^\n>]*)?)?)?|P(?:H(?:A(?:S(?:E[^\n>]*)?)?)?)?|E(?:N(?:D)?)?|I(?:G(?:N(?:O(?:R(?:E)?)?)?)?)?)$/i;
const PARTIAL_DONE_BRACKET_RE = /(?:\r?\n|\s)*\[(?:D(?:O(?:N(?:E\]?)?)?)?)?$/i;
const BARE_TRIPLE_ANGLE_TAIL_RE = /(?:^|\s)(?:<{3,}|>{3,})\s*$/g;
const BARE_TRIPLE_GT_TAIL_RE = /(?:^|\s)>{3,}\s*$/g;

const COMPLETE_META_TAG_RE = /<<<\s*META:[^>]+>>>/gi;
const COMPLETE_META_TAG_SINGLE_RE = /<<<META:\s*([^>]+)>>>/i;
const META_STRIP_RE = /<<<META:[^>]+>>>/gi;
const UNCLOSED_META_TAIL_RE = /(?:^|\n)\s*<{3,}META:[^>]*$/i;
const PHASE_TAG_CAPTURE_RE = /<<<\s*PHASE_[123]:[A-Za-z0-9_]+\s*>>>/gi;
const END_TAG_RE = /<<<\s*END\s*>>>/gi;
const DONE_SENTINEL_RE = /\[DONE\]/gi;
const LEAD_TRIPLE_LT_RE = /^<{3,}\s*/g;
const TRAIL_TRIPLE_LT_RE = /\s*<{3,}$/g;
const LEAD_TRIPLE_GT_RE = /^>{3,}\s*/g;
const TRAIL_TRIPLE_GT_RE = /\s*>{3,}$/g;

const HAS_PHASE_1_HOOK_RE = /<<<PHASE_1:HOOK>>>/i;
const PHASE_1_HOOK_SECTION_RE =
  /<<<PHASE_1:HOOK>>>([\s\S]*?)(?:<<<PHASE_2:PILLARS>>>|<<<PHASE_3:DEEP_DIVE>>>|<<<END>>>|\[DONE\]|$)/i;
const FALLBACK_HOOK_SECTION_RE =
  /^([\s\S]*?)(?:<<<PHASE_2:PILLARS>>>|<<<PHASE_3:DEEP_DIVE>>>|<<<END>>>|\[DONE\]|$)/i;
const PHASE_2_PILLARS_SECTION_RE =
  /<<<PHASE_2:PILLARS>>>([\s\S]*?)(?:<<<PHASE_3:DEEP_DIVE>>>|<<<END>>>|\[DONE\]|$)/i;
const PHASE_3_DEEP_DIVE_SECTION_RE =
  /<<<PHASE_3:DEEP_DIVE>>>([\s\S]*?)(?:<<<END>>>|\[DONE\]|$)/i;
const INLINE_BULLET_SPLIT_RE = /([^\n])\s*•\s+/g;
const LINE_BULLET_NORMALIZE_RE = /^\s*•\s+/gm;
const PILLAR_BULLET_PREFIX_RE = /^[•\-\*]\s*/;
const TRAILING_SENTINEL_OR_END_RE = /\s*(?:<<<END>>>|\[DONE\])\s*$/gi;
const TRAILING_SENTINEL_COMPACT_RE = /(?:<<<END>>>|\[DONE\])\s*$/gi;
const HAS_DONE_RE = /\[DONE\]/i;
const HAS_END_TAG_RE = /<<<END>>>/i;
const HAS_PHASE_PREFIX_RE = /<<<PHASE_/i;

const MAX_PARSER_LRU = 128;
const MAX_TOKENIZER_LRU = 256;

function parserLruGet<V>(cache: Map<string, V>, key: string): V | undefined {
  const val = cache.get(key);
  if (val !== undefined) {
    cache.delete(key);
    cache.set(key, val);
  }
  return val;
}

function parserLruSet<V>(cache: Map<string, V>, key: string, val: V, limit: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, val);
}

const cleanStreamTextCache = new Map<string, string>();
const tokenizeInlineCache = new Map<string, InlineToken[]>();
const parseBlocksCache = new Map<string, Block[]>();
const parseAnswerCache = new Map<string, ParsedAnswer>();

/**
 * Extracts fenced code blocks (including unclosed trailing fences during token streaming)
 * out of prose so code never leaks into spoken Hook/Pillars or gets shredded by line splitting.
 */
export function extractFencedCodeBlocks(text: string): { prose: string; codeBlocks: string[] } {
  if (!text || !text.includes('```')) {
    return { prose: text, codeBlocks: [] };
  }

  const proseParts: string[] = [];
  const codeBlocks: string[] = [];
  let idx = 0;

  while (idx < text.length) {
    const openIdx = text.indexOf('```', idx);
    if (openIdx === -1) {
      proseParts.push(text.slice(idx));
      break;
    }

    proseParts.push(text.slice(idx, openIdx));
    const closeIdx = text.indexOf('```', openIdx + 3);
    if (closeIdx === -1) {
      // Unclosed fence while streaming: isolate it from prose immediately
      codeBlocks.push(text.slice(openIdx).trim());
      break;
    }

    codeBlocks.push(text.slice(openIdx, closeIdx + 3).trim());
    idx = closeIdx + 3;
  }

  const prose = proseParts
    .join('')
    .replace(MULTI_NEWLINE_RE, '\n\n')
    .trim();

  return { prose, codeBlocks };
}

/**
 * Strips partial delimiters (e.g. <, <<, <<<, <<<META: ..., <<<PHASE_1:H, <<<PHASE_2:PILL, <<<PHASE_3:DEEP, <<<END)
 * and sentinels ([DONE], <<<END>>>) that occur at the trailing end of a streaming buffer chunk before they fully arrive.
 * Safely preserves valid code and math symbols (<, <<, generics, tags, bitshifts).
 */
export function stripTrailingPartialDelimiter(text: string): string {
  if (!text) return '';
  if (!text.includes('<') && !text.includes('>') && !text.includes('[')) {
    return text.trim();
  }
  return text
    .replace(TRAILING_SENTINEL_RE, '')
    .replace(UNCLOSED_TRIPLE_ANGLE_RE, '')
    .replace(LONE_OPEN_ANGLE_LINE_RE, '')
    .replace(PARTIAL_TAG_KEYWORD_RE, '')
    .replace(PARTIAL_DONE_BRACKET_RE, '')
    .replace(BARE_TRIPLE_ANGLE_TAIL_RE, '')
    .trim();
}

function cleanPhaseContent(str: string): string {
  if (!str) return '';
  let cleaned = stripTrailingPartialDelimiter(str);
  if (!cleaned.includes('<') && !cleaned.includes('>') && !cleaned.includes('[')) {
    return cleaned;
  }
  cleaned = cleaned
    .replace(COMPLETE_META_TAG_RE, '')
    .replace(PHASE_TAG_CAPTURE_RE, '')
    .replace(END_TAG_RE, '')
    .replace(DONE_SENTINEL_RE, '')
    .replace(LEAD_TRIPLE_LT_RE, '')
    .replace(TRAIL_TRIPLE_LT_RE, '')
    .replace(LEAD_TRIPLE_GT_RE, '')
    .replace(TRAIL_TRIPLE_GT_RE, '');
  return cleaned.trim();
}

/**
 * Parses progressive 3-phase stream delimiters from raw accumulator text.
 */
export function parseDualStreamDelimiters(rawText: string): {
  meta?: MetaTagInfo;
  hook: string;
  pillars: string[];
  deepDive: string;
} {
  if (!rawText) {
    return { hook: '', pillars: [], deepDive: '' };
  }

  let meta: MetaTagInfo | undefined = undefined;
  let hook = '';
  let pillars: string[] = [];
  let deepDive = '';

  const metaMatch = rawText.match(COMPLETE_META_TAG_SINGLE_RE);
  if (metaMatch) {
    const parts = metaMatch[1].split('|').map((p) => p.trim());
    meta = {
      domain: parts[0] || 'Backend',
      level: parts[1] || 'Senior',
      language: parts[2] || 'EN',
      raw: metaMatch[1].trim(),
    };
  }

  const textForPhases = rawText.includes('META:')
    ? rawText.replace(META_STRIP_RE, '').replace(UNCLOSED_META_TAIL_RE, '')
    : rawText;

  const hasPhase1 = HAS_PHASE_1_HOOK_RE.test(textForPhases);
  if (hasPhase1) {
    const hookMatch = textForPhases.match(PHASE_1_HOOK_SECTION_RE);
    if (hookMatch) {
      hook = cleanPhaseContent(hookMatch[1]);
    }
  } else {
    const fallbackMatch = textForPhases.match(FALLBACK_HOOK_SECTION_RE);
    if (fallbackMatch) {
      hook = cleanPhaseContent(fallbackMatch[1]);
    }
  }

  const extractedCodeBlocks: string[] = [];
  if (hook.includes('```')) {
    const hookExtracted = extractFencedCodeBlocks(hook);
    hook = hookExtracted.prose;
    if (hookExtracted.codeBlocks.length > 0) {
      extractedCodeBlocks.push(...hookExtracted.codeBlocks);
    }
  }

  const pillarsMatch = textForPhases.match(PHASE_2_PILLARS_SECTION_RE);
  if (pillarsMatch) {
    const pillarsExtracted = extractFencedCodeBlocks(pillarsMatch[1]);
    if (pillarsExtracted.codeBlocks.length > 0) {
      extractedCodeBlocks.push(...pillarsExtracted.codeBlocks);
    }
    const rawPillars = cleanPhaseContent(pillarsExtracted.prose)
      .replace(INLINE_BULLET_SPLIT_RE, '$1\n- ')
      .replace(LINE_BULLET_NORMALIZE_RE, '- ');
    pillars = rawPillars
      .split('\n')
      .map((line) => {
        const cleaned = line
          .replace(PILLAR_BULLET_PREFIX_RE, '')
          .replace(TRAILING_SENTINEL_OR_END_RE, '')
          .replace(PHASE_TAG_CAPTURE_RE, '')
          .replace(END_TAG_RE, '');
        return cleanPhaseContent(cleaned);
      })
      .filter(
        (line) =>
          line.length > 0 &&
          !HAS_DONE_RE.test(line) &&
          !HAS_END_TAG_RE.test(line) &&
          !HAS_PHASE_PREFIX_RE.test(line)
      );
  }

  const deepDiveMatch = textForPhases.match(PHASE_3_DEEP_DIVE_SECTION_RE);
  if (deepDiveMatch) {
    const rawDeepDive = deepDiveMatch[1].replace(TRAILING_SENTINEL_COMPACT_RE, '');
    deepDive = cleanPhaseContent(rawDeepDive);
  }
  if (extractedCodeBlocks.length > 0) {
    deepDive = [...extractedCodeBlocks, deepDive].filter(Boolean).join('\n\n');
  }

  hook = cleanPhaseContent(hook);
  deepDive = cleanPhaseContent(deepDive);

  return { meta, hook, pillars, deepDive };
}

/**
 * Surgically merges newly streamed phase output into an existing answer snapshot without
 * wiping untouched phases (e.g., preserving HOOK & PILLARS while streaming a new DEEP_DIVE code block).
 */
export function mergeSurgicalAnswerSlots(
  existing: StructuredAnswerSlots,
  incoming: StructuredAnswerSlots,
  slotMode: PatchTargetSlot
): StructuredAnswerSlots {
  if (slotMode === 'full') {
    return incoming;
  }

  if (slotMode === 'rest_after_hook') {
    return {
      meta: incoming.meta || existing.meta,
      hook: existing.hook || incoming.hook,
      pillars: incoming.pillars.length > 0 ? incoming.pillars : existing.pillars,
      deepDive: incoming.deepDive || existing.deepDive,
      followUpTrap: incoming.followUpTrap || existing.followUpTrap,
    };
  }

  if (slotMode === 'deep_dive') {
    return {
      meta: existing.meta || incoming.meta,
      hook: existing.hook,
      pillars: existing.pillars,
      deepDive: incoming.deepDive || incoming.hook || existing.deepDive,
      followUpTrap: incoming.followUpTrap || existing.followUpTrap,
    };
  }

  if (slotMode === 'hook_and_pillars') {
    return {
      meta: existing.meta || incoming.meta,
      hook: incoming.hook || existing.hook,
      pillars: incoming.pillars.length > 0 ? incoming.pillars : existing.pillars,
      deepDive: existing.deepDive,
      followUpTrap: existing.followUpTrap,
    };
  }

  if (slotMode === 'trap') {
    return {
      meta: existing.meta || incoming.meta,
      hook: existing.hook,
      pillars: existing.pillars,
      deepDive: existing.deepDive,
      followUpTrap: incoming.followUpTrap || existing.followUpTrap,
    };
  }

  return incoming;
}

/**
 * Reconstructs canonical raw tagged text from merged slots so legacy parsers & desktop stream
 * renderers stay 100% synchronized with zero flickering.
 */
export function serializeMergedSlotsToTaggedStream(slots: StructuredAnswerSlots): string {
  const parts: string[] = [];
  if (slots.meta) {
    parts.push(`<<<META: ${slots.meta}>>>`);
  }
  if (slots.hook) {
    parts.push(`<<<PHASE_1:HOOK>>>\n${slots.hook.trim()}`);
  }
  if (slots.pillars && slots.pillars.length > 0) {
    const bulletLines = slots.pillars
      .map((p) => (p.trim().startsWith('-') || p.trim().startsWith('•') ? p.trim() : `- ${p.trim()}`))
      .join('\n');
    parts.push(`<<<PHASE_2:PILLARS>>>\n${bulletLines}`);
  }
  if (slots.deepDive) {
    parts.push(`<<<PHASE_3:DEEP_DIVE>>>\n${slots.deepDive.trim()}`);
  }
  if (slots.followUpTrap && (slots.followUpTrap.question || slots.followUpTrap.answer)) {
    parts.push(
      `<<<PHASE_4:TRAP>>>\nQ: ${slots.followUpTrap.question.trim()}\nA: ${slots.followUpTrap.answer.trim()}`
    );
  }
  return parts.join('\n\n');
}

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'strong'; value: string }
  | { type: 'em'; value: string }
  | { type: 'code'; value: string };

export type Block =
  | { type: 'p'; tokens: InlineToken[] }
  | { type: 'li'; tokens: InlineToken[] }
  | { type: 'h'; tokens: InlineToken[] }
  | { type: 'code'; lang: string; code: string; open: boolean };

export interface ParsedAnswer {
  mode: 'phased' | 'plain';
  ignored: boolean;
  meta?: MetaTagInfo;
  hook: string;
  pillars: string[];
  deepDive: string;
  followUpTrap?: { question: string; answer: string };
  /** Cleaned full text, used for the `plain` mode and for clipboard copy. */
  plain: string;
  /** Highest phase header received so far (0 = none yet). */
  phase: 0 | 1 | 2 | 3 | 4;
}

const PHASE_TAG = /<<<\s*PHASE[-_]?[1-4]/i;
const IGNORE_LEADING_RE = /^\s*<<<\s*IGNORE\s*>>>/i;
const PHASE_4_CHECK_RE = /<<<\s*PHASE[-_]?4/i;
const PHASE_3_CHECK_RE = /<<<\s*PHASE[-_]?3/i;
const PHASE_2_CHECK_RE = /<<<\s*PHASE[-_]?2/i;
const PHASE_1_CHECK_RE = /<<<\s*PHASE[-_]?1/i;
const TRAP_SECTION_RE = /<<<\s*PHASE[-_]?4\s*:?\s*TRAP\s*>>>([\s\S]*?)(?:<<<END>>>|\[DONE\]|$)/i;
const Q_LINE_RE = /(?:^|\n)\s*(?:Q|Question)\s*:\s*([^\n]+)/i;
const A_LINE_RE = /(?:^|\n)\s*(?:A|Answer)\s*:\s*([\s\S]+)/i;
const Q_PREFIX_RE = /^(?:Q|Question)\s*:\s*/i;
const A_PREFIX_RE = /^(?:A|Answer)\s*:\s*/i;
const TRAILING_PIPE_RE = /\|{1,2}$/;
const PHASE_4_STRIP_TAIL_RE = /<<<\s*PHASE[-_]?4\s*:?[A-Za-z0-9_\- ]*>>>[\s\S]*/i;

const CLEAN_META_ALL_RE = /<<<\s*META:[^>]*>>>/gi;
const CLEAN_IGNORE_ALL_RE = /<<<\s*IGNORE\s*>>>/gi;
const CLEAN_PHASE1_RE = /<<<\s*PHASE[-_]?1:[A-Za-z0-9_\-]*\s*>>>/gi;
const CLEAN_PHASE29_RE = /<<<\s*PHASE[-_]?[2-9]:[A-Za-z0-9_\-]*\s*>>>/gi;
const CLEAN_PHASE_ANY_RE = /<<<\s*PHASE[-_]?[A-Za-z0-9_\-:]*\s*>>>/gi;
const LEADING_WS_RE = /^\s+/;

const MD_BOLD_PAIRS_RE = /\*\*([^*\n]+)\*\*/g;
const MD_BOLD_EMPTY_RE = /\*\*/g;
const MD_DANGLING_STAR_RE = /(^|\s)\*(?=\S)/g;
const MD_BACKTICK_RE = /`/g;

const BILINGUAL_RE = /(\([^()\n]{2,120}\))/g;
const CYRILLIC_HINT_RE = /(\([^()\n]*[а-яіїєґА-ЯІЇЄҐёЁ][^()\n]*\))/g;

const NORM_PHASE_ANY_RE = /PHASE[-_]?[1-4]/i;
const NORM_PHASE_1_RE = /<<<\s*PHASE[-_]?1\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;
const NORM_PHASE_2_RE = /<<<\s*PHASE[-_]?2\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;
const NORM_PHASE_3_RE = /<<<\s*PHASE[-_]?3\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;
const NORM_PHASE_4_RE = /<<<\s*PHASE[-_]?4\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi;

const CRLF_RE = /\r\n?/g;
const TRAILING_H_WS_RE = /[ \t]+$/;
const FENCE_LANG_RE = /^([A-Za-z0-9_+#.-]+)/;
const SAME_LINE_WS_TEXT_RE = /^[ \t]+([^\n])/;
const SAME_LINE_ANY_TEXT_RE = /^[ \t]*([^\n])/;
const BLOCK_FENCE_OPEN_RE = /^\s*```\s*([\w+#.-]*)\s*$/;
const BLOCK_FENCE_CLOSE_RE = /^\s*```\s*$/;
const BLOCK_HEADING_RE = /^\s*#{1,4}\s+/;
const BLOCK_LIST_TEST_RE = /^\s*(?:[-•]|\*(?=\s)|\d+[.)])\s+/;
const BLOCK_LIST_STRIP_RE = /^\s*(?:[-•*]|\d+[.)])\s+/;

const STREAM_OPEN_FENCE_RE = /(?:^|(?<=\r?\n))[ \t]*(`{3,})([a-zA-Z0-9_-]*)[ \t]*(?:\r?\n|$)/g;
const TRAILING_NEWLINE_RE = /\r?\n$/;
const closeFenceRegexCache = new Map<number, RegExp>();

function getCloseFenceRegex(fenceLen: number): RegExp {
  let re = closeFenceRegexCache.get(fenceLen);
  if (!re) {
    re = new RegExp(`(?:^|(?<=\\r?\\n))[ \\t]*\`{${fenceLen},}[ \\t]*(?:\\r?\\n|$)`, 'g');
    closeFenceRegexCache.set(fenceLen, re);
  }
  return re;
}

/** Removes the `[ANSWER CONTEXT ...]` and `[CONTINUATION REFINEMENT ...]` blocks appended to questions. */
export function stripQuestionContext(question: string): string {
  let q = question;
  const idx1 = q.indexOf('[ANSWER CONTEXT');
  if (idx1 >= 0) q = q.slice(0, idx1);
  const idx2 = q.indexOf('[CONTINUATION REFINEMENT');
  if (idx2 >= 0) q = q.slice(0, idx2);
  return q.trim();
}

/**
 * Holds unclosed trailing `<` / `<<` / `<<<...` delimiter prefixes in a short buffer
 * until `>>>` closes, guaranteeing `<<<META...>>>`, `<<<PHASE_...>>>`, and `<<<END>>>`
 * never flash on screen during token-by-token streaming.
 * Preserves valid math/code expressions (`< 1000`, `<< 2`, `vector<int>`, `<div>`).
 */
export function holdUnclosedTagBuffer(raw: string): string {
  if (!raw) return '';
  if (!raw.includes('<') && !raw.includes('>') && !raw.includes('[')) {
    return raw;
  }
  return raw
    .replace(TRAILING_SENTINEL_RE, '')
    // Unclosed `<<<...` tag only (0–2 closing `>` chars, never crossing `>` or newlines,
    // and handling non-alnum domain names like `C++` or `Node.js`).
    .replace(UNCLOSED_TRIPLE_ANGLE_RE, '')
    // Lone `<` or `<<` at start of buffer or start of a new line (preserves inline C++ `std::cout <<`).
    .replace(LONE_OPEN_ANGLE_LINE_RE, '')
    // Inline `<` or `<<` only when immediately followed by a real tag keyword prefix.
    .replace(PARTIAL_TAG_KEYWORD_RE, '')
    .replace(PARTIAL_DONE_BRACKET_RE, '')
    // Bare trailing `>>>` only when preceded by start-of-string or whitespace.
    .replace(BARE_TRIPLE_GT_TAIL_RE, '');
}

/**
 * Strips progressive phase markers, sentinels, and partial trailing tags
 * so raw delimiter brackets never leak on screen during streaming.
 */
export function cleanStreamText(raw: string): string {
  if (!raw) return '';
  if (raw.length <= 16384) {
    const cached = parserLruGet(cleanStreamTextCache, raw);
    if (cached !== undefined) return cached;
  }

  let res: string;
  if (!raw.includes('<') && !raw.includes('>') && !raw.includes('[')) {
    res = raw.replace(LEADING_WS_RE, '').replace(MULTI_NEWLINE_RE, '\n\n');
  } else {
    res = holdUnclosedTagBuffer(raw)
      .replace(CLEAN_META_ALL_RE, '')
      .replace(CLEAN_IGNORE_ALL_RE, '')
      .replace(CLEAN_PHASE1_RE, '')
      .replace(CLEAN_PHASE29_RE, '\n\n')
      .replace(CLEAN_PHASE_ANY_RE, '')
      .replace(END_TAG_RE, '')
      .replace(DONE_SENTINEL_RE, '')
      .replace(BARE_TRIPLE_ANGLE_TAIL_RE, '')
      .replace(LEADING_WS_RE, '')
      .replace(MULTI_NEWLINE_RE, '\n\n');
  }

  if (raw.length <= 16384) {
    parserLruSet(cleanStreamTextCache, raw, res, MAX_PARSER_LRU);
  }
  return res;
}

/**
 * Strips raw markdown `**` and dangling emphasis markers from plain string surfaces.
 */
export function stripRawMarkdownAsterisks(text: string): string {
  if (!text) return '';
  if (!text.includes('*')) return text;
  return text
    .replace(MD_BOLD_PAIRS_RE, '$1')
    .replace(MD_BOLD_EMPTY_RE, '')
    .replace(MD_DANGLING_STAR_RE, '$1');
}

/**
 * Splits text into spoken segments and parenthetical native translation hints `(підказка)`
 * for Bilingual Mode (`outputLanguage === 'bilingual'`).
 */
export function splitBilingualSegments(
  text: string,
  bilingualMode = false
): Array<{ text: string; isHint: boolean }> {
  if (!text) return [];
  if (!text.includes('(')) return [{ text, isHint: false }];

  const pattern = bilingualMode ? BILINGUAL_RE : CYRILLIC_HINT_RE;
  pattern.lastIndex = 0;

  const segments: Array<{ text: string; isHint: boolean }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const idx = match.index;
    if (idx > lastIndex) {
      segments.push({ text: text.slice(lastIndex, idx), isHint: false });
    }
    segments.push({ text: match[0], isHint: true });
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isHint: false });
  }

  return segments.length > 0 ? segments : [{ text, isHint: false }];
}

export function parseAnswer(raw: string): ParsedAnswer {
  const input = raw ?? '';
  const canCache = input.length <= 20480;
  if (canCache) {
    const cached = parserLruGet(parseAnswerCache, input);
    if (cached !== undefined) return cached;
  }

  const text = holdUnclosedTagBuffer(input);
  // Test the raw buffer: holdUnclosedTagBuffer() strips a *complete* trailing tag, which
  // would erase a bare `<<<IGNORE>>>` guardrail response before we could detect it.
  if (IGNORE_LEADING_RE.test(input)) {
    const ignoredRes: ParsedAnswer = { mode: 'plain', ignored: true, hook: '', pillars: [], deepDive: '', plain: '', phase: 0 };
    if (canCache) parserLruSet(parseAnswerCache, input, ignoredRes, MAX_PARSER_LRU);
    return ignoredRes;
  }

  let phase: ParsedAnswer['phase'] = 0;
  if (PHASE_4_CHECK_RE.test(text)) phase = 4;
  else if (PHASE_3_CHECK_RE.test(text)) phase = 3;
  else if (PHASE_2_CHECK_RE.test(text)) phase = 2;
  else if (PHASE_1_CHECK_RE.test(text)) phase = 1;

  const plain = cleanStreamText(text).trim();

  let followUpTrap: { question: string; answer: string } | undefined = undefined;
  if (phase === 4) {
    const trapMatch = text.match(TRAP_SECTION_RE);
    if (trapMatch) {
      const rawTrap = holdUnclosedTagBuffer(trapMatch[1])
        .replace(TRAILING_SENTINEL_RE, '')
        .trim();
      if (rawTrap) {
        let question = '';
        let answer = '';
        if (rawTrap.includes('|||')) {
          const [qPart, ...aParts] = rawTrap.split('|||');
          question = qPart.replace(Q_PREFIX_RE, '').trim();
          answer = aParts.join('|||').replace(A_PREFIX_RE, '').trim();
        } else {
          const qMatch = rawTrap.match(Q_LINE_RE);
          const aMatch = rawTrap.match(A_LINE_RE);
          question = qMatch ? qMatch[1].replace(TRAILING_PIPE_RE, '').trim() : '';
          answer = aMatch ? aMatch[1].trim() : '';

          if (!question && !answer && rawTrap.trim()) {
            const lines = rawTrap.split('\n').map((l) => l.trim()).filter(Boolean);
            if (lines.length > 0) question = lines[0].replace(TRAILING_PIPE_RE, '').trim();
            if (lines.length > 1) answer = lines.slice(1).join(' ');
          }
        }

        if (question || answer) {
          followUpTrap = {
            question: stripRawMarkdownAsterisks(question),
            answer: stripRawMarkdownAsterisks(answer),
          };
        }
      }
    }
  }

  let result: ParsedAnswer;
  if (!PHASE_TAG.test(text)) {
    const parsed = parseDualStreamDelimiters(text);
    result = {
      mode: 'plain',
      ignored: false,
      meta: parsed.meta,
      hook: '',
      pillars: [],
      deepDive: '',
      followUpTrap,
      plain,
      phase,
    };
  } else {
    const parsed = parseDualStreamDelimiters(normalizePhaseTags(text));
    const cleanDeepDive = holdUnclosedTagBuffer(parsed.deepDive)
      .replace(PHASE_4_STRIP_TAIL_RE, '')
      .trim();

    result = {
      mode: 'phased',
      ignored: false,
      meta: parsed.meta,
      hook: holdUnclosedTagBuffer(parsed.hook),
      pillars: parsed.pillars.map((p) => holdUnclosedTagBuffer(p)).filter(Boolean),
      deepDive: cleanDeepDive,
      followUpTrap,
      plain,
      phase,
    };
  }

  if (canCache) parserLruSet(parseAnswerCache, input, result, MAX_PARSER_LRU);
  return result;
}

/** Maps tolerant tag spellings (`PHASE-1:Hook`, `<<< PHASE_2 : PILLARS >>>`) to the canonical form. */
export function normalizePhaseTags(text: string): string {
  if (!text || !text.includes('<') || !NORM_PHASE_ANY_RE.test(text)) return text;
  return text
    .replace(NORM_PHASE_1_RE, '<<<PHASE_1:HOOK>>>')
    .replace(NORM_PHASE_2_RE, '<<<PHASE_2:PILLARS>>>')
    .replace(NORM_PHASE_3_RE, '<<<PHASE_3:DEEP_DIVE>>>')
    .replace(NORM_PHASE_4_RE, '<<<PHASE_4:TRAP>>>');
}

const INLINE_RE = /\*\*([^*\n][^\n]*?)\*\*|`([^`\n]+)`|(?<![*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g;

/** Tokenizes inline markdown. Unclosed markers (mid-stream) are dropped rather than shown. */
export function tokenizeInline(src: string): InlineToken[] {
  if (!src) return [];
  if (!src.includes('*') && !src.includes('`')) {
    return [{ type: 'text', value: src }];
  }

  const canCache = src.length <= 2048;
  if (canCache) {
    const cached = parserLruGet(tokenizeInlineCache, src);
    if (cached !== undefined) return cached;
  }

  const out: InlineToken[] = [];
  let last = 0;
  const pushText = (value: string) => {
    const cleaned = value
      .replace(MD_BOLD_EMPTY_RE, '')
      .replace(MD_DANGLING_STAR_RE, '$1')
      .replace(MD_BACKTICK_RE, '');
    if (cleaned) out.push({ type: 'text', value: cleaned });
  };

  INLINE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_RE.exec(src)) !== null) {
    const idx = m.index;
    if (idx > last) pushText(src.slice(last, idx));
    if (m[1] !== undefined) out.push({ type: 'strong', value: m[1] });
    else if (m[2] !== undefined) out.push({ type: 'code', value: m[2] });
    else if (m[3] !== undefined) out.push({ type: 'em', value: m[3] });
    last = idx + m[0].length;
  }
  if (last < src.length) pushText(src.slice(last));

  if (canCache) parserLruSet(tokenizeInlineCache, src, out, MAX_TOKENIZER_LRU);
  return out;
}

/**
 * Normalizes collapsed LLM markdown before block parsing.
 */
export function normalizeCollapsedMarkdown(src: string): string {
  if (!src) return '';
  if (!src.includes('\r') && !src.includes('•') && !src.includes('```')) {
    return src;
  }
  const text = src.includes('\r') ? src.replace(CRLF_RE, '\n') : src;

  const splitInlineBullets = (chunk: string): string =>
    chunk.includes('•')
      ? chunk.replace(INLINE_BULLET_SPLIT_RE, '$1\n- ').replace(LINE_BULLET_NORMALIZE_RE, '- ')
      : chunk;

  let out = '';
  let i = 0;
  let inFence = false;

  while (i < text.length) {
    const fenceIdx = text.indexOf('```', i);
    if (fenceIdx === -1) {
      const tail = text.slice(i);
      out += inFence ? tail : splitInlineBullets(tail);
      break;
    }

    const before = text.slice(i, fenceIdx);
    if (!inFence) {
      out += splitInlineBullets(before);
      if (out.length > 0 && !out.endsWith('\n')) {
        out = out.replace(TRAILING_H_WS_RE, '');
        if (out.length > 0 && !out.endsWith('\n')) {
          out += '\n\n';
        }
      }
      out += '```';
      let afterIdx = fenceIdx + 3;
      const restAfterOpen = text.slice(afterIdx);
      const langMatch = restAfterOpen.match(FENCE_LANG_RE);
      if (langMatch) {
        out += langMatch[1];
        afterIdx += langMatch[1].length;
      }
      const afterLang = text.slice(afterIdx);
      const sameLineRest = afterLang.match(SAME_LINE_WS_TEXT_RE);
      if (sameLineRest) {
        const wsLen = afterLang.indexOf(sameLineRest[1]);
        out += '\n';
        afterIdx += wsLen;
      } else if (afterLang.length > 0 && afterLang[0] !== '\n') {
        out += '\n';
      }
      inFence = true;
      i = afterIdx;
    } else {
      out += before;
      if (out.length > 0 && !out.endsWith('\n')) {
        out = out.replace(TRAILING_H_WS_RE, '');
        if (out.length > 0 && !out.endsWith('\n')) {
          out += '\n';
        }
      }
      out += '```';
      let afterIdx = fenceIdx + 3;
      const afterClose = text.slice(afterIdx);
      const sameLineRest = afterClose.match(SAME_LINE_ANY_TEXT_RE);
      if (sameLineRest) {
        const wsLen = afterClose.indexOf(sameLineRest[1]);
        out += '\n';
        afterIdx += wsLen;
      }
      inFence = false;
      i = afterIdx;
    }
  }

  return out;
}

/** Splits a deep-dive / plain body into code fences, bullets, headings and paragraphs. */
export function parseBlocks(src: string): Block[] {
  if (!src) return [];
  const canCache = src.length <= 16384;
  if (canCache) {
    const cached = parserLruGet(parseBlocksCache, src);
    if (cached !== undefined) return cached;
  }

  const blocks: Block[] = [];
  const lines = normalizeCollapsedMarkdown(src).split('\n');
  let i = 0;
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) {
      blocks.push({ type: 'p', tokens: tokenizeInline(para.join(' ').trim()) });
      para = [];
    }
  };
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.includes('```') ? line.match(BLOCK_FENCE_OPEN_RE) : null;
    if (fence) {
      flushPara();
      const code: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        if (BLOCK_FENCE_CLOSE_RE.test(lines[i])) {
          closed = true;
          i++;
          break;
        }
        code.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'code', lang: fence[1] || '', code: code.join('\n'), open: !closed });
      continue;
    }
    if (!line.trim()) {
      flushPara();
    } else if (BLOCK_HEADING_RE.test(line)) {
      flushPara();
      blocks.push({ type: 'h', tokens: tokenizeInline(line.replace(BLOCK_HEADING_RE, '')) });
    } else if (BLOCK_LIST_TEST_RE.test(line)) {
      flushPara();
      blocks.push({ type: 'li', tokens: tokenizeInline(line.replace(BLOCK_LIST_STRIP_RE, '')) });
    } else {
      para.push(line.trim());
    }
    i++;
  }
  flushPara();
  const filtered = blocks.filter((b) => (b.type === 'code' ? b.code.length > 0 || b.open : b.tokens.length > 0));
  if (canCache) parserLruSet(parseBlocksCache, src, filtered, MAX_PARSER_LRU);
  return filtered;
}

/** Concatenated code of every fenced block (for the 1-click Copy button). */
export function extractCode(deepDive: string): string {
  if (!deepDive || !deepDive.includes('```')) return '';
  return parseBlocks(deepDive)
    .filter((b): b is Extract<Block, { type: 'code' }> => b.type === 'code')
    .map((b) => b.code)
    .join('\n\n')
    .trim();
}

/** Flattens inline tokens to plain text. */
export function tokensToText(tokens: InlineToken[]): string {
  return tokens.map((t) => t.value).join('');
}

/** Converts a ParsedAnswer snapshot into StructuredAnswerSlots for surgical slot patching. */
export function parsedAnswerToSlots(parsed: ParsedAnswer): StructuredAnswerSlots {
  const hook = parsed.hook || (parsed.mode === 'plain' ? parsed.plain : '');
  return {
    meta: parsed.meta?.raw,
    hook,
    pillars: parsed.pillars || [],
    deepDive: parsed.deepDive || '',
    followUpTrap: parsed.followUpTrap,
  };
}

/**
 * Surgically merges a newly streamed tagged/partial chunk buffer into an existing raw answer string
 * without wiping untouched slots (e.g. preserving Hook & Pillars when patching Deep Dive).
 */
export function mergeRawAnswerWithSlotPatch(
  existingRaw: string,
  incomingRaw: string,
  slotMode: PatchTargetSlot
): string {
  if (slotMode === 'full') return incomingRaw;
  const existingSlots = parsedAnswerToSlots(parseAnswer(existingRaw));
  const incomingSlots = parsedAnswerToSlots(parseAnswer(incomingRaw));
  const merged = mergeSurgicalAnswerSlots(existingSlots, incomingSlots, slotMode);
  return serializeMergedSlotsToTaggedStream(merged);
}

export interface MarkdownSection {
  type: 'text' | 'code';
  content: string;
  language?: string;
  isStreaming?: boolean;
}

/**
 * Streaming-resilient markdown parser.
 * Handles unclosed code fences during active token generation without layout shift (CLS = 0)
 * and preserves explanations before and after code blocks.
 */
export function parseStreamingMarkdown(raw: string, isStreaming: boolean): MarkdownSection[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (!raw.includes('```')) {
    return [{ type: 'text', content: trimmed }];
  }

  const sections: MarkdownSection[] = [];
  let currentIndex = 0;

  while (currentIndex < raw.length) {
    STREAM_OPEN_FENCE_RE.lastIndex = currentIndex;
    const openMatch = STREAM_OPEN_FENCE_RE.exec(raw);

    if (!openMatch) {
      const remainingText = raw.slice(currentIndex).trim();
      if (remainingText) {
        sections.push({ type: 'text', content: remainingText });
      }
      break;
    }

    const beforeText = raw.slice(currentIndex, openMatch.index).trim();
    if (beforeText) {
      sections.push({ type: 'text', content: beforeText });
    }

    const fenceBackticks = openMatch[1];
    const fenceLen = fenceBackticks.length;
    const language = openMatch[2] || 'typescript';
    const matchedFull = openMatch[0];

    const hasNewline = TRAILING_NEWLINE_RE.test(matchedFull);
    if (!hasNewline && openMatch.index + matchedFull.length >= raw.length) {
      if (isStreaming) {
        sections.push({
          type: 'code',
          language,
          content: '',
          isStreaming: true,
        });
      } else {
        const trailing = raw.slice(openMatch.index).trim();
        if (trailing) {
          sections.push({ type: 'text', content: trailing });
        }
      }
      break;
    }

    const contentStart = openMatch.index + matchedFull.length;
    const closeFenceRegex = getCloseFenceRegex(fenceLen);
    closeFenceRegex.lastIndex = contentStart;
    const closeMatch = closeFenceRegex.exec(raw);

    if (closeMatch) {
      const codeContent = raw.slice(contentStart, closeMatch.index);
      sections.push({
        type: 'code',
        language,
        content: codeContent.trimEnd(),
        isStreaming: false,
      });
      currentIndex = closeMatch.index + closeMatch[0].length;
    } else {
      const codeContent = raw.slice(contentStart);
      sections.push({
        type: 'code',
        language,
        content: codeContent.trimEnd(),
        isStreaming: isStreaming,
      });
      break;
    }
  }

  return sections;
}
