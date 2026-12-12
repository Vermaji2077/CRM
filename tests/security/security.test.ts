import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';

process.env.NODE_ENV = 'test';

let server: http.Server;
let baseUrl = '';
let salesToken = '';

describe('Security, RBAC & Negative Testing Suite', async () => {
  const { default: app } = await import('../../server/index');

  before(async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'sales@inboxinfotech.com',
        password: 'sales@inbox2025',
        targetRole: 'user',
      }),
    });
    const json: any = await res.json();
    salesToken = json?.data?.token || '';
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('sets defensive HTTP security headers and removes X-Powered-By', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  it('rejects unauthenticated or tampered JWT tokens with 401 Unauthorized', async () => {
    const noToken = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noToken.status, 401);

    const forgedToken = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer invalid.forged.jwt_token' },
    });
    assert.equal(forgedToken.status, 401);
  });

  it('blocks privilege escalation from Sales role to Admin/Manager endpoints (403 Forbidden)', async () => {
    assert.ok(salesToken.length > 10);

    const backdoorLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sales@inboxinfotech.com', password: 'demo1234' }),
    });
    assert.equal(backdoorLogin.status, 401);

    const usersList = await fetch(`${baseUrl}/api/auth/users`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(usersList.status, 403);

    const settingsPut = await fetch(`${baseUrl}/api/settings/organization`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ orgName: 'Hijacked Corp' }),
    });
    assert.equal(settingsPut.status, 403);

    const exportRes = await fetch(`${baseUrl}/api/settings/export/json`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(exportRes.status, 403);

    const seedRes = await fetch(`${baseUrl}/api/admin/seed`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(seedRes.status, 403);

    // Verify strict Role Permission Matrix & backend enforceMethodRbac guard
    const { ROLE_PERMISSIONS } = await import('../../src/mock/settings');
    assert.equal(ROLE_PERMISSIONS['Super Admin'].includes('leads.update'), true);
    assert.equal(ROLE_PERMISSIONS['Admin'].includes('leads.update'), true);
    assert.equal(ROLE_PERMISSIONS['Manager'].includes('leads.update'), false);
    assert.equal(ROLE_PERMISSIONS['Sales'].includes('leads.update'), false);
    assert.equal(ROLE_PERMISSIONS['Viewer'].includes('leads.create'), false);
    assert.equal(ROLE_PERMISSIONS['Manager'].includes('reports.export'), true);
    assert.equal(ROLE_PERMISSIONS['Sales'].includes('reports.export'), false);

    const { enforceMethodRbac } = await import('../../server/middleware/auth');
    const guard = enforceMethodRbac();
    let blockedStatus = 0;
    let passedNext = false;
    guard(
      { method: 'PUT', user: { role: 'Sales' } } as any,
      { status: (c: number) => ({ json: () => { blockedStatus = c; } }) } as any,
      () => { passedNext = true; }
    );
    assert.equal(blockedStatus, 403);
    assert.equal(passedNext, false);

    guard(
      { method: 'PUT', user: { role: 'Admin' } } as any,
      { status: () => ({ json: () => {} }) } as any,
      () => { passedNext = true; }
    );
    assert.equal(passedNext, true);

    const { requireRole } = await import('../../server/middleware/auth');
    const adminOnly = requireRole('Super Admin', 'Admin');
    let bulkStatus = 0;
    let bulkNext = false;
    adminOnly(
      { user: { role: 'Sales' } } as any,
      { status: (c: number) => ({ json: () => { bulkStatus = c; } }) } as any,
      () => { bulkNext = true; }
    );
    assert.equal(bulkStatus, 403);
    assert.equal(bulkNext, false);

    adminOnly(
      { user: { role: 'Admin' } } as any,
      { status: () => ({ json: () => {} }) } as any,
      () => { bulkNext = true; }
    );
    assert.equal(bulkNext, true);

    const unauthBulk = await fetch(`${baseUrl}/api/leads/recalculate-all`, {
      method: 'POST',
    });
    assert.equal(unauthBulk.status, 401);
  });

  it('enforces strong password complexity on registration', async () => {
    const weakRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Weak User',
        email: 'weak@example.com',
        password: 'password123',
      }),
    });
    assert.equal(weakRes.status, 400);
  });

  it('never leaks API keys in /api/ai/providers responses and rejects arbitrary untrusted X-Organization-Id values', async () => {
    const provRes = await fetch(`${baseUrl}/api/ai/providers`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    const text = await provRes.text();
    assert.equal(text.includes('gsk_'), false);

    const spoofOrgRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${salesToken}`,
        'X-Organization-Id': '../../etc/passwd',
      },
    });
    const json: any = await spoofOrgRes.json();
    assert.equal(spoofOrgRes.status, 200);
    assert.notEqual(json.data.organizationId, '../../etc/passwd');
  });

  it('rejects whitespace in login passwords and enforces rate limiting on repeated login attempts', async () => {
    const spaceRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'space_probe@example.com',
        password: '   ',
      }),
    });
    assert.equal(spaceRes.status, 400);

    for (let i = 0; i < 5; i++) {
      const attempt = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ratelimit_probe@example.com',
          password: 'WrongPassword1!',
        }),
      });
      assert.equal(attempt.status, 401);
    }

    const blocked = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'ratelimit_probe@example.com',
        password: 'WrongPassword1!',
      }),
    });
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get('retry-after'));
  });
});
