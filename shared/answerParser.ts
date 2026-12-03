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
    .replace(/\n{3,}/g, '\n\n')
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
  return text
    .replace(/(?:\r?\n|\s)*(?:<<<\s*END\s*>>>|\[DONE\])\s*$/gi, '')
    .replace(/(?:\r?\n|\s)*<{3,}[^\n<>]*>{0,2}$/i, '')
    .replace(/(?:^|\r?\n)[ \t]*<{1,2}$/, '')
    .replace(
      /(?:\r?\n|\s)*<{1,2}[ \t]*(?:M(?:E(?:T(?:A[^\n>]*)?)?)?|P(?:H(?:A(?:S(?:E[^\n>]*)?)?)?)?|E(?:N(?:D)?)?|I(?:G(?:N(?:O(?:R(?:E)?)?)?)?)?)$/i,
      ''
    )
    .replace(/(?:\r?\n|\s)*\[(?:D(?:O(?:N(?:E\]?)?)?)?)?$/i, '')
    .replace(/(?:^|\s)(?:<{3,}|>{3,})\s*$/g, '')
    .trim();
}

function cleanPhaseContent(str: string): string {
  if (!str) return '';
  let cleaned = stripTrailingPartialDelimiter(str);
  cleaned = cleaned
    .replace(/<<<\s*META:[^>]+>>>/gi, '')
    .replace(/<<<\s*PHASE_[123]:[A-Za-z0-9_]+\s*>>>/gi, '')
    .replace(/<<<\s*END\s*>>>/gi, '')
    .replace(/\[DONE\]/gi, '')
    .replace(/^<{3,}\s*/g, '')
    .replace(/\s*<{3,}$/g, '')
    .replace(/^>{3,}\s*/g, '')
    .replace(/\s*>{3,}$/g, '');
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

  const metaMatch = rawText.match(/<<<META:\s*([^>]+)>>>/i);
  if (metaMatch) {
    const parts = metaMatch[1].split('|').map((p) => p.trim());
    meta = {
      domain: parts[0] || 'Backend',
      level: parts[1] || 'Senior',
      language: parts[2] || 'EN',
      raw: metaMatch[1].trim(),
    };
  }

  const textForPhases = rawText
    .replace(/<<<META:[^>]+>>>/gi, '')
    .replace(/(?:^|\n)\s*<{3,}META:[^>]*$/i, '');

  const hasPhase1 = /<<<PHASE_1:HOOK>>>/i.test(textForPhases);
  if (hasPhase1) {
    const hookMatch = textForPhases.match(
      /<<<PHASE_1:HOOK>>>([\s\S]*?)(?:<<<PHASE_2:PILLARS>>>|<<<PHASE_3:DEEP_DIVE>>>|<<<END>>>|\[DONE\]|$)/i
    );
    if (hookMatch) {
      hook = cleanPhaseContent(hookMatch[1]);
    }
  } else {
    const fallbackMatch = textForPhases.match(
      /^([\s\S]*?)(?:<<<PHASE_2:PILLARS>>>|<<<PHASE_3:DEEP_DIVE>>>|<<<END>>>|\[DONE\]|$)/i
    );
    if (fallbackMatch) {
      hook = cleanPhaseContent(fallbackMatch[1]);
    }
  }

  const extractedCodeBlocks: string[] = [];
  const hookExtracted = extractFencedCodeBlocks(hook);
  hook = hookExtracted.prose;
  if (hookExtracted.codeBlocks.length > 0) {
    extractedCodeBlocks.push(...hookExtracted.codeBlocks);
  }

  const pillarsMatch = textForPhases.match(
    /<<<PHASE_2:PILLARS>>>([\s\S]*?)(?:<<<PHASE_3:DEEP_DIVE>>>|<<<END>>>|\[DONE\]|$)/i
  );
  if (pillarsMatch) {
    const pillarsExtracted = extractFencedCodeBlocks(pillarsMatch[1]);
    if (pillarsExtracted.codeBlocks.length > 0) {
      extractedCodeBlocks.push(...pillarsExtracted.codeBlocks);
    }
    const rawPillars = cleanPhaseContent(pillarsExtracted.prose)
      .replace(/([^\n])\s*•\s+/g, '$1\n- ')
      .replace(/^\s*•\s+/gm, '- ');
    pillars = rawPillars
      .split('\n')
      .map((line) => {
        const cleaned = line
          .replace(/^[•\-\*]\s*/, '')
          .replace(/\s*(?:<<<END>>>|\[DONE\])\s*$/gi, '')
          .replace(/<<<\s*PHASE_[123]:[A-Za-z0-9_]+\s*>>>/gi, '')
          .replace(/<<<\s*END\s*>>>/gi, '');
        return cleanPhaseContent(cleaned);
      })
      .filter(
        (line) =>
          line.length > 0 &&
          !/\[DONE\]/i.test(line) &&
          !/<<<END>>>/i.test(line) &&
          !/<<<PHASE_/i.test(line)
      );
  }

  const deepDiveMatch = textForPhases.match(
    /<<<PHASE_3:DEEP_DIVE>>>([\s\S]*?)(?:<<<END>>>|\[DONE\]|$)/i
  );
  if (deepDiveMatch) {
    const rawDeepDive = deepDiveMatch[1].replace(/(?:<<<END>>>|\[DONE\])\s*$/gi, '');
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
  return raw
    .replace(/(?:\r?\n|\s)*(?:<<<\s*END\s*>>>|\[DONE\])\s*$/gi, '')
    // Unclosed `<<<...` tag only (0–2 closing `>` chars, never crossing `>` or newlines,
    // and handling non-alnum domain names like `C++` or `Node.js`).
    .replace(/(?:\r?\n|\s)*<{3,}[^\n<>]*>{0,2}$/i, '')
    // Lone `<` or `<<` at start of buffer or start of a new line (preserves inline C++ `std::cout <<`).
    .replace(/(?:^|\r?\n)[ \t]*<{1,2}$/, '')
    // Inline `<` or `<<` only when immediately followed by a real tag keyword prefix.
    .replace(
      /(?:\r?\n|\s)*<{1,2}[ \t]*(?:M(?:E(?:T(?:A[^\n>]*)?)?)?|P(?:H(?:A(?:S(?:E[^\n>]*)?)?)?)?|E(?:N(?:D)?)?|I(?:G(?:N(?:O(?:R(?:E)?)?)?)?)?)$/i,
      ''
    )
    .replace(/(?:\r?\n|\s)*\[(?:D(?:O(?:N(?:E\]?)?)?)?)?$/i, '')
    // Bare trailing `>>>` only when preceded by start-of-string or whitespace.
    .replace(/(?:^|\s)>{3,}\s*$/g, '');
}

/**
 * Strips progressive phase markers, sentinels, and partial trailing tags
 * so raw delimiter brackets never leak on screen during streaming.
 */
export function cleanStreamText(raw: string): string {
  if (!raw) return '';
  return holdUnclosedTagBuffer(raw)
    .replace(/<<<\s*META:[^>]*>>>/gi, '')
    .replace(/<<<\s*IGNORE\s*>>>/gi, '')
    .replace(/<<<\s*PHASE[-_]?1:[A-Za-z0-9_\-]*\s*>>>/gi, '')
    .replace(/<<<\s*PHASE[-_]?[2-9]:[A-Za-z0-9_\-]*\s*>>>/gi, '\n\n')
    .replace(/<<<\s*PHASE[-_]?[A-Za-z0-9_\-:]*\s*>>>/gi, '')
    .replace(/<<<\s*END\s*>>>/gi, '')
    .replace(/\[DONE\]/gi, '')
    .replace(/(?:\r?\n|\s)*(?:<{3,}|>{3,})\s*$/g, '')
    .replace(/^\s+/, '')
    .replace(/\n{3,}/g, '\n\n');
}

/**
 * Strips raw markdown `**` and dangling emphasis markers from plain string surfaces.
 */
export function stripRawMarkdownAsterisks(text: string): string {
  if (!text) return '';
  return text
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/(^|\s)\*(?=\S)/g, '$1');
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
  const pattern = bilingualMode
    ? /(\([^()\n]{2,120}\))/g
    : /(\([^()\n]*[а-яіїєґА-ЯІЇЄҐёЁ][^()\n]*\))/g;

  const segments: Array<{ text: string; isHint: boolean }> = [];
  let lastIndex = 0;

  for (const match of text.matchAll(pattern)) {
    const idx = match.index ?? 0;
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
  const text = holdUnclosedTagBuffer(raw ?? '');
  // Test the raw buffer: holdUnclosedTagBuffer() strips a *complete* trailing tag, which
  // would erase a bare `<<<IGNORE>>>` guardrail response before we could detect it.
  if (/^\s*<<<\s*IGNORE\s*>>>/i.test(raw ?? '')) {
    return { mode: 'plain', ignored: true, hook: '', pillars: [], deepDive: '', plain: '', phase: 0 };
  }

  let phase: ParsedAnswer['phase'] = 0;
  if (/<<<\s*PHASE[-_]?4/i.test(text)) phase = 4;
  else if (/<<<\s*PHASE[-_]?3/i.test(text)) phase = 3;
  else if (/<<<\s*PHASE[-_]?2/i.test(text)) phase = 2;
  else if (/<<<\s*PHASE[-_]?1/i.test(text)) phase = 1;

  const plain = cleanStreamText(text).trim();

  let followUpTrap: { question: string; answer: string } | undefined = undefined;
  const trapMatch = text.match(/<<<\s*PHASE[-_]?4\s*:?\s*TRAP\s*>>>([\s\S]*?)(?:<<<END>>>|\[DONE\]|$)/i);
  if (trapMatch) {
    const rawTrap = holdUnclosedTagBuffer(trapMatch[1])
      .replace(/(?:\r?\n|\s)*(?:<<<END>>>|\[DONE\])\s*$/gi, '')
      .trim();
    if (rawTrap) {
      let question = '';
      let answer = '';
      if (rawTrap.includes('|||')) {
        const [qPart, ...aParts] = rawTrap.split('|||');
        question = qPart.replace(/^(?:Q|Question)\s*:\s*/i, '').trim();
        answer = aParts.join('|||').replace(/^(?:A|Answer)\s*:\s*/i, '').trim();
      } else {
        const qMatch = rawTrap.match(/(?:^|\n)\s*(?:Q|Question)\s*:\s*([^\n]+)/i);
        const aMatch = rawTrap.match(/(?:^|\n)\s*(?:A|Answer)\s*:\s*([\s\S]+)/i);
        question = qMatch ? qMatch[1].replace(/\|{1,2}$/, '').trim() : '';
        answer = aMatch ? aMatch[1].trim() : '';

        if (!question && !answer && rawTrap.trim()) {
          const lines = rawTrap.split('\n').map((l) => l.trim()).filter(Boolean);
          if (lines.length > 0) question = lines[0].replace(/\|{1,2}$/, '').trim();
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

  if (!PHASE_TAG.test(text)) {
    const parsed = parseDualStreamDelimiters(text);
    return {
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
  }

  const parsed = parseDualStreamDelimiters(normalizePhaseTags(text));
  const cleanDeepDive = holdUnclosedTagBuffer(parsed.deepDive)
    .replace(/<<<\s*PHASE[-_]?4\s*:?[A-Za-z0-9_\- ]*>>>[\s\S]*/i, '')
    .trim();

  return {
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

/** Maps tolerant tag spellings (`PHASE-1:Hook`, `<<< PHASE_2 : PILLARS >>>`) to the canonical form. */
export function normalizePhaseTags(text: string): string {
  return text
    .replace(/<<<\s*PHASE[-_]?1\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi, '<<<PHASE_1:HOOK>>>')
    .replace(/<<<\s*PHASE[-_]?2\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi, '<<<PHASE_2:PILLARS>>>')
    .replace(/<<<\s*PHASE[-_]?3\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi, '<<<PHASE_3:DEEP_DIVE>>>')
    .replace(/<<<\s*PHASE[-_]?4\s*:?\s*[A-Za-z0-9_\- ]*>>>/gi, '<<<PHASE_4:TRAP>>>');
}

const INLINE_RE = /\*\*([^*\n][^\n]*?)\*\*|`([^`\n]+)`|(?<![*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g;

/** Tokenizes inline markdown. Unclosed markers (mid-stream) are dropped rather than shown. */
export function tokenizeInline(src: string): InlineToken[] {
  const out: InlineToken[] = [];
  if (!src) return out;
  let last = 0;
  const pushText = (value: string) => {
    const cleaned = value.replace(/\*\*/g, '').replace(/(^|\s)\*(?=\S)/g, '$1').replace(/`/g, '');
    if (cleaned) out.push({ type: 'text', value: cleaned });
  };
  for (const m of src.matchAll(INLINE_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) pushText(src.slice(last, idx));
    if (m[1] !== undefined) out.push({ type: 'strong', value: m[1] });
    else if (m[2] !== undefined) out.push({ type: 'code', value: m[2] });
    else if (m[3] !== undefined) out.push({ type: 'em', value: m[3] });
    last = idx + m[0].length;
  }
  if (last < src.length) pushText(src.slice(last));
  return out;
}

/**
 * Normalizes collapsed LLM markdown before block parsing.
 */
export function normalizeCollapsedMarkdown(src: string): string {
  if (!src) return '';
  const text = src.replace(/\r\n?/g, '\n');

  const splitInlineBullets = (chunk: string): string =>
    chunk
      .replace(/([^\n])\s*•\s+/g, '$1\n- ')
      .replace(/^[ \t]*•\s+/gm, '- ');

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
        out = out.replace(/[ \t]+$/, '');
        if (out.length > 0 && !out.endsWith('\n')) {
          out += '\n\n';
        }
      }
      out += '```';
      let afterIdx = fenceIdx + 3;
      const restAfterOpen = text.slice(afterIdx);
      const langMatch = restAfterOpen.match(/^([A-Za-z0-9_+#.-]+)/);
      if (langMatch) {
        out += langMatch[1];
        afterIdx += langMatch[1].length;
      }
      const afterLang = text.slice(afterIdx);
      const sameLineRest = afterLang.match(/^[ \t]+([^\n])/);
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
        out = out.replace(/[ \t]+$/, '');
        if (out.length > 0 && !out.endsWith('\n')) {
          out += '\n';
        }
      }
      out += '```';
      let afterIdx = fenceIdx + 3;
      const afterClose = text.slice(afterIdx);
      const sameLineRest = afterClose.match(/^[ \t]*([^\n])/);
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
  const blocks: Block[] = [];
  if (!src) return blocks;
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
    const fence = line.match(/^\s*```\s*([\w+#.-]*)\s*$/);
    if (fence) {
      flushPara();
      const code: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        if (/^\s*```\s*$/.test(lines[i])) {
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
    } else if (/^\s*#{1,4}\s+/.test(line)) {
      flushPara();
      blocks.push({ type: 'h', tokens: tokenizeInline(line.replace(/^\s*#{1,4}\s+/, '')) });
    } else if (/^\s*(?:[-•]|\*(?=\s)|\d+[.)])\s+/.test(line)) {
      flushPara();
      blocks.push({ type: 'li', tokens: tokenizeInline(line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '')) });
    } else {
      para.push(line.trim());
    }
    i++;
  }
  flushPara();
  return blocks.filter((b) => (b.type === 'code' ? b.code.length > 0 || b.open : b.tokens.length > 0));
}

/** Concatenated code of every fenced block (for the 1-click Copy button). */
export function extractCode(deepDive: string): string {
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
  if (!raw || !raw.trim()) return [];
  const sections: MarkdownSection[] = [];

  const openFenceRegex = /(?:^|(?<=\r?\n))[ \t]*(`{3,})([a-zA-Z0-9_-]*)[ \t]*(?:\r?\n|$)/g;
  let currentIndex = 0;

  while (currentIndex < raw.length) {
    openFenceRegex.lastIndex = currentIndex;
    const openMatch = openFenceRegex.exec(raw);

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

    const hasNewline = /\r?\n$/.test(matchedFull);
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
    const closeFenceRegex = new RegExp(
      `(?:^|(?<=\\r?\\n))[ \\t]*\`{${fenceLen},}[ \\t]*(?:\\r?\\n|$)`,
      'g'
    );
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
