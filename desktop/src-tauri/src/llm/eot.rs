use std::collections::VecDeque;

pub const DEFAULT_SLIDING_WINDOW_MS: u64 = 90_000; // 90 seconds
pub const MIN_QUESTION_WORD_COUNT: usize = 2;
pub const CONTINUATION_WINDOW_MS: u64 = 2500; // 2.5s speaker continuation merge window

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct MergedContinuation {
    pub merged_question: String,
    pub added_constraint: String,
}

/// Merges an incremental continuation fragment onto a previous question when an interlocutor
/// pauses briefly and then resumes speaking within 2500ms to add constraints.
pub fn merge_continuation_question(previous_question: &str, continuation_fragment: &str) -> MergedContinuation {
    let prev = previous_question.trim();
    let frag = continuation_fragment.trim();

    if prev.is_empty() {
        let clean_frag = frag
            .trim_start_matches(|c: char| c == '.' || c == '…' || c == '-' || c == ',' || c == ';' || c.is_whitespace())
            .trim_end_matches(|c: char| c == '?' || c == '.' || c == '!' || c.is_whitespace());
        let merged = if frag.ends_with('?') {
            frag.to_string()
        } else if !frag.is_empty() {
            format!("{}?", frag)
        } else {
            String::new()
        };
        return MergedContinuation {
            merged_question: merged,
            added_constraint: clean_frag.to_string(),
        };
    }

    if frag.is_empty() {
        return MergedContinuation {
            merged_question: prev.to_string(),
            added_constraint: String::new(),
        };
    }

    // Strip leading ellipses (... or …), dashes, commas, semicolons from continuation fragment
    let clean_frag = frag
        .trim_start_matches(|c: char| c == '.' || c == '…' || c == '-' || c == ',' || c == ';' || c.is_whitespace())
        .trim();
    let added_constraint = clean_frag
        .trim_end_matches(|c: char| c == '?' || c == '.' || c == '!' || c.is_whitespace())
        .trim()
        .to_string();

    // Strip trailing punctuation from previous question for merging
    let base_prev = prev
        .trim_end_matches(|c: char| c == '?' || c == '.' || c == '!' || c.is_whitespace())
        .trim();

    // Subordinate words / prepositions / conjunctions that seamlessly continue the sentence
    let clean_lower = clean_frag.to_lowercase();
    let is_subordinate = [
        "assuming", "given", "with", "without", "if", "when", "but", "and", "or",
        "where", "considering", "specifically", "let's say",
        "якщо", "але", "при цьому", "враховуючи", "скажімо"
    ].iter().any(|&prefix| {
        clean_lower.starts_with(prefix) && (clean_lower.len() == prefix.len() || clean_lower[prefix.len()..].starts_with(|c: char| !c.is_alphanumeric()))
    });

    let mut merged = if is_subordinate || clean_frag.chars().next().map(|c| c.is_lowercase()).unwrap_or(false) {
        let mut chars = clean_frag.chars();
        let first = chars.next().unwrap_or_default().to_lowercase().to_string();
        let rest: String = chars.collect();
        format!("{}, {}{}", base_prev, first, rest)
    } else {
        format!("{}? {}", base_prev, clean_frag)
    };

    if !merged.ends_with('?') {
        let trimmed = merged.trim_end_matches(|c: char| c == '.' || c == '!' || c.is_whitespace());
        merged = format!("{}?", trimmed);
    }

    MergedContinuation {
        merged_question: merged,
        added_constraint,
    }
}

/// A recorded transcript chunk within the sliding 90-second context window.
#[derive(Debug, Clone, PartialEq)]
pub struct TranscriptEntry {
    pub text: String,
    pub is_final: bool,
    pub speech_final: bool,
    pub timestamp_ms: u64,
}

/// Information emitted when an End-of-Thought (EoT) question boundary is detected.
#[derive(Debug, Clone, PartialEq)]
pub struct EotTrigger {
    pub question_id: String,
    pub question_text: String,
    pub context_90s: String,
    pub timestamp_ms: u64,
}

/// End-of-Thought (EoT) detector maintaining a 90-second sliding context window,
/// detecting syntactic interrogative patterns, and synchronizing with VAD speech pauses.
pub struct EotDetector {
    window_duration_ms: u64,
    history: VecDeque<TranscriptEntry>,
    pending_text: String,
    last_triggered_question: String,
    last_trigger_timestamp_ms: u64,
    counter: u64,
}

impl Default for EotDetector {
    fn default() -> Self {
        Self::new(DEFAULT_SLIDING_WINDOW_MS)
    }
}

impl EotDetector {
    pub fn new(window_duration_ms: u64) -> Self {
        Self {
            window_duration_ms,
            history: VecDeque::new(),
            pending_text: String::new(),
            last_triggered_question: String::new(),
            last_trigger_timestamp_ms: 0,
            counter: 0,
        }
    }

    /// Prunes entries that have expired beyond the sliding window.
    pub fn evict_expired(&mut self, current_time_ms: u64) {
        let cutoff = current_time_ms.saturating_sub(self.window_duration_ms);
        while let Some(front) = self.history.front() {
            if front.timestamp_ms < cutoff {
                self.history.pop_front();
            } else {
                break;
            }
        }
    }

    /// Ingests a new transcript token from the STT subsystem.
    pub fn add_transcript(
        &mut self,
        text: &str,
        is_final: bool,
        speech_final: bool,
        timestamp_ms: u64,
    ) {
        self.evict_expired(timestamp_ms);

        let clean = deduplicate_stt_transcript(text.trim());
        if clean.is_empty() {
            return;
        }

        if is_final {
            self.history.push_back(TranscriptEntry {
                text: clean.clone(),
                is_final,
                speech_final,
                timestamp_ms,
            });

            append_deduplicated_segment(&mut self.pending_text, &clean);
            if is_greeting_or_noise(&self.pending_text) && !is_question_heuristic(&self.pending_text) {
                self.pending_text.clear();
            }
        } else {
            // For interim tokens, temporarily update pending_text if empty
            if self.pending_text.is_empty() {
                self.pending_text = clean;
            }
        }
    }

    /// Returns the aggregated conversation context within the sliding 90-second window.
    pub fn get_sliding_context(&self) -> String {
        let mut context = String::new();
        for entry in &self.history {
            let trimmed = entry.text.trim();
            if trimmed.is_empty() {
                continue;
            }
            if !context.is_empty() {
                if !context.ends_with(['.', '?', '!', ';', ':']) {
                    context.push('.');
                }
                context.push(' ');
            }
            context.push_str(trimmed);
        }
        context
    }

    /// Evaluates whether an End-of-Thought (EoT) question boundary has occurred.
    ///
    /// Triggers when:
    /// 1. VAD pause boundary is flagged (>350ms silence after speech), OR
    /// 2. Deepgram flagged `speech_final == true`, OR
    /// 3. The accumulated transcript explicitly ends in `?`,
    /// AND the accumulated text passes the syntactic question heuristics (>= 4 words, interrogatives).
    /// Evaluates whether an End-of-Thought (EoT) question boundary has occurred.
    ///
    /// Triggers when:
    /// 1. VAD pause boundary is flagged (>350ms silence after speech), OR
    /// 2. Deepgram flagged `speech_final == true`, OR
    /// 3. The accumulated transcript explicitly ends in `?`, OR
    /// 4. Speaker resumed speaking within CONTINUATION_WINDOW_MS (2500ms) to append constraints.
    pub fn evaluate_eot(
        &mut self,
        vad_pause_boundary: bool,
        current_time_ms: u64,
    ) -> Option<EotTrigger> {
        self.evict_expired(current_time_ms);

        let candidate_text = self.pending_text.trim();
        if candidate_text.is_empty() {
            return None;
        }

        let is_continuation = self.last_trigger_timestamp_ms > 0
            && current_time_ms.saturating_sub(self.last_trigger_timestamp_ms) <= CONTINUATION_WINDOW_MS
            && !self.last_triggered_question.is_empty();

        let is_syntactic_question = is_question_heuristic(candidate_text);
        let ends_in_question_mark = candidate_text.ends_with('?');

        // Condition check for EoT firing:
        let should_trigger = (vad_pause_boundary && is_syntactic_question)
            || (ends_in_question_mark && is_syntactic_question)
            || (vad_pause_boundary && ends_in_question_mark)
            || (is_continuation && (vad_pause_boundary || ends_in_question_mark));

        if !should_trigger {
            return None;
        }

        // Prevent duplicate trigger for identical question if not a continuation
        if !is_continuation && candidate_text == self.last_triggered_question {
            return None;
        }

        self.counter += 1;
        let question_id = format!("q-{}-{}", current_time_ms, self.counter);

        let question_text = if is_continuation {
            let MergedContinuation {
                merged_question,
                added_constraint,
            } = merge_continuation_question(&self.last_triggered_question, candidate_text);
            self.last_triggered_question = merged_question.clone();
            self.last_trigger_timestamp_ms = current_time_ms;
            format!(
                "{}\n\n[CONTINUATION REFINEMENT: Keep the opening natural, and specifically address the newly added constraint: \"{}\"]",
                merged_question, added_constraint
            )
        } else {
            let focused = extract_focused_question(candidate_text, &self.get_sliding_context());
            self.last_triggered_question = focused.clone();
            self.last_trigger_timestamp_ms = current_time_ms;
            focused
        };

        let context_90s = self.get_sliding_context();

        // Clear the pending text buffer for the next question
        self.pending_text.clear();

        Some(EotTrigger {
            question_id,
            question_text,
            context_90s,
            timestamp_ms: current_time_ms,
        })
    }

    /// Resets the current pending question buffer.
    pub fn reset_pending(&mut self) {
        self.pending_text.clear();
    }

    /// Resets the continuation tracking window.
    pub fn reset_continuation(&mut self) {
        self.last_trigger_timestamp_ms = 0;
        self.last_triggered_question.clear();
    }

    /// Current number of entries retained in sliding context.
    pub fn history_count(&self) -> usize {
        self.history.len()
    }
}

/// Checks if `pattern` occurs in `text` with word boundaries (not as part of another word).
fn has_word_or_prefix(text: &str, pattern: &str) -> bool {
    let text_lower = text.to_lowercase();
    let pat_lower = pattern.to_lowercase();

    let mut start = 0;
    while let Some(pos) = text_lower[start..].find(&pat_lower) {
        let abs_pos = start + pos;
        let end_pos = abs_pos + pat_lower.len();

        let left_ok = if abs_pos == 0 {
            true
        } else {
            text_lower[..abs_pos].chars().last().map(|c| !c.is_alphanumeric()).unwrap_or(true)
        };

        let right_ok = if end_pos == text_lower.len() {
            true
        } else {
            text_lower[end_pos..].chars().next().map(|c| !c.is_alphanumeric()).unwrap_or(true)
        };

        if left_ok && right_ok {
            return true;
        }
        start = abs_pos + pat_lower.len().max(1);
    }
    false
}

/// Deduplicates repeated STT word/phrase loops (e.g. "how does how does", "can you explain can you explain").
pub fn deduplicate_stt_transcript(raw: &str) -> String {
    let tokens: Vec<&str> = raw.split_whitespace().collect();
    if tokens.len() < 2 {
        return tokens.join(" ");
    }

    fn norm_word(w: &str) -> String {
        w.trim_matches(|c: char| !c.is_alphanumeric())
            .to_lowercase()
    }

    let mut out: Vec<&str> = Vec::with_capacity(tokens.len());
    let mut i = 0;
    while i < tokens.len() {
        let mut skipped = false;
        let max_window = 8usize.min((tokens.len() - i) / 2);
        for k in (1..=max_window).rev() {
            let mut matched = true;
            for j in 0..k {
                let a = norm_word(tokens[i + j]);
                let b = norm_word(tokens[i + k + j]);
                if a.is_empty() || a != b {
                    matched = false;
                    break;
                }
            }
            if matched {
                for j in 0..k {
                    out.push(tokens[i + j]);
                }
                let mut next_idx = i + k;
                while next_idx + k <= tokens.length_or_len() {
                    let mut rep = true;
                    for j in 0..k {
                        if norm_word(tokens[i + j]) != norm_word(tokens[next_idx + j]) {
                            rep = false;
                            break;
                        }
                    }
                    if rep {
                        next_idx += k;
                    } else {
                        break;
                    }
                }
                i = next_idx;
                skipped = true;
                break;
            }
        }
        if !skipped {
            out.push(tokens[i]);
            i += 1;
        }
    }

    out.join(" ")
}

trait SliceLenExt {
    fn length_or_len(&self) -> usize;
}
impl<T> SliceLenExt for [T] {
    fn length_or_len(&self) -> usize {
        self.len()
    }
}

/// Appends an incoming STT segment to an accumulator buffer while deduplicating overlaps and repeated loops.
pub fn append_deduplicated_segment(buffer: &mut String, segment: &str) {
    let clean_seg = deduplicate_stt_transcript(segment.trim());
    if clean_seg.is_empty() {
        return;
    }
    if buffer.trim().is_empty() {
        *buffer = clean_seg;
        return;
    }

    fn norm_phrase(s: &str) -> String {
        s.chars()
            .map(|c| if c.is_alphanumeric() || c.is_whitespace() { c.to_ascii_lowercase() } else { ' ' })
            .collect::<String>()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
    }

    let buf_norm = norm_phrase(buffer);
    let seg_norm = norm_phrase(&clean_seg);
    if seg_norm.is_empty() || buf_norm == seg_norm || buf_norm.ends_with(&seg_norm) {
        return;
    }
    if seg_norm.starts_with(&buf_norm) {
        *buffer = clean_seg;
        return;
    }

    let buf_words: Vec<&str> = buffer.split_whitespace().collect();
    let seg_words: Vec<&str> = clean_seg.split_whitespace().collect();
    let max_overlap = 6usize.min(buf_words.len()).min(seg_words.len());
    let mut overlap = 0usize;
    for k in (1..=max_overlap).rev() {
        let suffix = norm_phrase(&buf_words[buf_words.len() - k..].join(" "));
        let prefix = norm_phrase(&seg_words[..k].join(" "));
        if !suffix.is_empty() && suffix == prefix {
            overlap = k;
            break;
        }
    }

    let combined = if overlap > 0 {
        let remainder = seg_words[overlap..].join(" ");
        if remainder.is_empty() {
            buffer.clone()
        } else {
            format!("{} {}", buffer.trim(), remainder)
        }
    } else {
        format!("{} {}", buffer.trim(), clean_seg)
    };

    *buffer = deduplicate_stt_transcript(&combined);
}

/// Checks whether the text ends on an unfinished dangling preposition, conjunction, or incomplete clause.
pub fn is_dangling_ending(text: &str) -> bool {
    let clean = text.trim().to_lowercase();
    let trimmed = clean.trim_end_matches(|c: char| c == '.' || c == ',' || c == '…' || c == '-' || c.is_whitespace());

    const DANGLING_ENDINGS: &[&str] = &[
        "і", "й", "та", "або", "чи", "але", "проте", "однак", "тому", "тому що", "бо", "оскільки",
        "якщо", "коли", "щоб", "хоча", "який", "яка", "яке", "які", "про", "для", "на", "в", "у",
        "з", "із", "зі", "від", "до", "за", "під", "над", "між", "через", "при",
        "це все-таки", "основна", "наприклад", "тобто", "буде", "будет", "will be",
        "and", "or", "but", "because", "since", "although", "though", "while", "if", "when", "where",
        "that", "which", "with", "without", "for", "to", "in", "into", "on", "of", "from", "by",
        "about", "as", "such as", "like", "whether",
        "и", "или", "но", "однако", "потому", "потому что", "так как", "если", "когда", "чтобы",
        "хотя", "который", "которая", "которое", "которые", "о", "об", "во", "со", "из", "от",
        "под", "между", "например", "то есть"
    ];

    for &ending in DANGLING_ENDINGS {
        if trimmed == ending || trimmed.ends_with(&format!(" {}", ending)) {
            return true;
        }
    }
    false
}

/// Checks whether an utterance is pure first-person company storytelling or meeting overview banter.
pub fn is_first_person_storytelling(text: &str) -> bool {
    let lower = text.to_lowercase();
    const STORY_PATTERNS: &[&str] = &[
        "у нашій компанії", "в нашій команді", "ми в компанії", "ми зараз робимо",
        "наш продукт", "наш клієнт", "я працюю в", "сьогодні ми поговоримо",
        "план нашої співбесіди", "давайте я розповім про нас",
        "in our company", "our team builds", "we are currently working on",
        "let me tell you about our", "today we will cover",
        "в нашей компании", "мы в команде", "сейчас я расскажу о нас"
    ];
    STORY_PATTERNS.iter().any(|&p| lower.contains(p))
}

/// Splits an utterance into sentences/clauses delimited by sentence-ending punctuation
/// and strips up to two short neutral discourse prefixes from each clause start.
fn clause_starts_stripped(text: &str) -> Vec<String> {
    const DISCOURSE_PREFIXES: &[&str] = &[
        "а", "ну", "окей", "ок", "добре", "хорошо", "ладно", "так", "і", "и", "но", "але",
        "so", "okay", "ok", "well", "alright", "now", "next", "also", "then",
    ];

    text.split(|c: char| matches!(c, '.' | '!' | '?' | ';' | ':' | '—' | '\n'))
        .filter_map(|raw_clause| {
            let trimmed = raw_clause
                .trim_start_matches(|c: char| c.is_whitespace() || c == ',' || c == '-' || c == '…' || c == '"')
                .trim();
            if trimmed.is_empty() {
                return None;
            }
            let mut s = trimmed.to_lowercase();
            for _ in 0..2 {
                let mut matched_prefix = None;
                for &pref in DISCOURSE_PREFIXES {
                    if let Some(rest) = s.strip_prefix(pref) {
                        if rest.starts_with(|c: char| c.is_whitespace() || c == ',') {
                            matched_prefix = Some(
                                rest.trim_start_matches(|c: char| c.is_whitespace() || c == ',')
                                    .to_string(),
                            );
                            break;
                        }
                    }
                }
                if let Some(next_s) = matched_prefix {
                    if !next_s.is_empty() {
                        s = next_s;
                        continue;
                    }
                }
                break;
            }
            if s.is_empty() {
                None
            } else {
                Some(s)
            }
        })
        .collect()
}

fn clause_starts_with_word_boundary(clause_lower: &str, phrase_lower: &str) -> bool {
    if clause_lower == phrase_lower {
        return true;
    }
    if let Some(rest) = clause_lower.strip_prefix(phrase_lower) {
        return rest
            .chars()
            .next()
            .map(|c| !c.is_alphanumeric())
            .unwrap_or(true);
    }
    false
}

/// Checks whether an utterance sets up a hypothetical premise (not a standalone question yet).
pub fn is_premise_setup(text: &str) -> bool {
    const PREMISE_OPENERS: &[&str] = &[
        "уяви собі що", "уяви що", "уяви", "припустимо що", "припустимо",
        "скажімо у нас", "скажімо", "нехай у нас",
        "представь себе что", "представь что", "представь",
        "допустим что", "допустим у нас", "допустим", "скажем у нас",
        "imagine that", "imagine we have", "imagine a",
        "suppose we have", "suppose that", "let's say we have", "given that",
    ];
    let clauses = clause_starts_stripped(text);
    clauses.iter().any(|c| {
        let first_comma = c.split(',').next().unwrap_or(c).trim();
        PREMISE_OPENERS
            .iter()
            .any(|&p| clause_starts_with_word_boundary(c, p) || clause_starts_with_word_boundary(first_comma, p))
    })
}

/// Checks whether the utterance consists of declarative/conversational statements rather than a question.
pub fn is_declarative_non_question(text: &str) -> bool {
    if is_premise_setup(text) {
        return true;
    }
    const DECLARATIVE_OPENERS: &[&str] = &[
        "як я вже казав", "як я казав", "як ви знаєте", "як ти знаєш",
        "як бачиш", "як бачите", "як правило", "що стосується",
        "у нас є", "у нас в", "ми використовуємо", "ми працюємо",
        "ми перейшли на", "ми розгорнули", "зараз я покажу", "я покажу",
        "давай подивимось", "давайте перейдемо",
        "окей зрозуміло", "добре дякую",
        "как я уже говорил", "как я говорил", "как вы знаете", "как ты знаешь",
        "как видишь", "как правило", "что касается",
        "у нас есть", "мы используем", "мы работаем",
        "мы переехали на", "мы развернули", "я сейчас покажу", "сейчас покажу",
        "давай посмотрим", "давайте перейдем", "давайте перейдём",
        "окей понятно", "хорошо спасибо",
        "as i mentioned", "as i said", "as you know", "usually we",
        "we use", "we are using", "we migrated to", "we have a",
        "our stack is", "our architecture", "let me show you", "let me explain",
        "i will show you", "i'm going to show", "let's move on to",
        "okay got it", "sounds good", "makes sense",
    ];
    let clauses = clause_starts_stripped(text);
    clauses.iter().any(|c| {
        let normalized_comma = c.replace(", ", " ");
        DECLARATIVE_OPENERS.iter().any(|&p| {
            clause_starts_with_word_boundary(c, p)
                || clause_starts_with_word_boundary(&normalized_comma, p)
        })
    })
}

/// Checks for first-person / declarative subjects or verbs that disqualify bare tech-topic firing.
pub fn has_declarative_subject_or_verb(text: &str) -> bool {
    const SUBJECTS_AND_VERBS: &[&str] = &[
        "я", "ми", "ти", "ви", "він", "вона", "вони", "у нас", "у мене",
        "наш", "наша", "наше", "наші", "цей", "ця", "це",
        "мы", "вы", "он", "она", "они", "у меня", "наши", "этот", "эта", "это",
        "i", "i'm", "we", "we're", "we've", "my", "our", "ours", "they", "their", "he", "she", "it's", "that's", "this", "that",
        "використовуємо", "використовують", "працюємо", "працює", "розробляємо", "перейшли", "розгорнули", "будуємо", "маємо",
        "используем", "используют", "работаем", "работает", "разрабатываем", "переехали", "развернули", "строим", "имеем",
        "use", "using", "used", "work", "working", "built", "build", "migrated", "moved", "deployed", "have", "has", "had", "are", "were", "is",
    ];
    let lower = text.to_lowercase();
    SUBJECTS_AND_VERBS.iter().any(|&w| has_word_or_prefix(&lower, w))
}

/// Checks whether the utterance starts (at a sentence/clause boundary) with an interrogative or imperative prompt keyword.
/// Never triggers on mid-sentence occurrences like "ми працюємо як одна команда" or "we design fintech products".
pub fn has_question_opener(text: &str) -> bool {
    const OPENERS: &[&str] = &[
        // Ukrainian
        "як ти", "як ви", "як би", "як це", "як саме", "як можна",
        "як працює", "як працюють", "як влаштований", "як влаштована", "як влаштоване", "як влаштовані",
        "як вирішити", "як реалізувати", "як оптимізувати", "як забезпечити", "як організувати",
        "як відбувається", "як перевірити", "як тестувати", "як зберігати", "як масштабувати", "як налаштувати", "як поводиться",
        "чому", "навіщо", "що таке", "що буде", "що це", "що означає", "що відбувається",
        "а чому", "а як", "а які", "які мінуси", "які плюси", "які переваги", "які недоліки",
        "у чому різниця", "в чому різниця", "яка різниця", "чим відрізняється", "чим відрізняються",
        "для чого", "коли використовувати", "розкажи", "розкажіть", "розповіси",
        "поясни", "поясніть", "назви", "назвіть", "наведи", "наведіть",
        "опиши", "опишіть", "порівняй", "порівняйте", "спроектуй", "спроектуйте", "спроєктуй", "спроєктуйте",
        "напиши", "напишіть", "чи можеш", "чи можете", "чи знаєш", "чи знаєте", "чи використовував", "чи працював",
        // English
        "how does", "how do", "how did", "how would", "how can", "how could", "how should", "how will",
        "how is", "how are", "how to", "how many", "how much", "how long", "how far", "how about", "how you", "how we", "how's",
        "why", "what is", "what are", "what happens", "what does", "what do", "what would", "what's",
        "when would you", "when do you", "when should",
        "explain", "describe", "tell me", "walk me through", "compare", "design",
        "implement", "write", "show", "can you", "could you", "would you",
        // Russian
        "как ты", "как вы", "как бы", "как это", "как именно", "как можно",
        "как работает", "как работают", "как устроен", "как устроена", "как устроено", "как устроены",
        "как решить", "как реализовать", "как оптимизировать", "как обеспечить", "как организовать",
        "как происходит", "как проверить", "как тестировать", "как хранить", "как масштабировать", "как настроить", "как себя ведет", "как себя ведёт",
        "почему", "зачем", "что такое", "что будет", "что это", "что означает", "что происходит",
        "а почему", "а как", "а какие", "какие минусы", "какие плюсы", "какие преимущества", "какие недостатки",
        "в чем разница", "в чём разница", "какая разница", "чем отличается", "чем отличаются",
        "для чего", "когда использовать", "расскажи", "расскажите", "объясни", "объясните",
        "приведи", "приведите", "сравни", "сравните", "спроектируй", "спроектируйте",
        "назови", "назовите", "опиши", "опишите", "напиши", "напишите",
    ];
    let clauses = clause_starts_stripped(text);
    clauses
        .iter()
        .any(|c| OPENERS.iter().any(|&p| clause_starts_with_word_boundary(c, p)))
}

/// Checks whether an interrogative clause occurs anywhere in the utterance.
pub fn has_question_anywhere(text: &str) -> bool {
    const ANYWHERE: &[&str] = &[
        "як ти вважаєш", "як ви вважаєте", "чи використовував", "чи працював",
        "чи знаєш", "що думаєш про", "які мінуси", "які плюси", "напиши код",
        "what do you think", "have you used", "have you worked with",
        "do you know", "how do you handle", "how does", "write code", "show code",
        "pros and cons", "trade-offs",
        "как ты думаешь", "работал ли ты", "использовал ли", "какие минусы"
    ];
    let lower = text.to_lowercase();
    ANYWHERE.iter().any(|&p| lower.contains(p))
}

/// Checks for technical topic keywords in the utterance.
pub fn has_tech_keyword(text: &str) -> bool {
    const TECH: &[&str] = &[
        "react", "next.js", "nextjs", "node.js", "nodejs", "typescript", "javascript",
        "python", "rust", "go", "golang", "java", "c++", "sql", "postgres", "postgresql",
        "mysql", "mongodb", "redis", "kafka", "rabbitmq", "docker", "kubernetes", "k8s",
        "aws", "gcp", "azure", "ci/cd", "git", "linux", "rest", "graphql", "grpc",
        "websocket", "http", "tcp", "udp", "dns", "tls", "jwt", "oauth", "cors",
        "csrf", "xss", "ssr", "csr", "isr", "dom", "virtual dom", "event loop",
        "promise", "async", "thread", "process", "mutex", "deadlock", "garbage collect",
        "memory leak", "index", "b-tree", "acid", "cap", "sharding", "replication",
        "partition", "load balanc", "rate limit", "cache", "microservice", "monolith",
        "solid", "oop", "fp", "big o", "hash map", "binary tree", "gil", "mro", "code",
        "індекс", "потік", "процес", "пам'ят", "кеш", "транзакц", "база даних",
        "архітектур", "алгоритм", "складність", "код", "мінуси", "плюси"
    ];
    let lower = text.to_lowercase();
    TECH.iter().any(|&p| has_word_or_prefix(&lower, p))
}

/// Checks whether the text is a pure greeting, microphone audio test noise, or background webinar chatter.
pub fn is_greeting_or_noise(text: &str) -> bool {
    let clean = text.trim().to_lowercase();
    let trimmed = clean.trim_matches(|c: char| c == '!' || c == '.' || c == ',' || c == '?' || c.is_whitespace());
    const NOISE_WORDS: &[&str] = &[
        "привіт", "привіт усім", "добрий день", "доброго дня", "вітаю", "алло", "раз два", "як чути", "як мене чути",
        "чи добре чути", "зараз розшарю", "секунду", "угу", "ага", "так-так", "окей", "ок", "добре", "зрозуміло", "гаразд",
        "дякую", "hello", "hi there", "can you hear me", "let me share", "one second",
        "uh huh", "yeah", "okay", "ok", "got it", "sounds good", "makes sense", "thank you", "thanks",
        "здравствуйте", "привет", "как слышно", "понятно", "хорошо", "ладно", "спасибо"
    ];
    if NOISE_WORDS.contains(&trimmed) {
        return true;
    }
    let comma_parts: Vec<&str> = clean
        .split(|c: char| matches!(c, ',' | '.' | '!' | '?'))
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();
    if !comma_parts.is_empty() && comma_parts.iter().all(|part| NOISE_WORDS.contains(part)) {
        return true;
    }
    const WEBINAR_PATTERNS: &[&str] = &[
        "вітаю всіх на нашому вебінарі", "сьогодні на стрімі", "підписуйтесь на канал",
        "пишіть плюсики в чат", "поставте плюс у чаті", "запис вебінару буде",
        "поки всі збираються", "напишіть у чаті з якого ви міста",
        "welcome everyone to today's webinar", "drop a plus in the chat",
        "don't forget to like and subscribe", "while we wait for others to join",
        "recording will be sent after the webinar", "type in the chat where you are joining from",
        "всем привет на нашем вебинаре", "поставьте плюсики в чат",
        "подписывайтесь на канал", "запись эфира будет доступна"
    ];
    WEBINAR_PATTERNS.iter().any(|&p| clean.contains(p))
}

/// Extracts the actual question from an utterance preceded by storytelling context.
pub fn extract_focused_question(latest_chunk: &str, rolling_context: &str) -> String {
    let latest_clean = latest_chunk.trim();
    if latest_clean.is_empty() {
        return String::new();
    }

    let mut rolling_trimmed = rolling_context.trim().to_string();
    if !rolling_trimmed.is_empty() {
        let rolling_chars: Vec<char> = rolling_trimmed.to_lowercase().chars().collect();
        let latest_chars: Vec<char> = latest_clean.to_lowercase().chars().collect();
        if rolling_chars.len() >= latest_chars.len()
            && rolling_chars[rolling_chars.len() - latest_chars.len()..] == latest_chars[..]
        {
            let keep_char_count = rolling_trimmed.chars().count().saturating_sub(latest_clean.chars().count());
            rolling_trimmed = rolling_trimmed
                .chars()
                .take(keep_char_count)
                .collect::<String>()
                .trim()
                .to_string();
        }
    }

    let combined = if rolling_trimmed.is_empty() {
        latest_clean.to_string()
    } else if rolling_trimmed.ends_with(['.', '?', '!', ';', ':']) {
        format!("{} {}", rolling_trimmed, latest_clean)
    } else {
        format!("{}. {}", rolling_trimmed, latest_clean)
    }
    .split_whitespace()
    .collect::<Vec<_>>()
    .join(" ");

    let mut sentences: Vec<String> = Vec::new();
    let mut current = String::new();
    for c in combined.chars() {
        current.push(c);
        if c == '.' || c == '?' || c == '!' {
            let trimmed = current.trim().to_string();
            if !trimmed.is_empty() {
                sentences.push(trimmed);
            }
            current.clear();
        }
    }
    let remaining = current.trim().to_string();
    if !remaining.is_empty() {
        sentences.push(remaining);
    }

    if sentences.len() <= 2 {
        if !rolling_trimmed.is_empty() && sentences.len() == 2 && is_premise_setup(&sentences[0]) {
            return format!("{} {}", sentences[0], latest_clean);
        }
        return latest_clean.to_string();
    }

    let n = sentences.len();
    let min_idx = n.saturating_sub(3);
    for i in (min_idx..n).rev() {
        let s = &sentences[i];
        if s.contains('?') || has_question_opener(s) || has_question_anywhere(s) {
            let prefix = if i > 0 { &sentences[i - 1] } else { "" };
            let question_part = sentences[i..].join(" ");
            if !prefix.is_empty()
                && (is_first_person_storytelling(prefix) || is_declarative_non_question(prefix))
                && !is_premise_setup(prefix)
            {
                return question_part;
            }
            return if !prefix.is_empty() {
                format!("{} {}", prefix, question_part)
            } else {
                question_part
            };
        }
    }

    latest_clean.to_string()
}

/// Evaluates whether a piece of text satisfies interview question heuristics:
/// 1. Filters out noise, greetings, or short affirmations.
/// 2. Penalizes dangling endings (і, та, але, тому що, and, but, etc.) unless ? is present.
/// 3. Filters out declarative statements / setup premises unless an actual question follows.
/// 4. Accurately scores clause-start interrogative openers, questions anywhere, and bare tech topics.
pub fn is_question_heuristic(text: &str) -> bool {
    let dedup = deduplicate_stt_transcript(text.trim());
    let clean = dedup.trim();
    let words: Vec<&str> = clean.split_whitespace().collect();
    let word_count = words.len();
    if word_count < MIN_QUESTION_WORD_COUNT {
        return false;
    }

    if is_greeting_or_noise(clean) {
        return false;
    }

    let ends_with_qm = clean.ends_with('?');
    let has_qm = clean.contains('?') && !clean.ends_with('.');
    let has_opener = has_question_opener(clean);
    let has_anywhere = has_question_anywhere(clean);
    let has_tech = has_tech_keyword(clean);
    let is_story = is_first_person_storytelling(clean);
    let is_decl = is_declarative_non_question(clean) && !has_opener && !has_anywhere && !ends_with_qm && !has_qm;
    let has_decl_subject = has_declarative_subject_or_verb(clean);
    let ends_with_dangling = is_dangling_ending(clean);

    // Strictly buffer segments ending on dangling conjunctions/prepositions
    if ends_with_dangling && !ends_with_qm {
        return false;
    }

    // Buffer declarative/premise non-question remarks until an actual question arrives
    if is_decl {
        return false;
    }

    let mut score: i32 = 0;
    if ends_with_qm { score += 55; }
    else if has_qm { score += 30; }
    if has_opener { score += 50; }
    if has_anywhere { score += 45; }
    if has_tech { score += 25; }
    if word_count >= 4 && word_count <= 45 { score += 10; }

    if is_story && !ends_with_qm && !has_opener && !has_anywhere { score -= 50; }
    if word_count < 2 && !has_tech { score -= 40; }

    if score >= 45
        || (ends_with_qm && word_count >= 2)
        || (has_opener && word_count >= 2 && !ends_with_dangling)
        || (has_tech && !ends_with_dangling && (has_opener || has_anywhere || ends_with_qm))
        || (has_tech && (2..=5).contains(&word_count) && !is_story && !has_decl_subject && !ends_with_dangling)
    {
        return true;
    }

    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_question_heuristic_english() {
        assert!(is_question_heuristic("Explain the GIL in Python"));
        assert!(is_question_heuristic("How does PostgreSQL handle MVCC?"));
        assert!(is_question_heuristic("What is the difference between processes and threads"));
        assert!(is_question_heuristic("Can you describe B-Tree indexing?"));
        assert!(is_question_heuristic("React SQL?"));
        assert!(is_question_heuristic("Explain GIL"));

        // Substrings inside words should NOT match interrogatives
        assert!(!is_question_heuristic("The developer fixed bugs"));
        assert!(!is_question_heuristic("вчитель зайшов у клас"));
        assert!(!is_question_heuristic("create a new view model"));

        // Too short (< 2 words)
        assert!(!is_question_heuristic("Why?"));
        assert!(!is_question_heuristic("Okay?"));
        assert!(!is_question_heuristic("Really? Yes."));
    }

    #[test]
    fn test_question_heuristic_ukrainian_and_russian() {
        assert!(is_question_heuristic("Як влаштований MRO в Python?"));
        assert!(is_question_heuristic("Розкажи про рівні ізоляції транзакцій"));
        assert!(is_question_heuristic("В чому різниця між TCP та UDP"));
        assert!(is_question_heuristic("Как устроен гарбидж коллектор в питоне"));

        // Statement without interrogatives and without '?'
        assert!(!is_question_heuristic("Ми розгорнули наш сервіс у Kubernetes"));
    }

    #[test]
    fn test_eot_90s_sliding_window_expiration() {
        let mut detector = EotDetector::new(90_000);

        // Add an entry at t = 10,000ms
        detector.add_transcript("First sentence at 10s", true, false, 10_000);
        assert_eq!(detector.history_count(), 1);

        // Add an entry at t = 50,000ms
        detector.add_transcript("Second sentence at 50s", true, false, 50_000);
        assert_eq!(detector.history_count(), 2);

        // Evict at t = 105,000ms (cutoff is 105,000 - 90,000 = 15,000ms)
        // First entry (10,000ms) should be evicted; second entry (50,000ms) retained.
        detector.evict_expired(105_000);
        assert_eq!(detector.history_count(), 1);
        assert_eq!(detector.get_sliding_context(), "Second sentence at 50s");

        // Evict at t = 150,000ms (cutoff is 60,000ms) -> second entry evicted
        detector.evict_expired(150_000);
        assert_eq!(detector.history_count(), 0);
        assert!(detector.get_sliding_context().is_empty());
    }

    #[test]
    fn test_eot_vad_pause_boundary_trigger() {
        let mut detector = EotDetector::new(90_000);

        detector.add_transcript("Explain how PostgreSQL handles MVCC", true, false, 1000);

        // Without VAD pause boundary, EoT should not fire
        let no_trigger = detector.evaluate_eot(false, 1000);
        assert!(no_trigger.is_none());

        // With VAD pause boundary (>350ms silence), EoT should fire!
        let trigger = detector.evaluate_eot(true, 1400);
        assert!(trigger.is_some());
        let trig = trigger.unwrap();
        assert_eq!(trig.question_text, "Explain how PostgreSQL handles MVCC");
        assert!(trig.question_id.starts_with("q-1400-"));

        // Duplicate evaluation without new text should not fire again
        let duplicate = detector.evaluate_eot(true, 1500);
        assert!(duplicate.is_none());
    }

    #[test]
    fn test_eot_question_mark_immediate_trigger() {
        let mut detector = EotDetector::new(90_000);

        detector.add_transcript("How do coroutines work in Asyncio?", true, true, 2000);
        let trigger = detector.evaluate_eot(false, 2000);
        assert!(trigger.is_some());
        assert_eq!(trigger.unwrap().question_text, "How do coroutines work in Asyncio?");
    }

    #[test]
    fn test_merge_continuation_question_ellipses_and_subordinate() {
        let prev = "How would you design a rate limiter?";
        let frag = "...assuming we have 50 geo-distributed regions and no central Redis?";
        let res = merge_continuation_question(prev, frag);
        assert_eq!(
            res.merged_question,
            "How would you design a rate limiter, assuming we have 50 geo-distributed regions and no central Redis?"
        );
        assert_eq!(
            res.added_constraint,
            "assuming we have 50 geo-distributed regions and no central Redis"
        );

        let frag2 = ", but with strict memory limits";
        let res2 = merge_continuation_question(prev, frag2);
        assert_eq!(
            res2.merged_question,
            "How would you design a rate limiter, but with strict memory limits?"
        );
        assert_eq!(res2.added_constraint, "but with strict memory limits");
    }

    #[test]
    fn test_eot_continuation_within_2500ms() {
        let mut detector = EotDetector::new(90_000);

        // Step 1: Initial question asked and paused
        detector.add_transcript("How would you design a rate limiter?", true, false, 1000);
        let first_trigger = detector.evaluate_eot(true, 1400);
        assert!(first_trigger.is_some());
        assert_eq!(
            first_trigger.unwrap().question_text,
            "How would you design a rate limiter?"
        );

        // Step 2: Speaker resumes within 2500ms (at t = 2600ms, diff = 1200ms <= 2500ms)
        detector.add_transcript("...assuming 50 geo-distributed regions?", true, false, 2600);
        let cont_trigger = detector.evaluate_eot(true, 2800);
        assert!(cont_trigger.is_some());
        let trig = cont_trigger.unwrap();
        assert!(trig.question_text.contains("How would you design a rate limiter, assuming 50 geo-distributed regions?"));
        assert!(trig.question_text.contains("[CONTINUATION REFINEMENT: Keep the opening natural, and specifically address the newly added constraint: \"assuming 50 geo-distributed regions\"]"));
    }

    #[test]
    fn test_question_vs_storytelling_and_dangling() {
        // Storytelling without question:
        assert!(!is_question_heuristic("У нашій компанії ми розробляємо фінансовий продукт і команда складається з 15 інженерів"));
        // Dangling ending without question:
        assert!(!is_question_heuristic("І основна частина нашого вебінару це все-таки буде"));
        // Real question:
        assert!(is_question_heuristic("Як працюють індекси в PostgreSQL і коли B-Tree деградує?"));
        // Story followed by question extracts focused question:
        let story = "У нашій компанії ми розробляємо фінансовий продукт. Команда складається з 15 інженерів. Як влаштований MRO в Python?";
        let focused = extract_focused_question(story, "");
        assert!(focused.contains("Як влаштований MRO в Python?"));

        // Technical prompt ending on dangling conjunction is buffered (returns false until completed):
        assert!(!is_question_heuristic("Explain how PostgreSQL handles MVCC when"));
        let mut acc = String::new();
        append_deduplicated_segment(&mut acc, "Explain how PostgreSQL handles MVCC when");
        append_deduplicated_segment(&mut acc, "when two transactions update the same row");
        assert_eq!(
            acc,
            "Explain how PostgreSQL handles MVCC when two transactions update the same row"
        );
        assert!(is_question_heuristic(&acc));

        // Repeated STT loops are deduplicated:
        assert_eq!(
            deduplicate_stt_transcript("how does how does PostgreSQL handle handle MVCC?"),
            "how does PostgreSQL handle MVCC?"
        );

        // Webinar chatter is filtered as noise:
        assert!(!is_question_heuristic("Вітаю всіх на нашому вебінарі, пишіть плюсики в чат"));
    }

    // ── Web/Desktop parity: shared corpus lives in tests/fixtures/intentParity.json ──
    #[test]
    fn test_heuristic_parity_with_web_intent_gate_corpus() {
        const CORPUS: &str = include_str!("../../../../tests/fixtures/intentParity.json");
        let v: serde_json::Value = serde_json::from_str(CORPUS).expect("valid parity corpus");
        let cases = v["cases"].as_array().expect("cases array");
        assert!(cases.len() >= 10);
        let mut mismatches = Vec::new();
        for c in cases {
            let text = c["text"].as_str().unwrap();
            let expected = c["question"].as_bool().unwrap();
            if is_question_heuristic(text) != expected {
                mismatches.push(format!("expected {} for {:?}", expected, text));
            }
        }
        assert!(mismatches.is_empty(), "Web/Desktop parity drift:\n{}", mismatches.join("\n"));
    }

    #[test]
    fn test_dangling_endings_conjunctions_match_web() {
        for t in ["Розкажи про event loop і", "Чому Redis тому що", "Explain caching and", "Why Postgres because", "Explain MVCC when"] {
            assert!(is_dangling_ending(t), "should be dangling: {t}");
        }
        for t in ["Розкажи про event loop.", "Explain caching?", "What is a mutex", "How does it work"] {
            assert!(!is_dangling_ending(t), "should NOT be dangling: {t}");
        }
        // Trailing punctuation/ellipsis is ignored when detecting danglers.
        assert!(is_dangling_ending("Explain caching and…"));
        assert!(is_dangling_ending("Explain caching and, "));
    }

    #[test]
    fn test_dangling_clause_with_question_mark_is_not_blocked_by_heuristic_noise() {
        assert!(!is_question_heuristic(""));
        assert!(!is_question_heuristic("   "));
        assert!(is_greeting_or_noise("Hello"));
        assert!(is_greeting_or_noise("Welcome everyone to today's webinar, please wait"));
        assert!(!is_greeting_or_noise("How does the event loop work?"));
    }

    #[test]
    fn test_merge_continuation_cyrillic_subordinate_matches_web() {
        let r = merge_continuation_question("Як би ти спроєктував кеш?", "Якщо дані часто змінюються");
        assert_eq!(r.merged_question, "Як би ти спроєктував кеш, якщо дані часто змінюються?");
    }

    #[test]
    fn test_declarative_statements_and_mid_sentence_traps_do_not_trigger() {
        assert!(!is_question_heuristic("Ми працюємо як одна команда"));
        assert!(!is_question_heuristic("Як я вже казав, у нас мікросервіси на Go"));
        assert!(!is_question_heuristic("Как правило, мы используем PostgreSQL и Redis"));
        assert!(!is_question_heuristic("У нас React і TypeScript на фронтенді"));
        assert!(!is_question_heuristic("We design products for fintech clients"));
        assert!(!is_question_heuristic("Let me show you our deployment pipeline"));
        assert!(!is_question_heuristic("Уяви що у нас 10 мільйонів користувачів"));
        assert!(!is_question_heuristic("Окей, зрозуміло, дякую"));

        // Actual questions following a premise still trigger and retain premise context
        assert!(is_question_heuristic(
            "Уяви що у нас 10M користувачів. Як би ти спроектував rate limiter?"
        ));
        let focused = extract_focused_question(
            "Як би ти спроектував rate limiter?",
            "Уяви що у нас 10M користувачів.",
        );
        assert!(focused.contains("10M користувачів"));
        assert!(focused.contains("rate limiter?"));

        let deduped = extract_focused_question(
            "Як би ти спроектував кеш?",
            "У нас React і TypeScript. Уяви що у нас 10M користувачів. Як би ти спроектував кеш?",
        );
        assert!(deduped.contains("10M користувачів"));
        assert_eq!(deduped.matches("Як би ти спроектував кеш?").count(), 1);
    }
}

