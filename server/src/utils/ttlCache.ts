interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

/**
 * Bounded in-memory LRU cache with per-entry TTL expiration.
 */
export class TtlLruCache<V> {
  private readonly store = new Map<string, CacheEntry<V>>();

  constructor(
    private readonly maxEntries: number,
    private readonly defaultTtlMs: number
  ) {}

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, ttlMs = this.defaultTtlMs): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}

/**
 * Deduplicates concurrent identical in-flight async operations (single-flight pattern)
 * backed by a bounded TTL/LRU cache.
 */
export class CachedSingleFlight<V> {
  private readonly inFlight = new Map<string, Promise<V>>();

  constructor(private readonly cache: TtlLruCache<V>) {}

  async run(
    key: string,
    fn: () => Promise<V>,
    options: { bypassCache?: boolean; ttlMs?: number } = {}
  ): Promise<V> {
    if (!options.bypassCache) {
      const cached = this.cache.get(key);
      if (cached !== undefined) {
        return cached;
      }
    }

    const existing = this.inFlight.get(key);
    if (existing) {
      return existing;
    }

    const promise = fn()
      .then((result) => {
        this.cache.set(key, result, options.ttlMs);
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }
}
