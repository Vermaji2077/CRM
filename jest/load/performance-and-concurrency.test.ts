import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import http from 'http';
import request from 'supertest';
import app from '../../server/index';
import { flushLatencyFiles } from '../../server/middleware/latencyLogger';
import { calculatePredictiveLeadScore } from '../../src/utils/leadScoring';
import { filterAndSortBySmartSearch } from '../../src/utils/smartSearch';

describe('Load, Concurrency & SLA Performance Suite', () => {
  let server: http.Server;
  let baseUrl = '';
  let adminToken = '';

  beforeAll(async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const login = await request(baseUrl).post('/api/auth/login').send({
      email: 'admin@inboxinfotech.com',
      password: 'admin@inbox2025',
      targetRole: 'admin',
    });
    adminToken = login.body.data.token;

    // Warm up each target endpoint once before concurrent burst
    const warmupEndpoints = [
      '/api/health',
      '/api/auth/me',
      '/api/auth/users',
      '/api/settings/audit-logs',
      '/api/ai/providers',
    ];
    await Promise.all(
      warmupEndpoints.map((ep) =>
        request(baseUrl).get(ep).set('Authorization', `Bearer ${adminToken}`)
      )
    );
  });

  afterAll(async () => {
    await flushLatencyFiles();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('handles 40 concurrent HTTP requests against live server with 100% 200 OK and P95 < 300ms', async () => {
    const endpoints = [
      '/api/health',
      '/api/auth/me',
      '/api/auth/users',
      '/api/settings/audit-logs',
      '/api/ai/providers',
    ];

    const timings: number[] = [];
    const responses = await Promise.all(
      Array.from({ length: 40 }, async (_, idx) => {
        const t0 = performance.now();
        const res = await request(baseUrl)
          .get(endpoints[idx % endpoints.length])
          .set('Authorization', `Bearer ${adminToken}`);
        timings.push(performance.now() - t0);
        return res;
      })
    );

    responses.forEach((res) => expect(res.status).toBe(200));

    timings.sort((a, b) => a - b);
    const p95 = timings[Math.floor(timings.length * 0.95)];
    expect(p95).toBeLessThan(300);
  });

  it('verifies GET cache HIT behavior followed by synchronous invalidation after WRITE', async () => {
    const first = await request(baseUrl)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(first.status).toBe(200);

    const second = await request(baseUrl)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(second.status).toBe(200);
    expect(second.headers['x-cache']).toBe('HIT');

    // Mutation clears HTTP cache synchronously before returning
    const write = await request(baseUrl)
      .patch('/api/auth/users/usr_5')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'Sales' });
    expect(write.status).toBe(200);
    expect(write.headers['x-cache']).toBe('WRITE');

    const afterWrite = await request(baseUrl)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterWrite.status).toBe(200);
    expect(afterWrite.headers['x-cache']).toBe('MISS');
    const updatedUser = afterWrite.body.data.find((u: any) => u.id === 'usr_5');
    expect(updatedUser.role).toBe('Sales');
  });

  it('scores and fuzzy-searches 2,000 CRM records under sustained batch CPU SLA (< 1000ms)', () => {
    const t0 = performance.now();
    const leads = Array.from({ length: 2000 }, (_, i) => ({
      id: `l_${i}`,
      name: `Lead Executive ${i}`,
      companyName: i % 15 === 0 ? 'Zenith Cloud Systems' : `Enterprise Corp ${i}`,
      title: i % 2 === 0 ? 'VP Sales' : 'Manager',
      companySize: '500+',
      source: 'Referral',
      status: 'Qualified',
      estimatedValue: 500000 + i * 100,
    }));

    for (const l of leads) {
      calculatePredictiveLeadScore(l);
    }

    const matches = filterAndSortBySmartSearch(leads, 'Zenith Cloud', (r) => [
      { label: 'Company', value: r.companyName, weight: 2 },
      { label: 'Name', value: r.name, weight: 1 },
    ]);

    const elapsedMs = performance.now() - t0;
    expect(matches.length).toBeGreaterThan(100);
    expect(elapsedMs).toBeLessThan(1000);
  });
});
