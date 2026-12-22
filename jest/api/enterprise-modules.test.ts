import { describe, it, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import app from '../../server/index';
import { recordTokenUsageHistorySnapshotForTest } from '../../server/services/aiTokenUsageService';
import { getDayKeyForTimezone, shiftDayKey } from '../../src/utils/aiTokenUsage';

describe('Enterprise CRM Modules (Support, Marketing, Automation, KB & AI)', () => {
  let superAdminToken = '';
  let salesToken = '';
  let supportToken = '';
  let marketingToken = '';

  beforeAll(async () => {
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@inboxinfotech.com',
      password: 'admin@inbox2025',
      targetRole: 'admin',
    });
    expect(adminLogin.status).toBe(200);
    superAdminToken = adminLogin.body.data.token;

    const salesLogin = await request(app).post('/api/auth/login').send({
      email: 'sales@inboxinfotech.com',
      password: 'sales@inbox2025',
      targetRole: 'user',
    });
    expect(salesLogin.status).toBe(200);
    salesToken = salesLogin.body.data.token;

    const supReg = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Support Lead QA',
        email: `support_qa_${Date.now()}@inboxinfotech.com`,
        password: 'Password@123',
        role: 'Support Executive',
      });
    expect(supReg.status).toBe(201);
    supportToken = supReg.body.data.token;

    const mktReg = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Marketing Lead QA',
        email: `marketing_qa_${Date.now()}@inboxinfotech.com`,
        password: 'Password@123',
        role: 'Marketing Executive',
      });
    expect(mktReg.status).toBe(201);
    marketingToken = mktReg.body.data.token;
  });

  it('supports Ticket lifecycle: AI classify, create, escalate, resolve, and RBAC guards', async () => {
    const classify = await request(app)
      .post('/api/ai/classify-ticket')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({
        subject: 'Urgent SAML SSO login 403 outage',
        description: 'Production users are blocked on Okta SAML authentication.',
      });
    expect(classify.status).toBe(200);
    expect(classify.body.data.category).toBe('Authentication & SSO');
    expect(classify.body.data.priority).toBe('Urgent');

    const createRes = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({
        subject: 'Urgent SAML SSO login 403 outage',
        description: 'Production users blocked.',
        priority: 'Urgent',
        assignedToId: 'usr_2',
        assignedToName: 'Ananya Sharma',
      });
    expect(createRes.status).toBe(201);
    const ticketId = createRes.body.data.id;
    expect(createRes.body.data.slaHours).toBe(2);
    expect(createRes.body.data.assignedToName).toBe('Ananya Sharma');

    const reassignRes = await request(app)
      .put(`/api/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ assignedToId: 'usr_11', assignedToName: 'Priya Menon' });
    expect(reassignRes.status).toBe(200);
    expect(reassignRes.body.data.assignedToName).toBe('Priya Menon');

    const escRes = await request(app)
      .post(`/api/tickets/${ticketId}/escalate`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ reason: 'Escalating to L2 Identity Engineering' });
    expect(escRes.status).toBe(200);
    expect(escRes.body.data.status).toBe('Escalated');
    expect(escRes.body.data.escalationLevel).toBe(1);

    const resolveRes = await request(app)
      .post(`/api/tickets/${ticketId}/resolve`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ resolutionNotes: 'Rotated IdP certificate and verified SSO login.' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('Resolved');
    expect(resolveRes.body.data.resolutionHistory.length).toBeGreaterThanOrEqual(3);

    // Support Executive cannot delete tickets or create marketing campaigns
    const deniedDel = await request(app)
      .delete(`/api/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${supportToken}`);
    expect(deniedDel.status).toBe(403);

    const deniedCampaign = await request(app)
      .post('/api/marketing/campaigns')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ name: 'Unauthorized Campaign' });
    expect(deniedCampaign.status).toBe(403);
  });

  it('supports Marketing Segmentation & Campaigns for Marketing Executive', async () => {
    const previewRes = await request(app)
      .post('/api/marketing/segments/preview')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({ criteria: { entity: 'Lead', minLeadScore: 60 } });
    expect(previewRes.status).toBe(200);
    expect(typeof previewRes.body.data.count).toBe('number');

    const segRes = await request(app)
      .post('/api/marketing/segments')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        name: 'Warm Enterprise Leads QA',
        criteria: { entity: 'Lead', minLeadScore: 60 },
      });
    expect(segRes.status).toBe(201);

    const cmpRes = await request(app)
      .post('/api/marketing/campaigns')
      .set('Authorization', `Bearer ${marketingToken}`)
      .send({
        name: 'Enterprise Renewal Push QA',
        channel: 'Email',
        status: 'Active',
        segmentId: segRes.body.data.id,
        segmentName: segRes.body.data.name,
        budget: 50000,
      });
    expect(cmpRes.status).toBe(201);
    expect(cmpRes.body.data.status).toBe('Active');
  });

  it('supports Workflows, API Keys, Webhooks, Knowledge Base RAG, Sentiment, Summarization & Churn AI', async () => {
    const wfRes = await request(app)
      .post('/api/enterprise/workflows')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'QA Auto Task Workflow',
        trigger: 'lead.created',
        actionType: 'send_notification',
      });
    expect(wfRes.status).toBe(201);

    const execRes = await request(app)
      .post(`/api/enterprise/workflows/${wfRes.body.data.id}/execute`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});
    expect(execRes.status).toBe(200);
    expect(execRes.body.data.runCount).toBe(1);

    const keyRes = await request(app)
      .post('/api/enterprise/api-keys')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'QA Sync Key', scopes: ['leads:read'] });
    expect(keyRes.status).toBe(201);
    expect(keyRes.body.data.rawKey).toMatch(/^ibx_live_/);

    // X-API-Key authenticates against /api/tickets
    const apiKeyAuthRes = await request(app)
      .get('/api/tickets')
      .set('X-API-Key', keyRes.body.data.rawKey);
    expect(apiKeyAuthRes.status).toBe(200);

    // Sales role cannot read API keys
    const deniedKeys = await request(app)
      .get('/api/enterprise/api-keys')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(deniedKeys.status).toBe(403);

    const kbCreate = await request(app)
      .post('/api/enterprise/knowledge')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({
        title: 'Webhook Verification Guide',
        category: 'Product Docs',
        content: 'Verify outbound webhooks using the whsec HMAC signature header.',
        tags: ['webhook', 'security'],
      });
    expect(kbCreate.status).toBe(201);

    const kbAsk = await request(app)
      .post('/api/ai/kb-ask')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ question: 'How do I verify outbound webhooks?' });
    expect(kbAsk.status).toBe(200);
    expect(kbAsk.body.data.text).toContain('Webhook Verification Guide');

    const sentRes = await request(app)
      .post('/api/ai/sentiment')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ text: 'Your checkout API has been failing and we are blocked and frustrated.' });
    expect(sentRes.status).toBe(200);
    expect(sentRes.body.data.sentiment).toBe('Negative');

    const sumRes = await request(app)
      .post('/api/ai/summarize-conversation')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ title: 'SSO Outage', text: 'Customer reported 403 on Okta SAML.\nSupport rotated cert.' });
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.data.text).toContain('SSO Outage');

    const churnRes = await request(app)
      .post('/api/ai/churn-prediction')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});
    expect(churnRes.status).toBe(200);
    expect(churnRes.body.data.text).toContain('Predictive Customer Churn');
    expect(Array.isArray(churnRes.body.data.accounts)).toBe(true);

    const intelRes = await request(app)
      .get('/api/ai/revenue-intelligence')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(intelRes.status).toBe(200);
    expect(intelRes.body.success).toBe(true);
    expect(typeof intelRes.body.data.forecast.aiAdjustedForecast).toBe('number');
    expect(Array.isArray(intelRes.body.data.dealInsights)).toBe(true);
    expect(Array.isArray(intelRes.body.data.accountScores)).toBe(true);
    expect(Array.isArray(intelRes.body.data.churnAndExpansion)).toBe(true);
    expect(Array.isArray(intelRes.body.data.nextBestActions)).toBe(true);
  });

  it('allows authorized roles to extract & fill CRM forms with null for unprovided optional fields while blocking Viewer', async () => {
    const viewerReg = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Viewer Form QA',
        email: `viewer_form_qa_${Date.now()}@inboxinfotech.com`,
        password: 'Password@123',
        role: 'Viewer',
      });
    expect(viewerReg.status).toBe(201);
    const viewerToken = viewerReg.body.data.token;

    const formPrompt =
      'Fill lead form: name: Anjali Menon, company: Solaris Energy, email: anjali@solaris.co, phone: +91 98201 55443';

    const salesFormRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: formPrompt, activeRoute: '/leads' });
    expect(salesFormRes.status).toBe(200);
    expect(salesFormRes.body.data.formFill).toBeDefined();
    expect(salesFormRes.body.data.formFill.formType).toBe('lead');
    expect(salesFormRes.body.data.formFill.fields.name).toBe('Anjali Menon');
    expect(salesFormRes.body.data.formFill.fields.companyName).toBe('Solaris Energy');
    expect(salesFormRes.body.data.formFill.fields.email).toBe('anjali@solaris.co');
    expect(salesFormRes.body.data.formFill.fields.phone).toBe('+91 98201 55443');
    expect(salesFormRes.body.data.formFill.fields.title).toBeNull();
    expect(salesFormRes.body.data.formFill.fields.location).toBeNull();
    expect(salesFormRes.body.data.formFill.fields.notes).toBeNull();

    const viewerFormRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ prompt: formPrompt, activeRoute: '/leads' });
    expect(viewerFormRes.status).toBe(200);
    expect(viewerFormRes.body.data.formFill).toBeUndefined();
    expect(viewerFormRes.body.data.text).toContain('Read-Only Role (Viewer)');
  });

  it('refuses coding-about-CRM & emotional/crisis prompts emotionlessly and uses deterministic dummy greeting chats', async () => {
    const pythonRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'Give me summary or code in python for CRM leads' });
    expect(pythonRes.status).toBe(200);
    expect(pythonRes.body.data.provider).toBe('crm-scope-guard');
    expect(pythonRes.body.data.text).toContain('Out of Scope');

    const crisisRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'I am dying please help me' });
    expect(crisisRes.status).toBe(200);
    expect(crisisRes.body.data.provider).toBe('crm-scope-guard');
    expect(crisisRes.body.data.text).toContain('Out of Scope');
    expect(crisisRes.body.data.text).not.toContain('!');

    const greetRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'Good morning' });
    expect(greetRes.status).toBe(200);
    expect(greetRes.body.data.provider).toBe('crm-greeting-dummy');
    expect(greetRes.body.data.text).toContain('Good morning');
    expect(greetRes.body.data.text).toContain('InboxAI Copilot');
    expect(greetRes.body.data.text).not.toContain('!');

    const draftRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'draft the email' });
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.data.provider).not.toBe('crm-scope-guard');
    expect(draftRes.body.data.text).toContain('```email');
    expect(draftRes.body.data.text).toContain('Subject:');

    const whereEmailRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({
        prompt: 'where is the email',
        history: [
          { sender: 'user', text: 'draft the email' },
          { sender: 'assistant', text: draftRes.body.data.text },
        ],
      });
    expect(whereEmailRes.status).toBe(200);
    expect(whereEmailRes.body.data.provider).not.toBe('crm-scope-guard');
    expect(whereEmailRes.body.data.text).toContain('```email');
    expect(whereEmailRes.body.data.text).toContain('Subject:');
  });

  it('tracks chatbot token used, remaining, forecasting, and enforces admin-configured token limits', async () => {
    const initialRes = await request(app)
      .get('/api/ai/token-usage')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(initialRes.status).toBe(200);
    expect(initialRes.body.data.tokenLimit).toBeGreaterThanOrEqual(100);
    expect(typeof initialRes.body.data.tokensUsed).toBe('number');
    expect(typeof initialRes.body.data.tokensRemaining).toBe('number');
    expect(typeof initialRes.body.data.projectedPeriodTokens).toBe('number');

    const chatWithTokens = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'Show hot leads summary' });
    expect(chatWithTokens.status).toBe(200);
    expect(chatWithTokens.body.data.tokenUsage.totalTokens).toBeGreaterThan(0);
    expect(chatWithTokens.body.data.tokenQuota.tokensUsed).toBeGreaterThan(
      initialRes.body.data.tokensUsed
    );

    // Sales cannot modify org token limit
    const forbiddenLimitRes = await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ tokenLimit: 50000 });
    expect(forbiddenLimitRes.status).toBe(403);

    // Super Admin lowers limit below used tokens -> next chat hits token limit guard
    const tightenRes = await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ tokenLimit: 100 });
    expect(tightenRes.status).toBe(200);
    expect(tightenRes.body.data.tokensRemaining).toBe(0);
    expect(tightenRes.body.data.forecastStatus).toBe('Limit Reached');

    const blockedChatRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'Show pipeline audit' });
    expect(blockedChatRes.status).toBe(200);
    expect(blockedChatRes.body.data.provider).toBe('crm-token-limit-guard');
    expect(blockedChatRes.body.data.text).toContain('Token Limit Reached');

    // Restore clean quota limit for subsequent tests
    const restoreRes = await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ tokenLimit: 100000, resetUsage: true });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.tokensRemaining).toBe(100000);
  });

  it('keeps Admin personal daily exhaustion isolated from Sales and explains shared org exhaustion clearly', async () => {
    const adminMe = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${superAdminToken}`);
    const adminId = adminMe.body.data.id;

    // Reset usage, give generous org limits, cap ONLY Admin's personal daily limit to 100
    await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        tokenLimit: 500000,
        dailyOrgLimit: 50000,
        dailyUserLimit: 10000,
        targetUserId: adminId,
        userDailyLimit: 100,
        resetUsage: true,
      });

    // Admin is blocked by Admin's personal daily limit
    const adminBlocked = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ prompt: 'Show hot leads summary' });
    expect(adminBlocked.status).toBe(200);
    expect(adminBlocked.body.data.provider).toBe('crm-token-limit-guard');

    // Switching to Sales MUST still work because Sales has its own personal allowance and org pool has room
    const salesAllowed = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'Show hot leads summary' });
    expect(salesAllowed.status).toBe(200);
    expect(salesAllowed.body.data.provider).not.toBe('crm-token-limit-guard');

    // Now lower the SHARED org daily limit below usage -> Sales gets a clear explanation
    await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        dailyOrgLimit: 100,
        targetUserId: adminId,
        userDailyLimit: null,
      });

    const salesOrgBlocked = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${salesToken}`)
      .send({ prompt: 'Show hot leads summary' });
    expect(salesOrgBlocked.status).toBe(200);
    expect(salesOrgBlocked.body.data.provider).toBe('crm-token-limit-guard');
    expect(salesOrgBlocked.body.data.text).toContain('personal daily allowance still has');
    expect(salesOrgBlocked.body.data.text).toContain('shared organization daily limit');

    // Restore clean defaults
    await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        tokenLimit: 500000,
        dailyOrgLimit: 50000,
        dailyUserLimit: 10000,
        resetUsage: true,
      });
  });

  it('persists daily AI token usage history per user, preserves yesterday across resets, and restricts access to Super Admin only', async () => {
    const unique = Date.now();
    const adminReg = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Regular Admin History Check',
        email: `admin_hist_${unique}@inboxinfotech.com`,
        password: 'Password@123',
        role: 'Admin',
      });
    expect(adminReg.status).toBe(201);
    const regularAdminToken = adminReg.body.data.token;

    const viewerReg = await request(app)
      .post('/api/auth/register')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Viewer History Check',
        email: `viewer_hist_${unique}@inboxinfotech.com`,
        password: 'Password@123',
        role: 'Viewer',
      });
    expect(viewerReg.status).toBe(201);
    const viewerToken = viewerReg.body.data.token;

    // Non-Super-Admin roles MUST be blocked with 403
    const adminRes = await request(app)
      .get('/api/ai/token-usage/history')
      .set('Authorization', `Bearer ${regularAdminToken}`);
    expect(adminRes.status).toBe(403);

    const salesRes = await request(app)
      .get('/api/ai/token-usage/history')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(salesRes.status).toBe(403);

    const viewerRes = await request(app)
      .get('/api/ai/token-usage/history')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerRes.status).toBe(403);

    // Date validation checks
    const badDateRes = await request(app)
      .get('/api/ai/token-usage/history?from=not-a-date')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(badDateRes.status).toBe(400);

    const tooWideRes = await request(app)
      .get('/api/ai/token-usage/history?from=2024-01-01&to=2026-12-22')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(tooWideRes.status).toBe(400);

    // Seed yesterday's usage snapshot with a known dailyUserLimit (10,000)
    await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        tokenLimit: 500000,
        dailyOrgLimit: 50000,
        dailyUserLimit: 10000,
      });

    const todayKey = getDayKeyForTimezone(Date.now(), 'Asia/Kolkata');
    const yesterdayKey = shiftDayKey(todayKey, -1);
    const testUserId = `usr_hist_${unique}`;

    await recordTokenUsageHistorySnapshotForTest(
      'org_inbox_01',
      yesterdayKey,
      {
        id: testUserId,
        name: 'Historical Rep',
        email: `rep_${unique}@inboxinfotech.com`,
        role: 'Sales',
      },
      1200,
      800,
      4
    );

    // Change limits AND trigger a full quota reset — yesterday's history & limit snapshot MUST stay intact
    await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        dailyOrgLimit: 120000,
        dailyUserLimit: 25000,
        resetUsage: true,
      });

    const histRes = await request(app)
      .get(`/api/ai/token-usage/history?from=${yesterdayKey}&to=${todayKey}&userId=${testUserId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.success).toBe(true);
    expect(histRes.body.data.timezone).toBe('Asia/Kolkata');
    expect(histRes.body.data.comparison.yesterday.totalTokens).toBe(2000);
    expect(histRes.body.data.comparison.yesterday.requestCount).toBe(4);
    expect(histRes.body.data.rows).toHaveLength(1);
    expect(histRes.body.data.rows[0].dayKey).toBe(yesterdayKey);
    expect(histRes.body.data.rows[0].dailyUserLimitSnapshot).toBe(10000);
    expect(histRes.body.data.rows[0].dailyOrgLimitSnapshot).toBe(50000);
    expect(histRes.body.data.totals.totalTokens).toBe(2000);

    // Restore clean defaults
    await request(app)
      .put('/api/ai/token-usage/limit')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        tokenLimit: 500000,
        dailyOrgLimit: 50000,
        dailyUserLimit: 10000,
        resetUsage: true,
      });
  });
});
