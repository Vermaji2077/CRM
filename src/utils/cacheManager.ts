export type CrmSlice =
  | 'leads'
  | 'contacts'
  | 'companies'
  | 'deals'
  | 'tasks'
  | 'activities'
  | 'tickets'
  | 'marketing'
  | 'enterprise'
  | 'reports'
  | 'settings'
  | 'users'
  | 'ai'
  | 'other';

export const ALL_CRM_SLICES: readonly CrmSlice[] = [
  'leads',
  'contacts',
  'companies',
  'deals',
  'tasks',
  'activities',
  'tickets',
  'marketing',
  'enterprise',
  'reports',
  'settings',
  'users',
  'ai',
  'other',
];

export interface CacheEntry<T = unknown> {
  payload: T;
  expiresAt: number;
  cachedAt: number;
  slice: CrmSlice;
  orgId: string;
}

export interface CacheStats {
  hits: number;
  misses: number;
  writes: number;
  invalidations: number;
  activeEntries: number;
  hitRate: number;
  lastSyncedAt: string | null;
  sliceVersions: Record<CrmSlice, number>;
}

const DEFAULT_TTL_MS = 60_000;
const BROADCAST_CHANNEL_NAME = 'inbox_crm_cache_sync_v1';
const STORAGE_SYNC_KEY = 'inbox_crm_sync_tick_v1';

const SLICE_MATCHERS: ReadonlyArray<[string, CrmSlice]> = [
  ['/leads', 'leads'],
  ['/contacts', 'contacts'],
  ['/companies', 'companies'],
  ['/deals', 'deals'],
  ['/tasks', 'tasks'],
  ['/activities', 'activities'],
  ['/tickets', 'tickets'],
  ['/marketing', 'marketing'],
  ['/enterprise/workflows', 'enterprise'],
  ['/enterprise/knowledge', 'enterprise'],
  ['/enterprise/api-keys', 'enterprise'],
  ['/enterprise/webhooks', 'enterprise'],
  ['/reports', 'reports'],
  ['/settings', 'settings'],
  ['/auth/users', 'users'],
  ['/ai', 'ai'],
];

/**
 * Derives the owning CRM slice for an API endpoint path using an ordered matcher table.
 */
export function resolveSliceFromEndpoint(endpoint: string): CrmSlice {
  const normalized = endpoint.toLowerCase();
  for (const [pattern, slice] of SLICE_MATCHERS) {
    if (normalized.includes(pattern)) return slice;
  }
  return 'other';
}

function createInitialSliceVersions(): Record<CrmSlice, number> {
  return ALL_CRM_SLICES.reduce((acc, slice) => {
    acc[slice] = 1;
    return acc;
  }, {} as Record<CrmSlice, number>);
}

/**
 * Centralized client cache manager providing TTL-bounded response caching,
 * in-flight GET deduplication, slice/tenant invalidation, hit-rate telemetry,
 * and cross-tab BroadcastChannel/storage synchronization.
 */
export class CrmCacheManager {
  private entries = new Map<string, CacheEntry<unknown>>();
  private inflight = new Map<string, Promise<unknown>>();
  private listeners = new Set<() => void>();
  private hits = 0;
  private misses = 0;
  private writes = 0;
  private invalidations = 0;
  private lastSyncedAt: string | null = null;
  private sliceVersions: Record<CrmSlice, number> = createInitialSliceVersions();
  private channel: BroadcastChannel | null = null;

  constructor() {
    this.initCrossTabSync();
  }

  private initCrossTabSync(): void {
    if (typeof window === 'undefined') return;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        this.channel.onmessage = (event) => {
          const msg = event.data as { slice?: CrmSlice; orgId?: string } | null;
          if (msg) {
            this.applyExternalInvalidation(msg.slice, msg.orgId);
          }
        };
      }
      window.addEventListener('storage', (event) => {
        if (event.key === STORAGE_SYNC_KEY && event.newValue) {
          this.applyExternalInvalidation();
        }
      });
    } catch {
      // Ignore BroadcastChannel/storage restrictions in restricted environments
    }
  }

  private applyExternalInvalidation(slice?: CrmSlice, orgId?: string): void {
    if (slice) {
      this.invalidateSlice(slice, orgId, false);
    } else {
      this.invalidateOrg(orgId, false);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('crm-data-changed', { detail: { slice, orgId, external: true } }));
    }
  }

  private broadcastInvalidation(slice?: CrmSlice, orgId?: string): void {
    if (typeof window === 'undefined') return;
    try {
      this.channel?.postMessage({ slice, orgId, timestamp: Date.now() });
      localStorage.setItem(STORAGE_SYNC_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota / private-browsing channel restrictions
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (now >= entry.expiresAt) {
        this.entries.delete(key);
      }
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get<T>(key: string): T | null {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (Date.now() >= entry.expiresAt) {
      this.entries.delete(key);
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    return entry.payload as T;
  }

  set<T>(
    key: string,
    payload: T,
    options: { orgId: string; slice: CrmSlice; ttlMs?: number }
  ): void {
    const now = Date.now();
    this.entries.set(key, {
      payload,
      cachedAt: now,
      expiresAt: now + (options.ttlMs ?? DEFAULT_TTL_MS),
      slice: options.slice,
      orgId: options.orgId,
    });
    this.writes += 1;
    this.lastSyncedAt = new Date(now).toISOString();
    this.emit();
  }

  getInflight<T>(key: string): Promise<T> | undefined {
    return this.inflight.get(key) as Promise<T> | undefined;
  }

  setInflight<T>(key: string, promise: Promise<T>): void {
    this.inflight.set(key, promise);
  }

  clearInflight(key: string): void {
    this.inflight.delete(key);
  }

  invalidateOrg(orgId?: string, broadcast = true): void {
    if (!orgId) {
      this.entries.clear();
      this.inflight.clear();
      for (const slice of ALL_CRM_SLICES) {
        this.sliceVersions[slice] += 1;
      }
    } else {
      const prefix = `${orgId}:`;
      for (const [key, entry] of this.entries.entries()) {
        if (key.startsWith(prefix) || entry.orgId === orgId) {
          this.entries.delete(key);
        }
      }
      for (const key of this.inflight.keys()) {
        if (key.startsWith(prefix)) this.inflight.delete(key);
      }
      for (const slice of ALL_CRM_SLICES) {
        this.sliceVersions[slice] += 1;
      }
    }
    this.invalidations += 1;
    this.lastSyncedAt = new Date().toISOString();
    if (broadcast) this.broadcastInvalidation(undefined, orgId);
    this.emit();
  }

  invalidateSlice(slice: CrmSlice, orgId?: string, broadcast = true): void {
    for (const [key, entry] of this.entries.entries()) {
      const matchesSlice = entry.slice === slice || slice === 'other';
      const matchesOrg = !orgId || entry.orgId === orgId;
      if (matchesSlice && matchesOrg) {
        this.entries.delete(key);
      }
    }
    this.sliceVersions[slice] += 1;
    // Dashboard & reports aggregate across operational entities
    if (slice !== 'reports' && slice !== 'settings') {
      this.sliceVersions.reports += 1;
      for (const [key, entry] of this.entries.entries()) {
        if (entry.slice === 'reports' && (!orgId || entry.orgId === orgId)) {
          this.entries.delete(key);
        }
      }
    }
    this.invalidations += 1;
    this.lastSyncedAt = new Date().toISOString();
    if (broadcast) this.broadcastInvalidation(slice, orgId);
    this.emit();
  }

  clearAll(resetMetrics = false): void {
    this.entries.clear();
    this.inflight.clear();
    if (resetMetrics) {
      this.hits = 0;
      this.misses = 0;
      this.writes = 0;
      this.invalidations = 0;
      this.lastSyncedAt = null;
      this.sliceVersions = createInitialSliceVersions();
    } else {
      this.invalidations += 1;
      for (const slice of ALL_CRM_SLICES) {
        this.sliceVersions[slice] += 1;
      }
    }
    this.emit();
  }

  getStats(): CacheStats {
    this.pruneExpired();
    const totalLookups = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      writes: this.writes,
      invalidations: this.invalidations,
      activeEntries: this.entries.size,
      hitRate: totalLookups > 0 ? Math.round((this.hits / totalLookups) * 100) : 0,
      lastSyncedAt: this.lastSyncedAt,
      sliceVersions: { ...this.sliceVersions },
    };
  }
}

export const crmCache = new CrmCacheManager();
