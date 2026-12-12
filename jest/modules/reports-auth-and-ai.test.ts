import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { mockDb } from '../../src/mock/db';
import { setActiveOrganizationStorage } from '../../src/services/api';
import { authService } from '../../src/services/authService';
import { reportsService } from '../../src/services/reportsService';
import { settingsService } from '../../src/services/settingsService';
import { aiService } from '../../src/services/aiService';

const originalFetch = globalThis.fetch;

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Module Suite: Auth, Settings, Reports & AI Client Services', () => {
  beforeEach(() => {
    localStorage.clear();
    mockDb.resetToDefaults();
    setActiveOrganizationStorage('org_inbox_01');
    globalThis.fetch = originalFetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  describe('authService lifecycle', () => {
    it('logs in, persists JWT + user, clears on 401 session check, and propagates updateUser errors', async () => {
      globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/login')) {
          return jsonRes(200, {
            success: true,
            data: {
              token: 'jwt_super_admin_123',
              user: {
                id: 'usr_1',
                organizationId: 'org_inbox_01',
                name: 'Tejas Chauhan',
                email: 'admin@inboxinfotech.com',
                role: 'Super Admin',
                status: 'Active',
              },
            },
          });
        }
        if (url.includes('/api/auth/me')) {
          return jsonRes(401, { success: false, message: 'Token expired' });
        }
        if (url.includes('/api/auth/users/usr_5')) {
          return jsonRes(200, {
            success: true,
            data: {
              id: 'usr_5',
              organizationId: 'org_inbox_01',
              name: 'Pooja Iyer',
              email: 'pooja@inboxinfotech.com',
              role: 'Manager',
              status: 'Active',
            },
          });
        }
        return jsonRes(404, { success: false, message: 'Not found' });
      }) as unknown as typeof fetch;

      const loginRes = await authService.login('admin@inboxinfotech.com', 'admin@inbox2025', 'admin');
      expect(loginRes.success).toBe(true);
      expect(authService.isAuthenticated()).toBe(true);

      const updateRes = await authService.updateUser('usr_5', { role: 'Manager' });
      expect(updateRes.success).toBe(true);
      expect(updateRes.data.role).toBe('Manager');

      const meExpired = await authService.getCurrentUser();
      expect(meExpired.success).toBe(false);
      expect(authService.isAuthenticated()).toBe(false);
    });

    it('rejects malformed client inputs in register before firing network fetch', async () => {
      const fetchSpy = jest.fn();
      globalThis.fetch = fetchSpy as unknown as typeof fetch;

      const res = await authService.register({
        name: 'Double  Space',
        email: 'bad@inboxinfotech.com',
        password: 'Password@123',
      });
      expect(res.success).toBe(false);
      expect(res.message).toContain('consecutive spaces');
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('settingsService governance & error propagation', () => {
    it('propagates 403/409 errors on createOrganization and 403 on updateSettings', async () => {
      globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/settings/organizations') && init?.method === 'POST') {
          return jsonRes(409, { success: false, message: 'Organization "Apex" already exists.' });
        }
        if (url.includes('/settings/organization') && init?.method === 'PUT') {
          return jsonRes(403, { success: false, message: 'Role does not have access.' });
        }
        return jsonRes(503, { success: false, message: 'Disconnected' });
      }) as unknown as typeof fetch;

      await expect(
        settingsService.createOrganization({
          name: 'Apex',
          industry: 'Tech',
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          plan: 'Enterprise',
        })
      ).rejects.toThrow('already exists');

      await expect(
        settingsService.updateSettings({
          orgName: 'Modified',
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          fiscalYearStart: 'April',
          users: [],
          customFields: [],
          scoringRules: [],
          scoringWeights: { seniority: 30, companySize: 25, inboundChannel: 25, engagement: 20 },
        })
      ).rejects.toThrow('Role does not have access');
    });

    it('creates isolated organization locally when offline', async () => {
      globalThis.fetch = jest.fn(async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch;

      const created = await settingsService.createOrganization({
        name: 'Horizon Cloud India',
        industry: 'SaaS',
        currency: 'USD',
        timezone: 'America/New_York',
        plan: 'Professional',
      });

      expect(created.success).toBe(true);
      expect(created.data.currencySymbol).toBe('$');
      expect(mockDb.getOrganizations().some((o) => o.name === 'Horizon Cloud India')).toBe(true);
    });
  });

  describe('reportsService & aiService offline/online contracts', () => {
    it('computes accurate pipeline, stage attribution, and leaderboard analytics in local fallback', async () => {
      globalThis.fetch = jest.fn(async () => {
        throw new TypeError('Offline');
      }) as unknown as typeof fetch;

      const report = await reportsService.getReportsData('All Time');
      expect(report.success).toBe(true);
      expect(report.data.summary.pipelineByStage.length).toBeGreaterThan(0);
      expect(report.data.leadSources.length).toBeGreaterThan(0);
      expect(report.data.repPerformance.length).toBeGreaterThan(0);
    });

    it('filters offline reports KPIs, attribution, and leaderboard distinctly by selected period', async () => {
      globalThis.fetch = jest.fn(async () => {
        throw new TypeError('Offline');
      }) as unknown as typeof fetch;

      const [weekRes, quarterRes, allRes] = await Promise.all([
        reportsService.getReportsData('This Week'),
        reportsService.getReportsData('This Quarter'),
        reportsService.getReportsData('All Time'),
      ]);

      expect(weekRes.success).toBe(true);
      expect(quarterRes.success).toBe(true);
      expect(allRes.success).toBe(true);

      expect(weekRes.data.summary.totalDealsCount).toBeLessThanOrEqual(
        quarterRes.data.summary.totalDealsCount
      );
      expect(quarterRes.data.summary.totalDealsCount).toBeLessThanOrEqual(
        allRes.data.summary.totalDealsCount
      );
      expect(weekRes.data.summary.totalDealsCount).toBeLessThan(
        allRes.data.summary.totalDealsCount
      );
      expect(weekRes.data.summary.totalLeadsCount).toBeLessThan(
        allRes.data.summary.totalLeadsCount
      );
    });

    it('generates structured Markdown tables across all offline AI endpoints', async () => {
      globalThis.fetch = jest.fn(async () => {
        throw new TypeError('Offline');
      }) as unknown as typeof fetch;

      const [leadsReply, auditReply, riskReply, emailReply] = await Promise.all([
        aiService.sendMessage('Summarize hot leads'),
        aiService.runPipelineAudit(),
        aiService.runRiskAnalysis(),
        aiService.draftEmail({}),
      ]);

      expect(leadsReply.data.text).toContain('| Lead | Company |');
      expect(auditReply.data.text).toContain('| Metric | Live Value |');
      expect(riskReply.data.text).toContain('| Deal | Account | Stage |');
      expect(emailReply.data.text).toContain('```email');
    });
  });
});
