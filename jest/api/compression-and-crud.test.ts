import { describe, it, expect, beforeAll } from '@jest/globals';
import express from 'express';
import http from 'node:http';
import zlib from 'node:zlib';
import request from 'supertest';
import app from '../../server/index';
import { gzipCompression } from '../../server/middleware/compression';
import { performanceCache } from '../../server/utils/performanceCache';

function createCompressionTestApp() {
  const testApp = express();
  testApp.use(gzipCompression());

  testApp.get('/json-large', (_req, res) => {
    res.json({
      success: true,
      items: Array.from({ length: 80 }, (_, idx) => ({
        id: `item_${idx}`,
        title: `Enterprise CRM Pipeline Opportunity #${idx}`,
      })),
    });
  });

  testApp.get('/json-small', (_req, res) => {
    res.json({ ok: true });
  });

  testApp.get('/stream-large', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.write('A'.repeat(600));
    res.write('B'.repeat(700));
    res.end('C'.repeat(200));
  });

  testApp.get('/stream-small', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.write('hello ');
    res.end('world');
  });

  testApp.get('/sse', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.send(`data: ${'x'.repeat(2000)}\n\n`);
  });

  testApp.get('/empty', (_req, res) => {
    res.status(204).end();
  });

  return testApp;
}

async function rawHttpGet(
  targetApp: express.Express,
  path: string,
  headers: Record<string, string>
): Promise<{ status: number; headers: http.IncomingHttpHeaders; rawBody: Buffer }> {
  return new Promise((resolve, reject) => {
    const server = targetApp.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      const req = http.get(
        { host: '127.0.0.1', port: addr.port, path, headers },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
          res.on('end', () => {
            const rawBody = Buffer.concat(chunks);
            server.close(() =>
              resolve({ status: res.statusCode || 0, headers: res.headers, rawBody })
            );
          });
        }
      );
      req.on('error', (err) => server.close(() => reject(err)));
    });
  });
}

describe('API & Middleware Suite: Gzip Compression, SLA Headers & RBAC Cache Isolation', () => {
  const compApp = createCompressionTestApp();
  let superAdminToken = '';
  let salesToken = '';

  beforeAll(async () => {
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@inboxinfotech.com',
      password: 'admin@inbox2025',
      targetRole: 'admin',
    });
    expect(adminLogin.status).toBe(200);
    superAdminToken = adminLogin.body.data.token;

    const staffLogin = await request(app).post('/api/auth/login').send({
      email: 'sales@inboxinfotech.com',
      password: 'sales@inbox2025',
      targetRole: 'user',
    });
    expect(staffLogin.status).toBe(200);
    salesToken = staffLogin.body.data.token;
  });

  it('compresses JSON payloads >= 1KB with gzip and strips Content-Length', async () => {
    const res = await rawHttpGet(compApp, '/json-large', {
      'Accept-Encoding': 'gzip, deflate',
    });

    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['vary']).toContain('Accept-Encoding');
    expect(res.headers['content-length']).toBeUndefined();

    const decompressedText = zlib.gunzipSync(res.rawBody).toString('utf8');
    const decompressed = JSON.parse(decompressedText);
    expect(decompressed.success).toBe(true);
    expect(decompressed.items).toHaveLength(80);
    expect(res.rawBody.length).toBeLessThan(decompressedText.length);
  });

  it('skips gzip compression for sub-1KB payloads while preserving Vary header', async () => {
    const res = await request(compApp)
      .get('/json-small')
      .set('Accept-Encoding', 'gzip');

    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.headers['vary']).toContain('Accept-Encoding');
    expect(res.body).toEqual({ ok: true });
  });

  it('handles chunked streaming responses >= 1KB vs < 1KB accurately', async () => {
    const large = await rawHttpGet(compApp, '/stream-large', {
      'Accept-Encoding': 'gzip',
    });

    expect(large.status).toBe(200);
    expect(large.headers['content-encoding']).toBe('gzip');
    const text = zlib.gunzipSync(large.rawBody).toString('utf8');
    expect(text).toBe('A'.repeat(600) + 'B'.repeat(700) + 'C'.repeat(200));

    const small = await request(compApp)
      .get('/stream-small')
      .set('Accept-Encoding', 'gzip');

    expect(small.status).toBe(200);
    expect(small.headers['content-encoding']).toBeUndefined();
    expect(small.text).toBe('hello world');
  });

  it('bypasses compression when Accept-Encoding omits gzip, on HEAD, 204, or SSE', async () => {
    const plain = await request(compApp)
      .get('/json-large')
      .set('Accept-Encoding', 'identity');
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body.items).toHaveLength(80);

    const headRes = await request(compApp)
      .head('/json-large')
      .set('Accept-Encoding', 'gzip');
    expect(headRes.headers['content-encoding']).toBeUndefined();

    const sseRes = await request(compApp)
      .get('/sse')
      .set('Accept-Encoding', 'gzip');
    expect(sseRes.headers['content-encoding']).toBeUndefined();

    const noContentRes = await request(compApp)
      .get('/empty')
      .set('Accept-Encoding', 'gzip');
    expect(noContentRes.status).toBe(204);
    expect(noContentRes.headers['content-encoding']).toBeUndefined();
  });

  it('prevents RBAC cache bleed on GET /api/settings/audit-logs across user tokens', async () => {
    // Warm cache with Super Admin token
    const adminRes1 = await request(app)
      .get('/api/settings/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(adminRes1.status).toBe(200);

    // Same Super Admin token receives HIT on immediate repeat
    const adminRes2 = await request(app)
      .get('/api/settings/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(adminRes2.status).toBe(200);
    expect(adminRes2.headers['x-cache']).toBe('HIT');

    // Sales Rep must NEVER receive Super Admin's cached 200 payload
    const salesRes = await request(app)
      .get('/api/settings/audit-logs')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(salesRes.status).toBe(403);

    // Unauthenticated request must return 401
    const anonRes = await request(app).get('/api/settings/audit-logs');
    expect(anonRes.status).toBe(401);
  });

  it('stamps SLA latency telemetry headers and serves gzip on live /api/health/latency', async () => {
    const res = await request(app)
      .get('/api/health/latency')
      .set('Accept-Encoding', 'gzip');

    expect(res.status).toBe(200);
    expect(res.headers['x-response-time']).toMatch(/ms$/);
    expect(['PASS (<0.3s)', 'EXCEEDED (>=0.3s)']).toContain(res.headers['x-latency-budget']);
    expect(res.headers['vary']).toContain('Accept-Encoding');
  });

  it('populates HTTP cache on the very first cold GET and clears AI/org caches synchronously on write', async () => {
    performanceCache.clearAll();

    const firstCold = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(firstCold.status).toBe(200);
    expect(firstCold.headers['x-cache']).toBe('MISS');

    // Second request immediately hits even though auth cache started cold on request #1
    const secondWarm = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(secondWarm.status).toBe(200);
    expect(secondWarm.headers['x-cache']).toBe('HIT');

    // Seed AI snapshot & prompt entries and verify a tenant mutation invalidates them synchronously
    performanceCache.set('ctx:org_inbox_01:ai_snapshot_v2', { cached: true }, 60_000);
    performanceCache.set('ctx:org_inbox_01:ai:v4:auto:test', { text: 'cached' }, 60_000);

    const writeRes = await request(app)
      .patch('/api/auth/users/usr_5')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'Sales' });
    expect(writeRes.status).toBe(200);
    expect(performanceCache.get('ctx:org_inbox_01:ai_snapshot_v2')).toBeUndefined();
    expect(performanceCache.get('ctx:org_inbox_01:ai:v4:auto:test')).toBeUndefined();
  });

  it('extracts structured CRM entities from uploaded document payloads via POST /api/ai/analyze-document', async () => {
    const res = await request(app)
      .post('/api/ai/analyze-document')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fileName: 'business-card.txt',
        mimeType: 'text/plain',
        kind: 'document',
        textContent:
          'Name: Siddharth Nair\nTitle: Director\nCompany: Zenith Robotics Pvt Ltd\nEmail: siddharth@zenithrobotics.com\nPhone: +91 98201 77889\nBudget: ₹8.5 Lakhs',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.extractedData.lead.name).toBe('Siddharth Nair');
    expect(res.body.data.extractedData.lead.email).toBe('siddharth@zenithrobotics.com');
    expect(res.body.data.extractedData.deal.value).toBe(850000);
    expect(res.body.data.text).toContain('| Recognized Field | Extracted Value |');
  });

  it('reports no CRM data extracted and leaves extractedData undefined for unrelated docs and empty images', async () => {
    const emptyImageRes = await request(app)
      .post('/api/ai/analyze-document')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fileName: 'landscape.png',
        mimeType: 'image/png',
        kind: 'image',
        prompt: 'Extract CRM lead details from this photo',
        dataUrl:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      });

    expect(emptyImageRes.status).toBe(200);
    expect(emptyImageRes.body.success).toBe(true);
    expect(emptyImageRes.body.data.extractedData).toBeUndefined();
    expect(emptyImageRes.body.data.cards).toEqual([]);
    expect(emptyImageRes.body.data.text).toContain('No CRM-related data could be fetched or extracted');

    const unrelatedDocRes = await request(app)
      .post('/api/ai/analyze-document')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fileName: 'recipe.txt',
        mimeType: 'text/plain',
        kind: 'document',
        textContent: 'Boil two cups of water, steep tea leaves for four minutes, and serve warm.',
      });

    expect(unrelatedDocRes.status).toBe(200);
    expect(unrelatedDocRes.body.data.extractedData).toBeUndefined();
    expect(unrelatedDocRes.body.data.text).toContain('No CRM-related data could be fetched or extracted');

    const partialDocRes = await request(app)
      .post('/api/ai/analyze-document')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fileName: 'partial-lead.txt',
        mimeType: 'text/plain',
        kind: 'document',
        textContent: 'Name: Meera Kapoor\nEmail: meera.kapoor@example.org',
      });

    expect(partialDocRes.status).toBe(200);
    expect(partialDocRes.body.data.extractedData.lead.name).toBe('Meera Kapoor');
    expect(partialDocRes.body.data.extractedData.lead.email).toBe('meera.kapoor@example.org');
    expect(partialDocRes.body.data.extractedData.lead.phone).toBeNull();
    expect(partialDocRes.body.data.extractedData.lead.companyName).toBeNull();
    expect(partialDocRes.body.data.extractedData.lead.estimatedValue).toBeNull();
    expect(partialDocRes.body.data.extractedData.deal).toBeNull();
    expect(partialDocRes.body.data.extractedData.task).toBeNull();
  });
});
