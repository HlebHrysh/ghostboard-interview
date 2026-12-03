import { Redis } from '@upstash/redis';

export interface BoundedCacheOptions<K, V> {
  maxEntries: number;
  ttlMs?: number;
  onSet?: (key: K, value: V) => void;
  onDelete?: (key: K) => void;
}

interface CacheRecord<V> {
  value: V;
  expiresAt: number | null;
}

/**
 * Bounded LRU + TTL Map implementation for process-local caches and L1 mirrors.
 * Implements `Map<K, V>` so existing consumers can use standard Map APIs seamlessly.
 */
export class BoundedCache<K, V> implements Map<K, V> {
  private readonly internal = new Map<K, CacheRecord<V>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number | null;
  private readonly onSetHook?: (key: K, value: V) => void;
  private readonly onDeleteHook?: (key: K) => void;

  constructor(options: BoundedCacheOptions<K, V>) {
    if (!Number.isFinite(options.maxEntries) || options.maxEntries < 1) {
      throw new RangeError('BoundedCache maxEntries must be at least 1');
    }
    this.maxEntries = Math.floor(options.maxEntries);
    this.defaultTtlMs =
      typeof options.ttlMs === 'number' && Number.isFinite(options.ttlMs) && options.ttlMs > 0
        ? options.ttlMs
        : null;
    this.onSetHook = options.onSet;
    this.onDeleteHook = options.onDelete;
  }

  get [Symbol.toStringTag](): string {
    return 'BoundedCache';
  }

  private isExpired(entry: CacheRecord<V>, now: number): boolean {
    return entry.expiresAt !== null && now >= entry.expiresAt;
  }

  get(key: K): V | undefined {
    const entry = this.internal.get(key);
    if (!entry) return undefined;
    if (this.isExpired(entry, Date.now())) {
      this.internal.delete(key);
      return undefined;
    }
    // Promote to most-recently-used position
    this.internal.delete(key);
    this.internal.set(key, entry);
    return entry.value;
  }

  peek(key: K): V | undefined {
    const entry = this.internal.get(key);
    if (!entry) return undefined;
    if (this.isExpired(entry, Date.now())) {
      this.internal.delete(key);
      return undefined;
    }
    return entry.value;
  }

  has(key: K): boolean {
    const entry = this.internal.get(key);
    if (!entry) return false;
    if (this.isExpired(entry, Date.now())) {
      this.internal.delete(key);
      return false;
    }
    return true;
  }

  set(key: K, value: V): this {
    return this.setInternal(key, value, this.defaultTtlMs, true);
  }

  setWithTtl(key: K, value: V, ttlMs: number, triggerHook = true): this {
    const normalizedTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : null;
    return this.setInternal(key, value, normalizedTtl, triggerHook);
  }

  setSilent(key: K, value: V, ttlMs?: number): this {
    const resolvedTtl =
      ttlMs === undefined
        ? this.defaultTtlMs
        : Number.isFinite(ttlMs) && ttlMs > 0
          ? ttlMs
          : null;
    return this.setInternal(key, value, resolvedTtl, false);
  }

  private setInternal(
    key: K,
    value: V,
    ttlMs: number | null,
    triggerHook: boolean
  ): this {
    const now = Date.now();
    if (this.internal.has(key)) {
      this.internal.delete(key);
    }
    if (this.internal.size >= this.maxEntries) {
      this.pruneExpired(now);
      while (this.internal.size >= this.maxEntries) {
        const oldest = this.internal.keys().next();
        if (oldest.done) break;
        this.internal.delete(oldest.value);
      }
    }
    const expiresAt = ttlMs !== null ? now + ttlMs : null;
    this.internal.set(key, { value, expiresAt });
    if (triggerHook) {
      this.onSetHook?.(key, value);
    }
    return this;
  }

  delete(key: K): boolean {
    const existed = this.internal.delete(key);
    if (existed) {
      this.onDeleteHook?.(key);
    }
    return existed;
  }

  deleteSilent(key: K): boolean {
    return this.internal.delete(key);
  }

  clear(): void {
    this.internal.clear();
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [key, entry] of this.internal.entries()) {
      if (this.isExpired(entry, now)) {
        this.internal.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  get size(): number {
    this.pruneExpired();
    return this.internal.size;
  }

  private snapshotMap(): Map<K, V> {
    this.pruneExpired();
    const snapshot = new Map<K, V>();
    for (const [key, entry] of this.internal.entries()) {
      snapshot.set(key, entry.value);
    }
    return snapshot;
  }

  entries(): MapIterator<[K, V]> {
    return this.snapshotMap().entries();
  }

  keys(): MapIterator<K> {
    return this.snapshotMap().keys();
  }

  values(): MapIterator<V> {
    return this.snapshotMap().values();
  }

  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.entries();
  }

  forEach(
    callbackfn: (value: V, key: K, map: Map<K, V>) => void,
    thisArg?: unknown
  ): void {
    this.pruneExpired();
    for (const [key, entry] of Array.from(this.internal.entries())) {
      callbackfn.call(thisArg, entry.value, key, this);
    }
  }
}

export function createBoundedCache<K, V>(
  options: BoundedCacheOptions<K, V>
): BoundedCache<K, V> {
  return new BoundedCache<K, V>(options);
}

export function getOrCreateGlobalBoundedCache<K, V>(
  globalKey: string,
  options: BoundedCacheOptions<K, V>
): BoundedCache<K, V> {
  const g = globalThis as Record<string, unknown>;
  const existing = g[globalKey];
  if (existing instanceof BoundedCache) {
    return existing as BoundedCache<K, V>;
  }
  const cache = new BoundedCache<K, V>(options);
  if (existing instanceof Map) {
    for (const [k, v] of existing.entries()) {
      cache.setSilent(k as K, v as V);
    }
  }
  g[globalKey] = cache;
  return cache;
}

let cachedRedisClient: Redis | null = null;
let cachedRedisSignature: string | null = null;

export function isOperationalRedisConfigured(): boolean {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return false;
  if (process.env.VITEST && process.env.FORCE_OPERATIONAL_REDIS !== 'true') {
    return false;
  }
  return true;
}

export function getOperationalRedis(): Redis | null {
  if (!isOperationalRedisConfigured()) {
    cachedRedisClient = null;
    cachedRedisSignature = null;
    return null;
  }
  const url = process.env.UPSTASH_REDIS_REST_URL!.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN!.trim();
  const sig = `${url}::${token}`;
  if (!cachedRedisClient || cachedRedisSignature !== sig) {
    cachedRedisClient = new Redis({ url, token });
    cachedRedisSignature = sig;
  }
  return cachedRedisClient;
}
