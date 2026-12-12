interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * In-memory TTL + LRU cache partitioned between authentication metadata (`auth:*`)
 * and volatile HTTP/AI/export payloads (`http:*`, `ctx:*`) so traffic spikes cannot
 * evict active user/tenant auth entries.
 *
 * Multi-instance note: stores entries per Node process; horizontal scaling (>1 server
 * instance) requires backing this interface with a shared store (e.g. Redis + pub/sub
 * invalidation) so writes and user deactivations invalidate across all instances.
 */
class MemoryPerformanceCache {
  private authStore = new Map<string, CacheEntry<any>>();
  private dataStore = new Map<string, CacheEntry<any>>();
  private readonly maxAuthEntries = 1000;
  private readonly maxDataEntries = 2000;

  private selectBucket(key: string): {
    store: Map<string, CacheEntry<any>>;
    limit: number;
  } {
    if (key.startsWith('auth:')) {
      return { store: this.authStore, limit: this.maxAuthEntries };
    }
    return { store: this.dataStore, limit: this.maxDataEntries };
  }

  private pruneExpired(store: Map<string, CacheEntry<any>>, now: number): void {
    for (const [k, entry] of store.entries()) {
      if (now > entry.expiresAt) {
        store.delete(k);
      }
    }
  }

  get<T>(key: string): T | undefined {
    const { store } = this.selectBucket(key);
    const entry = store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      store.delete(key);
      return undefined;
    }
    // Promote recently hit entries for true LRU retention
    store.delete(key);
    store.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number = 60_000): void {
    const { store, limit } = this.selectBucket(key);
    const now = Date.now();
    if (store.has(key)) {
      store.delete(key);
    } else if (store.size >= limit) {
      this.pruneExpired(store, now);
      if (store.size >= limit) {
        const oldestKey = store.keys().next().value;
        if (oldestKey) store.delete(oldestKey);
      }
    }
    store.set(key, {
      value,
      expiresAt: now + ttlMs,
    });
  }

  delete(key: string): void {
    this.selectBucket(key).store.delete(key);
  }

  invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const store of [this.authStore, this.dataStore]) {
      for (const key of store.keys()) {
        if (key.startsWith(prefix)) {
          store.delete(key);
          removed++;
        }
      }
    }
    return removed;
  }

  invalidateOrg(orgId?: string): number {
    if (!orgId) {
      return this.invalidatePrefix('http:') + this.invalidatePrefix('ctx:');
    }
    let removed = 0;
    const token = `:${orgId}:`;
    for (const key of this.dataStore.keys()) {
      if (key.includes(token)) {
        this.dataStore.delete(key);
        removed++;
      }
    }
    return removed;
  }

  invalidateOrgPath(orgId: string | undefined, pathFragment: string): number {
    const safeOrg = normalizeOrgKey(orgId);
    const token = `:${safeOrg}:`;
    let removed = 0;
    for (const key of this.dataStore.keys()) {
      if (key.includes(token) && key.includes(pathFragment)) {
        this.dataStore.delete(key);
        removed++;
      }
    }
    return removed;
  }

  clearAll(): void {
    this.authStore.clear();
    this.dataStore.clear();
  }

  size(): number {
    return this.authStore.size + this.dataStore.size;
  }
}

export const performanceCache = new MemoryPerformanceCache();

export function normalizeOrgKey(orgId?: string): string {
  return orgId || 'org_inbox_01';
}
