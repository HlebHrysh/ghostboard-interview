import { describe, it, expect } from 'vitest';
import {
  DualStreamClient,
  DesktopApiAuthError,
  parseDualStreamDelimiters,
} from '../desktop/src/lib/streamClient';

describe('desktop/src/lib/streamClient.ts', () => {
  describe('parseDualStreamDelimiters', () => {
    it('cleanly parses complete 3-phase response', () => {
      const raw = `<<<PHASE_1:HOOK>>>
PostgreSQL implements MVCC via snapshot isolation.
<<<PHASE_2:PILLARS>>>
• Concurrency: Non-blocking readers and writers
• Indexing: B-Tree for fast lookups
• Vacuum: Autovacuum cleans dead tuples
<<<PHASE_3:DEEP_DIVE>>>
\`\`\`sql
SELECT * FROM users;
\`\`\`
<<<END>>>`;

      const result = parseDualStreamDelimiters(raw);
      expect(result.hook).toBe('PostgreSQL implements MVCC via snapshot isolation.');
      expect(result.pillars).toHaveLength(3);
      expect(result.pillars[0]).toBe('Concurrency: Non-blocking readers and writers');
      expect(result.pillars[1]).toBe('Indexing: B-Tree for fast lookups');
      expect(result.pillars[2]).toBe('Vacuum: Autovacuum cleans dead tuples');
      expect(result.deepDive).toContain('```sql');
      expect(result.deepDive).toContain('SELECT * FROM users;');
    });

    it('strips partial delimiters during streaming without tag leakage into hook or pillars', () => {
      // Incomplete Phase 2 delimiter arriving at end of buffer
      const streamingChunk1 = `<<<PHASE_1:HOOK>>>
Distributed systems require strong partition tolerance.
<<<PHASE_2:PILL`;

      const res1 = parseDualStreamDelimiters(streamingChunk1);
      expect(res1.hook).toBe('Distributed systems require strong partition tolerance.');
      expect(res1.hook).not.toContain('<<<');
      expect(res1.pillars).toHaveLength(0);

      // Incomplete Phase 3 delimiter arriving at end of buffer
      const streamingChunk2 = `<<<PHASE_1:HOOK>>>
Distributed systems require strong partition tolerance.
<<<PHASE_2:PILLARS>>>
• Latency vs Throughput
• Consensus Protocols
<<<PHASE_3:DEEP_DI`;

      const res2 = parseDualStreamDelimiters(streamingChunk2);
      expect(res2.hook).toBe('Distributed systems require strong partition tolerance.');
      expect(res2.pillars).toHaveLength(2);
      expect(res2.pillars[0]).toBe('Latency vs Throughput');
      expect(res2.pillars[1]).toBe('Consensus Protocols');
      expect(res2.deepDive).toBe('');
    });

    it('provides fallback start hook if <<<PHASE_1:HOOK>>> is omitted by model', () => {
      const rawWithoutPhase1 = `Direct spoken answer without phase 1 tag.
<<<PHASE_2:PILLARS>>>
• Point A
• Point B
<<<PHASE_3:DEEP_DIVE>>>
Code snippet
<<<END>>>`;

      const res = parseDualStreamDelimiters(rawWithoutPhase1);
      expect(res.hook).toBe('Direct spoken answer without phase 1 tag.');
      expect(res.pillars).toHaveLength(2);
      expect(res.deepDive).toBe('Code snippet');
    });

    it('handles empty input gracefully', () => {
      const res = parseDualStreamDelimiters('');
      expect(res.hook).toBe('');
      expect(res.pillars).toEqual([]);
      expect(res.deepDive).toBe('');
    });

    it('extracts <<<META: {Domain} | {Level} | {Language}>>> context badge and strips it from hook', () => {
      const rawWithMeta = `<<<META: System Design | Senior | EN>>>
<<<PHASE_1:HOOK>>>
In production, I architect this using a distributed event-driven topology.
<<<PHASE_2:PILLARS>>>
• Partitioning: Key-based routing
• Replication: Raft consensus
• Observability: OpenTelemetry tracing
<<<PHASE_3:DEEP_DIVE>>>
Latency stays under 15ms at 100k RPS.
<<<END>>>`;

      const result = parseDualStreamDelimiters(rawWithMeta);
      expect(result.meta).toBeDefined();
      expect(result.meta?.domain).toBe('System Design');
      expect(result.meta?.level).toBe('Senior');
      expect(result.meta?.language).toBe('EN');
      expect(result.hook).toBe('In production, I architect this using a distributed event-driven topology.');
      expect(result.hook).not.toContain('<<<META');
      expect(result.pillars).toHaveLength(3);
      expect(result.deepDive).toContain('Latency stays under 15ms');
    });

    it('prevents incomplete <<<META... tag from leaking into hook during live streaming', () => {
      // First chunk arriving is an incomplete META tag
      const partialMetaChunk = `<<<META: Backend | Mid`;
      const res1 = parseDualStreamDelimiters(partialMetaChunk);
      expect(res1.hook).toBe('');
      expect(res1.hook).not.toContain('<<<META');

      // Complete META tag arrives followed by incomplete Phase 1 tag
      const partialPhase1Chunk = `<<<META: Frontend | Senior | UK>>>\n<<<PHASE_1:`;
      const res2 = parseDualStreamDelimiters(partialPhase1Chunk);
      expect(res2.meta?.domain).toBe('Frontend');
      expect(res2.meta?.level).toBe('Senior');
      expect(res2.meta?.language).toBe('UK');
      expect(res2.hook).toBe('');
      expect(res2.hook).not.toContain('<<<');
    });

    it('provides 100% backward compatibility for raw plain text answers without tags', () => {
      const plainText = 'PostgreSQL uses multiversion concurrency control to keep readers non-blocking.';
      const res = parseDualStreamDelimiters(plainText);
      expect(res.hook).toBe('PostgreSQL uses multiversion concurrency control to keep readers non-blocking.');
      expect(res.pillars).toEqual([]);
      expect(res.deepDive).toBe('');
    });
  });

  describe('DualStreamClient Heuristic Fallback & Modifiers', () => {
    it('generates high-speed answer with sub-second TTFT when offline', async () => {
      const client = new DualStreamClient();
      const tokens: string[] = [];
      const chunks: string[] = [];

      const result = await client.requestStream(
        { question: 'What is database sharding?' },
        {
          onToken: (tok) => tokens.push(tok),
          onChunk: (chk) => chunks.push(chk),
        }
      );

      expect(result.hook).toBeTruthy();
      expect(result.pillars.length).toBeGreaterThan(0);
      expect(result.ttftMs).toBeLessThan(900);
      expect(tokens.length).toBeGreaterThan(5);
      expect(chunks.length).toBeGreaterThan(5);
      expect(client.telemetry?.ttftMs).toBeLessThan(900);
    });

    it('handles "shorter" modifier with 3 concise numbered pillars', async () => {
      const client = new DualStreamClient();
      const result = await client.requestStream({
        question: 'Explain TCP vs UDP',
        directorModifier: 'shorter',
        outputLanguage: 'en',
      });

      expect(result.hook).toContain('Direct core answer');
      expect(result.pillars).toHaveLength(3);
      expect(result.pillars[0]).toMatch(/^1\./);
      expect(result.pillars[1]).toMatch(/^2\./);
      expect(result.pillars[2]).toMatch(/^3\./);
      expect(result.deepDive).toContain('Key takeaway');
    });

    it('handles "more_technical" modifier with kernel details (epoll_wait, kqueue)', async () => {
      const client = new DualStreamClient();
      const result = await client.requestStream({
        question: 'Explain event loop',
        directorModifier: 'more_technical',
        outputLanguage: 'en',
      });

      expect(result.deepDive).toContain('Kernel details');
      expect(result.deepDive).toContain('epoll_wait');
      expect(result.deepDive).toContain('kqueue');
    });

    it('handles "code_example" modifier returning markdown python code', async () => {
      const client = new DualStreamClient();
      const result = await client.requestStream({
        question: 'How to stream async in Python?',
        directorModifier: 'code_example',
        outputLanguage: 'en',
      });

      expect(result.deepDive).toContain('```python');
      expect(result.deepDive).toContain('async for chunk in reader:');
    });

    it('handles "tradeoffs" modifier with latency vs throughput analysis', async () => {
      const client = new DualStreamClient();
      const result = await client.requestStream({
        question: 'Microservices architecture',
        directorModifier: 'tradeoffs',
        outputLanguage: 'en',
      });

      expect(result.pillars.some((p) => p.includes('Latency vs Throughput'))).toBe(true);
      expect(result.deepDive).toContain('Production trade-offs');
    });

    it('handles case-insensitive delimiters and strips dangling brackets with ZERO leakage', () => {
      const rawMixed = `<<<phase_1:hook>>>
Modern event-driven architectures decouple producers from consumers.>>>
<<<Phase_2:Pillars>>>
• Decoupling: Event streams isolate services<<<
• Replayability: Commit logs allow point-in-time processing
• Backpressure: Consumers pull at their own pace
<<<phase_3:deep_dive>>>
\`\`\`typescript
const consumer = kafka.consumer({ groupId: 'order-group' });
\`\`\`
<<<end>>>`;

      const res = parseDualStreamDelimiters(rawMixed);
      expect(res.hook).toBe('Modern event-driven architectures decouple producers from consumers.');
      expect(res.hook).not.toContain('<<<');
      expect(res.hook).not.toContain('>>>');
      expect(res.pillars).toHaveLength(3);
      expect(res.pillars[0]).toBe('Decoupling: Event streams isolate services');
      expect(res.pillars[0]).not.toContain('<<<');
      expect(res.pillars[0]).not.toContain('>>>');
      expect(res.deepDive).toContain('const consumer = kafka.consumer');
      expect(res.deepDive).not.toContain('<<<');
      expect(res.deepDive).not.toContain('>>>');
    });

    it('supports setting/toggling backend URL and defaults to cloud under Tauri production', () => {
      // In web/dev environment
      const devClient = new DualStreamClient();
      expect(devClient.getBaseUrl()).toBe('');

      devClient.setBaseUrl('http://localhost:3001');
      expect(devClient.getBaseUrl()).toBe('http://localhost:3001');

      devClient.setBaseUrl('https://ghostboard.ai');
      expect(devClient.getBaseUrl()).toBe('https://ghostboard.ai');

      // Under simulated Tauri production
      (globalThis as any).window = { __TAURI_INTERNALS__: {} };
      const tauriClient = new DualStreamClient();
      expect(tauriClient.getBaseUrl()).toBe('https://ghostboard.ai');
      delete (globalThis as any).window;
    });

    it('attaches Authorization Bearer token header and rejects with DesktopApiAuthError on 401/403 without heuristic fallback', async () => {
      const client = new DualStreamClient('http://localhost:3001');
      let capturedHeaders: Record<string, string> | null = null;

      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
        capturedHeaders = (init?.headers as Record<string, string>) || null;
        return new Response(
          JSON.stringify({ error: 'Unauthorized session' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      let onCompleteCalled = false;
      let capturedError: unknown = null;

      try {
        await expect(
          client.requestStream(
            {
              question: 'Explain OAuth 2.0 PKCE',
              authToken: 'gb_mock_token_123',
            },
            {
              onComplete: () => {
                onCompleteCalled = true;
              },
              onError: (err) => {
                capturedError = err;
              },
            }
          )
        ).rejects.toThrow(DesktopApiAuthError);

        expect(onCompleteCalled).toBe(false);
        expect(capturedError).toBeInstanceOf(DesktopApiAuthError);
        expect((capturedError as DesktopApiAuthError).status).toBe(401);
        expect(capturedHeaders).toBeTruthy();
        expect(capturedHeaders?.['Authorization']).toBe('Bearer gb_mock_token_123');
        expect(capturedHeaders?.['x-ghostboard-client']).toBe('desktop-app');

        for (const code of ['TRIAL_LIMIT_REACHED', 'TIER_REQUIRED', 'ACCOUNT_SUSPENDED'] as const) {
          globalThis.fetch = (async () =>
            new Response(
              JSON.stringify({ code, error: `Blocked: ${code}` }),
              { status: 403, headers: { 'Content-Type': 'application/json' } }
            )) as typeof fetch;

          let err403: unknown = null;
          try {
            await client.requestStream(
              { question: 'Explain Raft consensus', authToken: 'gb_mock_token_123' },
              {
                onComplete: () => {
                  onCompleteCalled = true;
                },
              }
            );
          } catch (err) {
            err403 = err;
          }

          expect(err403).toBeInstanceOf(DesktopApiAuthError);
          expect((err403 as DesktopApiAuthError).status).toBe(403);
          expect((err403 as DesktopApiAuthError).code).toBe(code);
          expect((err403 as DesktopApiAuthError).upgradeRequired).toBe(code !== 'ACCOUNT_SUSPENDED');
          expect(onCompleteCalled).toBe(false);
        }
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it('supports aborting active stream', async () => {
      const client = new DualStreamClient();
      const streamPromise = client.requestStream(
        { question: 'Long running query' },
        { chunkDelayMs: 20 }
      );

      expect(client.isStreaming).toBe(true);
      client.abort();
      expect(client.aborted).toBe(true);

      await expect(streamPromise).rejects.toThrow(/aborted/);
      expect(client.isStreaming).toBe(false);
    });
  });
});
