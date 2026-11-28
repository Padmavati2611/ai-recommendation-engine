interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class RecommendationCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private ttlMs: number;
  public hits = 0;
  public misses = 0;

  constructor(ttlSeconds = 300) {
    this.ttlMs = ttlSeconds * 1000;
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }

    this.hits += 1;
    return entry.value as T;
  }

  set<T>(key: string, value: T): void {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  invalidateUser(userId: string): void {
    for (const key of this.store.keys()) {
      if (
        key.startsWith(`recs:${userId}:`) ||
        key === `feed:${userId}` ||
        key.startsWith(`feed:${userId}:`)
      ) {
        this.store.delete(key);
      }
    }
    for (const key of this.store.keys()) {
      if (key.startsWith('popular:') || key.startsWith('similar:')) this.store.delete(key);
    }
  }

  clear(): void {
    this.store.clear();
  }

  stats(): { hits: number; misses: number; hitRate: number; size: number } {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: total === 0 ? 0 : Number(((this.hits / total) * 100).toFixed(1)),
      size: this.store.size,
    };
  }
}

export const recommendationCache = new RecommendationCache(300);
