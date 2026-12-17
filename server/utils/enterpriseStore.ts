import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDb, isDbConnected } from '../db/connection';
import { getOrgIds } from './activityLogger';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/utils');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

const DATA_DIR =
  process.env.NODE_ENV === 'test' || IS_SERVERLESS
    ? path.join(os.tmpdir(), 'inbox-crm-data')
    : path.resolve(__dirname, '../data');

export interface StoreTicket {
  id: string;
  organizationId: string;
  ticketNumber: string;
  subject: string;
  description: string;
  category: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Open' | 'In Progress' | 'Escalated' | 'Resolved' | 'Closed';
  slaHours: number;
  slaDueAt: string;
  slaStatus: 'On Track' | 'At Risk' | 'Breached' | 'Met';
  escalationLevel: number;
  escalatedAt?: string | null;
  escalationReason?: string | null;
  assignedToId: string;
  assignedToName: string;
  relatedContactId?: string | null;
  relatedContactName?: string | null;
  relatedCompanyId?: string | null;
  relatedCompanyName?: string | null;
  relatedDealId?: string | null;
  relatedDealName?: string | null;
  sentiment?: 'Positive' | 'Neutral' | 'Negative' | null;
  sentimentScore?: number | null;
  aiCategory?: string | null;
  resolutionNotes?: string | null;
  resolvedAt?: string | null;
  resolutionHistory: Array<{
    id: string;
    action: string;
    actorName: string;
    notes?: string;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface StoreSegment {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  criteria: {
    entity: 'Contact' | 'Lead' | 'Company';
    status?: string;
    industry?: string;
    source?: string;
    minLeadScore?: number;
    searchTerm?: string;
  };
  matchedCount: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoreCampaign {
  id: string;
  organizationId: string;
  name: string;
  channel: 'Email' | 'Webinar' | 'Event' | 'Social' | 'Referral' | 'Multi-Channel';
  status: 'Draft' | 'Active' | 'Paused' | 'Completed';
  segmentId?: string | null;
  segmentName?: string | null;
  budget: number;
  audienceCount: number;
  sentCount: number;
  responseCount: number;
  conversionCount: number;
  startDate: string;
  endDate?: string | null;
  ownerName: string;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoreWorkflow {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  trigger:
    | 'lead.created'
    | 'lead.high_score'
    | 'deal.stage_changed'
    | 'ticket.created'
    | 'ticket.sla_breached'
    | 'campaign.launched';
  conditionField?: string | null;
  conditionOperator?: 'equals' | 'gte' | 'contains' | null;
  conditionValue?: string | null;
  actionType: 'create_task' | 'send_notification' | 'escalate_ticket' | 'assign_owner' | 'fire_webhook';
  actionConfig: Record<string, string>;
  enabled: boolean;
  runCount: number;
  lastRunAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoreApiKey {
  id: string;
  organizationId: string;
  name: string;
  prefix: string;
  keyHash: string;
  scopes: string[];
  createdByName: string;
  lastUsedAt?: string | null;
  createdAt: string;
}

export interface StoreWebhook {
  id: string;
  organizationId: string;
  name: string;
  url: string;
  events: string[];
  secretPreview: string;
  enabled: boolean;
  lastDeliveryStatus?: string | null;
  lastDeliveryAt?: string | null;
  createdAt: string;
}

export interface StoreKnowledgeArticle {
  id: string;
  organizationId: string;
  title: string;
  category: string;
  content: string;
  tags: string[];
  status: 'Published' | 'Draft';
  authorName: string;
  views: number;
  createdAt: string;
  updatedAt: string;
}

interface EnterpriseFallbackBundle {
  seedVersion?: number;
  tickets: StoreTicket[];
  segments: StoreSegment[];
  campaigns: StoreCampaign[];
  workflows: StoreWorkflow[];
  apiKeys: StoreApiKey[];
  webhooks: StoreWebhook[];
  knowledge: StoreKnowledgeArticle[];
}

const CURRENT_SEED_VERSION = 4;
const FALLBACK_FILE = path.join(DATA_DIR, 'enterprise-modules.json');
let tablesReadyPromise: Promise<boolean> | null = null;

function createSeedBundle(): EnterpriseFallbackBundle {
  const now = Date.now();
  const iso = (offsetMs = 0) => new Date(now + offsetMs).toISOString();
  return {
    tickets: [
      {
        id: 'tkt_seed_1',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1042',
        subject: 'SSO SAML metadata refresh failing for ABC Technologies 450-user rollout',
        description:
          'ABC Technologies IT admin (Rajesh Kulkarni) reports intermittent 403 error after rotating Okta certificate during Inbox CRM implementation. Needs urgent SLA review.',
        category: 'Authentication & SSO',
        priority: 'Urgent',
        status: 'Escalated',
        slaHours: 2,
        slaDueAt: iso(60 * 60 * 1000),
        slaStatus: 'At Risk',
        escalationLevel: 1,
        escalatedAt: iso(-20 * 60 * 1000),
        escalationReason: 'Approaching 2h Urgent SLA threshold; escalated to L2 Platform Engineering.',
        assignedToId: 'usr_11',
        assignedToName: 'Priya Menon',
        relatedCompanyId: 'comp_1',
        relatedCompanyName: 'ABC Technologies',
        relatedContactId: 'cnt_1',
        relatedContactName: 'Rajesh Kulkarni',
        relatedDealId: 'deal_1',
        relatedDealName: 'CRM Implementation',
        sentiment: 'Negative',
        sentimentScore: 28,
        aiCategory: 'Authentication & SSO',
        resolutionHistory: [
          {
            id: 'rh_1',
            action: 'Ticket Created',
            actorName: 'Rajesh Kulkarni',
            notes: 'Priority set to Urgent (2h SLA)',
            timestamp: iso(-90 * 60 * 1000),
          },
          {
            id: 'rh_2',
            action: 'Escalated to Level 1',
            actorName: 'Priya Menon',
            notes: 'Approaching 2h Urgent SLA threshold; escalated to L2 Platform Engineering.',
            timestamp: iso(-20 * 60 * 1000),
          },
        ],
        createdAt: iso(-90 * 60 * 1000),
        updatedAt: iso(-20 * 60 * 1000),
      },
      {
        id: 'tkt_seed_2',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1043',
        subject: 'GST invoice PDF breakdown clarification for NexaPay Q3 renewal',
        description: 'NexaPay Solutions finance & engineering team requested itemized GST and seat breakdown on their quarterly enterprise Inbox CRM invoice.',
        category: 'Billing & Licensing',
        priority: 'Medium',
        status: 'Resolved',
        slaHours: 24,
        slaDueAt: iso(12 * 3600 * 1000),
        slaStatus: 'Met',
        escalationLevel: 0,
        assignedToId: 'usr_3',
        assignedToName: 'Vikramaditya Rao',
        relatedCompanyId: 'comp_5',
        relatedCompanyName: 'NexaPay Solutions',
        relatedContactId: 'cnt_6',
        relatedContactName: 'Kunal Singhania',
        sentiment: 'Positive',
        sentimentScore: 82,
        aiCategory: 'Billing & Licensing',
        resolutionNotes: 'Sent itemized GST credit breakdown from Inbox Infotech billing desk and updated billing contact.',
        resolvedAt: iso(-3 * 3600 * 1000),
        resolutionHistory: [
          {
            id: 'rh_3',
            action: 'Ticket Created',
            actorName: 'Kunal Singhania',
            timestamp: iso(-8 * 3600 * 1000),
          },
          {
            id: 'rh_4',
            action: 'Ticket Resolved',
            actorName: 'Vikramaditya Rao',
            notes: 'Sent itemized GST credit breakdown and updated billing contact.',
            timestamp: iso(-3 * 3600 * 1000),
          },
        ],
        createdAt: iso(-8 * 3600 * 1000),
        updatedAt: iso(-3 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_3',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1044',
        subject: 'Deal stage sync event lagging during Aura Cloud batch migration',
        description: 'Aura Cloud Infrastructure listener missed two deal stage update events during peak customer migration batch.',
        category: 'API & Integrations',
        priority: 'High',
        status: 'In Progress',
        slaHours: 8,
        slaDueAt: iso(-45 * 60 * 1000),
        slaStatus: 'Breached',
        escalationLevel: 0,
        assignedToId: 'usr_11',
        assignedToName: 'Priya Menon',
        relatedCompanyId: 'comp_7',
        relatedCompanyName: 'Aura Cloud Infrastructure',
        relatedContactId: 'cnt_8',
        relatedContactName: 'Farhan Zaidi',
        sentiment: 'Negative',
        sentimentScore: 36,
        aiCategory: 'API & Integrations',
        resolutionHistory: [
          {
            id: 'rh_5',
            action: 'Ticket Created',
            actorName: 'Farhan Zaidi',
            notes: 'High priority integration ticket (8h SLA)',
            timestamp: iso(-9 * 3600 * 1000),
          },
          {
            id: 'rh_6',
            action: 'Status -> In Progress',
            actorName: 'Priya Menon',
            notes: 'Inspecting retry headers and timeout thresholds.',
            timestamp: iso(-2 * 3600 * 1000),
          },
        ],
        createdAt: iso(-9 * 3600 * 1000),
        updatedAt: iso(-2 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_4',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1045',
        subject: 'Requesting RBAC permission walkthrough for Vertex Logistics regional fleet managers',
        description: 'Vertex Logistics Global needs an onboarding session covering Manager vs Sales Executive permissions for warehouse & fleet ops.',
        category: 'General Inquiry',
        priority: 'Low',
        status: 'Open',
        slaHours: 72,
        slaDueAt: iso(64 * 3600 * 1000),
        slaStatus: 'On Track',
        escalationLevel: 0,
        assignedToId: 'unassigned',
        assignedToName: 'Unassigned',
        relatedCompanyId: 'comp_2',
        relatedCompanyName: 'Vertex Logistics Global',
        relatedContactId: 'cnt_3',
        relatedContactName: 'Tariq Al-Mansoor',
        sentiment: 'Neutral',
        sentimentScore: 62,
        aiCategory: 'General Inquiry',
        resolutionHistory: [
          {
            id: 'rh_7',
            action: 'Ticket Created',
            actorName: 'Tariq Al-Mansoor',
            notes: 'Queued in general support inbox',
            timestamp: iso(-8 * 3600 * 1000),
          },
        ],
        createdAt: iso(-8 * 3600 * 1000),
        updatedAt: iso(-8 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_5',
        organizationId: 'org_apex_02',
        ticketNumber: 'TKT-2011',
        subject: 'CSV inventory & plant distributor export truncation over 5,000 rows',
        description: 'Rockwell Industrial Automation plant ops team needs full UTF-8 CSV export without row truncation.',
        category: 'Technical Bug',
        priority: 'High',
        status: 'Open',
        slaHours: 8,
        slaDueAt: iso(5 * 3600 * 1000),
        slaStatus: 'On Track',
        escalationLevel: 0,
        assignedToId: 'usr_11',
        assignedToName: 'Priya Menon',
        relatedCompanyId: 'comp_apex_1',
        relatedCompanyName: 'Rockwell Industrial Automation',
        relatedContactId: 'cnt_apex_1',
        relatedContactName: 'Derek Thornton',
        sentiment: 'Neutral',
        sentimentScore: 54,
        aiCategory: 'Technical Bug',
        resolutionHistory: [
          {
            id: 'rh_8',
            action: 'Ticket Created',
            actorName: 'Derek Thornton',
            timestamp: iso(-3 * 3600 * 1000),
          },
        ],
        createdAt: iso(-3 * 3600 * 1000),
        updatedAt: iso(-3 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_6',
        organizationId: 'org_starlight_03',
        ticketNumber: 'TKT-3008',
        subject: 'Quarterly compliance audit log export format verification for Nordic FinTech LP team',
        description: 'Confirming ISO-8601 timestamps on security audit stream CSV for Nordic FinTech Capital AB institutional reporting.',
        category: 'General Inquiry',
        priority: 'Medium',
        status: 'Resolved',
        slaHours: 24,
        slaDueAt: iso(10 * 3600 * 1000),
        slaStatus: 'Met',
        escalationLevel: 0,
        assignedToId: 'usr_2',
        assignedToName: 'Ananya Sharma',
        relatedCompanyId: 'comp_star_1',
        relatedCompanyName: 'Nordic FinTech Capital AB',
        relatedContactId: 'cnt_star_2',
        relatedContactName: 'Klara Novak',
        sentiment: 'Positive',
        sentimentScore: 88,
        aiCategory: 'General Inquiry',
        resolutionNotes: 'Provided ISO-8601 timestamp specification and sample audit stream export.',
        resolvedAt: iso(-5 * 3600 * 1000),
        resolutionHistory: [
          {
            id: 'rh_9',
            action: 'Ticket Resolved',
            actorName: 'Ananya Sharma',
            notes: 'Provided ISO-8601 timestamp specification and sample export.',
            timestamp: iso(-5 * 3600 * 1000),
          },
        ],
        createdAt: iso(-14 * 3600 * 1000),
        updatedAt: iso(-5 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_7',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1046',
        subject: 'Bulk CSV solar lead import mapping custom state & microgrid column',
        description: 'Helios Clean Energy business development team requested guidance mapping custom regional headers during CSV upload.',
        category: 'API & Integrations',
        priority: 'Medium',
        status: 'Open',
        slaHours: 24,
        slaDueAt: iso(18 * 3600 * 1000),
        slaStatus: 'On Track',
        escalationLevel: 0,
        assignedToId: 'usr_11',
        assignedToName: 'Priya Menon',
        relatedCompanyId: 'comp_3',
        relatedCompanyName: 'Helios Clean Energy',
        relatedContactId: 'cnt_4',
        relatedContactName: 'Harish Sundaram',
        sentiment: 'Neutral',
        sentimentScore: 58,
        aiCategory: 'API & Integrations',
        resolutionHistory: [
          {
            id: 'rh_10',
            action: 'Ticket Created',
            actorName: 'Harish Sundaram',
            notes: 'Priority Medium (24h SLA)',
            timestamp: iso(-6 * 3600 * 1000),
          },
        ],
        createdAt: iso(-6 * 3600 * 1000),
        updatedAt: iso(-6 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_8',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1047',
        subject: 'Deal pipeline stage permissions & data privacy audit for Quantum Health Systems',
        description: 'Confirming whether Manager role can approve Clinical Data Stream Integration transition while keeping patient inquiry tokens masked.',
        category: 'Authentication & SSO',
        priority: 'Low',
        status: 'Resolved',
        slaHours: 72,
        slaDueAt: iso(48 * 3600 * 1000),
        slaStatus: 'Met',
        escalationLevel: 0,
        assignedToId: 'usr_2',
        assignedToName: 'Ananya Sharma',
        relatedCompanyId: 'comp_4',
        relatedCompanyName: 'Quantum Health Systems',
        relatedContactId: 'cnt_5',
        relatedContactName: 'Dr. Shalini Aggarwal',
        relatedDealId: 'deal_3',
        relatedDealName: 'Clinical Data Stream Integration',
        sentiment: 'Positive',
        sentimentScore: 86,
        aiCategory: 'Authentication & SSO',
        resolutionNotes: 'Shared Inbox Infotech RBAC permission matrix and configured regional approval flow.',
        resolvedAt: iso(-4 * 3600 * 1000),
        resolutionHistory: [
          {
            id: 'rh_11',
            action: 'Ticket Created',
            actorName: 'Dr. Shalini Aggarwal',
            timestamp: iso(-12 * 3600 * 1000),
          },
          {
            id: 'rh_12',
            action: 'Ticket Resolved',
            actorName: 'Ananya Sharma',
            notes: 'Shared RBAC permission matrix and configured regional approval flow.',
            timestamp: iso(-4 * 3600 * 1000),
          },
        ],
        createdAt: iso(-12 * 3600 * 1000),
        updatedAt: iso(-4 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_9',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1048',
        subject: 'AI Lead Score recalculation latency spike across 1,000+ retail store prospects',
        description: 'OmniRetail Omnichannel Labs noticed slow recalculation when batch-updating store franchise prospect scores.',
        category: 'Technical Bug',
        priority: 'High',
        status: 'In Progress',
        slaHours: 8,
        slaDueAt: iso(90 * 60 * 1000),
        slaStatus: 'At Risk',
        escalationLevel: 1,
        escalatedAt: iso(-30 * 60 * 1000),
        escalationReason: 'Within 25% of 8h SLA window; assigned to performance engineering.',
        assignedToId: 'usr_11',
        assignedToName: 'Priya Menon',
        relatedCompanyId: 'comp_10',
        relatedCompanyName: 'OmniRetail Omnichannel Labs',
        relatedContactId: 'cnt_11',
        relatedContactName: 'Gaurav Bhasin',
        relatedDealId: 'deal_2',
        relatedDealName: 'Omnichannel POS Sync Platform',
        sentiment: 'Negative',
        sentimentScore: 34,
        aiCategory: 'Technical Bug',
        resolutionHistory: [
          {
            id: 'rh_13',
            action: 'Ticket Created',
            actorName: 'Gaurav Bhasin',
            timestamp: iso(-6.5 * 3600 * 1000),
          },
          {
            id: 'rh_14',
            action: 'Escalated to Level 1',
            actorName: 'Priya Menon',
            notes: 'Within 25% of 8h SLA window; assigned to performance engineering.',
            timestamp: iso(-30 * 60 * 1000),
          },
        ],
        createdAt: iso(-6.5 * 3600 * 1000),
        updatedAt: iso(-30 * 60 * 1000),
      },
      {
        id: 'tkt_seed_10',
        organizationId: 'org_inbox_01',
        ticketNumber: 'TKT-1049',
        subject: 'SOC analyst RBAC audit stream retention & security alert tuning for Cobalt Cyber Defense',
        description: 'Cobalt Cyber Defense requested verification of immutable audit log retention window and role separation for partner compliance.',
        category: 'Authentication & SSO',
        priority: 'Medium',
        status: 'Open',
        slaHours: 24,
        slaDueAt: iso(20 * 3600 * 1000),
        slaStatus: 'On Track',
        escalationLevel: 0,
        assignedToId: 'usr_2',
        assignedToName: 'Ananya Sharma',
        relatedCompanyId: 'comp_11',
        relatedCompanyName: 'Cobalt Cyber Defense',
        relatedContactId: 'cnt_12',
        relatedContactName: 'Manoj Chettiar',
        sentiment: 'Neutral',
        sentimentScore: 68,
        aiCategory: 'Authentication & SSO',
        resolutionHistory: [
          {
            id: 'rh_15',
            action: 'Ticket Created',
            actorName: 'Manoj Chettiar',
            notes: 'Partner security compliance inquiry (24h SLA)',
            timestamp: iso(-4 * 3600 * 1000),
          },
        ],
        createdAt: iso(-4 * 3600 * 1000),
        updatedAt: iso(-4 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_11',
        organizationId: 'org_apex_02',
        ticketNumber: 'TKT-2012',
        subject: 'Cold-chain dispatch SLA escalation notifications delayed for Pacific Freight Systems',
        description: 'Pacific Freight Systems COO reported SLA escalation banner delay on urgent port-to-rail contract tickets.',
        category: 'Support SOP',
        priority: 'High',
        status: 'In Progress',
        slaHours: 8,
        slaDueAt: iso(4 * 3600 * 1000),
        slaStatus: 'On Track',
        escalationLevel: 0,
        assignedToId: 'usr_11',
        assignedToName: 'Priya Menon',
        relatedCompanyId: 'comp_apex_3',
        relatedCompanyName: 'Pacific Freight Systems',
        relatedContactId: 'cnt_apex_3',
        relatedContactName: 'Nathaniel Brooks',
        sentiment: 'Negative',
        sentimentScore: 42,
        aiCategory: 'Technical Bug',
        resolutionHistory: [
          {
            id: 'rh_16',
            action: 'Ticket Created',
            actorName: 'Nathaniel Brooks',
            timestamp: iso(-4 * 3600 * 1000),
          },
        ],
        createdAt: iso(-4 * 3600 * 1000),
        updatedAt: iso(-2 * 3600 * 1000),
      },
      {
        id: 'tkt_seed_12',
        organizationId: 'org_starlight_03',
        ticketNumber: 'TKT-3009',
        subject: 'FINMA workspace encryption & EUR portfolio reporting verification for Alpine Wealth',
        description: 'Alpine Wealth Partners AG requested formal confirmation of tenant isolation and encrypted export headers in EUR.',
        category: 'Billing & Licensing',
        priority: 'Medium',
        status: 'Open',
        slaHours: 24,
        slaDueAt: iso(19 * 3600 * 1000),
        slaStatus: 'On Track',
        escalationLevel: 0,
        assignedToId: 'usr_2',
        assignedToName: 'Ananya Sharma',
        relatedCompanyId: 'comp_star_2',
        relatedCompanyName: 'Alpine Wealth Partners AG',
        relatedContactId: 'cnt_star_1',
        relatedContactName: 'Matteo Conti',
        sentiment: 'Neutral',
        sentimentScore: 70,
        aiCategory: 'Billing & Licensing',
        resolutionHistory: [
          {
            id: 'rh_17',
            action: 'Ticket Created',
            actorName: 'Matteo Conti',
            timestamp: iso(-5 * 3600 * 1000),
          },
        ],
        createdAt: iso(-5 * 3600 * 1000),
        updatedAt: iso(-5 * 3600 * 1000),
      },
    ],
    segments: [
      {
        id: 'seg_seed_1',
        organizationId: 'org_inbox_01',
        name: 'High-Intent Enterprise Leads (Score 75+)',
        description: 'Warm inbound leads with AI lead score >= 75 ready for outbound executive sequence.',
        criteria: { entity: 'Lead', minLeadScore: 75 },
        matchedCount: 4,
        createdByName: 'Kabir Malhotra',
        createdAt: iso(-5 * 86400000),
        updatedAt: iso(-5 * 86400000),
      },
      {
        id: 'seg_seed_2',
        organizationId: 'org_inbox_01',
        name: 'Active Enterprise Accounts',
        description: 'Converted customer accounts prioritized for expansion & QBR outreach.',
        criteria: { entity: 'Company', status: 'Customer' },
        matchedCount: 3,
        createdByName: 'Kabir Malhotra',
        createdAt: iso(-3 * 86400000),
        updatedAt: iso(-3 * 86400000),
      },
      {
        id: 'seg_seed_3',
        organizationId: 'org_inbox_01',
        name: 'Inbound Referral & LinkedIn Prospects',
        description: 'Qualified contacts sourced from executive referrals and LinkedIn outreach.',
        criteria: { entity: 'Lead', source: 'Referral' },
        matchedCount: 3,
        createdByName: 'Kabir Malhotra',
        createdAt: iso(-2 * 86400000),
        updatedAt: iso(-2 * 86400000),
      },
      {
        id: 'seg_seed_4',
        organizationId: 'org_apex_02',
        name: 'Manufacturing Decision Makers',
        description: 'Active contacts in industrial distribution accounts.',
        criteria: { entity: 'Company', industry: 'Manufacturing' },
        matchedCount: 2,
        createdByName: 'Tejas Chauhan',
        createdAt: iso(-4 * 86400000),
        updatedAt: iso(-4 * 86400000),
      },
      {
        id: 'seg_seed_5',
        organizationId: 'org_starlight_03',
        name: 'Wealth & Capital Advisory Accounts',
        description: 'High-value financial services accounts eligible for annual compliance suite.',
        criteria: { entity: 'Company', industry: 'Financial' },
        matchedCount: 3,
        createdByName: 'Tejas Chauhan',
        createdAt: iso(-4 * 86400000),
        updatedAt: iso(-4 * 86400000),
      },
    ],
    campaigns: [
      {
        id: 'cmp_seed_1',
        organizationId: 'org_inbox_01',
        name: 'Q4 Enterprise AI Copilot Launch',
        channel: 'Multi-Channel',
        status: 'Active',
        segmentId: 'seg_seed_1',
        segmentName: 'High-Intent Enterprise Leads (Score 75+)',
        budget: 250000,
        audienceCount: 180,
        sentCount: 165,
        responseCount: 48,
        conversionCount: 14,
        startDate: new Date(now - 10 * 86400000).toISOString().split('T')[0],
        ownerName: 'Kabir Malhotra',
        notes: 'Targeted executive walkthrough campaign with automated lead scoring follow-ups.',
        createdAt: iso(-10 * 86400000),
        updatedAt: iso(-86400000),
      },
      {
        id: 'cmp_seed_2',
        organizationId: 'org_inbox_01',
        name: 'Customer Expansion & QBR Executive Webinar',
        channel: 'Webinar',
        status: 'Active',
        segmentId: 'seg_seed_2',
        segmentName: 'Active Enterprise Accounts',
        budget: 120000,
        audienceCount: 95,
        sentCount: 95,
        responseCount: 39,
        conversionCount: 11,
        startDate: new Date(now - 6 * 86400000).toISOString().split('T')[0],
        ownerName: 'Kabir Malhotra',
        notes: 'Live product roadmap & AI workflow workshop for existing enterprise customers.',
        createdAt: iso(-6 * 86400000),
        updatedAt: iso(-86400000),
      },
      {
        id: 'cmp_seed_3',
        organizationId: 'org_inbox_01',
        name: 'FinTech Compliance & SLA Security Briefing',
        channel: 'Email',
        status: 'Completed',
        segmentId: 'seg_seed_3',
        segmentName: 'Inbound Referral & LinkedIn Prospects',
        budget: 85000,
        audienceCount: 140,
        sentCount: 140,
        responseCount: 52,
        conversionCount: 18,
        startDate: new Date(now - 24 * 86400000).toISOString().split('T')[0],
        endDate: new Date(now - 4 * 86400000).toISOString().split('T')[0],
        ownerName: 'Ananya Sharma',
        notes: 'Achieved 12.8% SQL conversion across FinTech prospects.',
        createdAt: iso(-24 * 86400000),
        updatedAt: iso(-4 * 86400000),
      },
      {
        id: 'cmp_seed_4',
        organizationId: 'org_apex_02',
        name: 'Industrial ERP CRM Integration Drive',
        channel: 'Event',
        status: 'Active',
        segmentId: 'seg_seed_4',
        segmentName: 'Manufacturing Decision Makers',
        budget: 175000,
        audienceCount: 75,
        sentCount: 68,
        responseCount: 22,
        conversionCount: 6,
        startDate: new Date(now - 8 * 86400000).toISOString().split('T')[0],
        ownerName: 'Tejas Chauhan',
        createdAt: iso(-8 * 86400000),
        updatedAt: iso(-2 * 86400000),
      },
      {
        id: 'cmp_seed_5',
        organizationId: 'org_starlight_03',
        name: 'Capital Advisory Q4 Compliance Brief',
        channel: 'Email',
        status: 'Active',
        segmentId: 'seg_seed_5',
        segmentName: 'Wealth & Capital Advisory Accounts',
        budget: 140000,
        audienceCount: 110,
        sentCount: 102,
        responseCount: 34,
        conversionCount: 9,
        startDate: new Date(now - 5 * 86400000).toISOString().split('T')[0],
        ownerName: 'Tejas Chauhan',
        createdAt: iso(-5 * 86400000),
        updatedAt: iso(-86400000),
      },
    ],
    workflows: [
      {
        id: 'wf_seed_1',
        organizationId: 'org_inbox_01',
        name: 'High-Score Lead Auto-Notification',
        description: 'Notify sales leadership whenever a newly created lead scores >= 80.',
        trigger: 'lead.high_score',
        conditionField: 'leadScore',
        conditionOperator: 'gte',
        conditionValue: '80',
        actionType: 'send_notification',
        actionConfig: {
          title: 'Hot Lead Alert',
          message: 'High-intent lead captured above score 80.',
        },
        enabled: true,
        runCount: 6,
        lastRunAt: iso(-2 * 3600 * 1000),
        createdAt: iso(-7 * 86400000),
        updatedAt: iso(-2 * 3600 * 1000),
      },
      {
        id: 'wf_seed_2',
        organizationId: 'org_inbox_01',
        name: 'Urgent Ticket SLA Alert',
        description: 'Dispatch urgent alert when an Urgent priority support ticket is opened.',
        trigger: 'ticket.created',
        conditionField: 'priority',
        conditionOperator: 'equals',
        conditionValue: 'Urgent',
        actionType: 'send_notification',
        actionConfig: {
          title: 'Urgent Support SLA Started',
          message: '2-hour SLA clock started for urgent customer ticket.',
        },
        enabled: true,
        runCount: 2,
        lastRunAt: iso(-90 * 60 * 1000),
        createdAt: iso(-4 * 86400000),
        updatedAt: iso(-90 * 60 * 1000),
      },
      {
        id: 'wf_seed_3',
        organizationId: 'org_inbox_01',
        name: 'Deal Stage Progression Webhook Sync',
        description: 'Fire outbound webhook whenever an enterprise deal changes stage.',
        trigger: 'deal.stage_changed',
        actionType: 'fire_webhook',
        actionConfig: {
          title: 'Deal Stage Webhook Sync',
          message: 'Dispatched deal progression payload to subscribed webhooks.',
        },
        enabled: true,
        runCount: 4,
        lastRunAt: iso(-5 * 3600 * 1000),
        createdAt: iso(-9 * 86400000),
        updatedAt: iso(-5 * 3600 * 1000),
      },
      {
        id: 'wf_seed_4',
        organizationId: 'org_inbox_01',
        name: 'New Lead Follow-Up Task Generator',
        description: 'Automatically schedule a 24h discovery call task on new inbound leads.',
        trigger: 'lead.created',
        actionType: 'create_task',
        actionConfig: {
          title: '24h Inbound Lead Discovery Call',
          message: 'Auto-created follow-up discovery task for new lead.',
        },
        enabled: false,
        runCount: 1,
        lastRunAt: iso(-2 * 86400000),
        createdAt: iso(-11 * 86400000),
        updatedAt: iso(-2 * 86400000),
      },
    ],
    apiKeys: [
      {
        id: 'key_seed_1',
        organizationId: 'org_inbox_01',
        name: 'ERP Warehouse Sync (Read-Only)',
        prefix: 'ibx_live_a84f92...',
        keyHash: 'seed_hash_placeholder_01',
        scopes: ['leads:read', 'deals:read', 'contacts:read'],
        createdByName: 'Tejas Chauhan',
        lastUsedAt: iso(-45 * 60 * 1000),
        createdAt: iso(-18 * 86400000),
      },
      {
        id: 'key_seed_2',
        organizationId: 'org_inbox_01',
        name: 'Support Portal Ticket Bridge',
        prefix: 'ibx_live_c319d0...',
        keyHash: 'seed_hash_placeholder_02',
        scopes: ['tickets:read', 'tickets:write'],
        createdByName: 'Ananya Sharma',
        lastUsedAt: iso(-3 * 3600 * 1000),
        createdAt: iso(-10 * 86400000),
      },
      {
        id: 'key_seed_3',
        organizationId: 'org_apex_02',
        name: 'Apex MES Order Pipeline Connector',
        prefix: 'ibx_live_7b21e4...',
        keyHash: 'seed_hash_placeholder_03',
        scopes: ['deals:read', 'companies:read'],
        createdByName: 'Tejas Chauhan',
        lastUsedAt: iso(-6 * 3600 * 1000),
        createdAt: iso(-7 * 86400000),
      },
      {
        id: 'key_seed_4',
        organizationId: 'org_starlight_03',
        name: 'Starlight BI Export Token',
        prefix: 'ibx_live_5f90c2...',
        keyHash: 'seed_hash_placeholder_04',
        scopes: ['reports:read', 'contacts:read'],
        createdByName: 'Tejas Chauhan',
        lastUsedAt: iso(-12 * 3600 * 1000),
        createdAt: iso(-5 * 86400000),
      },
    ],
    webhooks: [
      {
        id: 'wh_seed_1',
        organizationId: 'org_inbox_01',
        name: 'ERP Deal Won Sync',
        url: 'https://hooks.inboxinfotech.internal/crm/deal-won',
        events: ['deal.stage_changed', 'ticket.sla_breached'],
        secretPreview: 'whsec_****9a4f',
        enabled: true,
        lastDeliveryStatus: '200 OK',
        lastDeliveryAt: iso(-4 * 3600 * 1000),
        createdAt: iso(-14 * 86400000),
      },
      {
        id: 'wh_seed_2',
        organizationId: 'org_inbox_01',
        name: 'Support SLA Escalation Pager',
        url: 'https://alerts.inboxinfotech.internal/pagerduty/sla',
        events: ['ticket.created', 'ticket.sla_breached'],
        secretPreview: 'whsec_****3c1d',
        enabled: true,
        lastDeliveryStatus: '200 OK',
        lastDeliveryAt: iso(-90 * 60 * 1000),
        createdAt: iso(-8 * 86400000),
      },
      {
        id: 'wh_seed_3',
        organizationId: 'org_apex_02',
        name: 'Apex Plant Dispatch Webhook',
        url: 'https://hooks.apexindustrial.internal/crm/dispatch',
        events: ['deal.stage_changed'],
        secretPreview: 'whsec_****8d2a',
        enabled: true,
        lastDeliveryStatus: '200 OK',
        lastDeliveryAt: iso(-4 * 3600 * 1000),
        createdAt: iso(-6 * 86400000),
      },
    ],
    knowledge: [
      {
        id: 'kb_seed_1',
        organizationId: 'org_inbox_01',
        title: 'Enterprise SLA Response Targets & Escalation Policy',
        category: 'Support SOP',
        content:
          'Urgent tickets have a 2-hour SLA target, High tickets have 8 hours, Medium tickets have 24 hours, and Low tickets have 72 hours. Any ticket reaching 75% of SLA without resolution must be escalated to Level 1 Support Engineering.',
        tags: ['sla', 'escalation', 'support'],
        status: 'Published',
        authorName: 'Tejas Chauhan',
        views: 42,
        createdAt: iso(-12 * 86400000),
        updatedAt: iso(-2 * 86400000),
      },
      {
        id: 'kb_seed_2',
        organizationId: 'org_inbox_01',
        title: 'Lead Scoring Methodology & Qualification Playbook',
        category: 'Sales Playbook',
        content:
          'Inbox CRM calculates lead score (0-100) across four weighted pillars: Decision-Maker Seniority (30%), Company Size (25%), Inbound Channel (25%), and Engagement Frequency (20%). Leads scoring 75+ are classified as High Intent.',
        tags: ['leads', 'scoring', 'sales'],
        status: 'Published',
        authorName: 'Ananya Sharma',
        views: 68,
        createdAt: iso(-15 * 86400000),
        updatedAt: iso(-5 * 86400000),
      },
      {
        id: 'kb_seed_3',
        organizationId: 'org_inbox_01',
        title: 'REST API Keys & Webhook Signature Verification',
        category: 'Product Docs',
        content:
          'Generate scoped API keys under Workflows & API -> API Keys & Webhooks and pass them via the X-API-Key header. Outbound webhooks include an HMAC secret preview (whsec_*) for verifying deal.stage_changed and ticket.sla_breached payloads.',
        tags: ['api', 'webhooks', 'security'],
        status: 'Published',
        authorName: 'Priya Menon',
        views: 31,
        createdAt: iso(-9 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
      {
        id: 'kb_seed_4',
        organizationId: 'org_inbox_01',
        title: 'SAML 2.0 SSO Troubleshooting Runbook',
        category: 'Support SOP',
        content:
          'When enterprise tenants report HTTP 403 after IdP certificate rotation, verify the X.509 certificate fingerprint in Tenant Settings, confirm clock skew is under 60 seconds, and re-test SP-initiated login.',
        tags: ['sso', 'saml', '403', 'troubleshooting'],
        status: 'Published',
        authorName: 'Priya Menon',
        views: 27,
        createdAt: iso(-6 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
      {
        id: 'kb_seed_5',
        organizationId: 'org_inbox_01',
        title: 'Role-Based Access Control (RBAC) Matrix Overview',
        category: 'Security & Compliance',
        content:
          'Inbox CRM enforces 7 RBAC roles: Super Admin (global multi-tenant control), Admin (organization governance), Manager (team monitoring & approvals), Sales (leads & pipeline), Support Executive (tickets, SLAs, escalations, KB), Marketing Executive (segments, campaigns, bulk import), and Viewer (read-only audit).',
        tags: ['rbac', 'roles', 'permissions', 'compliance'],
        status: 'Published',
        authorName: 'Tejas Chauhan',
        views: 53,
        createdAt: iso(-10 * 86400000),
        updatedAt: iso(-3 * 86400000),
      },
      {
        id: 'kb_seed_6',
        organizationId: 'org_apex_02',
        title: 'Apex Industrial CSV Bulk Import Template Guide',
        category: 'Product Docs',
        content:
          'Export plant buyer lists as UTF-8 CSV with columns name, email, phone, companyName, and status, then upload via Leads -> Import CSV.',
        tags: ['import', 'csv', 'onboarding'],
        status: 'Published',
        authorName: 'Tejas Chauhan',
        views: 19,
        createdAt: iso(-4 * 86400000),
        updatedAt: iso(-2 * 86400000),
      },
      {
        id: 'kb_seed_7',
        organizationId: 'org_starlight_03',
        title: 'Starlight Compliance Audit Export Procedure',
        category: 'Security & Compliance',
        content:
          'All security mutations are logged with ISO-8601 timestamps in System Control -> Security & Audit Stream and can be exported from Settings -> Database Snapshot Export.',
        tags: ['audit', 'compliance', 'export'],
        status: 'Published',
        authorName: 'Tejas Chauhan',
        views: 24,
        createdAt: iso(-3 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
      {
        id: 'kb_seed_8',
        organizationId: 'org_inbox_01',
        title: 'Inbox Infotech Pvt. Ltd. — Enterprise CRM Onboarding & Architecture Guide',
        category: 'Product Docs',
        content:
          'Inbox Infotech Pvt. Ltd. powers Inbox CRM across Leads, Contacts, Companies, Deals, Discovery, Tasks, Support Tickets, and Knowledge Base with strict multi-tenant organization isolation. Standard enterprise deployments (such as ABC Technologies and Vertex Logistics Global) complete SSO setup, RBAC role mapping, CSV import, and SLA policy activation within 5 business days.',
        tags: ['inbox-infotech', 'onboarding', 'architecture', 'crm'],
        status: 'Published',
        authorName: 'Vikramaditya Rao',
        views: 84,
        createdAt: iso(-14 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
      {
        id: 'kb_seed_9',
        organizationId: 'org_inbox_01',
        title: 'Enterprise Account Health & Industry Vertical Playbooks',
        category: 'Sales Playbook',
        content:
          'Inbox Infotech account managers segment B2B accounts across key verticals: Enterprise Software (ABC Technologies), Logistics & Supply Chain (Vertex Logistics Global), Fintech & Payments (NexaPay Solutions), Cloud Infrastructure (Aura Cloud Infrastructure), Healthcare (Quantum Health Systems), and Clean Energy (Helios Clean Energy). Track open SLA tickets inside each Company profile drawer before QBR renewals.',
        tags: ['accounts', 'companies', 'qbr', 'verticals', 'playbooks'],
        status: 'Published',
        authorName: 'Ananya Sharma',
        views: 61,
        createdAt: iso(-11 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
      {
        id: 'kb_seed_10',
        organizationId: 'org_inbox_01',
        title: 'GST Invoicing, Enterprise Seat Expansion & Renewal Billing SOP',
        category: 'Support SOP',
        content:
          'For Indian enterprise clients of Inbox Infotech Pvt. Ltd. (INR billing), GST invoices include HSN/SAC codes, pro-rata seat expansion line items, and annual support tier breakdowns. Billing & Licensing tickets receive a 24-hour Medium SLA response with finance verification.',
        tags: ['gst', 'billing', 'inr', 'renewal', 'licensing'],
        status: 'Published',
        authorName: 'Vikramaditya Rao',
        views: 49,
        createdAt: iso(-8 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
      {
        id: 'kb_seed_11',
        organizationId: 'org_apex_02',
        title: 'Apex Industrial Distributor & Cold-Chain SLA Escalation Guide',
        category: 'Support SOP',
        content:
          'Apex Industrial Dynamics accounts including Rockwell Industrial Automation and Pacific Freight Systems follow Priority High (8h SLA) escalation rules for plant telemetry, cold-chain dispatch delays, and bulk warehouse CSV exports.',
        tags: ['apex', 'sla', 'manufacturing', 'distributors'],
        status: 'Published',
        authorName: 'Marcus Vance',
        views: 28,
        createdAt: iso(-5 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
      {
        id: 'kb_seed_12',
        organizationId: 'org_starlight_03',
        title: 'Starlight Ventures LP Onboarding & Advisory Security Playbook',
        category: 'Sales Playbook',
        content:
          'Starlight Ventures Ltd manages institutional accounts such as Nordic FinTech Capital AB and Alpine Wealth Partners AG in EUR with encrypted workspace reporting, FINMA/audit trail verification, and partner-tier SLAs.',
        tags: ['starlight', 'lp', 'finma', 'institutional', 'security'],
        status: 'Published',
        authorName: 'Lukas Lindqvist',
        views: 33,
        createdAt: iso(-4 * 86400000),
        updatedAt: iso(-1 * 86400000),
      },
    ],
    seedVersion: CURRENT_SEED_VERSION,
  };
}

function mergeMissingById<T extends { id: string }>(existing: T[], seeds: T[]): T[] {
  const seen = new Set(existing.map((x) => x.id));
  const merged = [...existing];
  for (const s of seeds) {
    if (!seen.has(s.id)) merged.push(s);
  }
  return merged;
}

let memoryStore: EnterpriseFallbackBundle = loadFallbackBundle();

function loadFallbackBundle(): EnterpriseFallbackBundle {
  const seed = createSeedBundle();
  try {
    if (fs.existsSync(FALLBACK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FALLBACK_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        const needsSeedMerge = parsed.seedVersion !== CURRENT_SEED_VERSION;
        const bundle: EnterpriseFallbackBundle = {
          seedVersion: CURRENT_SEED_VERSION,
          tickets: Array.isArray(parsed.tickets)
            ? needsSeedMerge
              ? mergeMissingById(parsed.tickets, seed.tickets)
              : parsed.tickets
            : seed.tickets,
          segments: Array.isArray(parsed.segments)
            ? needsSeedMerge
              ? mergeMissingById(parsed.segments, seed.segments)
              : parsed.segments
            : seed.segments,
          campaigns: Array.isArray(parsed.campaigns)
            ? needsSeedMerge
              ? mergeMissingById(parsed.campaigns, seed.campaigns)
              : parsed.campaigns
            : seed.campaigns,
          workflows: Array.isArray(parsed.workflows)
            ? needsSeedMerge
              ? mergeMissingById(parsed.workflows, seed.workflows)
              : parsed.workflows
            : seed.workflows,
          apiKeys: Array.isArray(parsed.apiKeys)
            ? needsSeedMerge
              ? mergeMissingById(parsed.apiKeys, seed.apiKeys)
              : parsed.apiKeys
            : seed.apiKeys,
          webhooks: Array.isArray(parsed.webhooks)
            ? needsSeedMerge
              ? mergeMissingById(parsed.webhooks, seed.webhooks)
              : parsed.webhooks
            : seed.webhooks,
          knowledge: Array.isArray(parsed.knowledge)
            ? needsSeedMerge
              ? mergeMissingById(parsed.knowledge, seed.knowledge)
              : parsed.knowledge
            : seed.knowledge,
        };
        if (needsSeedMerge) {
          memoryStore = bundle;
          saveFallbackBundle();
        }
        return bundle;
      }
    }
  } catch {
    // Ignore corrupt fallback file
  }
  return seed;
}

function saveFallbackBundle(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    void fs.promises
      .writeFile(FALLBACK_FILE, JSON.stringify(memoryStore, null, 2), 'utf-8')
      .catch(() => {});
  } catch {
    // Ignore read-only FS errors
  }
}

export async function ensureEnterpriseTablesReady(): Promise<boolean> {
  if (!isDbConnected()) return false;
  if (!tablesReadyPromise) {
    tablesReadyPromise = (async () => {
      try {
        const prisma = getDb();
        const ddlStatements = [
          `CREATE TABLE IF NOT EXISTS "support_tickets" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "ticket_number" VARCHAR(32) NOT NULL,
            "subject" VARCHAR(200) NOT NULL,
            "description" VARCHAR(4000) NOT NULL,
            "category" VARCHAR(80) NOT NULL DEFAULT 'General',
            "priority" VARCHAR(24) NOT NULL DEFAULT 'Medium',
            "status" VARCHAR(32) NOT NULL DEFAULT 'Open',
            "sla_hours" INTEGER NOT NULL DEFAULT 24,
            "sla_due_at" TEXT NOT NULL,
            "sla_status" VARCHAR(24) NOT NULL DEFAULT 'On Track',
            "escalation_level" INTEGER NOT NULL DEFAULT 0,
            "escalated_at" TEXT,
            "escalation_reason" VARCHAR(500),
            "assigned_to_id" TEXT NOT NULL,
            "assigned_to_name" TEXT NOT NULL,
            "related_contact_id" TEXT,
            "related_contact_name" TEXT,
            "related_company_id" TEXT,
            "related_company_name" TEXT,
            "related_deal_id" TEXT,
            "related_deal_name" TEXT,
            "sentiment" VARCHAR(24),
            "sentiment_score" INTEGER,
            "ai_category" VARCHAR(80),
            "resolution_notes" VARCHAR(2000),
            "resolved_at" TEXT,
            "resolution_history" JSONB NOT NULL DEFAULT '[]'::jsonb,
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
          `CREATE TABLE IF NOT EXISTS "marketing_segments" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "name" VARCHAR(140) NOT NULL,
            "description" VARCHAR(500) NOT NULL DEFAULT '',
            "criteria" JSONB NOT NULL DEFAULT '{}'::jsonb,
            "matched_count" INTEGER NOT NULL DEFAULT 0,
            "created_by_name" VARCHAR(120) NOT NULL,
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
          `CREATE TABLE IF NOT EXISTS "marketing_campaigns" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "name" VARCHAR(160) NOT NULL,
            "channel" VARCHAR(40) NOT NULL DEFAULT 'Email',
            "status" VARCHAR(32) NOT NULL DEFAULT 'Draft',
            "segment_id" TEXT,
            "segment_name" TEXT,
            "budget" DOUBLE PRECISION NOT NULL DEFAULT 0,
            "audience_count" INTEGER NOT NULL DEFAULT 0,
            "sent_count" INTEGER NOT NULL DEFAULT 0,
            "response_count" INTEGER NOT NULL DEFAULT 0,
            "conversion_count" INTEGER NOT NULL DEFAULT 0,
            "start_date" TEXT NOT NULL,
            "end_date" TEXT,
            "owner_name" TEXT NOT NULL,
            "notes" VARCHAR(2000),
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
          `CREATE TABLE IF NOT EXISTS "workflow_rules" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "name" VARCHAR(140) NOT NULL,
            "description" VARCHAR(500) NOT NULL DEFAULT '',
            "trigger" VARCHAR(64) NOT NULL,
            "condition_field" VARCHAR(64),
            "condition_operator" VARCHAR(24),
            "condition_value" VARCHAR(140),
            "action_type" VARCHAR(64) NOT NULL,
            "action_config" JSONB NOT NULL DEFAULT '{}'::jsonb,
            "enabled" BOOLEAN NOT NULL DEFAULT true,
            "run_count" INTEGER NOT NULL DEFAULT 0,
            "last_run_at" TEXT,
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
          `CREATE TABLE IF NOT EXISTS "api_keys" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "name" VARCHAR(120) NOT NULL,
            "prefix" VARCHAR(32) NOT NULL,
            "key_hash" VARCHAR(128) NOT NULL,
            "scopes" JSONB NOT NULL DEFAULT '[]'::jsonb,
            "created_by_name" VARCHAR(120) NOT NULL,
            "last_used_at" TEXT,
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
          `CREATE TABLE IF NOT EXISTS "webhook_endpoints" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "name" VARCHAR(120) NOT NULL,
            "url" VARCHAR(500) NOT NULL,
            "events" JSONB NOT NULL DEFAULT '[]'::jsonb,
            "secret_preview" VARCHAR(32) NOT NULL,
            "enabled" BOOLEAN NOT NULL DEFAULT true,
            "last_delivery_status" VARCHAR(64),
            "last_delivery_at" TEXT,
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
          `CREATE TABLE IF NOT EXISTS "knowledge_articles" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "organization_id" TEXT NOT NULL,
            "title" VARCHAR(200) NOT NULL,
            "category" VARCHAR(80) NOT NULL DEFAULT 'General',
            "content" VARCHAR(10000) NOT NULL,
            "tags" JSONB NOT NULL DEFAULT '[]'::jsonb,
            "status" VARCHAR(24) NOT NULL DEFAULT 'Published',
            "author_name" VARCHAR(120) NOT NULL,
            "views" INTEGER NOT NULL DEFAULT 0,
            "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
          `CREATE TABLE IF NOT EXISTS "enterprise_seed_state" (
            "key" TEXT NOT NULL PRIMARY KEY,
            "version" INTEGER NOT NULL DEFAULT 1,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
        ];
        for (const ddl of ddlStatements) {
          await prisma.$executeRawUnsafe(ddl);
        }
        await seedEnterpriseTablesIfNeeded(prisma);
        return true;
      } catch {
        tablesReadyPromise = null;
        return false;
      }
    })();
  }
  return tablesReadyPromise;
}

async function seedEnterpriseTablesIfNeeded(prisma: ReturnType<typeof getDb>): Promise<void> {
  const stateRows = await prisma.$queryRawUnsafe<Array<{ version: number }>>(
    `SELECT "version" FROM "enterprise_seed_state" WHERE "key" = 'enterprise_seed' LIMIT 1`
  );
  const currentVersion = Number(stateRows[0]?.version || 0);
  if (currentVersion >= CURRENT_SEED_VERSION) return;

  const seed = createSeedBundle();

  for (const t of seed.tickets) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "support_tickets" (
        "id","organization_id","ticket_number","subject","description","category","priority","status",
        "sla_hours","sla_due_at","sla_status","escalation_level","escalated_at","escalation_reason",
        "assigned_to_id","assigned_to_name","related_contact_id","related_contact_name",
        "related_company_id","related_company_name","related_deal_id","related_deal_name",
        "sentiment","sentiment_score","ai_category","resolution_notes","resolved_at","resolution_history",
        "created_at","updated_at"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28::jsonb,$29,$30)
      ON CONFLICT ("id") DO UPDATE SET
        "subject" = EXCLUDED."subject",
        "description" = EXCLUDED."description",
        "category" = EXCLUDED."category",
        "related_contact_id" = EXCLUDED."related_contact_id",
        "related_contact_name" = EXCLUDED."related_contact_name",
        "related_company_id" = EXCLUDED."related_company_id",
        "related_company_name" = EXCLUDED."related_company_name",
        "related_deal_id" = EXCLUDED."related_deal_id",
        "related_deal_name" = EXCLUDED."related_deal_name",
        "resolution_notes" = COALESCE(EXCLUDED."resolution_notes", "support_tickets"."resolution_notes"),
        "updated_at" = EXCLUDED."updated_at"`,
      t.id, t.organizationId, t.ticketNumber, t.subject, t.description, t.category, t.priority, t.status,
      t.slaHours, t.slaDueAt, t.slaStatus, t.escalationLevel, t.escalatedAt ?? null, t.escalationReason ?? null,
      t.assignedToId, t.assignedToName, t.relatedContactId ?? null, t.relatedContactName ?? null,
      t.relatedCompanyId ?? null, t.relatedCompanyName ?? null, t.relatedDealId ?? null, t.relatedDealName ?? null,
      t.sentiment ?? null, t.sentimentScore ?? null, t.aiCategory ?? null, t.resolutionNotes ?? null, t.resolvedAt ?? null,
      JSON.stringify(t.resolutionHistory), new Date(t.createdAt), new Date(t.updatedAt)
    );
  }
  for (const s of seed.segments) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "marketing_segments" ("id","organization_id","name","description","criteria","matched_count","created_by_name","created_at","updated_at")
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9) ON CONFLICT ("id") DO NOTHING`,
      s.id, s.organizationId, s.name, s.description, JSON.stringify(s.criteria), s.matchedCount, s.createdByName, new Date(s.createdAt), new Date(s.updatedAt)
    );
  }
  for (const c of seed.campaigns) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "marketing_campaigns" ("id","organization_id","name","channel","status","segment_id","segment_name","budget","audience_count","sent_count","response_count","conversion_count","start_date","end_date","owner_name","notes","created_at","updated_at")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) ON CONFLICT ("id") DO NOTHING`,
      c.id, c.organizationId, c.name, c.channel, c.status, c.segmentId ?? null, c.segmentName ?? null, c.budget, c.audienceCount, c.sentCount, c.responseCount, c.conversionCount, c.startDate, c.endDate ?? null, c.ownerName, c.notes ?? null, new Date(c.createdAt), new Date(c.updatedAt)
    );
  }
  for (const w of seed.workflows) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "workflow_rules" ("id","organization_id","name","description","trigger","condition_field","condition_operator","condition_value","action_type","action_config","enabled","run_count","last_run_at","created_at","updated_at")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15) ON CONFLICT ("id") DO NOTHING`,
      w.id, w.organizationId, w.name, w.description, w.trigger, w.conditionField ?? null, w.conditionOperator ?? null, w.conditionValue ?? null, w.actionType, JSON.stringify(w.actionConfig), w.enabled, w.runCount, w.lastRunAt ?? null, new Date(w.createdAt), new Date(w.updatedAt)
    );
  }
  for (const k of seed.apiKeys) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "api_keys" ("id","organization_id","name","prefix","key_hash","scopes","created_by_name","last_used_at","created_at")
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) ON CONFLICT ("id") DO NOTHING`,
      k.id, k.organizationId, k.name, k.prefix, k.keyHash, JSON.stringify(k.scopes), k.createdByName, k.lastUsedAt ?? null, new Date(k.createdAt)
    );
  }
  for (const wh of seed.webhooks) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "webhook_endpoints" ("id","organization_id","name","url","events","secret_preview","enabled","last_delivery_status","last_delivery_at","created_at")
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10) ON CONFLICT ("id") DO NOTHING`,
      wh.id, wh.organizationId, wh.name, wh.url, JSON.stringify(wh.events), wh.secretPreview, wh.enabled, wh.lastDeliveryStatus ?? null, wh.lastDeliveryAt ?? null, new Date(wh.createdAt)
    );
  }
  for (const kb of seed.knowledge) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "knowledge_articles" ("id","organization_id","title","category","content","tags","status","author_name","views","created_at","updated_at")
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)
       ON CONFLICT ("id") DO UPDATE SET
         "title" = EXCLUDED."title",
         "category" = EXCLUDED."category",
         "content" = EXCLUDED."content",
         "tags" = EXCLUDED."tags",
         "updated_at" = EXCLUDED."updated_at"`,
      kb.id, kb.organizationId, kb.title, kb.category, kb.content, JSON.stringify(kb.tags), kb.status, kb.authorName, kb.views, new Date(kb.createdAt), new Date(kb.updatedAt)
    );
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO "enterprise_seed_state" ("key","version","updated_at")
     VALUES ('enterprise_seed',$1,CURRENT_TIMESTAMP)
     ON CONFLICT ("key") DO UPDATE SET "version"=$1, "updated_at"=CURRENT_TIMESTAMP`,
    CURRENT_SEED_VERSION
  );
}

export function filterByOrg<T extends { organizationId: string }>(items: T[], orgId?: string): T[] {
  const orgIds = getOrgIds(orgId);
  return items.filter((item) => orgIds.includes(item.organizationId));
}

export function getFallbackStore(): EnterpriseFallbackBundle {
  return memoryStore;
}

export function commitFallbackStore(): void {
  saveFallbackBundle();
}
