import { describe, it, expect } from '@jest/globals';
import { buildRevenueIntelligenceReport } from '../../src/utils/revenueIntelligence';
import { Activity, Company, Contact, Deal, Lead, SupportTicket, User } from '../../src/types';

describe('Unit Suite: Revenue Intelligence (Forecast, Slippage, Scoring, Churn/Expansion, NBA)', () => {
  const refDate = new Date('2026-12-18T10:00:00Z');

  const users: Array<Pick<User, 'id' | 'name' | 'role' | 'status'>> = [
    { id: 'u1', name: 'Asha Closer', role: 'Sales', status: 'Active' },
    { id: 'u2', name: 'Vikram Rep', role: 'Sales', status: 'Active' },
  ];

  const companies: Company[] = [
    {
      id: 'comp_risk',
      organizationId: 'org_1',
      name: 'RiskTech Ltd',
      industry: 'FinTech',
      website: 'https://risktech.example',
      phone: '+91 90000 00001',
      email: 'ops@risktech.example',
      location: 'Mumbai',
      employees: '500+',
      annualRevenue: '$120M',
      ownerId: 'u2',
      ownerName: 'Vikram Rep',
      status: 'Customer',
      createdAt: '2025-12-28T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'comp_expand',
      organizationId: 'org_1',
      name: 'ScaleOps Cloud',
      industry: 'SaaS',
      website: 'https://scaleops.example',
      phone: '+91 90000 00002',
      email: 'it@scaleops.example',
      location: 'Bengaluru',
      employees: '500+',
      annualRevenue: '$95M',
      ownerId: 'u1',
      ownerName: 'Asha Closer',
      status: 'Customer',
      createdAt: '2025-01-10T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    },
  ];

  const contacts: Contact[] = [
    {
      id: 'ct_1',
      organizationId: 'org_1',
      name: 'Rohan VP',
      companyId: 'comp_expand',
      companyName: 'ScaleOps Cloud',
      email: 'rohan@scaleops.example',
      phone: '+91 98111 22334',
      jobTitle: 'VP Engineering',
      ownerId: 'u1',
      ownerName: 'Asha Closer',
      lastActivityAt: '2026-12-16T09:30:00Z',
      status: 'Active',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-12-16T00:00:00Z',
    },
  ];

  const deals: Deal[] = [
    // Historical wins for Asha Closer
    {
      id: 'd_won_1',
      organizationId: 'org_1',
      name: 'ScaleOps Core',
      companyId: 'comp_expand',
      companyName: 'ScaleOps Cloud',
      contactId: 'ct_1',
      contactName: 'Rohan VP',
      value: 1200000,
      stage: 'Won',
      probability: 100,
      ownerId: 'u1',
      ownerName: 'Asha Closer',
      expectedCloseDate: '2026-11-20',
      actualCloseDate: '2026-11-18T00:00:00Z',
      createdAt: '2026-10-25T00:00:00Z',
      updatedAt: '2026-11-18T00:00:00Z',
    },
    {
      id: 'd_won_2',
      organizationId: 'org_1',
      name: 'ScaleOps Security',
      companyId: 'comp_expand',
      companyName: 'ScaleOps Cloud',
      contactId: 'ct_1',
      contactName: 'Rohan VP',
      value: 800000,
      stage: 'Won',
      probability: 100,
      ownerId: 'u1',
      ownerName: 'Asha Closer',
      expectedCloseDate: '2026-12-05',
      actualCloseDate: '2026-12-04T00:00:00Z',
      createdAt: '2026-11-10T00:00:00Z',
      updatedAt: '2026-12-04T00:00:00Z',
    },
    // Historical losses for Vikram Rep (to trigger co-sell / owner routing)
    {
      id: 'd_lost_1',
      organizationId: 'org_1',
      name: 'Old Deal 1',
      companyId: 'comp_risk',
      companyName: 'RiskTech Ltd',
      contactName: 'Buyer A',
      value: 500000,
      stage: 'Lost',
      probability: 0,
      ownerId: 'u2',
      ownerName: 'Vikram Rep',
      expectedCloseDate: '2026-10-15',
      actualCloseDate: '2026-10-20T00:00:00Z',
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-10-20T00:00:00Z',
    },
    {
      id: 'd_lost_2',
      organizationId: 'org_1',
      name: 'Old Deal 2',
      companyId: 'comp_risk',
      companyName: 'RiskTech Ltd',
      contactName: 'Buyer B',
      value: 400000,
      stage: 'Lost',
      probability: 0,
      ownerId: 'u2',
      ownerName: 'Vikram Rep',
      expectedCloseDate: '2026-11-01',
      actualCloseDate: '2026-11-05T00:00:00Z',
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-11-05T00:00:00Z',
    },
    // Open stalled + missing stakeholder + overdue deal
    {
      id: 'd_open_risk',
      organizationId: 'org_1',
      name: 'RiskTech Platform Renewal',
      companyId: 'comp_risk',
      companyName: 'RiskTech Ltd',
      contactName: '',
      value: 1500000,
      stage: 'Negotiation',
      probability: 80,
      ownerId: 'u2',
      ownerName: 'Vikram Rep',
      expectedCloseDate: '2026-12-10',
      stageUpdatedAt: '2026-11-28T00:00:00Z',
      createdAt: '2026-10-05T00:00:00Z',
      updatedAt: '2026-11-28T00:00:00Z',
    },
    // Open healthy accelerating deal
    {
      id: 'd_open_healthy',
      organizationId: 'org_1',
      name: 'ScaleOps AI Suite',
      companyId: 'comp_expand',
      companyName: 'ScaleOps Cloud',
      contactId: 'ct_1',
      contactName: 'Rohan VP',
      value: 900000,
      stage: 'Proposal',
      probability: 60,
      ownerId: 'u1',
      ownerName: 'Asha Closer',
      expectedCloseDate: '2026-12-28',
      stageUpdatedAt: '2026-12-14T00:00:00Z',
      createdAt: '2026-12-08T00:00:00Z',
      updatedAt: '2026-12-16T00:00:00Z',
    },
  ];

  const leads: Lead[] = [
    {
      id: 'l_high',
      organizationId: 'org_1',
      name: 'Meera CTO',
      companyName: 'ScaleOps Cloud',
      email: 'meera@scaleops.example',
      phone: '+91 98200 11111',
      source: 'Referral',
      status: 'Qualified',
      leadScore: 92,
      companySize: '500+',
      engagementCount: 3,
      ownerId: '',
      ownerName: '',
      estimatedValue: 850000,
      title: 'CTO',
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-17T00:00:00Z',
    },
  ];

  const activities: Activity[] = [
    {
      id: 'a_won_demo',
      organizationId: 'org_1',
      type: 'Demo',
      title: 'Technical Architecture Demo',
      description: 'Live walkthrough',
      performedById: 'u1',
      performedByName: 'Asha Closer',
      occurredAt: '2026-12-15T10:30:00Z',
      relatedDealId: 'd_won_2',
      relatedCompanyId: 'comp_expand',
      relatedCompanyName: 'ScaleOps Cloud',
    },
    {
      id: 'a_open_demo',
      organizationId: 'org_1',
      type: 'Demo',
      title: 'AI Suite Executive Demo',
      description: 'Sandbox walkthrough',
      performedById: 'u1',
      performedByName: 'Asha Closer',
      occurredAt: '2026-12-16T10:15:00Z',
      relatedDealId: 'd_open_healthy',
      relatedCompanyId: 'comp_expand',
      relatedCompanyName: 'ScaleOps Cloud',
    },
    {
      id: 'a_open_call',
      organizationId: 'org_1',
      type: 'Call',
      title: 'Procurement alignment',
      description: 'Confirmed commercial timeline',
      performedById: 'u1',
      performedByName: 'Asha Closer',
      occurredAt: '2026-12-17T11:00:00Z',
      relatedDealId: 'd_open_healthy',
      relatedCompanyId: 'comp_expand',
      relatedCompanyName: 'ScaleOps Cloud',
    },
  ];

  const tickets: SupportTicket[] = [
    {
      id: 't1',
      organizationId: 'org_1',
      ticketNumber: 'TCK-101',
      subject: 'SSO Login Failure',
      description: 'Urgent outage blocking users',
      category: 'Authentication & SSO',
      priority: 'Urgent',
      status: 'Escalated',
      slaHours: 4,
      slaDueAt: '2026-12-14T10:00:00Z',
      slaStatus: 'Breached',
      escalationLevel: 2,
      assignedToId: 'u2',
      assignedToName: 'Vikram Rep',
      relatedCompanyId: 'comp_risk',
      relatedCompanyName: 'RiskTech Ltd',
      sentiment: 'Negative',
      resolutionHistory: [],
      createdAt: '2026-12-12T08:00:00Z',
      updatedAt: '2026-12-14T10:00:00Z',
    },
    {
      id: 't2',
      organizationId: 'org_1',
      ticketNumber: 'TCK-102',
      subject: 'Slow Sync Queue',
      description: 'Delayed webhook retries',
      category: 'API & Webhooks',
      priority: 'High',
      status: 'Open',
      slaHours: 8,
      slaDueAt: '2026-12-19T10:00:00Z',
      slaStatus: 'At Risk',
      escalationLevel: 1,
      assignedToId: 'u2',
      assignedToName: 'Vikram Rep',
      relatedCompanyId: 'comp_risk',
      relatedCompanyName: 'RiskTech Ltd',
      sentiment: 'Negative',
      resolutionHistory: [],
      createdAt: '2026-12-16T08:00:00Z',
      updatedAt: '2026-12-16T09:00:00Z',
    },
  ];

  it('computes AI forecast, slippage alerts, lead/account scores, churn/expansion & next-best-action routing', () => {
    const report = buildRevenueIntelligenceReport({
      deals,
      leads,
      companies,
      contacts,
      activities,
      tickets,
      users,
      referenceDate: refDate,
    });

    // 1. Forecast combines deal age, stage velocity, rep history & seasonality
    expect(report.forecast.rawPipelineValue).toBe(2400000);
    expect(report.forecast.manualWeightedForecast).toBeGreaterThan(0);
    expect(report.forecast.aiAdjustedForecast).toBeGreaterThan(0);
    expect(report.forecast.confidenceInterval.low).toBeLessThan(report.forecast.aiAdjustedForecast);
    expect(report.forecast.confidenceInterval.high).toBeGreaterThanOrEqual(
      report.forecast.aiAdjustedForecast
    );
    expect(report.forecast.seasonalityMultiplier).toBeGreaterThan(0.8);
    expect(report.forecast.repForecasts.length).toBe(2);

    // 2. Win-probability & slippage alerts flag stuck, overdue & disengaged deal
    const riskyDeal = report.dealInsights.find((d) => d.dealId === 'd_open_risk')!;
    const healthyDeal = report.dealInsights.find((d) => d.dealId === 'd_open_healthy')!;
    expect(riskyDeal.stuckInStage).toBe(true);
    expect(riskyDeal.missingStakeholderEngagement).toBe(true);
    expect(riskyDeal.isOverdue).toBe(true);
    expect(riskyDeal.aiWinProbability).toBeLessThan(riskyDeal.stageProbability);
    expect(riskyDeal.riskTier).toBe('Critical');
    expect(healthyDeal.aiWinProbability).toBeGreaterThan(healthyDeal.stageProbability);

    // 3. Lead & account scoring
    expect(report.leadQueue[0].leadId).toBe('l_high');
    expect(report.leadQueue[0].score).toBeGreaterThanOrEqual(80);
    const scaleOpsScore = report.accountScores.find((a) => a.companyId === 'comp_expand')!;
    expect(scaleOpsScore.tier).toBe('Strategic');
    expect(scaleOpsScore.score).toBeGreaterThanOrEqual(80);

    // 4. Churn save plays & expansion upsell modeling
    const riskAccount = report.churnAndExpansion.find((c) => c.companyId === 'comp_risk')!;
    const expandAccount = report.churnAndExpansion.find((c) => c.companyId === 'comp_expand')!;
    expect(riskAccount.tier).toBe('High Risk');
    expect(riskAccount.recentTicketSpike).toBe(true);
    expect(riskAccount.usageDropDetected).toBe(true);
    expect(riskAccount.renewalDaysRemaining).toBeLessThanOrEqual(30);
    expect(expandAccount.tier).toBe('Healthy');
    expect(expandAccount.expansionPlay).not.toBe('None');
    expect(expandAccount.estimatedExpansionValue).toBeGreaterThan(0);

    // 5. Next-best-action routing learns winning channel & routes critical deal to top closer
    expect(report.winningChannelStats[0].channel).toBe('Demo');
    const dealNba = report.nextBestActions.find((n) => n.entityId === 'd_open_risk')!;
    expect(dealNba.recommendedOwnerName).toBe('Asha Closer');
    expect(dealNba.ownerRoutingChanged).toBe(true);
  });
});
