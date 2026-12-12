import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage stub so browser-oriented services & mockDb run deterministically in Node
function createStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = createStorageMock();
}

describe('Regression & Multi-Tenant State Tests', async () => {
  const { mockDb } = await import('../../src/mock/db');
  const { fetchApi, invalidateClientApiCache, setActiveOrganizationStorage } = await import(
    '../../src/services/api'
  );

  beforeEach(() => {
    mockDb.resetToDefaults();
    invalidateClientApiCache();
  });

  it('isolates Companies, Leads, Deals, Tasks, and KPIs strictly per tenant workspace', () => {
    mockDb.setActiveOrganizationId('org_inbox_01');
    const inboxCompanies = mockDb.getCompanies();
    const inboxKpis = mockDb.getDashboardKpis();
    assert.ok(inboxCompanies.some((c) => c.name === 'ABC Technologies'));
    assert.ok(inboxKpis.pipelineValueFormatted.startsWith('₹'));

    mockDb.setActiveOrganizationId('org_apex_02');
    const apexCompanies = mockDb.getCompanies();
    const apexKpis = mockDb.getDashboardKpis();
    assert.equal(apexCompanies.some((c) => c.name === 'ABC Technologies'), false);
    assert.ok(apexCompanies.some((c) => c.name === 'Rockwell Industrial Automation'));
    assert.ok(apexKpis.pipelineValueFormatted.startsWith('$'));

    mockDb.setActiveOrganizationId('org_starlight_03');
    const starCompanies = mockDb.getCompanies();
    const starKpis = mockDb.getDashboardKpis();
    assert.ok(starCompanies.some((c) => c.name === 'Nordic FinTech Capital AB'));
    assert.ok(starKpis.pipelineValueFormatted.startsWith('€'));
  });

  it('completes Lead creation -> predictive scoring -> 1-click Lead-to-Deal/Contact conversion', () => {
    const createdLead = mockDb.createLead({
      name: 'Regression Prospect',
      companyName: 'QA Automation Works',
      email: 'qa@automationworks.io',
      phone: '+91 99887 76655',
      source: 'Referral',
      status: 'Qualified',
      leadScore: 0,
      estimatedValue: 950000,
      ownerId: 'usr_1',
      ownerName: 'Tejas Chauhan',
      title: 'VP Engineering',
    });

    assert.ok(createdLead.leadScore >= 60);
    const converted = mockDb.convertLead(createdLead.id, {
      createDeal: true,
      dealValue: 950000,
      dealName: 'QA Automation Expansion',
    });

    assert.equal(converted.company.name, 'QA Automation Works');
    assert.equal(converted.contact.email, 'qa@automationworks.io');
    assert.equal(converted.deal?.name, 'QA Automation Expansion');
    assert.equal(mockDb.getLeadById(createdLead.id)?.status, 'Converted');
  });

  it('progresses Deal stage to Won and marks Deal Lost cleanly', () => {
    const deals = mockDb.getDeals();
    assert.ok(deals.length > 0);
    const first = deals[0];

    const updated = mockDb.updateDeal(first.id, { stage: 'Won', probability: 100 });
    assert.equal(updated.stage, 'Won');
    assert.equal(updated.probability, 100);

    const lost = mockDb.updateDeal(first.id, {
      stage: 'Lost',
      probability: 0,
      lostReason: 'Budget Frozen',
      notes: 'Deferred to next fiscal',
    });
    assert.equal(lost.stage, 'Lost');
    assert.equal(lost.lostReason, 'Budget Frozen');
  });

  it('caches GET requests per tenant in fetchApi, deduplicates concurrent calls, and invalidates on writes', async () => {
    const originalFetch = globalThis.fetch;
    let networkCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      networkCalls++;
      const org = (init?.headers as Record<string, string>)?.['X-Organization-Id'] || 'org_inbox_01';
      return new Response(
        JSON.stringify({ success: true, data: [{ org, call: networkCalls }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      setActiveOrganizationStorage('org_inbox_01');
      // Concurrent GET calls should coalesce to 1 fetch
      const [a, b] = await Promise.all([
        fetchApi<any[]>('/leads?pageSize=5'),
        fetchApi<any[]>('/leads?pageSize=5'),
      ]);
      assert.equal(networkCalls, 1);
      assert.deepEqual(a, b);

      // Subsequent GET should hit in-memory cache (0 network calls)
      await fetchApi<any[]>('/leads?pageSize=5');
      assert.equal(networkCalls, 1);

      // Switching tenant isolates cache key and triggers fresh call
      setActiveOrganizationStorage('org_apex_02');
      const apexRes = await fetchApi<any[]>('/leads?pageSize=5');
      assert.equal(networkCalls, 2);
      assert.equal(apexRes.data[0].org, 'org_apex_02');

      // POST mutation invalidates active org cache
      await fetchApi('/leads', { method: 'POST', body: JSON.stringify({ name: 'Test' }) });
      assert.equal(networkCalls, 3);
      await fetchApi<any[]>('/leads?pageSize=5');
      assert.equal(networkCalls, 4);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('recalculates AI score cleanly for backend-only leads (API 200, 503 offline snapshot, and explicit 403 errors)', async () => {
    const { leadsService } = await import('../../src/services/leadsService');
    const originalFetch = globalThis.fetch;

    const remoteLead = {
      id: 'lead_remote_only_999',
      organizationId: 'org_inbox_01',
      name: 'Remote Backend Lead',
      companyName: 'CloudScale India',
      email: 'ceo@cloudscale.in',
      phone: '+91 98111 22334',
      title: 'CEO',
      companySize: '500+',
      source: 'Referral' as const,
      status: 'Qualified' as const,
      leadScore: 50,
      ownerId: 'usr_1',
      ownerName: 'Tejas Chauhan',
      estimatedValue: 1200000,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      // 1. Live API 200 succeeds even though remoteLead is NOT in mockDb
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { ...remoteLead, leadScore: 95 },
            message: 'AI score recalculated: 95/100 (High Intent).',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      const apiRes = await leadsService.recalculateScore(remoteLead.id, remoteLead);
      assert.equal(apiRes.success, true);
      assert.equal(apiRes.data.leadScore, 95);

      // 2. Database 503 fallback computes score cleanly from leadSnapshot without throwing
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: false, message: 'Database disconnected' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const offlineRes = await leadsService.recalculateScore(remoteLead.id, remoteLead);
      assert.equal(offlineRes.success, true);
      assert.ok(offlineRes.data.leadScore >= 85);
      assert.equal(offlineRes.data.aiInsight?.intentLevel, 'High');

      // 3. Explicit 403 Forbidden propagates server error message cleanly
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ success: false, message: 'Forbidden: Admin role required.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      await assert.rejects(
        () => leadsService.recalculateScore(remoteLead.id, remoteLead),
        /Forbidden: Admin role required\./
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('leadsService.recalculateAllScores updates all leads via API, handles 503 offline fallback, and surfaces 403 errors', async () => {
    const { leadsService } = await import('../../src/services/leadsService');
    const originalFetch = globalThis.fetch;

    const remoteLead: any = {
      id: 'lead_bulk_remote_1',
      organizationId: 'org_inbox_01',
      name: 'Bulk Snapshot VP',
      title: 'VP Engineering',
      companyName: 'ScaleWorks',
      companySize: '500+',
      email: 'vp@scaleworks.io',
      phone: '+15550001122',
      source: 'Referral',
      status: 'Qualified',
      leadScore: 22,
      estimatedValue: 80000,
      engagementCount: 6,
      lastContactedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      // 1. Live API 200 success updates cache and returns bulk payload
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { count: 1, leads: [{ ...remoteLead, leadScore: 91 }] },
            message: 'Recalculated AI scores for 1 lead.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      const apiRes = await leadsService.recalculateAllScores([remoteLead]);
      assert.equal(apiRes.success, true);
      assert.equal(apiRes.data.count, 1);
      assert.equal(apiRes.data.leads[0].leadScore, 91);

      // 2. Database 503 fallback recalculates both mockDb leads and cached/passed snapshots
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: false, message: 'Database disconnected' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const offlineRes = await leadsService.recalculateAllScores([remoteLead]);
      assert.equal(offlineRes.success, true);
      assert.ok(offlineRes.data.count >= 1);
      const recalculatedRemote = offlineRes.data.leads.find((l) => l.id === remoteLead.id);
      assert.ok(recalculatedRemote);
      assert.ok(recalculatedRemote.leadScore >= 80);

      // 3. Explicit 403 Forbidden propagates server error message cleanly
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ success: false, message: 'Forbidden: Admin role required.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      await assert.rejects(
        () => leadsService.recalculateAllScores([remoteLead]),
        /Forbidden: Admin role required\./
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('leadsService.getAllLeadIds returns all matching IDs across paginated pages (API and offline fallback)', async () => {
    const { leadsService } = await import('../../src/services/leadsService');
    const { mockDb } = await import('../../src/mock/db');
    const originalFetch = globalThis.fetch;

    const totalOrgLeads = mockDb.getLeads().length;
    assert.ok(totalOrgLeads > 10, 'Expected more than 10 mock leads to test cross-page selection');

    try {
      // 1. Live API /leads/ids returns full matching ID list independent of page/limit
      const fakeAllIds = Array.from({ length: 28 }, (_, idx) => `lead_all_${idx + 1}`);
      let capturedUrl = '';
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        capturedUrl = String(input);
        return new Response(
          JSON.stringify({ success: true, data: fakeAllIds }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const apiIds = await leadsService.getAllLeadIds({ status: 'Qualified', page: 1, pageSize: 10 });
      assert.equal(apiIds.length, 28);
      assert.ok(capturedUrl.includes('/leads/ids'));
      assert.ok(capturedUrl.includes('status=Qualified'));
      assert.equal(capturedUrl.includes('limit='), false);

      // 2. Offline / 503 fallback returns all matching leads beyond a single page of 10
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: false, message: 'Database disconnected' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const paged = await leadsService.getLeads({ page: 1, pageSize: 10 });
      assert.equal(paged.data.length, 10);

      const offlineIds = await leadsService.getAllLeadIds({});
      assert.equal(offlineIds.length, totalOrgLeads);
      assert.ok(offlineIds.length > paged.data.length);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
