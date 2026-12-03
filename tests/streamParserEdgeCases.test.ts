import { describe, it, expect } from 'vitest';
import {
  parseStructuredGhostboardOutput,
  stripTrailingPartialTags,
  extractFencedCodeBlocks,
  mergeContinuationQuestion,
} from '../src/lib/aiPromptCore';
import {
  parseAnswer,
  holdUnclosedTagBuffer,
  parseBlocks,
  tokensToText,
  stripRawMarkdownAsterisks,
} from '../shared/answerParser';
import { cleanStreamText } from '../desktop/src/lib/answerStream';

const FULL_STREAM = [
  '<<<META: C++ / Backend | Senior | EN>>>',
  '<<<PHASE_1:HOOK>>>',
  'Use a **connection pool** to cap concurrent DB sessions.',
  '<<<PHASE_2:PILLARS>>>',
  '- **Pool size**: tuned to CPU cores',
  '- **Timeouts**: cap wait on acquire',
  '<<<PHASE_3:DEEP_DIVE>>>',
  '**PgBouncer** in transaction mode multiplexes clients.',
  '<<<PHASE_4:TRAP>>>',
  'Q: What about **prepared statements**?|||A: Use **protocol-level binding**.',
  '<<<END>>>',
].join('\n');

function chunkBy(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

function renderViaBlocks(text: string): string {
  return parseBlocks(text)
    .map((b) => (b.type === 'code' ? b.code : tokensToText(b.tokens)))
    .join('\n');
}

function allWebRendered(p: ReturnType<typeof parseStructuredGhostboardOutput>): string {
  return [
    renderViaBlocks(p.hook),
    ...p.pillars.map(renderViaBlocks),
    renderViaBlocks(p.deepDive),
    stripRawMarkdownAsterisks(p.followUpTrap?.question ?? ''),
    stripRawMarkdownAsterisks(p.followUpTrap?.answer ?? ''),
  ].join('\n');
}

function allDesktopRendered(p: ReturnType<typeof parseAnswer>): string {
  return [
    renderViaBlocks(p.hook),
    ...p.pillars.map(renderViaBlocks),
    renderViaBlocks(p.deepDive),
    renderViaBlocks(p.plain),
    p.followUpTrap?.question ?? '',
    p.followUpTrap?.answer ?? '',
  ].join('\n');
}

describe('web parseStructuredGhostboardOutput — arbitrary chunk boundaries', () => {
  for (const size of [1, 2, 3]) {
    it(`never leaks raw "<<<" or "**" at any prefix with ${size}-char chunks`, () => {
      let acc = '';
      for (const chunk of chunkBy(FULL_STREAM, size)) {
        acc += chunk;
        const parsed = parseStructuredGhostboardOutput(acc);
        const rawCombined = [
          parsed.hook,
          ...parsed.pillars,
          parsed.deepDive,
          parsed.followUpTrap?.question ?? '',
          parsed.followUpTrap?.answer ?? '',
        ].join('\n');
        const rendered = allWebRendered(parsed);

        expect(rawCombined, `prefix: ${JSON.stringify(acc)}`).not.toContain('<<<');
        expect(rendered, `prefix: ${JSON.stringify(acc)}`).not.toContain('<<<');
        expect(rendered, `prefix: ${JSON.stringify(acc)}`).not.toContain('**');
        expect(rendered).not.toMatch(/\bPHASE_\d/);
        expect(rendered).not.toContain('[DONE]');
      }
    });
  }

  it('final parse yields all four phases intact (including C++ meta and Phase 4 trap)', () => {
    const p = parseStructuredGhostboardOutput(FULL_STREAM);
    expect(p.meta?.domain).toBe('C++ / Backend');
    expect(p.meta?.level).toBe('Senior');
    expect(p.meta?.language).toBe('EN');
    expect(stripRawMarkdownAsterisks(p.hook)).toBe('Use a connection pool to cap concurrent DB sessions.');
    expect(p.pillars.map(renderViaBlocks)).toEqual([
      'Pool size: tuned to CPU cores',
      'Timeouts: cap wait on acquire',
    ]);
    expect(renderViaBlocks(p.deepDive)).toContain('PgBouncer in transaction mode multiplexes clients.');
    expect(stripRawMarkdownAsterisks(p.followUpTrap?.question ?? '')).toBe('What about prepared statements?');
    expect(stripRawMarkdownAsterisks(p.followUpTrap?.answer ?? '')).toBe('Use protocol-level binding.');
  });

  it('split meta tag "<<<ME" + "TA: ...>>>" never surfaces as hook text', () => {
    expect(parseStructuredGhostboardOutput('<<<ME').hook).toBe('');
    expect(parseStructuredGhostboardOutput('<<<META: C++ / Back').hook).toBe('');
    expect(parseStructuredGhostboardOutput('<<<META: C++ / Backend | Senior | EN>>>').hook).toBe('');
  });

  it('split "<<<PHASE_1:HO" + "OK>>>" holds hook empty then fills it', () => {
    expect(parseStructuredGhostboardOutput('<<<PHASE_1:HO').hook).toBe('');
    expect(parseStructuredGhostboardOutput('<<<PHASE_1:HOOK>>>Hi').hook).toBe('Hi');
  });

  it('split "<<<PHASE_4:TR" + "AP>>>" does not leak into deep dive', () => {
    const p = parseStructuredGhostboardOutput('<<<PHASE_3:DEEP_DIVE>>>Body text\n<<<PHASE_4:TR');
    expect(p.deepDive).toBe('Body text');
    expect(p.followUpTrap).toBeUndefined();
  });

  it('<<<IGNORE>>> chatter guardrail produces empty structured fields on Web', () => {
    for (const raw of ['<<<IGNORE>>>', '  <<<IGNORE>>>\n', '<<<IGNORE>>><<<END>>>']) {
      const p = parseStructuredGhostboardOutput(raw);
      expect(p.hook).toBe('');
      expect(p.pillars).toEqual([]);
      expect(p.deepDive).toBe('');
      expect(p.followUpTrap).toBeUndefined();
    }
  });

  it('stripTrailingPartialTags removes partial tails on newlines and <<< prefixes without eating C++ <<', () => {
    for (const tail of ['<', '<<', '<<<', '<<<PHASE_1:HO', '<<<PHASE_4:TR', '<<<META: C++ / Node.js | Senior']) {
      expect(stripTrailingPartialTags(`Answer text\n${tail}`)).toBe('Answer text');
      expect(stripTrailingPartialTags(tail)).toBe('');
    }
    for (const inline of ['<<<', '<<<PHASE_1:HO', '<<<PHASE_4:TR', '<<<META: C++ / Node.js | Senior', '[D', '[DONE']) {
      expect(stripTrailingPartialTags(`Answer text ${inline}`)).toBe('Answer text');
    }
    expect(stripTrailingPartialTags('std::cout <<')).toBe('std::cout <<');
    expect(stripTrailingPartialTags('x = a << 2 and List<T>')).toBe('x = a << 2 and List<T>');
  });
});

describe('shared parseAnswer / desktop cleanStreamText — chunk boundaries', () => {
  for (const size of [1, 2, 3]) {
    it(`parseAnswer never leaks tags or raw ** with ${size}-char chunks`, () => {
      let acc = '';
      for (const chunk of chunkBy(FULL_STREAM, size)) {
        acc += chunk;
        const p = parseAnswer(acc);
        const rawCombined = [
          p.hook,
          ...p.pillars,
          p.deepDive,
          p.plain,
          p.followUpTrap?.question ?? '',
          p.followUpTrap?.answer ?? '',
        ].join('\n');
        const rendered = allDesktopRendered(p);

        expect(rawCombined, `prefix: ${JSON.stringify(acc)}`).not.toContain('<<<');
        expect(rendered, `prefix: ${JSON.stringify(acc)}`).not.toContain('<<<');
        expect(rendered, `prefix: ${JSON.stringify(acc)}`).not.toContain('**');
      }
    });

    it(`cleanStreamText never leaks tags with ${size}-char chunks`, () => {
      let acc = '';
      for (const chunk of chunkBy(FULL_STREAM, size)) {
        acc += chunk;
        const cleaned = stripRawMarkdownAsterisks(cleanStreamText(acc));
        expect(cleaned, `prefix: ${JSON.stringify(acc)}`).not.toContain('<<<');
        expect(cleaned, `prefix: ${JSON.stringify(acc)}`).not.toContain('**');
        expect(cleaned).not.toContain('[DONE]');
      }
    });
  }

  it('parseAnswer splits Phase 4 Q/A across ||| cleanly', () => {
    const p = parseAnswer(FULL_STREAM);
    expect(p.meta?.domain).toBe('C++ / Backend');
    expect(p.followUpTrap).toEqual({
      question: 'What about prepared statements?',
      answer: 'Use protocol-level binding.',
    });
  });

  it('parseAnswer populates meta when <<<META: ...>>> arrives completely', () => {
    const p = parseAnswer('<<<META: Backend | Senior | EN>>>');
    expect(p.meta).toEqual({
      domain: 'Backend',
      level: 'Senior',
      language: 'EN',
      raw: 'Backend | Senior | EN',
    });
  });

  it('<<<IGNORE>>> guardrail renders empty and flags ignored', () => {
    expect(parseAnswer('<<<IGNORE>>>').ignored).toBe(true);
    expect(cleanStreamText('<<<IGNORE>>>').trim()).toBe('');
    for (const partial of ['<', '<<', '<<<IG', '<<<IGNORE>>']) {
      expect(cleanStreamText(partial)).not.toContain('<');
    }
  });

  it('preserves C++ stream operators across cleanStreamText and holdUnclosedTagBuffer', () => {
    expect(cleanStreamText('std::cout <<')).toBe('std::cout <<');
    expect(holdUnclosedTagBuffer('std::cout <<')).toBe('std::cout <<');
    expect(cleanStreamText('int x = 1 << 4;')).toBe('int x = 1 << 4;');
  });
});

describe('code fence extraction & block parsing', () => {
  it('extracts an inline collapsed fence out of prose', () => {
    const { prose, codeBlocks } = extractFencedCodeBlocks('Use a const. ```javascript const x = 1; ``` Done.');
    expect(codeBlocks).toHaveLength(1);
    expect(codeBlocks[0]).toContain('const x = 1;');
    expect(prose).not.toContain('```');
    expect(prose).not.toContain('const x');
  });

  it('parses inline collapsed fence via parseBlocks into prose + closed code block', () => {
    const blocks = parseBlocks('...text. ```javascript const x = 1; ``` ');
    expect(blocks[0]?.type).toBe('p');
    expect(blocks[1]).toEqual({
      type: 'code',
      lang: 'javascript',
      code: 'const x = 1;',
      open: false,
    });
  });

  it('isolates an unclosed fence mid-stream with newlines preserved', () => {
    const { prose, codeBlocks } = extractFencedCodeBlocks('Intro.\n```ts\nconst a = 1;\nconst b');
    expect(prose).toBe('Intro.');
    expect(codeBlocks).toHaveLength(1);
    expect(codeBlocks[0]).toContain('const a = 1;\nconst b');

    const blocks = parseBlocks('Intro.\n```javascript\nconst x = 1;\nconst y = 2;');
    expect(blocks[0]?.type).toBe('p');
    expect(blocks[1]).toEqual({
      type: 'code',
      lang: 'javascript',
      code: 'const x = 1;\nconst y = 2;',
      open: true,
    });
  });

  it('preserves newlines inside the code block', () => {
    const { codeBlocks } = extractFencedCodeBlocks('x\n```js\nline1\nline2\n\nline4\n```\ny');
    expect(codeBlocks[0]).toBe('```js\nline1\nline2\n\nline4\n```');
  });

  it('web parser routes fenced code to deepDive, not hook/pillars, with newlines intact', () => {
    const raw =
      '<<<PHASE_1:HOOK>>>Short hook. ```js\nconst x = 1;\nconst y = 2;\n```\n<<<PHASE_2:PILLARS>>>\n- one\n- two\n<<<PHASE_3:DEEP_DIVE>>>More.';
    const p = parseStructuredGhostboardOutput(raw);
    expect(p.hook).toBe('Short hook.');
    expect(p.pillars).toEqual(['one', 'two']);
    expect(p.deepDive).toContain('const x = 1;\nconst y = 2;');
  });

  it('web parser handles unclosed fence mid-stream without leaking into pillars', () => {
    const raw = '<<<PHASE_2:PILLARS>>>\n- first\n```py\nprint(1)\nprint(';
    const p = parseStructuredGhostboardOutput(raw);
    expect(p.pillars).toEqual(['first']);
    expect(p.deepDive).toContain('print(1)');
  });

  it('shared parseAnswer also isolates collapsed inline fences', () => {
    const p = parseAnswer('<<<PHASE_1:HOOK>>>Hook text. ```javascript const x = 1; ```\n<<<PHASE_2:PILLARS>>>\n- a');
    expect(p.hook).not.toContain('```');
    expect(p.hook).not.toContain('const x');
    expect(p.pillars).toEqual(['a']);
  });
});

describe('mergeContinuationQuestion', () => {
  it('merges a subordinate continuation into one question', () => {
    const r = mergeContinuationQuestion('How would you design a rate limiter?', '...assuming 10k RPS');
    expect(r.mergedQuestion).toBe('How would you design a rate limiter, assuming 10k RPS?');
    expect(r.addedConstraint).toBe('assuming 10k RPS');
  });
  it('handles Ukrainian continuations', () => {
    const r = mergeContinuationQuestion('Як би ти спроєктував кеш?', 'Якщо дані часто змінюються');
    expect(r.mergedQuestion).toBe('Як би ти спроєктував кеш, якщо дані часто змінюються?');
  });
  it('capitalised new sentence becomes a second question', () => {
    const r = mergeContinuationQuestion('What is a mutex?', 'How does it differ from a semaphore?');
    expect(r.mergedQuestion).toBe('What is a mutex? How does it differ from a semaphore?');
  });
  it('empty previous question uses fragment alone', () => {
    expect(mergeContinuationQuestion('', 'what is CAP').mergedQuestion).toBe('what is CAP?');
  });
  it('empty fragment is a no-op', () => {
    const r = mergeContinuationQuestion('What is CAP?', '   ');
    expect(r).toEqual({ mergedQuestion: 'What is CAP?', addedConstraint: '' });
  });
  it('always ends with a single question mark', () => {
    const r = mergeContinuationQuestion('Explain sharding.', ', with hot keys!');
    expect(r.mergedQuestion.endsWith('?')).toBe(true);
    expect(r.mergedQuestion.endsWith('??')).toBe(false);
  });
});

describe('shared holdUnclosedTagBuffer — regression: must not swallow content after a complete tag', () => {
  it('keeps words that follow a complete trailing phase tag', () => {
    expect(holdUnclosedTagBuffer('<<<PHASE_1:HOOK>>>Hi')).toBe('<<<PHASE_1:HOOK>>>Hi');
    expect(parseAnswer('<<<PHASE_1:HOOK>>>Use a pool').hook).toBe('Use a pool');
  });
  it('keeps the first pillar while the pillar list is still streaming', () => {
    const p = parseAnswer('<<<PHASE_1:HOOK>>>Hook text.\n<<<PHASE_2:PILLARS>>>\n- a');
    expect(p.phase).toBe(2);
    expect(p.pillars).toEqual(['a']);
  });
  it('strips genuinely partial tags cleanly', () => {
    for (const tail of ['<', '<<', '<<<', '<<<PHASE_1:HO', '<<<PHASE_4:TR', '<<<PHASE_4:TRAP>>', '<<<META: C++ / Senior']) {
      expect(holdUnclosedTagBuffer(`Text\n${tail}`)).toBe('Text');
      expect(holdUnclosedTagBuffer(tail)).toBe('');
    }
    for (const inline of ['<<<', '<<<PHASE_1:HO', '<<<PHASE_4:TR', '<<<PHASE_4:TRAP>>', '<<<META: C++ / Senior']) {
      expect(holdUnclosedTagBuffer(`Text ${inline}`)).toBe('Text');
    }
  });
});
