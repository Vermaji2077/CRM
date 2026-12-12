import { describe, it, expect, beforeEach } from '@jest/globals';
import { CrmCacheManager, resolveSliceFromEndpoint } from '../../src/utils/cacheManager';

describe('Unit Suite: CrmCacheManager & Client Cache State', () => {
  let cache: CrmCacheManager;

  beforeEach(() => {
    cache = new CrmCacheManager();
  });

  it('maps API endpoint paths to the expected CRM entity slice', () => {
    expect(resolveSliceFromEndpoint('/leads?page=1')).toBe('leads');
    expect(resolveSliceFromEndpoint('/deals/dl_1')).toBe('deals');
    expect(resolveSliceFromEndpoint('/contacts')).toBe('contacts');
    expect(resolveSliceFromEndpoint('/companies')).toBe('companies');
    expect(resolveSliceFromEndpoint('/tasks')).toBe('tasks');
    expect(resolveSliceFromEndpoint('/activities')).toBe('activities');
    expect(resolveSliceFromEndpoint('/reports?range=This%20Month')).toBe('reports');
    expect(resolveSliceFromEndpoint('/settings/organization')).toBe('settings');
    expect(resolveSliceFromEndpoint('/auth/users')).toBe('users');
    expect(resolveSliceFromEndpoint('/custom/unknown')).toBe('other');
  });

  it('tracks hits, misses, writes, hitRate, and expires TTL entries', () => {
    expect(cache.get('org_inbox_01:/api/leads')).toBeNull();

    cache.set(
      'org_inbox_01:/api/leads',
      { success: true, data: [{ id: 'l1' }] },
      { orgId: 'org_inbox_01', slice: 'leads', ttlMs: 5_000 }
    );

    const hit = cache.get<{ success: boolean; data: Array<{ id: string }> }>(
      'org_inbox_01:/api/leads'
    );
    expect(hit?.data[0].id).toBe('l1');

    const stats = cache.getStats();
    expect(stats.hits).toBe(1);
    expect(stats.misses).toBe(1);
    expect(stats.writes).toBe(1);
    expect(stats.activeEntries).toBe(1);
    expect(stats.hitRate).toBe(50);

    // Expired TTL behaves cleanly as a miss
    cache.set(
      'org_inbox_01:/api/expired',
      { ok: true },
      { orgId: 'org_inbox_01', slice: 'deals', ttlMs: 0 }
    );
    expect(cache.get('org_inbox_01:/api/expired')).toBeNull();
  });

  it('isolates tenant caches on org invalidation and cascades slice invalidations to reports', () => {
    cache.set('org_inbox_01:/api/leads', [1], { orgId: 'org_inbox_01', slice: 'leads' });
    cache.set('org_inbox_01:/api/reports', [2], { orgId: 'org_inbox_01', slice: 'reports' });
    cache.set('org_inbox_01:/api/contacts', [3], { orgId: 'org_inbox_01', slice: 'contacts' });
    cache.set('org_apex_02:/api/leads', [4], { orgId: 'org_apex_02', slice: 'leads' });

    let notified = 0;
    const unsub = cache.subscribe(() => {
      notified += 1;
    });

    const beforeVersions = cache.getStats().sliceVersions;
    cache.invalidateSlice('leads', 'org_inbox_01', false);

    // Lead write invalidates org_inbox_01 leads & reports, keeps contacts and other tenants intact
    expect(cache.get('org_inbox_01:/api/leads')).toBeNull();
    expect(cache.get('org_inbox_01:/api/reports')).toBeNull();
    expect(cache.get('org_inbox_01:/api/contacts')).toEqual([3]);
    expect(cache.get('org_apex_02:/api/leads')).toEqual([4]);

    const afterVersions = cache.getStats().sliceVersions;
    expect(afterVersions.leads).toBe(beforeVersions.leads + 1);
    expect(afterVersions.reports).toBe(beforeVersions.reports + 1);
    expect(notified).toBeGreaterThanOrEqual(1);

    cache.invalidateOrg('org_apex_02', false);
    expect(cache.get('org_apex_02:/api/leads')).toBeNull();
    expect(cache.get('org_inbox_01:/api/contacts')).toEqual([3]);

    cache.clearAll(true);
    const resetStats = cache.getStats();
    expect(resetStats.activeEntries).toBe(0);
    expect(resetStats.hits).toBe(0);
    expect(resetStats.misses).toBe(0);
    unsub();
  });
});
