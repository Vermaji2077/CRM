import { describe, it, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import app from '../../server/index';
import { config } from '../../server/config';

describe('API Contract & Integration Suite (Supertest)', () => {
  let superAdminToken = '';
  let opsAdminToken = '';
  let salesToken = '';

  beforeAll(async () => {
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@inboxinfotech.com',
      password: 'admin@inbox2025',
      targetRole: 'admin',
    });
    expect(adminLogin.status).toBe(200);
    superAdminToken = adminLogin.body.data.token;

    const opsLogin = await request(app).post('/api/auth/login').send({
      email: 'ananya@inboxinfotech.com',
      password: 'admin@inbox2025',
      targetRole: 'admin',
    });
    expect(opsLogin.status).toBe(200);
    opsAdminToken = opsLogin.body.data.token;

    const staffLogin = await request(app).post('/api/auth/login').send({
      email: 'sales@inboxinfotech.com',
      password: 'sales@inbox2025',
      targetRole: 'user',
    });
    expect(staffLogin.status).toBe(200);
    salesToken = staffLogin.body.data.token;
  });

  it('serves /api/health and /api/health/latency with Inbox SLA telemetry', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-response-time']).toBeDefined();

    const unauthLatRes = await request(app).get('/api/health/latency');
    expect(unauthLatRes.status).toBe(401);

    const latRes = await request(app)
      .get('/api/health/latency')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(latRes.status).toBe(200);
    expect(latRes.body.success).toBe(true);
    expect(latRes.body.data.totalCalls).toBeGreaterThanOrEqual(1);
  });

  it('serves public workspace options on GET /api/auth/organizations for registration', async () => {
    const res = await request(app).get('/api/auth/organizations');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.some((o: any) => o.id === 'org_inbox_01')).toBe(true);
  });

  it('enforces Admin vs Staff login tabs strictly on POST /api/auth/login', async () => {
    const staffOnAdminTab = await request(app).post('/api/auth/login').send({
      email: 'sales@inboxinfotech.com',
      password: 'sales@inbox2025',
      targetRole: 'admin',
    });
    expect(staffOnAdminTab.status).toBe(403);

    const adminOnStaffTab = await request(app).post('/api/auth/login').send({
      email: 'admin@inboxinfotech.com',
      password: 'admin@inbox2025',
      targetRole: 'user',
    });
    expect(adminOnStaffTab.status).toBe(403);
  });

  it('allows Super Admin to switch organizations while keeping Admin/Sales locked to home tenant', async () => {
    const superSwitched = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', 'org_apex_02');
    expect(superSwitched.status).toBe(200);
    expect(superSwitched.body.data.organizationId).toBe('org_apex_02');

    const adminAttemptSwitch = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .set('X-Organization-Id', 'org_apex_02');
    expect(adminAttemptSwitch.status).toBe(200);
    expect(adminAttemptSwitch.body.data.organizationId).toBe('org_inbox_01');
  });

  it('persists role & status changes via PATCH /api/auth/users/:id and clears cached lookups', async () => {
    const patchRes = await request(app)
      .patch('/api/auth/users/usr_5')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'Manager', status: 'Active' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.role).toBe('Manager');

    const listRes = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(listRes.status).toBe(200);
    const pooja = listRes.body.data.find((u: any) => u.id === 'usr_5');
    expect(pooja.role).toBe('Manager');

    // Protect .env SUPER_ADMIN_EMAILS account from downgrade
    const protectedRes = await request(app)
      .patch('/api/auth/users/usr_1')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'Viewer' });
    expect(protectedRes.status).toBe(400);

    // Protect current user from deactivating themselves
    const selfDeactivate = await request(app)
      .patch('/api/auth/users/usr_1')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'Inactive' });
    expect(selfDeactivate.status).toBe(400);

    // Toggle another user Inactive -> Active and verify persistence
    const deactivate = await request(app)
      .patch('/api/auth/users/usr_5')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'Inactive' });
    expect(deactivate.status).toBe(200);
    expect(deactivate.body.data.status).toBe('Inactive');

    const reactivate = await request(app)
      .patch('/api/auth/users/usr_5')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'Active', role: 'Sales' });
    expect(reactivate.status).toBe(200);
    expect(reactivate.body.data.status).toBe('Active');
  });

  it('registers new employee via Super Admin and isolates returned /api/auth/users list', async () => {
    const uniqueEmail = `qa_emp_${Date.now()}@inboxinfotech.com`;
    const reg = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'QA Engineer',
        email: uniqueEmail,
        password: 'Password@123',
        role: 'Manager',
        department: 'Quality Assurance',
      });
    expect(reg.status).toBe(201);
    expect(reg.body.data.user.email).toBe(uniqueEmail);
    expect(reg.body.data.user.role).toBe('Manager');

    const dup = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'QA Duplicate',
        email: uniqueEmail,
        password: 'Password@123',
      });
    expect(dup.status).toBe(409);

    // Super Admin cannot delete self / Super Admin account, but can delete created employee
    const selfDel = await request(app)
      .delete('/api/auth/users/usr_1')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(selfDel.status).toBe(400);

    const createdUserId = reg.body.data.user.id;
    const delRes = await request(app)
      .delete(`/api/auth/users/${createdUserId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.id).toBe(createdUserId);

    const afterDelList = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(afterDelList.body.data.some((u: any) => u.id === createdUserId)).toBe(false);
  });

  it('populates Security & Audit Event Stream with baseline and live mutations', async () => {
    const auditRes = await request(app)
      .get('/api/settings/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`);

    expect(auditRes.status).toBe(200);
    expect(auditRes.body.success).toBe(true);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(6);
    expect(auditRes.body.data[0].action).toBeTruthy();

    const deniedAudit = await request(app)
      .get('/api/settings/audit-logs')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(deniedAudit.status).toBe(403);
  });

  it('returns Markdown tables and enforces CRM guardrails on /api/ai endpoints', async () => {
    const leadsChat = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Latency-Mode', 'instant')
      .send({
        prompt: 'Summarize hot leads in a table',
        context: {
          organizationName: 'Inbox Infotech Pvt. Ltd.',
          currency: 'INR ₹',
          activePipelineValue: 1200000,
          hotLeads: [
            {
              id: 'l_1',
              name: 'Aarav Mehta',
              companyName: 'Vertex Labs',
              leadScore: 91,
              status: 'Qualified',
              source: 'Referral',
              estimatedValue: 650000,
            },
          ],
        },
      });

    expect(leadsChat.status).toBe(200);
    expect(leadsChat.body.data.text).toContain('| Lead |');

    const offTopic = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ prompt: 'Write a quick sort algorithm in Python' });

    expect(offTopic.status).toBe(200);
    expect(offTopic.body.data.provider).toBe('crm-scope-guard');
  });

  it('queues public registration requests for Super Admin approval when public registration is disabled', async () => {
    const prevAllow = config.allowPublicRegistration;
    config.allowPublicRegistration = false;
    const unique = Date.now();
    const applicantEmail = `applicant_${unique}@inboxinfotech.com`;
    const applicantPassword = 'Password@123';
    const rejectEmail = `reject_${unique}@inboxinfotech.com`;

    try {
      // 1) Unauthenticated registration creates a Pending request (202), NO token, NO cookie
      const submitRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Pending Applicant',
          email: applicantEmail,
          password: applicantPassword,
          department: 'Sales',
          organizationId: 'org_inbox_01',
        });
      expect(submitRes.status).toBe(202);
      expect(submitRes.body.data.pendingApproval).toBe(true);
      expect(submitRes.body.data.token).toBeUndefined();
      expect(submitRes.body.data.request.passwordHash).toBeUndefined();
      const requestId = submitRes.body.data.request.id;

      // 2) Duplicate pending request is rejected with 409
      const dupRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Pending Applicant',
          email: applicantEmail,
          password: applicantPassword,
          organizationId: 'org_inbox_01',
        });
      expect(dupRes.status).toBe(409);

      // 3) Regular Admin, Sales & Viewer cannot list/approve/reject registration requests
      const adminUserRes = await request(app)
        .post('/api/auth/register')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Regular Admin Gate QA',
          email: `regadmin_gate_${unique}@inboxinfotech.com`,
          password: 'Password@123',
          role: 'Admin',
        });
      expect(adminUserRes.status).toBe(201);
      const regularAdminToken = adminUserRes.body.data.token;

      const listForbidden = await request(app)
        .get('/api/auth/registration-requests')
        .set('Authorization', `Bearer ${regularAdminToken}`);
      expect(listForbidden.status).toBe(403);

      const salesForbidden = await request(app)
        .get('/api/auth/registration-requests')
        .set('Authorization', `Bearer ${salesToken}`);
      expect(salesForbidden.status).toBe(403);

      const approveForbidden = await request(app)
        .post(`/api/auth/registration-requests/${requestId}/approve`)
        .set('Authorization', `Bearer ${regularAdminToken}`)
        .send({ role: 'Sales' });
      expect(approveForbidden.status).toBe(403);

      // 4) Super Admin sees request without passwordHash and approves as Manager
      const listRes = await request(app)
        .get('/api/auth/registration-requests?status=Pending')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(listRes.status).toBe(200);
      const found = listRes.body.data.find((r: any) => r.id === requestId);
      expect(found).toBeDefined();
      expect(found.passwordHash).toBeUndefined();

      // 4a) Pending count & private Super Admin bell notification
      const countForbidden = await request(app)
        .get('/api/auth/registration-requests/count')
        .set('Authorization', `Bearer ${regularAdminToken}`);
      expect(countForbidden.status).toBe(403);

      const countRes = await request(app)
        .get('/api/auth/registration-requests/count')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(countRes.status).toBe(200);
      expect(countRes.body.data.pendingCount).toBeGreaterThanOrEqual(1);

      const superAdminNotifs = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(superAdminNotifs.status).toBe(200);
      expect(
        superAdminNotifs.body.data.some((n: any) => String(n.title).includes('New Registration Request: Pending Applicant'))
      ).toBe(true);

      const salesNotifs = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${salesToken}`);
      expect(salesNotifs.status).toBe(200);
      expect(
        salesNotifs.body.data.some((n: any) => String(n.title).includes('New Registration Request: Pending Applicant'))
      ).toBe(false);

      const approveRes = await request(app)
        .post(`/api/auth/registration-requests/${requestId}/approve`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ role: 'Manager' });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.user.role).toBe('Manager');

      // 5) Approved applicant can now sign in with submitted password
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: applicantEmail, password: applicantPassword });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.role).toBe('Manager');

      // 6) Reject flow blocks login
      const submitRejectRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Rejected Applicant',
          email: rejectEmail,
          password: applicantPassword,
          organizationId: 'org_inbox_01',
        });
      expect(submitRejectRes.status).toBe(202);
      const rejectId = submitRejectRes.body.data.request.id;

      const rejectRes = await request(app)
        .post(`/api/auth/registration-requests/${rejectId}/reject`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ note: 'Unrecognized email domain' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('Rejected');

      const rejectedLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: rejectEmail, password: applicantPassword });
      expect(rejectedLogin.status).toBe(401);
    } finally {
      config.allowPublicRegistration = prevAllow;
    }
  });

  it('runs real backend integrity verification checks and enforces Admin/Super Admin access', async () => {
    const salesDenied = await request(app)
      .post('/api/settings/audit-logs/verify-integrity')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(salesDenied.status).toBe(403);

    const verifyRes = await request(app)
      .post('/api/settings/audit-logs/verify-integrity')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(['PASS', 'WARN']).toContain(verifyRes.body.data.overallStatus);
    expect(Array.isArray(verifyRes.body.data.checks)).toBe(true);
    const ids = verifyRes.body.data.checks.map((c: any) => c.id);
    expect(ids).toContain('audit_stream');
    expect(ids).toContain('users_rbac');
    expect(ids).toContain('org_links');
    expect(ids).toContain('ai_token_reconciliation');
    expect(ids).toContain('registration_queue');
  });
});
