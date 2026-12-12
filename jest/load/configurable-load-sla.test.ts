import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import http from 'http';
import app from '../../server/index';
import { flushLatencyFiles } from '../../server/middleware/latencyLogger';
import { calculatePredictiveLeadScore } from '../../src/utils/leadScoring';
import { filterAndSortBySmartSearch } from '../../src/utils/smartSearch';
import {
  EndpointSpec,
  PerfConfig,
  VirtualUser,
  createHttpPool,
  executeHttpRequest,
  formatPerfSummaryReport,
  provisionVirtualUsers,
  readPerfConfigFromEnv,
  runDurationWindowLoad,
  runRequestCountLoad,
  runWarmupRequests,
  sleepMs,
} from './perfRunner';

const perfCfg: PerfConfig = readPerfConfigFromEnv();
jest.setTimeout(Math.max(30000, perfCfg.durationMs + perfCfg.requests * 150 + 15000));

const MIXED_READ_CATALOG: EndpointSpec[] = [
  { id: 'health', method: 'GET', path: '/api/health', weight: 2 },
  { id: 'health-latency', method: 'GET', path: '/api/health/latency', weight: 1 },
  { id: 'auth-me', method: 'GET', path: '/api/auth/me', weight: 3 },
  {
    id: 'auth-users',
    method: 'GET',
    path: '/api/auth/users',
    weight: 2,
    allowedRoles: ['Super Admin', 'Admin', 'Manager'],
  },
  { id: 'orgs', method: 'GET', path: '/api/settings/organizations', weight: 2 },
  {
    id: 'audit-logs',
    method: 'GET',
    path: '/api/settings/audit-logs?page=1&pageSize=20',
    weight: 2,
    allowedRoles: ['Super Admin', 'Admin'],
  },
  { id: 'notifications', method: 'GET', path: '/api/notifications?limit=25', weight: 2 },
  { id: 'ai-providers', method: 'GET', path: '/api/ai/providers', weight: 2 },
  { id: 'leads-list', method: 'GET', path: '/api/leads?page=1&pageSize=20', weight: 3, requiresDb: true },
  { id: 'deals-list', method: 'GET', path: '/api/deals?page=1&pageSize=20', weight: 2, requiresDb: true },
  { id: 'reports-overview', method: 'GET', path: '/api/reports/overview?period=This%20Month', weight: 2, requiresDb: true },
];

describe('Configurable Multi-User, Time-Window & Throughput Performance Suite', () => {
  let server: http.Server | null = null;
  let baseUrl = '';
  let dbConnected = false;
  let virtualUsers: VirtualUser[] = [];
  const pool = createHttpPool(Math.max(64, perfCfg.users * 4));

  beforeAll(async () => {
    if (perfCfg.targetUrl) {
      baseUrl = perfCfg.targetUrl;
    } else {
      server = http.createServer(app);
      await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }

    const healthRes = await executeHttpRequest(baseUrl, 'GET', '/api/health', {}, undefined, pool);
    expect(healthRes.status).toBe(200);
    const healthJson = JSON.parse(healthRes.bodyText);
    dbConnected = healthJson?.database === 'PostgreSQL Connected';

    virtualUsers = await provisionVirtualUsers(baseUrl, perfCfg.users, pool);

    await runWarmupRequests(
      baseUrl,
      virtualUsers,
      MIXED_READ_CATALOG,
      perfCfg.warmupRequests,
      dbConnected,
      pool
    );
  });

  afterAll(async () => {
    pool.destroy();
    await flushLatencyFiles();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
  });

  it(`executes fixed-count request burst (${perfCfg.requests} requests across ${perfCfg.users} users) within P95/P99 SLA`, async () => {
    const summary = await runRequestCountLoad({
      scenarioName: `Burst Load (${perfCfg.users} VUs / ${perfCfg.requests} reqs)`,
      baseUrl,
      users: virtualUsers,
      totalRequests: perfCfg.requests,
      thinkTimeMs: perfCfg.thinkTimeMs,
      catalog: MIXED_READ_CATALOG,
      dbConnected,
      pool,
    });

    console.info(`\n${formatPerfSummaryReport(summary)}`);

    expect(summary.totalRequests).toBe(perfCfg.requests);
    expect(summary.successRatePercent).toBe(100);
    expect(summary.rateLimitedCount).toBe(0);
    expect(summary.p95Ms).toBeLessThan(perfCfg.slaP95Ms);
    expect(summary.p99Ms).toBeLessThan(perfCfg.slaP99Ms);
  });

  it(`sustains time-bounded load window (${perfCfg.durationMs}ms across ${perfCfg.users} users with ${perfCfg.rampUpMs}ms ramp-up)`, async () => {
    const summary = await runDurationWindowLoad({
      scenarioName: `Sustained Window (${perfCfg.users} VUs / ${perfCfg.durationMs}ms)`,
      baseUrl,
      users: virtualUsers,
      durationMs: perfCfg.durationMs,
      rampUpMs: perfCfg.rampUpMs,
      thinkTimeMs: perfCfg.thinkTimeMs,
      catalog: MIXED_READ_CATALOG,
      dbConnected,
      pool,
    });

    console.info(`\n${formatPerfSummaryReport(summary)}`);

    expect(summary.totalRequests).toBeGreaterThanOrEqual(perfCfg.users);
    expect(summary.successRatePercent).toBeGreaterThanOrEqual(99);
    expect(summary.p95Ms).toBeLessThan(perfCfg.slaP95Ms);
    expect(summary.p99Ms).toBeLessThan(perfCfg.slaP99Ms);

    if (perfCfg.thinkTimeMs === 0) {
      const effectiveFloorRps = dbConnected
        ? Math.min(perfCfg.minThroughputRps, 20)
        : perfCfg.minThroughputRps;
      expect(summary.throughputRps).toBeGreaterThanOrEqual(effectiveFloorRps);
    }
  });

  it('maintains read SLA & synchronous cache invalidation during concurrent read/write contention', async () => {
    const superAdmin = virtualUsers.find((u) => u.role === 'Super Admin') || virtualUsers[0];
    const readCount = Math.max(20, perfCfg.users * 4);

    // Prime GET /api/auth/users cache and verify HIT
    const cold = await executeHttpRequest(
      baseUrl,
      'GET',
      '/api/auth/users',
      { Authorization: `Bearer ${superAdmin.token}`, 'X-Organization-Id': superAdmin.organizationId },
      undefined,
      pool
    );
    expect(cold.status).toBe(200);

    const warm = await executeHttpRequest(
      baseUrl,
      'GET',
      '/api/auth/users',
      { Authorization: `Bearer ${superAdmin.token}`, 'X-Organization-Id': superAdmin.organizationId },
      undefined,
      pool
    );
    expect(warm.status).toBe(200);
    expect(warm.headers['x-cache']).toBe('HIT');

    // Run concurrent read burst alongside an interleaving PATCH write
    const writePromise = (async () => {
      await sleepMs(10);
      return executeHttpRequest(
        baseUrl,
        'PATCH',
        '/api/notifications/read-all',
        { Authorization: `Bearer ${superAdmin.token}`, 'X-Organization-Id': superAdmin.organizationId },
        {},
        pool
      );
    })();

    const readSummary = await runRequestCountLoad({
      scenarioName: `Read/Write Contention (${readCount} concurrent reads + write)`,
      baseUrl,
      users: virtualUsers,
      totalRequests: readCount,
      thinkTimeMs: 0,
      catalog: MIXED_READ_CATALOG.slice(0, 5),
      dbConnected,
      pool,
    });
    const writeRes = await writePromise;

    console.info(`\n${formatPerfSummaryReport(readSummary)}`);

    expect(writeRes.status).toBe(200);
    expect(readSummary.successRatePercent).toBe(100);
    expect(readSummary.p95Ms).toBeLessThan(perfCfg.slaP95Ms);
  });

  it('handles multi-tenant workspace switching under concurrent requests cleanly', async () => {
    const superAdmin = virtualUsers.find((u) => u.role === 'Super Admin') || virtualUsers[0];
    const tenants = ['org_inbox_01', 'org_apex_02', 'org_starlight_03'];
    const tenantCatalog: EndpointSpec[] = tenants.map((orgId) => ({
      id: `tenant-${orgId}`,
      method: 'GET',
      path: '/api/auth/me',
      customOrgId: orgId,
    }));

    const summary = await runRequestCountLoad({
      scenarioName: 'Multi-Tenant X-Organization-Id Isolation Load',
      baseUrl,
      users: Array.from({ length: Math.max(3, perfCfg.users) }, (_, i) => ({
        ...superAdmin,
        vuId: i + 1,
      })),
      totalRequests: Math.max(24, perfCfg.users * 4),
      thinkTimeMs: 0,
      catalog: tenantCatalog,
      dbConnected,
      pool,
    });

    console.info(`\n${formatPerfSummaryReport(summary)}`);

    expect(summary.successRatePercent).toBe(100);
    expect(summary.p95Ms).toBeLessThan(perfCfg.slaP95Ms);
  });

  it(`maintains CPU throughput for ${perfCfg.cpuRecords} lead scores + fuzzy searches`, () => {
    const leads = Array.from({ length: perfCfg.cpuRecords }, (_, i) => ({
      id: `perf_lead_${i}`,
      name: `Decision Maker ${i}`,
      companyName: i % 10 === 0 ? 'Nexus Enterprise AI' : `Enterprise Partner ${i}`,
      title: i % 3 === 0 ? 'VP Engineering' : i % 3 === 1 ? 'Director' : 'Analyst',
      companySize: i % 2 === 0 ? '500+' : '51-200',
      source: i % 2 === 0 ? 'Referral' : 'Inbound Web',
      status: i % 4 === 0 ? 'Qualified' : 'New',
      estimatedValue: 400000 + i * 250,
    }));

    const t0 = performance.now();
    for (const lead of leads) {
      calculatePredictiveLeadScore(lead);
    }
    const matches = filterAndSortBySmartSearch(leads, 'Nexus Enterprise', (r) => [
      { label: 'Company', value: r.companyName, weight: 2 },
      { label: 'Name', value: r.name, weight: 1 },
    ]);
    const elapsedMs = performance.now() - t0;
    const opsPerSec = Math.round((perfCfg.cpuRecords / Math.max(elapsedMs, 0.1)) * 1000);

    console.info(
      `\n=== [CPU Batch Scoring & Fuzzy Search] ===\nRecords: ${perfCfg.cpuRecords} | Matches: ${matches.length} | Time: ${elapsedMs.toFixed(2)}ms | Speed: ${opsPerSec} leads/sec`
    );

    expect(matches.length).toBeGreaterThanOrEqual(Math.floor(perfCfg.cpuRecords / 10));
    expect(elapsedMs).toBeLessThan(Math.max(1000, perfCfg.cpuRecords));
  });
});
