import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import { config, resolveEffectiveRole } from '../config';
import { performanceCache, normalizeOrgKey } from '../utils/performanceCache';
import { AuthenticatedRequest } from './auth';

const BUILTIN_TENANT_IDS = new Set([
  'org_inbox_01',
  'org_apex_02',
  'org_starlight_03',
]);

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/middleware');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const LOG_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), 'inbox-crm-logs')
  : path.resolve(__dirname, '../../logs');
const HISTORY_FILE = path.join(LOG_DIR, 'api-latency-history.ndjson');
const REPORT_MD_FILE = path.join(LOG_DIR, 'api-latency-report.md');
const REPORT_JSON_FILE = path.join(LOG_DIR, 'api-latency-report.json');

export const LATENCY_TARGET_MS = 300;

export interface LatencyRecord {
  timestamp: string;
  method: string;
  endpoint: string;
  statusCode: number;
  durationMs: number;
  durationSec: number;
  withinTarget: boolean;
  organizationId: string;
  cacheStatus: string;
}

interface EndpointStats {
  method: string;
  endpoint: string;
  count: number;
  under300Count: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  lastMs: number;
  lastStatus: number;
  lastCache: string;
  lastSeenAt: string;
}

const statsByRoute = new Map<string, EndpointStats>();
const pendingHistoryLines: string[] = [];
let flushTimer: NodeJS.Timeout | null = null;
let dirReady = false;

function ensureLogsDir(): void {
  if (dirReady) return;
  fs.mkdirSync(LOG_DIR, { recursive: true });
  dirReady = true;
}

function normalizeEndpointPath(url: string): string {
  const cleanUrl = (url || '/').split('?')[0];
  return cleanUrl
    .replace(/\/[a-f0-9]{24}(?=\/|$)/gi, '/:id')
    .replace(
      /\/(lead|ld|deal|dl|cnt|comp|cmp|tsk|act|usr|tkt|seg|wf|key|wh|kb)_[a-zA-Z0-9_]+(?=\/|$)/g,
      '/:id'
    );
}

function scheduleFlush(): void {
  if (IS_SERVERLESS || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushLatencyFiles();
  }, 1500);
  if (typeof flushTimer.unref === 'function') {
    flushTimer.unref();
  }
}

export async function flushLatencyFiles(): Promise<void> {
  if (IS_SERVERLESS) return;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  try {
    ensureLogsDir();

    if (pendingHistoryLines.length > 0) {
      const batch = pendingHistoryLines.splice(0, pendingHistoryLines.length).join('\n') + '\n';
      await fs.promises.appendFile(HISTORY_FILE, batch, 'utf8');
    }

    const entries = Array.from(statsByRoute.values()).sort((a, b) =>
      a.endpoint.localeCompare(b.endpoint)
    );
    const totalCalls = entries.reduce((sum, e) => sum + e.count, 0);
    const totalFast = entries.reduce((sum, e) => sum + e.under300Count, 0);
    const passRate = totalCalls > 0 ? ((totalFast / totalCalls) * 100).toFixed(1) : '100.0';

    const rows = entries
      .map((e) => {
        const badge = e.lastMs < LATENCY_TARGET_MS ? 'PASS (<0.3s)' : 'SLOW (>=0.3s)';
        return `| ${e.method} | \`${e.endpoint}\` | ${e.count} | ${e.lastMs.toFixed(2)} ms (${(e.lastMs / 1000).toFixed(4)} s) | ${e.avgMs.toFixed(2)} ms | ${e.maxMs.toFixed(2)} ms | ${e.lastCache} | ${badge} |`;
      })
      .join('\n');

    const markdown = `# API Latency Performance Report

- **Target SLA:** \`< 0.300 s\` (\`300 ms\`)
- **Last Updated:** ${new Date().toISOString()}
- **Total Recorded API Commands:** ${totalCalls}
- **Under 0.3s Compliance:** ${totalFast}/${totalCalls} (${passRate}%)

| Method | Endpoint | Calls | Latest Response Time | Avg (ms) | Max (ms) | Cache | SLA Status |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
${rows || '| - | - | 0 | - | - | - | - | - |'}

> Live history log: \`logs/api-latency-history.ndjson\`
`;

    await Promise.all([
      fs.promises.writeFile(REPORT_MD_FILE, markdown, 'utf8'),
      fs.promises.writeFile(
        REPORT_JSON_FILE,
        JSON.stringify(
          {
            updatedAt: new Date().toISOString(),
            targetMs: LATENCY_TARGET_MS,
            totalCalls,
            underTargetCalls: totalFast,
            compliancePercent: Number(passRate),
            endpoints: entries,
          },
          null,
          2
        ),
        'utf8'
      ),
    ]);
  } catch {
    // Non-fatal logging safeguard
  }
}

export function getLatencySnapshot() {
  const endpoints = Array.from(statsByRoute.values()).sort((a, b) =>
    a.endpoint.localeCompare(b.endpoint)
  );
  const totalCalls = endpoints.reduce((sum, e) => sum + e.count, 0);
  const totalFast = endpoints.reduce((sum, e) => sum + e.under300Count, 0);
  return {
    targetMs: LATENCY_TARGET_MS,
    totalCalls,
    underTargetCalls: totalFast,
    compliancePercent: totalCalls > 0 ? Number(((totalFast / totalCalls) * 100).toFixed(1)) : 100,
    reportFiles: {
      markdown: 'logs/api-latency-report.md',
      json: 'logs/api-latency-report.json',
      history: 'logs/api-latency-history.ndjson',
    },
    endpoints,
  };
}

/**
 * High-resolution Express middleware that:
 * 1. Measures exact execution duration on every /api request
 * 2. Adds X-Response-Time & X-Latency-Budget headers
 * 3. Records metrics into logs/api-latency-report.md, .json, and .ndjson
 */
export function apiLatencyTracker(req: Request, res: Response, next: NextFunction): void {
  const startNs = process.hrtime.bigint();
  const rawJson = res.json.bind(res);
  const rawSend = res.send.bind(res);
  let headerSet = false;

  const stampHeaders = () => {
    if (headerSet || res.headersSent) return;
    headerSet = true;
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    res.setHeader('X-Response-Time', `${elapsedMs.toFixed(2)}ms`);
    res.setHeader('X-Latency-Budget', elapsedMs < LATENCY_TARGET_MS ? 'PASS (<0.3s)' : 'EXCEEDED (>=0.3s)');
  };

  res.json = ((body?: any) => {
    stampHeaders();
    return rawJson(body);
  }) as typeof res.json;

  res.send = ((body?: any) => {
    stampHeaders();
    return rawSend(body);
  }) as typeof res.send;

  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const roundedMs = Number(elapsedMs.toFixed(2));
    const roundedSec = Number((elapsedMs / 1000).toFixed(4));
    const normalizedPath = normalizeEndpointPath(req.originalUrl || req.url);
    const key = `${req.method} ${normalizedPath}`;
    const orgId = normalizeOrgKey(
      (req as AuthenticatedRequest).user?.organizationId ||
        (typeof req.headers['x-organization-id'] === 'string'
          ? req.headers['x-organization-id']
          : undefined)
    );
    const cacheStatus = String(res.getHeader('X-Cache') || 'DIRECT');

    const prev = statsByRoute.get(key);
    if (prev) {
      const nextCount = prev.count + 1;
      prev.avgMs = Number(((prev.avgMs * prev.count + roundedMs) / nextCount).toFixed(2));
      prev.count = nextCount;
      prev.under300Count += roundedMs < LATENCY_TARGET_MS ? 1 : 0;
      prev.minMs = Math.min(prev.minMs, roundedMs);
      prev.maxMs = Math.max(prev.maxMs, roundedMs);
      prev.lastMs = roundedMs;
      prev.lastStatus = res.statusCode;
      prev.lastCache = cacheStatus;
      prev.lastSeenAt = new Date().toISOString();
    } else {
      statsByRoute.set(key, {
        method: req.method,
        endpoint: normalizedPath,
        count: 1,
        under300Count: roundedMs < LATENCY_TARGET_MS ? 1 : 0,
        avgMs: roundedMs,
        minMs: roundedMs,
        maxMs: roundedMs,
        lastMs: roundedMs,
        lastStatus: res.statusCode,
        lastCache: cacheStatus,
        lastSeenAt: new Date().toISOString(),
      });
    }

    const record: LatencyRecord = {
      timestamp: new Date().toISOString(),
      method: req.method,
      endpoint: req.originalUrl || req.url,
      statusCode: res.statusCode,
      durationMs: roundedMs,
      durationSec: roundedSec,
      withinTarget: roundedMs < LATENCY_TARGET_MS,
      organizationId: orgId,
      cacheStatus,
    };
    pendingHistoryLines.push(JSON.stringify(record));
    scheduleFlush();
  });

  next();
}

export function buildAuthenticatedCacheKey(
  urlPath: string,
  fullUrl: string,
  effectiveOrg: string,
  effectiveRole: string,
  userId: string
): string {
  const safeOrg = normalizeOrgKey(effectiveOrg);
  if (urlPath === '/api/auth/me' || urlPath.startsWith('/api/notifications')) {
    return `http:${safeOrg}:user:${userId}:${fullUrl}`;
  }
  if (urlPath.startsWith('/api/auth')) {
    return `http:auth:${safeOrg}:role:${effectiveRole}:${fullUrl}`;
  }
  return `http:${safeOrg}:role:${effectiveRole}:${fullUrl}`;
}

function getAffectedCachePrefixes(urlPath: string): string[] | null {
  if (urlPath === '/api/auth/login' || urlPath === '/api/auth/logout') {
    return [];
  }
  if (urlPath.startsWith('/api/ai')) {
    return ['/api/ai/token-usage'];
  }
  if (urlPath.startsWith('/api/notifications')) {
    return ['/api/notifications'];
  }
  if (urlPath.startsWith('/api/auth/users') || urlPath === '/api/auth/register') {
    return ['/api/auth/users', '/api/settings/organization', '/api/settings/audit-logs'];
  }
  if (urlPath.startsWith('/api/leads')) {
    if (urlPath.endsWith('/convert')) {
      return [
        '/api/leads',
        '/api/contacts',
        '/api/companies',
        '/api/deals',
        '/api/activities',
        '/api/notifications',
        '/api/reports',
        '/api/ai/revenue-intelligence',
        ':ai:revenue_intelligence',
      ];
    }
    return [
      '/api/leads',
      '/api/activities',
      '/api/notifications',
      '/api/reports',
      '/api/ai/revenue-intelligence',
      ':ai:revenue_intelligence',
    ];
  }
  if (urlPath.startsWith('/api/deals')) {
    return [
      '/api/deals',
      '/api/companies',
      '/api/activities',
      '/api/notifications',
      '/api/reports',
      '/api/ai/revenue-intelligence',
      ':ai:revenue_intelligence',
    ];
  }
  if (urlPath.startsWith('/api/contacts')) {
    return [
      '/api/contacts',
      '/api/companies',
      '/api/activities',
      '/api/notifications',
      '/api/reports',
      '/api/ai/revenue-intelligence',
      ':ai:revenue_intelligence',
    ];
  }
  if (urlPath.startsWith('/api/companies')) {
    return [
      '/api/companies',
      '/api/activities',
      '/api/notifications',
      '/api/reports',
      '/api/ai/revenue-intelligence',
      ':ai:revenue_intelligence',
    ];
  }
  if (urlPath.startsWith('/api/tasks')) {
    return ['/api/tasks', '/api/contacts', '/api/activities', '/api/notifications', '/api/reports'];
  }
  if (urlPath.startsWith('/api/activities')) {
    return [
      '/api/activities',
      '/api/leads',
      '/api/deals',
      '/api/contacts',
      '/api/reports',
      '/api/ai/revenue-intelligence',
      ':ai:revenue_intelligence',
    ];
  }
  if (urlPath.startsWith('/api/tickets')) {
    return [
      '/api/tickets',
      '/api/notifications',
      '/api/reports',
      '/api/ai/revenue-intelligence',
      ':ai:revenue_intelligence',
    ];
  }
  if (urlPath.startsWith('/api/marketing')) {
    return ['/api/marketing', '/api/notifications', '/api/reports'];
  }
  if (urlPath.startsWith('/api/enterprise/workflows')) {
    return ['/api/enterprise/workflows', '/api/notifications', '/api/reports'];
  }
  if (urlPath.startsWith('/api/enterprise/knowledge')) {
    return ['/api/enterprise/knowledge', '/api/notifications', '/api/reports'];
  }
  if (urlPath.startsWith('/api/enterprise/api-keys')) {
    return ['/api/enterprise/api-keys'];
  }
  if (urlPath.startsWith('/api/enterprise/webhooks')) {
    return ['/api/enterprise/webhooks'];
  }
  if (urlPath.startsWith('/api/enterprise/import')) {
    return [
      '/api/leads',
      '/api/contacts',
      '/api/companies',
      '/api/marketing',
      '/api/notifications',
      '/api/reports',
      '/api/ai/revenue-intelligence',
      ':ai:revenue_intelligence',
    ];
  }
  return null;
}

/**
 * Express read-through GET cache + write-invalidate middleware for /api/*
 */
export function apiResponseCache(req: Request, res: Response, next: NextFunction): void {
  const urlPath = (req.originalUrl || req.url).split('?')[0];
  const requestedOrg =
    typeof req.headers['x-organization-id'] === 'string'
      ? req.headers['x-organization-id']
      : 'org_inbox_01';
  const orgKey = normalizeOrgKey(requestedOrg);

  // Skip caching health probes, live AI quota telemetry & large file exports
  if (
    urlPath.startsWith('/api/health') ||
    urlPath.startsWith('/api/ai/token-usage') ||
    urlPath.includes('/export/')
  ) {
    res.setHeader('X-Cache', 'BYPASS');
    next();
    return;
  }

  // Write requests invalidate only affected cached domains for this tenant (or globally for reset/seed)
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    let invalidated = false;
    const performInvalidation = () => {
      if (invalidated || res.statusCode >= 400) return;
      invalidated = true;
      if (urlPath.includes('/reset-demo') || urlPath.includes('/admin/seed')) {
        performanceCache.clearAll();
        return;
      }

      const affectedPrefixes = getAffectedCachePrefixes(urlPath);
      if (affectedPrefixes && affectedPrefixes.length === 0) {
        return;
      }

      const userOrg = normalizeOrgKey((req as AuthenticatedRequest).user?.organizationId);
      const targetOrgs = userOrg && userOrg !== orgKey ? [orgKey, userOrg] : [orgKey];

      if (!affectedPrefixes) {
        for (const org of targetOrgs) {
          performanceCache.invalidateOrg(org);
        }
        performanceCache.invalidatePrefix('http:auth:');
        if (urlPath.includes('/settings/organization')) {
          performanceCache.delete('auth:public_organizations');
          performanceCache.invalidatePrefix('http:public:');
        }
        return;
      }

      for (const org of targetOrgs) {
        for (const fragment of affectedPrefixes) {
          performanceCache.invalidateOrgPath(org, fragment);
        }
      }
      if (affectedPrefixes.includes('/api/auth/users')) {
        performanceCache.invalidatePrefix('http:auth:');
      }
    };

    const rawWriteJson = res.json.bind(res);
    res.json = ((payload?: any) => {
      performInvalidation();
      return rawWriteJson(payload);
    }) as typeof res.json;

    res.on('finish', performInvalidation);
    res.setHeader('X-Cache', 'WRITE');
    next();
    return;
  }

  const fullUrl = req.originalUrl || req.url;
  const isPublicOrgs = urlPath === '/api/auth/organizations';
  let cacheKey: string | null = null;
  let hasBearerToken = false;

  if (isPublicOrgs) {
    cacheKey = `http:public:${fullUrl}`;
  } else {
    const authHeader = req.headers['authorization'];
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.substring(7)
        : null;

    if (token) {
      hasBearerToken = true;
      try {
        const decoded = jwt.verify(token, config.jwtSecret) as { id?: string };
        const cachedUser = decoded?.id
          ? performanceCache.get<any>(`auth:user:id:${decoded.id}`)
          : null;

        if (cachedUser && cachedUser.status === 'Active') {
          const effectiveRole = resolveEffectiveRole(cachedUser.email, cachedUser.role);
          let effectiveOrg = cachedUser.organizationId || 'org_inbox_01';
          let orgTrusted = true;

          if (
            effectiveRole === 'Super Admin' &&
            typeof req.headers['x-organization-id'] === 'string' &&
            req.headers['x-organization-id'].trim()
          ) {
            const headerOrg = req.headers['x-organization-id'].trim();
            if (headerOrg !== effectiveOrg) {
              if (
                BUILTIN_TENANT_IDS.has(headerOrg) ||
                performanceCache.get<boolean>(`auth:org:exists:${headerOrg}`) === true
              ) {
                effectiveOrg = headerOrg;
              } else {
                orgTrusted = false;
              }
            }
          }

          if (orgTrusted) {
            cacheKey = buildAuthenticatedCacheKey(
              urlPath,
              fullUrl,
              effectiveOrg,
              effectiveRole,
              cachedUser.id
            );
          }
        }
      } catch {
        // Invalid/expired token falls through to authenticateToken for strict 401
      }
    }
  }

  if (cacheKey) {
    const cached = performanceCache.get<{ statusCode: number; payload: any }>(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.status(cached.statusCode).json(cached.payload);
      return;
    }
  }

  res.setHeader('X-Cache', 'MISS');
  if (cacheKey || hasBearerToken) {
    const origJson = res.json.bind(res);
    res.json = ((payload?: any) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        let resolvedKey = cacheKey;
        if (!resolvedKey) {
          const authedUser = (req as AuthenticatedRequest).user;
          if (authedUser?.id && authedUser.status === 'Active') {
            resolvedKey = buildAuthenticatedCacheKey(
              urlPath,
              fullUrl,
              authedUser.organizationId || 'org_inbox_01',
              resolveEffectiveRole(authedUser.email, authedUser.role),
              authedUser.id
            );
          }
        }
        if (resolvedKey) {
          performanceCache.set(resolvedKey, { statusCode: res.statusCode, payload }, 300_000);
        }
      }
      return origJson(payload);
    }) as typeof res.json;
  }

  next();
}
