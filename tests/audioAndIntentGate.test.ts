import { describe, it, expect } from 'vitest';
import { evaluateSpeechIntent } from '../src/lib/speechIntentGate';
import {
  buildDeepgramWebSocketUrl,
  buildDynamicKeyterms,
  getDeepgramFallbackUrl,
  MAX_KEYTERMS,
  TECH_KEYTERMS,
} from '../src/lib/deepgramLive';

describe('speechIntentGate — dangling clauses wait for completion', () => {
  const dangling = [
    'Розкажи мені про event loop і',
    'Чому ми використовуємо Redis тому що',
    'Can you explain how a hash map works and',
    'Why would you pick PostgreSQL over MongoDB because',
    'What is the difference between a process and a thread and',
  ];
  for (const utterance of dangling) {
    it(`WAIT_FOR_COMPLETION: "${utterance}"`, () => {
      const r = evaluateSpeechIntent(utterance, 400);
      expect(r.decision).toBe('WAIT_FOR_COMPLETION');
      expect(r.recommendedWaitMs).toBeGreaterThan(0);
    });
  }

  it('the same sentence completes into TRIGGER_NOW once the clause is finished', () => {
    const r = evaluateSpeechIntent('Can you explain how a hash map works and what its time complexity is?', 800);
    expect(r.decision).toBe('TRIGGER_NOW');
  });
});

describe('speechIntentGate — noise & webinar chatter', () => {
  const noise = [
    '',
    '   ',
    'Привіт усім',
    'Can you hear me',
    'Hello',
    "Welcome everyone to today's webinar",
    "Don't forget to like and subscribe",
    'вітаю всіх на нашому вебінарі',
  ];
  for (const utterance of noise) {
    it(`IGNORE_NOISE: ${JSON.stringify(utterance)}`, () => {
      const r = evaluateSpeechIntent(utterance, 600);
      expect(r.decision).toBe('IGNORE_NOISE');
      expect(r.guardrailToken ?? '<<<IGNORE>>>').toBe('<<<IGNORE>>>');
    });
  }
});

describe('speechIntentGate — complete technical questions fire', () => {
  const questions = [
    'What is the difference between a process and a thread?',
    'How does the JavaScript event loop work?',
    'Explain how database indexing works and when it hurts write performance.',
    'Як працює event loop в Node.js?',
    'Чим відрізняється процес від потоку?',
    'How would you design a rate limiter for a public API?',
  ];
  for (const q of questions) {
    it(`TRIGGER_NOW: "${q}"`, () => {
      const r = evaluateSpeechIntent(q, 900);
      expect(r.decision).toBe('TRIGGER_NOW');
      expect(r.normalizedQuestion.length).toBeGreaterThan(0);
    });
  }

  it('collapses STT stutter loops ("how does how does") before classifying', () => {
    const r = evaluateSpeechIntent('how does how does the event loop work?', 800);
    expect(r.decision).toBe('TRIGGER_NOW');
    expect(r.normalizedQuestion.toLowerCase()).not.toContain('how does how does');
  });

  it('accepts (context, silence) argument order as well', () => {
    const r = evaluateSpeechIntent('How does the event loop work?', 'previous context', 900);
    expect(r.decision).toBe('TRIGGER_NOW');
  });
});

describe('Deepgram WebSocket URL builder — parameter guards', () => {
  const parse = (url: string) => new URL(url);
  const cvLarge = Array.from({ length: 80 }, (_, i) => `Framework${i}JS`).join(', ');

  it('keyterm count never exceeds 25 (Deepgram HTTP 400 "Keyterm limit exceeded")', () => {
    expect(MAX_KEYTERMS).toBeLessThanOrEqual(25);
    for (const input of [undefined, '', cvLarge, Array(60).fill('Kubernetes, Terraform, Rust, Go, Kafka'), TECH_KEYTERMS]) {
      const url = parse(buildDeepgramWebSocketUrl('nova-3', 'multi', 16000, input as string | string[] | undefined));
      expect(url.searchParams.getAll('keyterm').length).toBeLessThanOrEqual(25);
    }
  });

  it('total keyterm tokens stay under Deepgram 100-token budget', () => {
    const url = parse(buildDeepgramWebSocketUrl('nova-3', 'multi', 16000, cvLarge));
    const tokens = url.searchParams
      .getAll('keyterm')
      .reduce((n, t) => n + t.split(/[\s_\-./\\]+/).filter(Boolean).length, 0);
    expect(tokens).toBeLessThan(100);
  });

  it('keyterms are deduplicated case-insensitively', () => {
    const terms = buildDynamicKeyterms('Kubernetes, kubernetes, KUBERNETES, Terraform');
    const lower = terms.map((t) => t.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
  });

  it('default URL pins linear16 / sample_rate=16000 / mono', () => {
    const u = parse(buildDeepgramWebSocketUrl());
    expect(u.searchParams.get('sample_rate')).toBe('16000');
    expect(u.searchParams.get('encoding')).toBe('linear16');
    expect(u.searchParams.get('channels')).toBe('1');
    expect(u.searchParams.get('model')).toBe('nova-3');
  });

  it('sanitizes invalid sampleRate values (0, negative, NaN) back to 16000', () => {
    for (const badRate of [0, -16000, Number.NaN, Number.POSITIVE_INFINITY]) {
      const u = parse(buildDeepgramWebSocketUrl('nova-3', 'multi', badRate));
      expect(u.searchParams.get('sample_rate')).toBe('16000');
    }
  });

  it('nova-2 uses legacy "keywords" param and never "keyterm"', () => {
    const u = parse(buildDeepgramWebSocketUrl('nova-2', 'uk', 16000));
    expect(u.searchParams.getAll('keyterm')).toHaveLength(0);
    expect(u.searchParams.getAll('keywords').length).toBeLessThanOrEqual(25);
  });

  it('every fallback URL in the chain keeps sample_rate=16000 and <=25 keyterms', () => {
    let url = buildDeepgramWebSocketUrl('nova-3', 'en', 16000, cvLarge);
    const seen = new Set<string>();
    for (let i = 0; i < 5 && !seen.has(url); i++) {
      seen.add(url);
      const u = parse(url);
      expect(u.searchParams.get('sample_rate')).toBe('16000');
      expect(u.searchParams.getAll('keyterm').length).toBeLessThanOrEqual(25);
      expect(u.searchParams.getAll('keywords').length).toBeLessThanOrEqual(25);
      url = getDeepgramFallbackUrl(url);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('fallback from nova-3 preserves the requested language', () => {
    const fb = parse(getDeepgramFallbackUrl(buildDeepgramWebSocketUrl('nova-3', 'en', 16000)));
    expect(fb.searchParams.get('model')).toBe('nova-2');
    expect(fb.searchParams.get('language')).toBe('en');
  });
});

import parity from './fixtures/intentParity.json';

describe('Web/Desktop speech-intent parity corpus (shared with Rust eot.rs)', () => {
  for (const c of parity.cases) {
    it(`${c.question ? 'TRIGGER_NOW' : 'no trigger'}: ${c.text}`, () => {
      const r = evaluateSpeechIntent(c.text, 900);
      if (c.question) expect(r.decision).toBe('TRIGGER_NOW');
      else expect(r.decision).not.toBe('TRIGGER_NOW');
    });
  }
});
