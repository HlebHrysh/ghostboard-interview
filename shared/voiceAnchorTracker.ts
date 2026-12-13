/**
 * Real-Time Voice Anchor Karaoke Tracker (Web & Desktop shared)
 *
 * Provides sub-millisecond (<1ms) pure local matching between the candidate's
 * spoken microphone transcript and the active AI answer's PHASE_2:PILLARS bullets.
 *
 * Guarantees:
 * - 0 external runtime dependencies.
 * - < 1ms execution time per audio transcript chunk.
 * - Trilingual stem-friendly matching (Ukrainian, English, Russian).
 * - Multi-condition completion: >= 50% anchor tokens OR 3 consecutive content words.
 */

export interface PillarAnchor {
  index: number;
  anchorText: string;
  tokens: string[];
}

export interface VoiceTrackerResult {
  completedIndices: number[];
  activeIndex: number;
}

/**
 * Common conversational and filler stopwords in English, Ukrainian, and Russian.
 */
const TRACKER_STOPWORDS = new Set([
  // English
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'i', 'we', 'you', 'he', 'she', 'they', 'it', 'my', 'our', 'your', 'his', 'her', 'their', 'its',
  'this', 'that', 'these', 'those', 'as', 'if', 'so', 'than', 'too', 'very', 'just', 'also', 'well',
  'can', 'could', 'will', 'would', 'should', 'all', 'any', 'both', 'each', 'more', 'most', 'some',
  // Ukrainian
  'і', 'й', 'та', 'чи', 'або', 'але', 'не', 'ні', 'в', 'у', 'на', 'до', 'по', 'за', 'з', 'зі', 'із',
  'для', 'про', 'при', 'через', 'від', 'як', 'що', 'це', 'той', 'цей', 'ця', 'вона', 'він', 'вони',
  'ми', 'ви', 'я', 'ти', 'свій', 'своя', 'свої', 'мене', 'нас', 'вас', 'їх', 'його', 'її', 'йому',
  'їй', 'їм', 'ним', 'нею', 'також', 'вже', 'ще', 'коли', 'де', 'куди', 'чому', 'тому', 'тільки', 'лише',
  // Russian
  'и', 'или', 'но', 'да', 'не', 'ни', 'в', 'на', 'с', 'со', 'из', 'к', 'по', 'за', 'для', 'о', 'об',
  'обо', 'от', 'как', 'что', 'это', 'этот', 'эта', 'эти', 'они', 'мы', 'вы', 'он', 'она', 'оно', 'я',
  'ты', 'меня', 'нас', 'вас', 'их', 'его', 'ее', 'ему', 'ей', 'им', 'ним', 'также', 'уже', 'еще',
  'когда', 'где', 'куда', 'почему', 'только', 'лишь'
]);

const TRIM_EDGE_PUNCT_RE =
  /^[\s*•\-–—#\d\.\),;:!?"'()[\]{}]+|[\s*•\-–—#\d\.\),;:!?"'()[\]{}]+$/g;
const BOLD_ANCHOR_RE = /^\s*(?:[•\-–—*#\d\.\)\s]*)\*\*([^*]+)\*\*/;
const TRAILING_DASH_COLON_RE = /[:–—\-]+$/;
const LEADING_BULLET_STRIP_RE = /^[•\-–—*#\d\.\)\s]+/;
const WHITESPACE_SPLIT_RE = /\s+/;
const ANCHOR_SPLIT_RE = /[\s,;:!?"'()[\]{}]+/;
const CONTENT_SPLIT_RE = /[\s,;:!?"'()[\]{}*•\-–—]+/;

// Ukrainian / Russian inflection suffixes (ordered longest to shortest)
const SLAVIC_SUFFIXES = [
  'ування', 'овання', 'іння', 'ення', 'ований', 'уваний', 'ованих', 'уваних',
  'увати', 'ювати', 'ити', 'іти', 'ати', 'яти', 'ому', 'ого', 'ими', 'ами',
  'ями', 'ою', 'ею', 'ій', 'ей', 'ів', 'ях', 'ах', 'их', 'им', 'ом', 'ем',
  'ям', 'ам', 'ий', 'ій', 'ти', 'ка', 'ки', 'ку', 'ок',
  'е', 'є', 'а', 'я', 'и', 'і', 'у', 'ю', 'м',
];

const ENGLISH_SUFFIXES = ['tion', 'ment', 'able', 'ing', 'ed', 'es', 'er', 'est', 'ly', 's'];

const MAX_STEM_CACHE = 512;
const stemCache = new Map<string, string>();

interface CachedPillarEntry {
  anchors: PillarAnchor[];
  anchorStems: string[][];
  contentWords: string[][];
  contentStems: string[][];
}

const MAX_PILLAR_CACHE = 64;
const pillarMetaCache = new Map<string, CachedPillarEntry>();

/**
 * Strips punctuation and returns a clean, lowercased token.
 */
export function normalizeVoiceToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(TRIM_EDGE_PUNCT_RE, '')
    .trim();
}

/**
 * Checks whether a word is considered a meaningful content word (non-stopword).
 */
export function isContentWord(word: string): boolean {
  const normalized = normalizeVoiceToken(word);
  return normalized.length >= 2 && !TRACKER_STOPWORDS.has(normalized);
}

/**
 * Strips grammatical inflection endings down to base stems for a pre-normalized token.
 */
function stripNormalizedInflection(w: string): string {
  if (w.length < 5) return w;

  const cached = stemCache.get(w);
  if (cached !== undefined) return cached;

  let stemmed = w;
  for (let i = 0; i < SLAVIC_SUFFIXES.length; i++) {
    const suf = SLAVIC_SUFFIXES[i];
    if (stemmed.endsWith(suf) && stemmed.length - suf.length >= 4) {
      stemmed = stemmed.slice(0, -suf.length);
      break;
    }
  }

  for (let i = 0; i < ENGLISH_SUFFIXES.length; i++) {
    const suf = ENGLISH_SUFFIXES[i];
    if (stemmed.endsWith(suf) && stemmed.length - suf.length >= 4) {
      stemmed = stemmed.slice(0, -suf.length);
      break;
    }
  }

  if (stemCache.size >= MAX_STEM_CACHE) {
    const oldest = stemCache.keys().next().value;
    if (oldest !== undefined) stemCache.delete(oldest);
  }
  stemCache.set(w, stemmed);
  return stemmed;
}

function areNormalizedTokensMatching(s: string, stemS: string, a: string, stemA: string): boolean {
  if (!s || !a) return false;
  if (s === a) return true;

  const minLen = s.length < a.length ? s.length : a.length;
  if (minLen < 4) return false;

  if (s.startsWith(a) || a.startsWith(s)) {
    return true;
  }

  if (stemS === stemA) {
    return true;
  }

  if (stemS.startsWith(stemA) || stemA.startsWith(stemS)) {
    const minStemLen = stemS.length < stemA.length ? stemS.length : stemA.length;
    if (minStemLen >= 4 && Math.abs(stemS.length - stemA.length) <= 2) {
      return true;
    }
  }

  return false;
}

/**
 * Trilingual stem-friendly token matching for Ukrainian, English, and Russian.
 * Handles grammatical inflections (e.g., "blocking" <-> "block", "блокування" <-> "блокуванням", "блокувати").
 *
 * Rules:
 * 1. Exact match (case-insensitive).
 * 2. Prefix containment for tokens >= 4 chars (e.g. "partitions" starts with "partition").
 * 3. Normalized stem equivalence after inflection stripping.
 */
export function areTokensMatching(spokenToken: string, anchorToken: string): boolean {
  const s = normalizeVoiceToken(spokenToken);
  const a = normalizeVoiceToken(anchorToken);

  if (!s || !a) return false;
  if (s === a) return true;

  const minLen = Math.min(s.length, a.length);
  if (minLen < 4) {
    return false;
  }

  if (s.startsWith(a) || a.startsWith(s)) {
    return true;
  }

  const stemS = stripNormalizedInflection(s);
  const stemA = stripNormalizedInflection(a);
  return areNormalizedTokensMatching(s, stemS, a, stemA);
}

function computePillarAnchors(pillars: string[]): PillarAnchor[] {
  return pillars.map((pillar, index) => {
    const raw = (pillar || '').trim();

    // 1. Look for **Bold Anchor** pattern at the beginning of the bullet
    const boldMatch = raw.match(BOLD_ANCHOR_RE);
    let anchorText = '';

    if (boldMatch && boldMatch[1]) {
      anchorText = boldMatch[1].replace(TRAILING_DASH_COLON_RE, '').trim();
    } else {
      // Fallback: strip leading bullet characters and extract first 4 meaningful words
      const cleaned = raw.replace(LEADING_BULLET_STRIP_RE, '').trim();
      const words = cleaned.split(WHITESPACE_SPLIT_RE).filter(isContentWord);
      anchorText = words.slice(0, 4).join(' ');
      if (!anchorText) {
        anchorText = cleaned.split(WHITESPACE_SPLIT_RE).slice(0, 4).join(' ');
      }
    }

    // 2. Tokenize anchor text into normalized significant tokens
    const rawWords = anchorText.split(ANCHOR_SPLIT_RE).filter(Boolean);
    let tokens = rawWords
      .map(normalizeVoiceToken)
      .filter((w) => w.length >= 2 && !TRACKER_STOPWORDS.has(w));

    // Fallback: if all words were stopwords (e.g. short words), keep normalized words
    if (tokens.length === 0) {
      tokens = rawWords.map(normalizeVoiceToken).filter((w) => w.length >= 1);
    }

    return {
      index,
      anchorText,
      tokens,
    };
  });
}

/**
 * Extracts anchor text and normalized tokens from an array of pillar bullets.
 *
 * Looks for leading `**Bold Anchor**` in each bullet, or falls back to
 * the first 4 meaningful words.
 */
export function extractPillarAnchors(pillars: string[]): PillarAnchor[] {
  if (!Array.isArray(pillars)) return [];
  return getCachedPillarMeta(pillars).anchors;
}

/**
 * Extracts all content words in sequence from a text string.
 */
function extractContentWordsInSequence(text: string): string[] {
  return text
    .split(CONTENT_SPLIT_RE)
    .map(normalizeVoiceToken)
    .filter((w) => w.length >= 2 && !TRACKER_STOPWORDS.has(w));
}

function getCachedPillarMeta(pillars: string[]): CachedPillarEntry {
  const key = pillars.join('\x00');
  const cached = pillarMetaCache.get(key);
  if (cached !== undefined) {
    pillarMetaCache.delete(key);
    pillarMetaCache.set(key, cached);
    return cached;
  }

  const anchors = computePillarAnchors(pillars);
  const anchorStems = anchors.map((a) => a.tokens.map(stripNormalizedInflection));
  const contentWords = pillars.map((p) => extractContentWordsInSequence(p || ''));
  const contentStems = contentWords.map((words) => words.map(stripNormalizedInflection));

  const entry: CachedPillarEntry = { anchors, anchorStems, contentWords, contentStems };
  if (pillarMetaCache.size >= MAX_PILLAR_CACHE) {
    const oldest = pillarMetaCache.keys().next().value;
    if (oldest !== undefined) pillarMetaCache.delete(oldest);
  }
  pillarMetaCache.set(key, entry);
  return entry;
}

/**
 * Matches candidate microphone transcript against pillar anchors and content.
 *
 * Completion conditions for a pillar:
 * 1. At least 50% of the pillar's anchor significant tokens are detected in the transcript.
 * 2. OR 3 consecutive content words from that pillar are detected in order in the candidate's speech.
 *
 * Advances activeIndex to the lowest index of an unspoken pillar.
 */
export function matchSpokenTranscriptToPillars(
  candidateTranscript: string,
  pillars: string[],
  alreadyCompletedIndices: number[] = []
): VoiceTrackerResult {
  if (!Array.isArray(pillars) || pillars.length === 0) {
    return { completedIndices: [], activeIndex: 0 };
  }

  const completedSet = new Set<number>(alreadyCompletedIndices);
  const cleanTranscript = (candidateTranscript || '').trim();

  if (cleanTranscript.length > 0 && completedSet.size < pillars.length) {
    const { anchors, anchorStems, contentWords, contentStems } = getCachedPillarMeta(pillars);

    const transcriptTokens = cleanTranscript
      .split(CONTENT_SPLIT_RE)
      .map(normalizeVoiceToken)
      .filter(Boolean);
    const transcriptStems = transcriptTokens.map(stripNormalizedInflection);

    const transcriptContentTokens: string[] = [];
    const transcriptContentStems: string[] = [];
    for (let t = 0; t < transcriptTokens.length; t++) {
      const tok = transcriptTokens[t];
      if (tok.length >= 2 && !TRACKER_STOPWORDS.has(tok)) {
        transcriptContentTokens.push(tok);
        transcriptContentStems.push(transcriptStems[t]);
      }
    }

    for (let i = 0; i < pillars.length; i++) {
      if (completedSet.has(i)) {
        continue;
      }

      const anchor = anchors[i];
      const aStems = anchorStems[i];
      let isCompleted = false;

      // Condition A: At least 50% of anchor tokens detected in candidate transcript
      if (anchor && anchor.tokens.length > 0) {
        let matchedCount = 0;
        for (let aIdx = 0; aIdx < anchor.tokens.length; aIdx++) {
          const aToken = anchor.tokens[aIdx];
          const aStem = aStems[aIdx];
          let found = false;
          for (let tIdx = 0; tIdx < transcriptTokens.length; tIdx++) {
            if (areNormalizedTokensMatching(transcriptTokens[tIdx], transcriptStems[tIdx], aToken, aStem)) {
              found = true;
              break;
            }
          }
          if (found) {
            matchedCount++;
          }
        }

        const threshold = Math.ceil(anchor.tokens.length * 0.5);
        if (matchedCount >= threshold) {
          isCompleted = true;
        }
      }

      // Condition B: 3 consecutive content words from this pillar appear in candidate speech
      if (!isCompleted && transcriptContentTokens.length >= 3) {
        const pillarContentWords = contentWords[i];
        const pillarStems = contentStems[i];
        if (pillarContentWords.length >= 3) {
          for (let pIdx = 0; pIdx <= pillarContentWords.length - 3; pIdx++) {
            const p0 = pillarContentWords[pIdx];
            const p1 = pillarContentWords[pIdx + 1];
            const p2 = pillarContentWords[pIdx + 2];
            const ps0 = pillarStems[pIdx];
            const ps1 = pillarStems[pIdx + 1];
            const ps2 = pillarStems[pIdx + 2];

            // Scan candidate content words for this exact 3-word sequence (with stem matching)
            for (let tIdx = 0; tIdx <= transcriptContentTokens.length - 3; tIdx++) {
              if (
                areNormalizedTokensMatching(transcriptContentTokens[tIdx], transcriptContentStems[tIdx], p0, ps0) &&
                areNormalizedTokensMatching(transcriptContentTokens[tIdx + 1], transcriptContentStems[tIdx + 1], p1, ps1) &&
                areNormalizedTokensMatching(transcriptContentTokens[tIdx + 2], transcriptContentStems[tIdx + 2], p2, ps2)
              ) {
                isCompleted = true;
                break;
              }
            }

            if (isCompleted) break;
          }
        }
      }

      if (isCompleted) {
        completedSet.add(i);
      }
    }
  }

  const completedIndices = Array.from(completedSet).sort((a, b) => a - b);

  // Active index is the first pillar index that is not yet completed
  let activeIndex = pillars.length;
  for (let i = 0; i < pillars.length; i++) {
    if (!completedSet.has(i)) {
      activeIndex = i;
      break;
    }
  }

  return {
    completedIndices,
    activeIndex,
  };
}
