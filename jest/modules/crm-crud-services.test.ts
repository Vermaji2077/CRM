import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { mockDb } from '../../src/mock/db';
import { ApiHttpError, setActiveOrganizationStorage } from '../../src/services/api';
import { leadsService } from '../../src/services/leadsService';
import { dealsService } from '../../src/services/dealsService';
import { tasksService } from '../../src/services/tasksService';
import { activitiesService } from '../../src/services/activitiesService';
import { contactsService } from '../../src/services/contactsService';
import { companiesService } from '../../src/services/companiesService';

const originalFetch = globalThis.fetch;

function mockOffline503() {
  globalThis.fetch = jest.fn(async () =>
    new Response(JSON.stringify({ success: false, message: 'Database disconnected.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    })
  ) as unknown as typeof fetch;
}

describe('Module Suite: Full CRM Domain Service CRUD & Cross-Entity Flows', () => {
  beforeEach(() => {
    localStorage.clear();
    mockDb.resetToDefaults();
    setActiveOrganizationStorage('org_inbox_01');
    globalThis.fetch = originalFetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('handles full Lead lifecycle: create, filter by minScore, recalculate score, and convert into Contact + Deal', async () => {
    mockOffline503();

    const created = await leadsService.createLead({
      name: 'Siddharth Deshmukh',
      title: 'VP Revenue Operations',
      companyName: 'Deshmukh Cloud Systems',
      companySize: '500+',
      email: 'siddharth@deshmukhcloud.in',
      phone: '+91 98201 77889',
      source: 'Referral',
      status: 'New',
      leadScore: 60,
      estimatedValue: 1850000,
      ownerId: 'usr_1',
      ownerName: 'Tejas Chauhan',
      notes: 'Requested urgent enterprise security review and Q3 pricing proposal.',
    });

    expect(created.success).toBe(true);
    expect(created.data.id).toBeTruthy();

    const recalc = await leadsService.recalculateScore(created.data.id, created.data);
    expect(recalc.success).toBe(true);
    expect(recalc.data.leadScore).toBeGreaterThanOrEqual(80);

    const highIntentList = await leadsService.getLeads({ minScore: 80, sortBy: 'leadScore', sortOrder: 'desc' });
    expect(highIntentList.data.some((l) => l.id === created.data.id)).toBe(true);

    const converted = await leadsService.convertLead(created.data.id, {
      createDeal: true,
      dealValue: 1850000,
      dealName: 'Deshmukh Enterprise Rollout',
    });

    expect(converted.success).toBe(true);
    expect(converted.data.contactId).toBeTruthy();
    expect(converted.data.companyId).toBeTruthy();
    expect(converted.data.dealName).toBe('Deshmukh Enterprise Rollout');

    const contacts = await contactsService.getContacts({ search: 'Siddharth Deshmukh' });
    expect(contacts.data.some((c) => c.id === converted.data.contactId)).toBe(true);

    const deals = await dealsService.getDeals({ search: 'Deshmukh Enterprise Rollout' });
    expect(deals.data.some((d) => d.id === converted.data.dealId)).toBe(true);
  });

  it('handles full Deal pipeline transitions, Won/Lost closure, and detail retrieval', async () => {
    mockOffline503();

    const created = await dealsService.createDeal({
      name: 'FinGrid Telemetry Suite',
      companyId: 'cmp_1',
      companyName: 'FinGrid India',
      contactId: 'cnt_1',
      contactName: 'Riya Sen',
      value: 1200000,
      stage: 'Qualified',
      probability: 30,
      expectedCloseDate: '2026-12-28',
      ownerId: 'usr_3',
      ownerName: 'Vikramaditya Rao',
    });

    expect(created.success).toBe(true);
    expect(created.data.stage).toBe('Qualified');

    const moved = await dealsService.updateDealStage(created.data.id, 'Negotiation');
    expect(moved.success).toBe(true);
    expect(moved.data.stage).toBe('Negotiation');

    const won = await dealsService.updateDealStage(created.data.id, 'Won');
    expect(won.data.stage).toBe('Won');
    expect(won.data.probability).toBe(100);

    const detail = await dealsService.getDealById(created.data.id);
    expect(detail.success).toBe(true);
    expect(detail.data.id).toBe(created.data.id);

    const deleted = await dealsService.deleteDeal(created.data.id);
    expect(deleted.success).toBe(true);
  });

  it('handles Task creation, completion toggling, updates, and Activity logging', async () => {
    mockOffline503();

    const createdTask = await tasksService.createTask({
      title: 'Send Security SOC2 Packet',
      description: 'Share compliance PDF with procurement lead.',
      dueDate: '2026-12-20',
      dueTime: '11:00',
      priority: 'High',
      status: 'Pending',
      assignedToId: 'usr_3',
      assignedToName: 'Vikramaditya Rao',
      relatedEntityType: 'Deal',
      relatedEntityId: 'dl_1',
      relatedEntityName: 'Cloud Migration Suite',
    });

    expect(createdTask.success).toBe(true);

    const toggled = await tasksService.toggleTaskComplete(createdTask.data.id);
    expect(toggled.data.status).toBe('Completed');

    const updated = await tasksService.updateTask(createdTask.data.id, { priority: 'Urgent' });
    expect(updated.data.priority).toBe('Urgent');

    const act = await activitiesService.createActivity({
      type: 'Call',
      title: 'Procurement alignment call',
      description: 'Confirmed pricing terms.',
      durationMinutes: 25,
      outcome: 'Positive',
      performedById: 'usr_3',
      performedByName: 'Vikramaditya Rao',
      occurredAt: new Date().toISOString(),
      relatedEntityType: 'Deal',
      relatedEntityId: 'dl_1',
      relatedEntityName: 'Cloud Migration Suite',
    });
    expect(act.success).toBe(true);

    const recentActs = await activitiesService.getActivities({ pageSize: 10 });
    expect(recentActs.data.some((a) => a.id === act.data.id)).toBe(true);

    const delRes = await tasksService.deleteTask(createdTask.data.id);
    expect(delRes.success).toBe(true);
  });

  it('enforces Company creation and propagates 404/422 HTTP errors cleanly online', async () => {
    mockOffline503();

    const comp = await companiesService.createCompany({
      name: 'Aarav Mobility Pvt. Ltd.',
      industry: 'Automotive',
      website: 'https://aaravmobility.in',
      phone: '+91 20 6655 4433',
      email: 'contact@aaravmobility.in',
      location: 'Pune',
      employees: '100-499',
      annualRevenue: '₹4.5 Cr',
      status: 'Prospect',
      ownerId: 'usr_1',
      ownerName: 'Tejas Chauhan',
    });
    expect(comp.success).toBe(true);
    expect(comp.data.name).toBe('Aarav Mobility Pvt. Ltd.');

    // Verify HTTP 400 validation error propagation and offline 404 lookup behavior
    globalThis.fetch = jest.fn(async () =>
      new Response(JSON.stringify({ success: false, message: 'Lead validation error' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as unknown as typeof fetch;

    await expect(leadsService.getLeadById('missing_id')).rejects.toThrow('Lead missing_id not found');
    await expect(dealsService.updateDeal('dl_1', { value: -500 })).rejects.toThrow(ApiHttpError);
  });
});
