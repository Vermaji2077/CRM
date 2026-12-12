/**
 * Centralized API Client Layer
 *
 * Provides typed responses, base URL configuration, and authenticated header helpers.
 */

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
  };
}

export class ApiHttpError extends Error {
  status: number;
  errors?: Array<{ field?: string; message?: string }>;

  constructor(
    message: string,
    status: number,
    errors?: Array<{ field?: string; message?: string }>
  ) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.errors = errors;
  }
}

export function isOfflineFallbackError(err: unknown): boolean {
  if (err instanceof ApiHttpError) {
    return err.status === 503 || err.status === 502 || err.status === 504;
  }
  return true;
}

export async function parseHttpError(res: Response, fallbackMsg: string): Promise<ApiHttpError> {
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await res.json();
      const firstIssue =
        Array.isArray(body?.errors) && body.errors.length > 0 ? body.errors[0]?.message : '';
      const msg = firstIssue || body?.message || fallbackMsg;
      return new ApiHttpError(msg, res.status, body?.errors);
    }
  } catch {
    // Non-JSON proxy or network error
  }
  return new ApiHttpError(fallbackMsg, res.status);
}

import { crmCache, resolveSliceFromEndpoint, CrmSlice, CacheStats } from '../utils/cacheManager';

export { crmCache };
export type { CrmSlice, CacheStats };

export const API_BASE_URL = ((import.meta as any).env?.VITE_API_BASE_URL as string) || '/api';
export const ACTIVE_ORG_STORAGE_KEY = 'inbox_crm_active_org_v1';

const CLIENT_CACHE_TTL_MS = 60_000;

let activeNetworkCount = 0;
const networkListeners = new Set<(count: number) => void>();

function notifyNetworkCount(delta: number): void {
  activeNetworkCount = Math.max(0, activeNetworkCount + delta);
  for (const listener of networkListeners) {
    listener(activeNetworkCount);
  }
}

export function subscribeNetworkLoading(listener: (count: number) => void): () => void {
  networkListeners.add(listener);
  listener(activeNetworkCount);
  return () => {
    networkListeners.delete(listener);
  };
}

export function invalidateClientApiCache(orgId?: string, slice?: CrmSlice): void {
  if (slice) {
    crmCache.invalidateSlice(slice, orgId);
    return;
  }
  crmCache.invalidateOrg(orgId);
}

export function getClientCacheStats(): CacheStats {
  return crmCache.getStats();
}

export function getActiveOrganizationId(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);
      if (saved) return saved;
    }
  } catch {
    // Ignore storage restriction
  }
  return 'org_inbox_01';
}

export function setActiveOrganizationStorage(orgId: string): void {
  const prev = getActiveOrganizationId();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
    }
  } catch {
    // Ignore storage quota errors
  }
  if (prev !== orgId) {
    invalidateClientApiCache();
  }
}

export const getAuthHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('inbox_crm_auth_token_v2');
  return {
    'Content-Type': 'application/json',
    'X-Organization-Id': getActiveOrganizationId(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

/**
 * Universal fetch wrapper with GET deduplication, instant memory caching, and write invalidation.
 */
export async function fetchApi<T>(endpoint: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const method = (options.method || 'GET').toUpperCase();
  const orgId = getActiveOrganizationId();
  const slice = resolveSliceFromEndpoint(endpoint);
  const cacheKey = `${orgId}:${url}`;
  const shouldCache =
    method === 'GET' &&
    !endpoint.includes('/health') &&
    !endpoint.includes('/export/') &&
    !endpoint.includes('/auth/me');

  if (shouldCache) {
    const cached = crmCache.get<ApiResponse<T>>(cacheKey);
    if (cached) {
      return cached;
    }
    const pending = crmCache.getInflight<ApiResponse<T>>(cacheKey);
    if (pending) {
      return pending;
    }
  }

  const exec = (async (): Promise<ApiResponse<T>> => {
    notifyNetworkCount(1);
    try {
      const headers = {
        ...getAuthHeaders(),
        ...(options.headers || {}),
      };

      const res = await fetch(url, { ...options, headers });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new ApiHttpError(
          `API unavailable (status ${res.status})`,
          res.status >= 500 ? res.status : 503
        );
      }

      const data = await res.json();

      if (!res.ok) {
        const firstIssue =
          Array.isArray(data?.errors) && data.errors.length > 0 ? data.errors[0]?.message : '';
        throw new ApiHttpError(
          firstIssue || data?.message || `Request failed with status ${res.status}`,
          res.status,
          data?.errors
        );
      }

      if (shouldCache) {
        crmCache.set(cacheKey, data, { orgId, slice, ttlMs: CLIENT_CACHE_TTL_MS });
      } else if (method !== 'GET' && method !== 'HEAD') {
        crmCache.invalidateOrg(orgId);
      }

      return data;
    } finally {
      notifyNetworkCount(-1);
    }
  })();

  if (shouldCache) {
    crmCache.setInflight(cacheKey, exec);
    try {
      return await exec;
    } finally {
      crmCache.clearInflight(cacheKey);
    }
  }

  return exec;
}

// Immediate response helper (0ms artificial delay)
export const simulateNetworkLatency = <T>(result: T, _delayMs: number = 0): Promise<T> => {
  return Promise.resolve(result);
};

export const CRM_DATA_CHANGED_EVENT = 'crm-data-changed';

export function notifyCrmDataChanged(slice?: CrmSlice, orgId?: string): void {
  if (slice) {
    crmCache.invalidateSlice(slice, orgId);
  } else {
    crmCache.invalidateOrg(orgId);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CRM_DATA_CHANGED_EVENT, { detail: { slice, orgId } }));
  }
}
