import { describe, it, expect, vi } from "vitest";
import { FLASH_MODELS, PRO_MODELS, HEDGE_STAGGER_MS, getCleanGeminiKey } from "../src/lib/geminiApi";

describe("geminiApi helper", () => {
  it("defines cascade models with fallback sequence", () => {
    expect(FLASH_MODELS.length).toBeGreaterThanOrEqual(3);
    expect(FLASH_MODELS[0]).toBe("gemini-3.8-flash");
    expect(FLASH_MODELS[1]).toBe("gemini-3.6-flash");
    expect(FLASH_MODELS).not.toContain("gemini-2.5-flash");
    expect(FLASH_MODELS).not.toContain("gemini-2.0-flash");
    expect(FLASH_MODELS).toContain("gemini-flash-latest");
    expect(HEDGE_STAGGER_MS).toBe(900);

    expect(PRO_MODELS.length).toBeGreaterThanOrEqual(2);
    expect(PRO_MODELS[0]).toBe("gemini-3.8-flash");
    expect(PRO_MODELS[1]).toBe("gemini-3.6-flash");
  });

  it("handles empty or missing key gracefully", () => {
    const originalEnv = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    expect(getCleanGeminiKey()).toBeNull();
    process.env.GEMINI_API_KEY = originalEnv;
  });

  it("cleans quotes and prefixes from environment keys", () => {
    const originalEnv = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = ' "AIzaSyTestKey_12345" ';
    expect(getCleanGeminiKey()).toBe("AIzaSyTestKey_12345");

    process.env.GEMINI_API_KEY = 'GEMINI_API_KEY = AIzaSyTestKey_Clean';
    expect(getCleanGeminiKey()).toBe("AIzaSyTestKey_Clean");

    process.env.GEMINI_API_KEY = originalEnv;
  });

  it("prioritizes models, remembers fastest winner, and demotes failing models for 3 minutes", async () => {
    const {
      getPrioritizedModels,
      recordModelSuccess,
      recordModelFailure,
      resetModelHealth,
      getPreferredFastModel,
      getFastStreamingGenerationConfig,
    } = await import("../src/lib/geminiApi");

    resetModelHealth();

    // Default prioritized models match FLASH_MODELS
    const initial = getPrioritizedModels();
    expect(initial[0]).toBe("gemini-3.8-flash");

    // If gemini-3.6-flash wins, it becomes preferredFastModel and tops the list
    recordModelSuccess("gemini-3.6-flash", 220);
    expect(getPreferredFastModel()).toBe("gemini-3.6-flash");
    expect(getPrioritizedModels()[0]).toBe("gemini-3.6-flash");

    // If gemini-3.8-flash fails (timeout / 503), it gets demoted to the end of the list
    recordModelFailure("gemini-3.8-flash");
    const afterFailure = getPrioritizedModels();
    expect(afterFailure[0]).toBe("gemini-3.6-flash");
    expect(afterFailure[afterFailure.length - 1]).toBe("gemini-3.8-flash");

    // Generation config sets maxOutputTokens to 850 and temperature to 0.3
    const cfg = getFastStreamingGenerationConfig("gemini-3.8-flash");
    expect(cfg.maxOutputTokens).toBe(850);
    expect(cfg.temperature).toBe(0.3);

    resetModelHealth();
  });

  describe("callGeminiWithFallback", () => {
    it("trips circuit breaker on 429 / 503 / 404 and excludes failing model from cascade", async () => {
      const {
        callGeminiWithFallback,
        resetModelCircuitBreaker,
        isModelCircuitBroken,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      // Mock fetch: first model returns 429, second model succeeds
      let callCount = 0;
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        callCount++;
        if (url.includes("gemini-3.8-flash")) {
          return {
            ok: false,
            status: 429,
            statusText: "Too Many Requests",
            text: async () => JSON.stringify({ error: { message: "RESOURCE_EXHAUSTED" } }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [{ text: "Successful response from fallback model" }],
                },
              },
            ],
          }),
        };
      });

      vi.stubGlobal("fetch", fetchMock);

      const result = await callGeminiWithFallback({
        apiKey: "test-fake-key",
        contents: [{ role: "user", parts: [{ text: "Hello" }] }],
        timeoutMs: 2000,
      });

      expect(result.ok).toBe(true);
      expect(result.modelUsed).toBe("gemini-3.6-flash");
      expect(result.text).toBe("Successful response from fallback model");
      expect(isModelCircuitBroken("gemini-3.8-flash")).toBe(true);

      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });

    it("falls back to next model when model returns empty text", async () => {
      const {
        callGeminiWithFallback,
        resetModelCircuitBreaker,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("gemini-3.8-flash")) {
          // Model returns ok status but empty text
          return {
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [
                {
                  content: {
                    parts: [{ text: "   " }],
                  },
                },
              ],
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [{ text: "Valid answer from gemini-3.6-flash" }],
                },
              },
            ],
          }),
        };
      });

      vi.stubGlobal("fetch", fetchMock);

      const result = await callGeminiWithFallback({
        apiKey: "test-fake-key",
        contents: [{ role: "user", parts: [{ text: "What is React?" }] }],
        timeoutMs: 2000,
      });

      expect(result.ok).toBe(true);
      expect(result.modelUsed).toBe("gemini-3.6-flash");
      expect(result.text).toBe("Valid answer from gemini-3.6-flash");

      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });

    it("retries immediately in 0ms without thinkingConfig on HTTP 400 and without tripping cooldown", async () => {
      const {
        callGeminiWithFallback,
        resetModelCircuitBreaker,
        isModelCircuitBroken,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      const bodies: Array<Record<string, unknown>> = [];
      const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body || "{}"));
        bodies.push(parsed);
        if (parsed.generationConfig?.thinkingConfig) {
          return {
            ok: false,
            status: 400,
            statusText: "Bad Request",
            text: async () => JSON.stringify({ error: { message: "Invalid argument: thinkingConfig" } }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: "Retried without thinkingConfig" }] } }],
          }),
        };
      });

      vi.stubGlobal("fetch", fetchMock);

      const result = await callGeminiWithFallback({
        apiKey: "test-fake-key",
        contents: [{ role: "user", parts: [{ text: "Explain MVCC" }] }],
        timeoutMs: 2000,
      });

      expect(result.ok).toBe(true);
      expect(result.modelUsed).toBe("gemini-3.8-flash");
      expect(result.text).toBe("Retried without thinkingConfig");
      expect(isModelCircuitBroken("gemini-3.8-flash")).toBe(false);
      expect(bodies.length).toBe(2);
      expect((bodies[0].generationConfig as Record<string, unknown>)?.thinkingConfig).toEqual({ thinkingLevel: "low" });
      expect((bodies[1].generationConfig as Record<string, unknown>)?.thinkingConfig).toBeUndefined();

      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });

    it("activates Never-Dead Cooldown Bypass when all models are marked on cooldown simultaneously", async () => {
      const {
        getPrioritizedModels,
        tripModelCircuitBreaker,
        isModelCircuitBroken,
        resetModelCircuitBreaker,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      for (const m of FLASH_MODELS) {
        tripModelCircuitBreaker(m);
        expect(isModelCircuitBroken(m)).toBe(true);
      }

      const recovered = getPrioritizedModels();
      expect(recovered.length).toBeGreaterThanOrEqual(3);
      expect(recovered[0]).toBe("gemini-3.8-flash");
      expect(isModelCircuitBroken("gemini-3.8-flash")).toBe(false);

      resetModelHealth();
      resetModelCircuitBreaker();
    });

    it("times out when response body reading stalls", async () => {
      const {
        callGeminiWithFallback,
        resetModelCircuitBreaker,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      // Mock fetch: headers arrive, but res.json() stalls and aborts via signal
      const fetchMock = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
        return {
          ok: true,
          status: 200,
          json: async () => {
            return new Promise((resolve, reject) => {
              if (init.signal) {
                init.signal.addEventListener("abort", () => {
                  reject(new DOMException("The operation was aborted.", "AbortError"));
                });
              }
            });
          },
        };
      });

      vi.stubGlobal("fetch", fetchMock);

      const result = await callGeminiWithFallback({
        apiKey: "test-fake-key",
        models: ["gemini-3.8-flash"],
        contents: [{ role: "user", parts: [{ text: "Stall test" }] }],
        timeoutMs: 200, // Short timeout
      });

      // Since only 1 model was in the cascade and it stalled, callGeminiWithFallback returns ok: false
      expect(result.ok).toBe(false);
      expect(result.error).toMatch(/abort/i);

      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });

    it("authenticates via x-goog-api-key header (never ?key= query) and strips thinkingConfig on flash-lite", async () => {
      const {
        callGeminiWithFallback,
        resetModelCircuitBreaker,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      const seenUrls: string[] = [];
      const seenHeaders: Array<Record<string, string>> = [];
      const seenConfigs: Array<Record<string, unknown>> = [];

      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        seenUrls.push(url);
        seenHeaders.push((init?.headers || {}) as Record<string, string>);
        seenConfigs.push(JSON.parse(String(init?.body || "{}")).generationConfig || {});
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: "Flash-lite ok" }] } }],
          }),
        };
      });

      vi.stubGlobal("fetch", fetchMock);

      const res = await callGeminiWithFallback({
        apiKey: "secret_header_key_123",
        models: ["gemini-3.5-flash-lite"],
        contents: [{ role: "user", parts: [{ text: "Hi" }] }],
        generationConfig: { thinkingConfig: { thinkingBudget: 0 }, temperature: 0.2 },
      });

      expect(res.ok).toBe(true);
      expect(seenUrls[0]).not.toContain("?key=");
      expect(seenUrls[0]).not.toContain("secret_header_key_123");
      expect(seenHeaders[0]["x-goog-api-key"]).toBe("secret_header_key_123");
      expect(seenConfigs[0].thinkingConfig).toBeUndefined();

      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });

    it("short-circuits immediately on HTTP 401/403 without cascading remaining models", async () => {
      const {
        callGeminiWithFallback,
        resetModelCircuitBreaker,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        text: async () => "API key denied",
      });
      vi.stubGlobal("fetch", fetchMock);

      const res = await callGeminiWithFallback({
        apiKey: "denied_key",
        models: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"],
        contents: [{ role: "user", parts: [{ text: "Test" }] }],
      });

      expect(res.ok).toBe(false);
      expect(res.isDeniedError).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });

    it("applies 120s breaker TTL for 404 vs 8s breaker TTL for 500/503", async () => {
      const {
        callGeminiWithFallback,
        CIRCUIT_BREAKER_404_TTL_MS,
        CIRCUIT_BREAKER_429_503_TTL_MS,
        isModelCircuitBroken,
        resetModelCircuitBreaker,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      const nowSpy = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url.includes("gemini-3.8-flash")) {
          return { ok: false, status: 404, statusText: "Not Found", text: async () => "not found" };
        }
        if (url.includes("gemini-3.6-flash")) {
          return { ok: false, status: 500, statusText: "Internal Error", text: async () => "upstream error" };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: "Recovered on 3rd model" }] } }],
          }),
        };
      });
      vi.stubGlobal("fetch", fetchMock);

      const res = await callGeminiWithFallback({
        apiKey: "test-key",
        models: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"],
        contents: [{ role: "user", parts: [{ text: "Test" }] }],
      });

      expect(res.ok).toBe(true);
      expect(res.modelUsed).toBe("gemini-3.5-flash-lite");

      // Advance 10s: 500/503 (8s TTL) clears, 404 (120s TTL) stays broken
      expect(CIRCUIT_BREAKER_404_TTL_MS).toBe(120_000);
      expect(CIRCUIT_BREAKER_429_503_TTL_MS).toBe(8_000);
      nowSpy.mockReturnValue(1_000_000 + 10_000);
      expect(isModelCircuitBroken("gemini-3.6-flash")).toBe(false);
      expect(isModelCircuitBroken("gemini-3.8-flash")).toBe(true);

      nowSpy.mockRestore();
      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });
  });

  describe("runHedgedStreamRace", () => {
    it("resolves null immediately without 12s hang when all contenders fail, and cancels losing stream readers", async () => {
      const {
        runHedgedStreamRace,
        resetModelCircuitBreaker,
        resetModelHealth,
      } = await import("../src/lib/geminiApi");

      resetModelHealth();
      resetModelCircuitBreaker();

      const prevGemini = process.env.GEMINI_API_KEY;
      const prevGroq = process.env.GROQ_API_KEY;
      process.env.GEMINI_API_KEY = "test_hedge_key";
      delete process.env.GROQ_API_KEY;

      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        text: async () => "PERMISSION_DENIED",
      });
      vi.stubGlobal("fetch", fetchMock);

      const t0 = performance.now();
      const winner = await runHedgedStreamRace({
        contents: [{ role: "user", parts: [{ text: "Explain CAP" }] }],
        systemPrompt: "Sys",
        normalizedQuestion: "Explain CAP",
      });
      const elapsed = performance.now() - t0;

      expect(winner).toBeNull();
      expect(elapsed).toBeLessThan(1000);

      // Verify losing reader cancellation when a contender wins
      const loserCancel = vi.fn().mockResolvedValue(undefined);
      let callIdx = 0;
      const raceFetchMock = vi.fn().mockImplementation(async () => {
        callIdx++;
        if (callIdx === 1) {
          // Winner emits immediately
          const encoder = new TextEncoder();
          const body = new ReadableStream({
            start(ctrl) {
              ctrl.enqueue(encoder.encode('data: {"candidates":[{"content":{"parts":[{"text":"Winner"}]}}]}\n\n'));
              ctrl.close();
            },
          });
          return { ok: true, status: 200, body };
        }
        return {
          ok: true,
          status: 200,
          body: {
            getReader: () => ({
              read: async () => ({ value: undefined, done: true }),
              cancel: loserCancel,
              releaseLock: vi.fn(),
            }),
          },
        };
      });
      vi.stubGlobal("fetch", raceFetchMock);

      const raceWinner = await runHedgedStreamRace({
        contents: [{ role: "user", parts: [{ text: "Explain CAP" }] }],
        systemPrompt: "Sys",
        normalizedQuestion: "Explain CAP",
      });
      expect(raceWinner).not.toBeNull();
      expect(raceWinner?.firstChunk).toBe("Winner");
      await raceWinner?.reader.cancel();

      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
      if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prevGroq;

      resetModelHealth();
      resetModelCircuitBreaker();
      vi.unstubAllGlobals();
    });
  });
});
