import http from 'http';
import https from 'https';
import { URL } from 'url';

export interface PerfConfig {
  users: number;
  requests: number;
  durationMs: number;
  rampUpMs: number;
  thinkTimeMs: number;
  warmupRequests: number;
  slaP95Ms: number;
  slaP99Ms: number;
  minThroughputRps: number;
  cpuRecords: number;
  targetUrl: string | null;
}

export interface VirtualUser {
  vuId: number;
  name: string;
  email: string;
  role: 'Super Admin' | 'Admin' | 'Manager' | 'Sales';
  organizationId: string;
  token: string;
}

export interface EndpointSpec {
  id: string;
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  body?: unknown;
  weight?: number;
  allowedRoles?: Array<VirtualUser['role']>;
  requiresDb?: boolean;
  customOrgId?: string;
}

export interface RequestSample {
  endpointId: string;
  role: VirtualUser['role'];
  vuId: number;
  status: number;
  durationMs: number;
  cacheState: string;
  compressed: boolean;
  bytes: number;
  ok: boolean;
}

export interface EndpointBreakdown {
  endpointId: string;
  requests: number;
  okCount: number;
  errorCount: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  cacheHits: number;
}

export interface RoleBreakdown {
  role: string;
  requests: number;
  okCount: number;
  avgMs: number;
  p95Ms: number;
}

export interface PerfSummary {
  scenarioName: string;
  virtualUsers: number;
  elapsedMs: number;
  totalRequests: number;
  successCount: number;
  errorCount: number;
  rateLimitedCount: number;
  successRatePercent: number;
  throughputRps: number;
  minMs: number;
  avgMs: number;
  p50Ms: number;
  p90Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  cacheHits: number;
  cacheMisses: number;
  cacheWrites: number;
  cacheHitRatePercent: number;
  totalBytes: number;
  perEndpoint: EndpointBreakdown[];
  perRole: RoleBreakdown[];
}

function readPositiveInt(envName: string, fallback: number, min: number = 1): number {
  const raw = process.env[envName];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export function readPerfConfigFromEnv(): PerfConfig {
  const targetRaw = (process.env.PERF_TARGET_URL || '').trim();
  return {
    users: readPositiveInt('PERF_USERS', 6, 1),
    requests: readPositiveInt('PERF_REQUESTS', 60, 1),
    durationMs: readPositiveInt('PERF_DURATION_MS', 1200, 100),
    rampUpMs: readPositiveInt('PERF_RAMP_UP_MS', 120, 0),
    thinkTimeMs: readPositiveInt('PERF_THINK_TIME_MS', 0, 0),
    warmupRequests: readPositiveInt('PERF_WARMUP_REQUESTS', 12, 0),
    slaP95Ms: readPositiveInt('PERF_SLA_P95_MS', 300, 10),
    slaP99Ms: readPositiveInt('PERF_SLA_P99_MS', 500, 10),
    minThroughputRps: readPositiveInt('PERF_MIN_THROUGHPUT_RPS', 35, 1),
    cpuRecords: readPositiveInt('PERF_CPU_RECORDS', 2000, 100),
    targetUrl: targetRaw ? targetRaw.replace(/\/+$/, '') : null,
  };
}

export function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function percentile(sortedValues: number[], pct: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.floor((sortedValues.length - 1) * pct))
  );
  return sortedValues[idx];
}

export function createHttpPool(maxSockets: number): {
  httpAgent: http.Agent;
  httpsAgent: https.Agent;
  destroy: () => void;
} {
  const httpAgent = new http.Agent({ keepAlive: true, maxSockets });
  const httpsAgent = new https.Agent({ keepAlive: true, maxSockets });
  return {
    httpAgent,
    httpsAgent,
    destroy: () => {
      httpAgent.destroy();
      httpsAgent.destroy();
    },
  };
}

export function executeHttpRequest(
  baseUrl: string,
  method: 'GET' | 'POST' | 'PATCH',
  reqPath: string,
  headers: Record<string, string>,
  body: unknown,
  pool: { httpAgent: http.Agent; httpsAgent: https.Agent }
): Promise<{ status: number; headers: http.IncomingHttpHeaders; bodyText: string; bytes: number }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(`${baseUrl}${reqPath}`);
    const isHttps = parsed.protocol === 'https:';
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const reqHeaders: Record<string, string> = {
      'Accept-Encoding': 'gzip, deflate',
      ...headers,
    };
    if (payload !== null) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = String(Buffer.byteLength(payload));
    }

    const transport = isHttps ? https : http;
    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: reqHeaders,
        agent: isHttps ? pool.httpsAgent : pool.httpAgent,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            bodyText: buf.toString('utf8'),
            bytes: buf.byteLength,
          });
        });
      }
    );

    req.on('error', reject);
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

const SEEDED_PERSONAS: Array<{
  name: string;
  email: string;
  password: string;
  role: VirtualUser['role'];
  targetRole: 'admin' | 'user' | 'Super Admin' | 'Admin' | 'Manager' | 'Sales';
  organizationId: string;
}> = [
  {
    name: 'Tejas Chauhan',
    email: 'admin@inboxinfotech.com',
    password: 'admin@inbox2025',
    role: 'Super Admin',
    targetRole: 'admin',
    organizationId: 'org_inbox_01',
  },
  {
    name: 'Vikramaditya Rao',
    email: 'manager@inboxinfotech.com',
    password: 'manager@inbox2025',
    role: 'Manager',
    targetRole: 'Manager',
    organizationId: 'org_inbox_01',
  },
  {
    name: 'Rohan Mehta',
    email: 'sales@inboxinfotech.com',
    password: 'sales@inbox2025',
    role: 'Sales',
    targetRole: 'Sales',
    organizationId: 'org_inbox_01',
  },
  {
    name: 'Ananya Sharma',
    email: 'ananya@inboxinfotech.com',
    password: 'admin@inbox2025',
    role: 'Admin',
    targetRole: 'admin',
    organizationId: 'org_inbox_01',
  },
  {
    name: 'Pooja Iyer',
    email: 'pooja@inboxinfotech.com',
    password: 'sales@inbox2025',
    role: 'Sales',
    targetRole: 'Sales',
    organizationId: 'org_inbox_01',
  },
];

export async function provisionVirtualUsers(
  baseUrl: string,
  requestedUsers: number,
  pool: { httpAgent: http.Agent; httpsAgent: https.Agent }
): Promise<VirtualUser[]> {
  const personaCount = Math.min(requestedUsers, SEEDED_PERSONAS.length);
  const authenticatedPersonas = await Promise.all(
    SEEDED_PERSONAS.slice(0, personaCount).map(async (persona, idx) => {
      const res = await executeHttpRequest(
        baseUrl,
        'POST',
        '/api/auth/login',
        {},
        {
          email: persona.email,
          password: persona.password,
          targetRole: persona.targetRole,
        },
        pool
      );
      if (res.status !== 200) {
        throw new Error(
          `Failed to login virtual user persona ${persona.email} (HTTP ${res.status}: ${res.bodyText})`
        );
      }
      const parsed = JSON.parse(res.bodyText);
      const token = parsed?.data?.token;
      if (!token) {
        throw new Error(`Missing JWT token for ${persona.email}`);
      }
      return {
        vuId: idx + 1,
        name: persona.name,
        email: persona.email,
        role: persona.role,
        organizationId: persona.organizationId,
        token: String(token),
      } satisfies VirtualUser;
    })
  );

  // Scale horizontally to any PERF_USERS count by multiplexing across authenticated personas
  const virtualUsers: VirtualUser[] = [];
  for (let i = 0; i < requestedUsers; i += 1) {
    const base = authenticatedPersonas[i % authenticatedPersonas.length];
    virtualUsers.push({
      ...base,
      vuId: i + 1,
    });
  }
  return virtualUsers;
}

export function buildWeightedEndpointPool(
  role: VirtualUser['role'],
  catalog: EndpointSpec[],
  dbConnected: boolean
): EndpointSpec[] {
  const weighted: EndpointSpec[] = [];
  for (const spec of catalog) {
    if (spec.requiresDb && !dbConnected) continue;
    if (spec.allowedRoles && !spec.allowedRoles.includes(role)) continue;
    const weight = Math.max(1, spec.weight ?? 1);
    for (let i = 0; i < weight; i += 1) {
      weighted.push(spec);
    }
  }
  if (weighted.length === 0) {
    weighted.push({ id: 'health', method: 'GET', path: '/api/health' });
  }
  return weighted;
}

async function fireSingleSample(
  baseUrl: string,
  user: VirtualUser,
  spec: EndpointSpec,
  pool: { httpAgent: http.Agent; httpsAgent: https.Agent }
): Promise<RequestSample> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${user.token}`,
    'X-Organization-Id': spec.customOrgId || user.organizationId,
  };
  const t0 = performance.now();
  try {
    const res = await executeHttpRequest(baseUrl, spec.method, spec.path, headers, spec.body, pool);
    const durationMs = performance.now() - t0;
    const cacheHeader = String(res.headers['x-cache'] || 'NONE').toUpperCase();
    const contentEnc = String(res.headers['content-encoding'] || '').toLowerCase();
    return {
      endpointId: spec.id,
      role: user.role,
      vuId: user.vuId,
      status: res.status,
      durationMs,
      cacheState: cacheHeader,
      compressed: contentEnc.includes('gzip'),
      bytes: res.bytes,
      ok: res.status >= 200 && res.status < 300,
    };
  } catch {
    return {
      endpointId: spec.id,
      role: user.role,
      vuId: user.vuId,
      status: 0,
      durationMs: performance.now() - t0,
      cacheState: 'ERROR',
      compressed: false,
      bytes: 0,
      ok: false,
    };
  }
}

export async function runWarmupRequests(
  baseUrl: string,
  users: VirtualUser[],
  catalog: EndpointSpec[],
  warmupCount: number,
  dbConnected: boolean,
  pool: { httpAgent: http.Agent; httpsAgent: https.Agent }
): Promise<void> {
  if (warmupCount <= 0) return;
  const tasks: Array<Promise<RequestSample>> = [];
  for (let i = 0; i < warmupCount; i += 1) {
    const vu = users[i % users.length];
    const poolForRole = buildWeightedEndpointPool(vu.role, catalog, dbConnected);
    const spec = poolForRole[i % poolForRole.length];
    tasks.push(fireSingleSample(baseUrl, vu, spec, pool));
  }
  await Promise.all(tasks);
}

export async function runRequestCountLoad(opts: {
  scenarioName: string;
  baseUrl: string;
  users: VirtualUser[];
  totalRequests: number;
  thinkTimeMs: number;
  catalog: EndpointSpec[];
  dbConnected: boolean;
  pool: { httpAgent: http.Agent; httpsAgent: https.Agent };
}): Promise<PerfSummary> {
  const { scenarioName, baseUrl, users, totalRequests, thinkTimeMs, catalog, dbConnected, pool } = opts;
  const samples: RequestSample[] = [];
  let cursor = 0;

  const tStart = performance.now();
  await Promise.all(
    users.map(async (vu, vuIdx) => {
      const rolePool = buildWeightedEndpointPool(vu.role, catalog, dbConnected);
      let step = vuIdx;
      while (true) {
        const myIndex = cursor;
        cursor += 1;
        if (myIndex >= totalRequests) break;

        const spec = rolePool[step % rolePool.length];
        step += 1;
        const sample = await fireSingleSample(baseUrl, vu, spec, pool);
        samples.push(sample);
        if (thinkTimeMs > 0) {
          await sleepMs(thinkTimeMs);
        }
      }
    })
  );
  const elapsedMs = performance.now() - tStart;

  return summarizePerfMetrics(scenarioName, users.length, elapsedMs, samples);
}

export async function runDurationWindowLoad(opts: {
  scenarioName: string;
  baseUrl: string;
  users: VirtualUser[];
  durationMs: number;
  rampUpMs: number;
  thinkTimeMs: number;
  catalog: EndpointSpec[];
  dbConnected: boolean;
  pool: { httpAgent: http.Agent; httpsAgent: https.Agent };
}): Promise<PerfSummary> {
  const {
    scenarioName,
    baseUrl,
    users,
    durationMs,
    rampUpMs,
    thinkTimeMs,
    catalog,
    dbConnected,
    pool,
  } = opts;
  const samples: RequestSample[] = [];
  const tStart = performance.now();
  const deadline = tStart + durationMs;

  await Promise.all(
    users.map(async (vu, idx) => {
      if (rampUpMs > 0 && users.length > 1) {
        const staggerMs = Math.round((idx / (users.length - 1)) * rampUpMs);
        await sleepMs(staggerMs);
      }

      const rolePool = buildWeightedEndpointPool(vu.role, catalog, dbConnected);
      let step = idx;
      while (performance.now() < deadline) {
        const spec = rolePool[step % rolePool.length];
        step += 1;
        const sample = await fireSingleSample(baseUrl, vu, spec, pool);
        samples.push(sample);
        if (thinkTimeMs > 0 && performance.now() < deadline) {
          await sleepMs(thinkTimeMs);
        }
      }
    })
  );
  const elapsedMs = performance.now() - tStart;

  return summarizePerfMetrics(scenarioName, users.length, elapsedMs, samples);
}

export function summarizePerfMetrics(
  scenarioName: string,
  virtualUsers: number,
  elapsedMs: number,
  samples: RequestSample[]
): PerfSummary {
  const durations = samples.map((s) => s.durationMs).sort((a, b) => a - b);
  const totalRequests = samples.length;
  const successCount = samples.filter((s) => s.ok).length;
  const rateLimitedCount = samples.filter((s) => s.status === 429).length;
  const errorCount = totalRequests - successCount;

  const sumMs = durations.reduce((acc, v) => acc + v, 0);
  const cacheHits = samples.filter((s) => s.cacheState === 'HIT').length;
  const cacheMisses = samples.filter((s) => s.cacheState === 'MISS').length;
  const cacheWrites = samples.filter((s) => s.cacheState === 'WRITE').length;
  const cacheLookups = cacheHits + cacheMisses;
  const totalBytes = samples.reduce((acc, s) => acc + s.bytes, 0);

  const byEndpoint = new Map<string, RequestSample[]>();
  const byRole = new Map<string, RequestSample[]>();
  for (const s of samples) {
    const epList = byEndpoint.get(s.endpointId) || [];
    epList.push(s);
    byEndpoint.set(s.endpointId, epList);

    const roleList = byRole.get(s.role) || [];
    roleList.push(s);
    byRole.set(s.role, roleList);
  }

  const perEndpoint: EndpointBreakdown[] = Array.from(byEndpoint.entries())
    .map(([endpointId, list]) => {
      const sorted = list.map((x) => x.durationMs).sort((a, b) => a - b);
      const epSum = sorted.reduce((a, b) => a + b, 0);
      return {
        endpointId,
        requests: list.length,
        okCount: list.filter((x) => x.ok).length,
        errorCount: list.filter((x) => !x.ok).length,
        avgMs: Math.round((epSum / list.length) * 100) / 100,
        p95Ms: Math.round(percentile(sorted, 0.95) * 100) / 100,
        maxMs: Math.round((sorted[sorted.length - 1] || 0) * 100) / 100,
        cacheHits: list.filter((x) => x.cacheState === 'HIT').length,
      };
    })
    .sort((a, b) => b.requests - a.requests);

  const perRole: RoleBreakdown[] = Array.from(byRole.entries()).map(([role, list]) => {
    const sorted = list.map((x) => x.durationMs).sort((a, b) => a - b);
    const rSum = sorted.reduce((a, b) => a + b, 0);
    return {
      role,
      requests: list.length,
      okCount: list.filter((x) => x.ok).length,
      avgMs: Math.round((rSum / list.length) * 100) / 100,
      p95Ms: Math.round(percentile(sorted, 0.95) * 100) / 100,
    };
  });

  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    scenarioName,
    virtualUsers,
    elapsedMs: round2(elapsedMs),
    totalRequests,
    successCount,
    errorCount,
    rateLimitedCount,
    successRatePercent: totalRequests > 0 ? round2((successCount / totalRequests) * 100) : 0,
    throughputRps: elapsedMs > 0 ? round2((totalRequests / elapsedMs) * 1000) : 0,
    minMs: round2(durations[0] || 0),
    avgMs: totalRequests > 0 ? round2(sumMs / totalRequests) : 0,
    p50Ms: round2(percentile(durations, 0.5)),
    p90Ms: round2(percentile(durations, 0.9)),
    p95Ms: round2(percentile(durations, 0.95)),
    p99Ms: round2(percentile(durations, 0.99)),
    maxMs: round2(durations[durations.length - 1] || 0),
    cacheHits,
    cacheMisses,
    cacheWrites,
    cacheHitRatePercent: cacheLookups > 0 ? round2((cacheHits / cacheLookups) * 100) : 0,
    totalBytes,
    perEndpoint,
    perRole,
  };
}

export function formatPerfSummaryReport(summary: PerfSummary): string {
  const lines: string[] = [
    `=== [${summary.scenarioName}] ===`,
    `Users: ${summary.virtualUsers} | Requests: ${summary.totalRequests} (${summary.successCount} ok, ${summary.errorCount} err, ${summary.rateLimitedCount} 429) | Success: ${summary.successRatePercent}%`,
    `Time: ${summary.elapsedMs}ms | Throughput: ${summary.throughputRps} req/s | Cache Hit Rate: ${summary.cacheHitRatePercent}% (${summary.cacheHits} HIT / ${summary.cacheMisses} MISS / ${summary.cacheWrites} WRITE)`,
    `Latency (ms): min=${summary.minMs} avg=${summary.avgMs} p50=${summary.p50Ms} p90=${summary.p90Ms} p95=${summary.p95Ms} p99=${summary.p99Ms} max=${summary.maxMs} | Payload: ${(summary.totalBytes / 1024).toFixed(1)} KB`,
    `  By Endpoint: ${summary.perEndpoint
      .map((e) => `${e.endpointId}[${e.requests} req, avg=${e.avgMs}ms, p95=${e.p95Ms}ms, hit=${e.cacheHits}]`)
      .join(' | ')}`,
    `  By Role:     ${summary.perRole
      .map((r) => `${r.role}[${r.requests} req, ok=${r.okCount}, avg=${r.avgMs}ms, p95=${r.p95Ms}ms]`)
      .join(' | ')}`,
  ];
  return lines.join('\n');
}
