import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { mockDb } from '../../src/mock/db';
import { ApiHttpError, setActiveOrganizationStorage } from '../../src/services/api';
import { leadsService } from '../../src/services/leadsService';
import { dealsService } from '../../src/services/dealsService';
import { companiesService } from '../../src/services/companiesService';
import { contactsService } from '../../src/services/contactsService';
import { tasksService } from '../../src/services/tasksService';
import { settingsService } from '../../src/services/settingsService';
import { aiService } from '../../src/services/aiService';

const originalFetch = globalThis.fetch;

function mockJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Module Suite: Frontend Services & Offline/Error Contract', () => {
  beforeEach(() => {
    localStorage.clear();
    mockDb.resetToDefaults();
    setActiveOrganizationStorage('org_inbox_01');
    globalThis.fetch = originalFetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('propagates 400 validation errors instead of faking local success on mutations', async () => {
    globalThis.fetch = jest.fn(async () =>
      mockJsonResponse(400, {
        success: false,
        message: 'Validation failed',
        errors: [{ field: 'name', message: 'Name must be at least 2 characters long' }],
      })
    ) as unknown as typeof fetch;

    await expect(
      companiesService.updateCompany('comp_1', { name: 'A' })
    ).rejects.toThrow('Name must be at least 2 characters long');

    await expect(
      dealsService.updateDeal('deal_1', { value: -500 })
    ).rejects.toThrow(ApiHttpError);

    await expect(
      contactsService.createContact({
        name: 'Test',
        email: 'test@example.com',
        phone: '+91 98200 11223',
        jobTitle: 'VP Engineering',
        companyId: 'comp_1',
        companyName: 'Test Co',
        status: 'Active',
        lastActivityAt: new Date().toISOString(),
        ownerId: 'usr_1',
        ownerName: 'Owner',
      })
    ).rejects.toThrow(ApiHttpError);

    await expect(
      tasksService.toggleTaskComplete('tsk_1')
    ).rejects.toThrow(ApiHttpError);
  });

  it('falls back cleanly to mockDb only when backend is offline/503', async () => {
    globalThis.fetch = jest.fn(async () =>
      mockJsonResponse(503, { success: false, message: 'Database disconnected.' })
    ) as unknown as typeof fetch;

    const leadRes = await leadsService.createLead({
      name: 'Neha Kulkarni',
      companyName: 'Kulkarni Logistics',
      email: 'neha@kulkarnilogistics.in',
      phone: '+91 98200 11223',
      source: 'Website',
      status: 'New',
      leadScore: 70,
      estimatedValue: 350000,
      ownerId: 'usr_1',
      ownerName: 'Tejas Chauhan',
    });

    expect(leadRes.success).toBe(true);
    expect(leadRes.data.name).toBe('Neha Kulkarni');

    const dealRes = await dealsService.createDeal({
      name: 'Logistics Fleet Suite',
      companyId: 'comp_1',
      companyName: 'Kulkarni Logistics',
      contactName: 'Neha Kulkarni',
      value: 450000,
      stage: 'Qualified',
      probability: 30,
      expectedCloseDate: '2026-12-30',
      ownerId: 'usr_1',
      ownerName: 'Tejas Chauhan',
    });
    expect(dealRes.success).toBe(true);
    expect(dealRes.data.stage).toBe('Qualified');
  });

  it('scopes organizations strictly for Admin vs Super Admin in fallback mode', async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network unreachable');
    }) as unknown as typeof fetch;

    const superAdminOrgs = await settingsService.getOrganizations('Super Admin', 'org_inbox_01');
    expect(superAdminOrgs.data.length).toBeGreaterThan(1);

    const adminOrgs = await settingsService.getOrganizations('Admin', 'org_apex_02');
    expect(adminOrgs.data).toHaveLength(1);
    expect(adminOrgs.data[0].id).toBe('org_apex_02');

    const auditRes = await settingsService.getAuditLogs();
    expect(auditRes.success).toBe(true);
    expect(auditRes.data.length).toBeGreaterThanOrEqual(4);
  });

  it('prevents clearing all customFields from being overwritten by stale localStorage cache', async () => {
    localStorage.setItem(
      'inbox_crm_org_settings_v2_org_inbox_01',
      JSON.stringify({ customFields: [{ id: 'stale', label: 'Stale', type: 'Text', entity: 'Leads' }] })
    );

    globalThis.fetch = jest.fn(async () =>
      mockJsonResponse(200, {
        success: true,
        data: {
          id: 'org_inbox_01',
          orgName: 'Inbox Infotech Pvt. Ltd.',
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          fiscalYearStart: 'April',
          customFields: [],
          scoringRules: [],
          scoringWeights: { seniority: 30, companySize: 25, inboundChannel: 25, engagement: 20 },
          users: [],
        },
      })
    ) as unknown as typeof fetch;

    const settings = await settingsService.getSettings();
    expect(settings.data.customFields).toEqual([]);
  });

  it('returns Markdown table responses and enforces CRM guardrails in aiService offline intelligence', async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Offline');
    }) as unknown as typeof fetch;

    const hotLeads = await aiService.sendMessage('Show hot leads in a table');
    expect(hotLeads.data.text).toContain('| Lead | Company | Score |');

    const refused = await aiService.sendMessage('Tell me today weather and python code');
    expect(refused.data.provider).toBe('crm-scope-guard');
    expect(refused.data.text).toContain('Out of Scope');
  });
});
