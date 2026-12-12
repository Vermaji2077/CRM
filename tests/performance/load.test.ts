import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import path from 'path';

process.env.NODE_ENV = 'test';

let server: http.Server;
let baseUrl = '';
let adminToken = '';

describe('Performance, Concurrency & SLA Load Tests (< 0.3s)', async () => {
  const { default: app } = await import('../../server/index');
  const { flushLatencyFiles } = await import('../../server/middleware/latencyLogger');

  before(async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@inboxinfotech.com',
        password: 'admin@inbox2025',
        targetRole: 'admin',
      }),
    });
    const json: any = await res.json();
    adminToken = json.data.token;
  });

  after(async () => {
    await flushLatencyFiles();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('handles 30 concurrent API requests with 100% P95 latency under 300ms and writes latency logs', async () => {
    const targets = [
      { path: '/api/health', method: 'GET' },
      { path: '/api/auth/me', method: 'GET' },
      { path: '/api/auth/users', method: 'GET' },
      { path: '/api/ai/providers', method: 'GET' },
      { path: '/api/health/latency', method: 'GET' },
    ];

    const timings: number[] = [];
    await Promise.all(
      Array.from({ length: 30 }, async (_, idx) => {
        const spec = targets[idx % targets.length];
        const t0 = performance.now();
        const res = await fetch(`${baseUrl}${spec.path}`, {
          method: spec.method,
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        await res.arrayBuffer();
        timings.push(performance.now() - t0);
        assert.equal(res.status, 200);
      })
    );

    timings.sort((a, b) => a - b);
    const p95 = timings[Math.floor(timings.length * 0.95)];
    assert.ok(p95 < 300, `Expected P95 < 300ms, observed ${p95.toFixed(2)}ms`);

    await flushLatencyFiles();
    const reportPath = path.resolve(process.cwd(), 'logs/api-latency-report.md');
    assert.equal(fs.existsSync(reportPath), true);
  });
});
