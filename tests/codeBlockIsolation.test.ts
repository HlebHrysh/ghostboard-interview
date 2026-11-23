import { describe, expect, it } from 'vitest';
import {
  extractFencedCodeBlocks,
  parseStructuredGhostboardOutput,
} from '../src/lib/aiPromptCore';
import {
  holdUnclosedTagBuffer,
  parseBlocks,
} from '../desktop/src/lib/answerParser';
import { parseDualStreamDelimiters } from '../desktop/src/lib/streamClient';

describe('Code block isolation across Web & Desktop streaming parsers', () => {
  it('extracts collapsed and multi-line code fences from prose, including unclosed streaming fences', () => {
    const collapsed =
      'Layout: Binary search on page. ```python class BTreeNode:\n    def __init__(self, is_leaf=False):\n        self.is_leaf = is_leaf ``` Time Complexity: O(log n)';
    const res = extractFencedCodeBlocks(collapsed);
    expect(res.prose).toBe('Layout: Binary search on page.  Time Complexity: O(log n)'.replace('  ', '  '));
    expect(res.prose).not.toContain('```');
    expect(res.codeBlocks).toHaveLength(1);
    expect(res.codeBlocks[0]).toContain('class BTreeNode:');

    const streamingOpen = 'Opening explanation\n```ts\nconst x = 1;';
    const streamingRes = extractFencedCodeBlocks(streamingOpen);
    expect(streamingRes.prose).toBe('Opening explanation');
    expect(streamingRes.codeBlocks).toEqual(['```ts\nconst x = 1;']);
  });

  it('preserves phase separation at stream end when holdUnclosedTagBuffer is used', () => {
    const fullStream = [
      '<<<META: LeetCode/Algorithms | Senior | UK>>>',
      '<<<PHASE_1:HOOK>>>B-Tree індекси в PostgreSQL — це збалансовані дерева.',
      '<<<PHASE_2:PILLARS>>>- **Layout**: Внутрішній бінарний пошук по сторінці.',
      '- **WAL**: Надійність через Write-Ahead Log.',
      '<<<PHASE_3:DEEP_DIVE>>>```python',
      'class BTreeNode:',
      '    def __init__(self, is_leaf=False):',
      '        self.is_leaf = is_leaf',
      '```',
      '<<<END>>>',
    ].join('\n');

    const parsed = parseStructuredGhostboardOutput(holdUnclosedTagBuffer(fullStream));
    expect(parsed.hook).toContain('B-Tree індекси');
    expect(parsed.hook).not.toContain('```');
    expect(parsed.pillars).toHaveLength(2);
    expect(parsed.deepDive).toContain('```python');
    expect(parsed.deepDive).toContain('self.is_leaf = is_leaf');
  });

  it('routes code accidentally emitted in Phase 1 or Phase 2 into deepDive in both web and desktop parsers', () => {
    const leakyStream = [
      '<<<PHASE_1:HOOK>>>Ось приклад реалізації:\n```python\ndef search(node, key):\n    return node\n```',
      '<<<PHASE_2:PILLARS>>>- **Теза 1**: Опис алгоритму',
      '```sql\nSELECT * FROM users;\n```',
      '- **Теза 2**: Складність O(log N)',
      '<<<END>>>',
    ].join('\n');

    const webParsed = parseStructuredGhostboardOutput(leakyStream);
    expect(webParsed.hook).toBe('Ось приклад реалізації:');
    expect(webParsed.pillars).toHaveLength(2);
    expect(webParsed.deepDive).toContain('def search(node, key):');
    expect(webParsed.deepDive).toContain('SELECT * FROM users;');

    const desktopParsed = parseDualStreamDelimiters(leakyStream);
    expect(desktopParsed.hook).toBe('Ось приклад реалізації:');
    expect(desktopParsed.pillars).toHaveLength(2);
    expect(desktopParsed.deepDive).toContain('def search(node, key):');
    expect(desktopParsed.deepDive).toContain('SELECT * FROM users;');
  });

  it('parses collapsed single-line code fences into structured code blocks with newlines', () => {
    const collapsed =
      'Intro ```python class BTreeNode: def __init__(self): pass ``` Outro';
    const blocks = parseBlocks(collapsed);
    const codeBlock = blocks.find((b) => b.type === 'code');
    expect(codeBlock).toBeDefined();
    if (codeBlock && codeBlock.type === 'code') {
      expect(codeBlock.lang).toBe('python');
      expect(codeBlock.code).toContain('class BTreeNode:');
      expect(codeBlock.open).toBe(false);
    }
  });
});
