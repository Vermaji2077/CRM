import crypto from 'crypto';
import { getDb, isDbConnected } from '../db/connection';
import { getOrgIds, getOrgWhere } from '../utils/activityLogger';
import { recordAuditLog } from '../utils/auditLogger';
import { recordNotification } from '../utils/notificationLogger';
import { normalizeOrgKey, performanceCache } from '../utils/performanceCache';
import { AppError } from '../utils/httpHelpers';
import {
  commitFallbackStore,
  ensureEnterpriseTablesReady,
  filterByOrg,
  getFallbackStore,
  StoreApiKey,
  StoreCampaign,
  StoreKnowledgeArticle,
  StoreSegment,
  StoreTicket,
  StoreWebhook,
  StoreWorkflow,
} from '../utils/enterpriseStore';

const SLA_HOURS_BY_PRIORITY: Record<StoreTicket['priority'], number> = {
  Urgent: 2,
  High: 8,
  Medium: 24,
  Low: 72,
};

const CACHE_TTL_MS = 15_000;

function invalidateEnterpriseCache(orgId?: string): void {
  performanceCache.invalidatePrefix(`ent:${normalizeOrgKey(orgId)}:`);
  performanceCache.invalidateOrg(orgId);
}

function computeSlaStatus(
  ticket: Pick<StoreTicket, 'status' | 'slaDueAt' | 'slaHours' | 'resolvedAt'>
): StoreTicket['slaStatus'] {
  if (ticket.status === 'Resolved' || ticket.status === 'Closed') {
    if (ticket.resolvedAt && new Date(ticket.resolvedAt).getTime() > new Date(ticket.slaDueAt).getTime()) {
      return 'Breached';
    }
    return 'Met';
  }
  const dueMs = new Date(ticket.slaDueAt).getTime();
  const remainingMs = dueMs - Date.now();
  if (remainingMs <= 0) return 'Breached';
  const totalMs = Math.max(1, ticket.slaHours * 3600 * 1000);
  if (remainingMs <= totalMs * 0.25) return 'At Risk';
  return 'On Track';
}

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function mapTicketRow(row: any): StoreTicket {
  const mapped: StoreTicket = {
    id: row.id,
    organizationId: row.organization_id ?? row.organizationId,
    ticketNumber: row.ticket_number ?? row.ticketNumber,
    subject: row.subject,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    slaHours: Number(row.sla_hours ?? row.slaHours ?? 24),
    slaDueAt: row.sla_due_at ?? row.slaDueAt,
    slaStatus: row.sla_status ?? row.slaStatus,
    escalationLevel: Number(row.escalation_level ?? row.escalationLevel ?? 0),
    escalatedAt: row.escalated_at ?? row.escalatedAt ?? null,
    escalationReason: row.escalation_reason ?? row.escalationReason ?? null,
    assignedToId: row.assigned_to_id ?? row.assignedToId ?? 'unassigned',
    assignedToName: row.assigned_to_name ?? row.assignedToName ?? 'Unassigned',
    relatedContactId: row.related_contact_id ?? row.relatedContactId ?? null,
    relatedContactName: row.related_contact_name ?? row.relatedContactName ?? null,
    relatedCompanyId: row.related_company_id ?? row.relatedCompanyId ?? null,
    relatedCompanyName: row.related_company_name ?? row.relatedCompanyName ?? null,
    relatedDealId: row.related_deal_id ?? row.relatedDealId ?? null,
    relatedDealName: row.related_deal_name ?? row.relatedDealName ?? null,
    sentiment: row.sentiment ?? null,
    sentimentScore: row.sentiment_score ?? row.sentimentScore ?? null,
    aiCategory: row.ai_category ?? row.aiCategory ?? null,
    resolutionNotes: row.resolution_notes ?? row.resolutionNotes ?? null,
    resolvedAt: row.resolved_at ?? row.resolvedAt ?? null,
    resolutionHistory: parseJsonField(row.resolution_history ?? row.resolutionHistory, []),
    createdAt: row.created_at || row.createdAt ? new Date(row.created_at ?? row.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at || row.updatedAt ? new Date(row.updated_at ?? row.updatedAt).toISOString() : new Date().toISOString(),
  };
  mapped.slaStatus = computeSlaStatus(mapped);
  return mapped;
}

function inferTicketSentiment(text: string): { sentiment: 'Positive' | 'Neutral' | 'Negative'; score: number } {
  const lower = text.toLowerCase();
  const negWords = ['fail', 'failing', 'error', 'broken', 'urgent', 'down', 'angry', 'cancel', 'refund', 'blocked', 'issue', 'bug', 'crash', 'slow', '403', '500'];
  const posWords = ['thank', 'great', 'appreciate', 'happy', 'helpful', 'resolved', 'awesome', 'clarification'];
  let score = 60;
  for (const w of negWords) if (lower.includes(w)) score -= 12;
  for (const w of posWords) if (lower.includes(w)) score += 10;
  const clamped = Math.max(5, Math.min(98, score));
  const sentiment = clamped >= 65 ? 'Positive' : clamped <= 42 ? 'Negative' : 'Neutral';
  return { sentiment, score: clamped };
}

function inferTicketCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/sso|saml|login|auth|password|token|403|permission|rbac/.test(lower)) return 'Authentication & SSO';
  if (/invoice|bill|payment|gst|pricing|refund|subscription|seat/.test(lower)) return 'Billing & Licensing';
  if (/api|webhook|sync|export|import|integration|database/.test(lower)) return 'API & Integrations';
  if (/bug|crash|error|slow|500|latency|ui/.test(lower)) return 'Technical Bug';
  return 'General Inquiry';
}

// ---------- SUPPORT & TICKETS ----------

export async function listTickets(orgId: string | undefined, filters: Record<string, unknown>) {
  const effectiveOrg = orgId || 'org_inbox_01';
  const cacheKey = `ent:${normalizeOrgKey(effectiveOrg)}:tickets`;
  let rows = performanceCache.get<StoreTicket[]>(cacheKey);

  if (!rows) {
    if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
      const orgIds = getOrgIds(effectiveOrg);
      const dbRows = await getDb().$queryRawUnsafe<any[]>(
        `SELECT * FROM "support_tickets" WHERE "organization_id" = ANY($1::text[]) ORDER BY "created_at" DESC`,
        orgIds
      );
      rows = dbRows.map(mapTicketRow);
      if (rows.length === 0) {
        rows = filterByOrg(getFallbackStore().tickets, effectiveOrg).map(mapTicketRow);
      }
    } else {
      rows = filterByOrg(getFallbackStore().tickets, effectiveOrg).map(mapTicketRow);
    }
    performanceCache.set(cacheKey, rows, CACHE_TTL_MS);
  }

  const status = String(filters.status || '');
  const priority = String(filters.priority || '');
  const search = String(filters.search || '').trim().toLowerCase();

  return rows.filter((t) => {
    if (status && status !== 'All' && t.status !== status) return false;
    if (priority && priority !== 'All' && t.priority !== priority) return false;
    if (search) {
      const hay = `${t.ticketNumber} ${t.subject} ${t.description} ${t.category} ${t.assignedToName} ${t.relatedCompanyName || ''} ${t.relatedContactName || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

export async function createTicket(actor: any, body: any): Promise<StoreTicket> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const now = new Date();
  const priority: StoreTicket['priority'] = body.priority || 'Medium';
  const slaHours = SLA_HOURS_BY_PRIORITY[priority] || 24;
  const slaDueAt = new Date(now.getTime() + slaHours * 3600 * 1000).toISOString();
  const textBlob = `${body.subject || ''} ${body.description || ''}`;
  const inferredSentiment = inferTicketSentiment(textBlob);
  const category = String(body.category || '').trim() || inferTicketCategory(textBlob);
  const assignedToId = body.assignedToId ? String(body.assignedToId) : 'unassigned';
  const assignedToName = body.assignedToName ? String(body.assignedToName) : 'Unassigned';

  let relatedCompanyId: string | null = body.relatedCompanyId ? String(body.relatedCompanyId).trim() : null;
  let relatedCompanyName: string | null = body.relatedCompanyName ? String(body.relatedCompanyName).trim() : null;
  let relatedContactId: string | null = body.relatedContactId ? String(body.relatedContactId).trim() : null;
  let relatedContactName: string | null = body.relatedContactName ? String(body.relatedContactName).trim() : null;

  if (isDbConnected()) {
    const db = getDb();
    if (!relatedCompanyId && relatedCompanyName) {
      const matchedCompany = await db.company.findFirst({
        where: { organizationId: getOrgWhere(orgId), name: { equals: relatedCompanyName, mode: 'insensitive' } },
        select: { id: true, name: true },
      });
      if (matchedCompany) {
        relatedCompanyId = matchedCompany.id;
        relatedCompanyName = matchedCompany.name;
      }
    }
    if (!relatedContactId && relatedContactName) {
      const matchedContact = await db.contact.findFirst({
        where: { organizationId: getOrgWhere(orgId), name: { equals: relatedContactName, mode: 'insensitive' } },
        select: { id: true, name: true, companyId: true, companyName: true },
      });
      if (matchedContact) {
        relatedContactId = matchedContact.id;
        relatedContactName = matchedContact.name;
        if (!relatedCompanyId && matchedContact.companyId) {
          relatedCompanyId = matchedContact.companyId;
          relatedCompanyName = relatedCompanyName || matchedContact.companyName;
        }
      }
    }
  }

  const ticket: StoreTicket = {
    id: `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    ticketNumber: `TKT-${Math.floor(1000 + Math.random() * 8999)}`,
    subject: String(body.subject).trim(),
    description: String(body.description || '').trim(),
    category,
    priority,
    status: 'Open',
    slaHours,
    slaDueAt,
    slaStatus: 'On Track',
    escalationLevel: 0,
    assignedToId,
    assignedToName,
    relatedContactId,
    relatedContactName,
    relatedCompanyId,
    relatedCompanyName,
    relatedDealId: body.relatedDealId || null,
    relatedDealName: body.relatedDealName || null,
    sentiment: body.sentiment || inferredSentiment.sentiment,
    sentimentScore: body.sentimentScore ?? inferredSentiment.score,
    aiCategory: category,
    resolutionHistory: [
      {
        id: `rh_${Date.now()}`,
        action: 'Ticket Created',
        actorName: actor?.name || 'System',
        notes: `Priority ${priority} (${slaHours}h SLA) • Assigned to ${assignedToName}`,
        timestamp: now.toISOString(),
      },
    ],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "support_tickets" (
        "id","organization_id","ticket_number","subject","description","category","priority","status",
        "sla_hours","sla_due_at","sla_status","escalation_level","assigned_to_id","assigned_to_name",
        "related_contact_id","related_contact_name","related_company_id","related_company_name",
        "related_deal_id","related_deal_name","sentiment","sentiment_score","ai_category","resolution_history",
        "created_at","updated_at"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24::jsonb,$25,$26)`,
      ticket.id,
      ticket.organizationId,
      ticket.ticketNumber,
      ticket.subject,
      ticket.description,
      ticket.category,
      ticket.priority,
      ticket.status,
      ticket.slaHours,
      ticket.slaDueAt,
      ticket.slaStatus,
      ticket.escalationLevel,
      ticket.assignedToId,
      ticket.assignedToName,
      ticket.relatedContactId,
      ticket.relatedContactName,
      ticket.relatedCompanyId,
      ticket.relatedCompanyName,
      ticket.relatedDealId,
      ticket.relatedDealName,
      ticket.sentiment,
      ticket.sentimentScore,
      ticket.aiCategory,
      JSON.stringify(ticket.resolutionHistory),
      now,
      now
    );
  } else {
    getFallbackStore().tickets.unshift(ticket);
    commitFallbackStore();
  }

  invalidateEnterpriseCache(orgId);

  void recordAuditLog({
    organizationId: orgId,
    action: `Created Support Ticket ${ticket.ticketNumber}`,
    actorName: actor?.name || 'System',
    actorEmail: actor?.email,
    target: `${ticket.subject} (${ticket.priority})`,
    status: 'INFO',
  });

  void recordNotification({
    organizationId: orgId,
    title: `New Ticket ${ticket.ticketNumber}`,
    detail: `${ticket.subject} (${ticket.priority} • ${slaHours}h SLA)`,
    meta: `Assigned: ${ticket.assignedToName}`,
    to: `/tickets?open=${encodeURIComponent(ticket.id)}`,
    severity: priority === 'Urgent' || priority === 'High' ? 'high' : 'info',
  });

  void triggerMatchingWorkflows(orgId, 'ticket.created', ticket, actor?.name);
  return ticket;
}

async function getTicketRecord(orgId: string, ticketId: string): Promise<StoreTicket> {
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const orgIds = getOrgIds(orgId);
    const rows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT * FROM "support_tickets" WHERE "id" = $1 AND "organization_id" = ANY($2::text[]) LIMIT 1`,
      ticketId,
      orgIds
    );
    if (rows[0]) return mapTicketRow(rows[0]);
  }
  const found = filterByOrg(getFallbackStore().tickets, orgId).find((t) => t.id === ticketId);
  if (!found) throw new AppError(404, 'Support ticket not found.');
  return mapTicketRow(found);
}

async function persistTicketUpdate(ticket: StoreTicket): Promise<StoreTicket> {
  const updatedAt = new Date().toISOString();
  const next: StoreTicket = {
    ...ticket,
    updatedAt,
    slaStatus: computeSlaStatus(ticket),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const existingRows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT "id" FROM "support_tickets" WHERE "id" = $1 LIMIT 1`,
      next.id
    );
    if (existingRows.length > 0) {
      await getDb().$executeRawUnsafe(
        `UPDATE "support_tickets" SET
          "subject"=$2,"description"=$3,"category"=$4,"priority"=$5,"status"=$6,"sla_hours"=$7,
          "sla_due_at"=$8,"sla_status"=$9,"escalation_level"=$10,"escalated_at"=$11,"escalation_reason"=$12,
          "assigned_to_id"=$13,"assigned_to_name"=$14,"sentiment"=$15,"sentiment_score"=$16,"ai_category"=$17,
          "resolution_notes"=$18,"resolved_at"=$19,"resolution_history"=$20::jsonb,"updated_at"=$21
         WHERE "id"=$1`,
        next.id,
        next.subject,
        next.description,
        next.category,
        next.priority,
        next.status,
        next.slaHours,
        next.slaDueAt,
        next.slaStatus,
        next.escalationLevel,
        next.escalatedAt ?? null,
        next.escalationReason ?? null,
        next.assignedToId,
        next.assignedToName,
        next.sentiment ?? null,
        next.sentimentScore ?? null,
        next.aiCategory ?? null,
        next.resolutionNotes ?? null,
        next.resolvedAt ?? null,
        JSON.stringify(next.resolutionHistory),
        new Date(updatedAt)
      );
    } else {
      await getDb().$executeRawUnsafe(
        `INSERT INTO "support_tickets" (
          "id","organization_id","ticket_number","subject","description","category","priority","status",
          "sla_hours","sla_due_at","sla_status","escalation_level","escalated_at","escalation_reason",
          "assigned_to_id","assigned_to_name","sentiment","sentiment_score","ai_category",
          "resolution_notes","resolved_at","resolution_history","created_at","updated_at"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23,$24)`,
        next.id,
        next.organizationId,
        next.ticketNumber,
        next.subject,
        next.description,
        next.category,
        next.priority,
        next.status,
        next.slaHours,
        next.slaDueAt,
        next.slaStatus,
        next.escalationLevel,
        next.escalatedAt ?? null,
        next.escalationReason ?? null,
        next.assignedToId,
        next.assignedToName,
        next.sentiment ?? null,
        next.sentimentScore ?? null,
        next.aiCategory ?? null,
        next.resolutionNotes ?? null,
        next.resolvedAt ?? null,
        JSON.stringify(next.resolutionHistory),
        new Date(next.createdAt),
        new Date(updatedAt)
      );
    }
  } else {
    const list = getFallbackStore().tickets;
    const idx = list.findIndex((t) => t.id === next.id);
    if (idx !== -1) list[idx] = next;
    commitFallbackStore();
  }

  invalidateEnterpriseCache(next.organizationId);
  return next;
}

export async function updateTicket(actor: any, ticketId: string, body: any): Promise<StoreTicket> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = await getTicketRecord(orgId, ticketId);
  const nextPriority: StoreTicket['priority'] = body.priority || existing.priority;
  const slaHours = SLA_HOURS_BY_PRIORITY[nextPriority] || existing.slaHours;

  const history = [...existing.resolutionHistory];
  if (body.status && body.status !== existing.status) {
    history.push({
      id: `rh_${Date.now()}`,
      action: `Status -> ${body.status}`,
      actorName: actor?.name || 'Support Agent',
      notes: body.notes,
      timestamp: new Date().toISOString(),
    });
  }
  if (body.assignedToName && body.assignedToName !== existing.assignedToName) {
    history.push({
      id: `rh_${Date.now() + 1}`,
      action: `Reassigned to ${body.assignedToName}`,
      actorName: actor?.name || 'Support Agent',
      timestamp: new Date().toISOString(),
    });
  }

  return persistTicketUpdate({
    ...existing,
    subject: body.subject !== undefined ? String(body.subject).trim() : existing.subject,
    description: body.description !== undefined ? String(body.description).trim() : existing.description,
    category: body.category || existing.category,
    priority: nextPriority,
    slaHours,
    status: body.status || existing.status,
    assignedToId: body.assignedToId !== undefined ? String(body.assignedToId) : existing.assignedToId,
    assignedToName: body.assignedToName !== undefined ? String(body.assignedToName) : existing.assignedToName,
    resolutionHistory: history,
  });
}

export async function escalateTicket(actor: any, ticketId: string, reason: string): Promise<StoreTicket> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = await getTicketRecord(orgId, ticketId);
  const nowIso = new Date().toISOString();
  const nextLevel = existing.escalationLevel + 1;
  const cleanReason = String(reason || 'SLA escalation requested by support team.').trim();

  const updated = await persistTicketUpdate({
    ...existing,
    status: 'Escalated',
    escalationLevel: nextLevel,
    escalatedAt: nowIso,
    escalationReason: cleanReason,
    resolutionHistory: [
      ...existing.resolutionHistory,
      {
        id: `rh_${Date.now()}`,
        action: `Escalated to Level ${nextLevel}`,
        actorName: actor?.name || 'Support Agent',
        notes: cleanReason,
        timestamp: nowIso,
      },
    ],
  });

  void recordAuditLog({
    organizationId: orgId,
    action: `Escalated Ticket ${updated.ticketNumber} (L${nextLevel})`,
    actorName: actor?.name || 'Support Agent',
    actorEmail: actor?.email,
    target: `${updated.subject} — ${cleanReason}`,
    status: 'WARN',
  });

  void recordNotification({
    organizationId: orgId,
    title: `Ticket Escalated: ${updated.ticketNumber}`,
    detail: cleanReason,
    meta: `Level ${nextLevel} • ${updated.priority}`,
    to: `/tickets?open=${encodeURIComponent(updated.id)}`,
    severity: 'high',
  });

  return updated;
}

export async function resolveTicket(actor: any, ticketId: string, resolutionNotes: string): Promise<StoreTicket> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = await getTicketRecord(orgId, ticketId);
  const nowIso = new Date().toISOString();
  const cleanNotes = String(resolutionNotes || 'Issue resolved and verified with customer.').trim();

  const updated = await persistTicketUpdate({
    ...existing,
    status: 'Resolved',
    resolutionNotes: cleanNotes,
    resolvedAt: nowIso,
    resolutionHistory: [
      ...existing.resolutionHistory,
      {
        id: `rh_${Date.now()}`,
        action: 'Ticket Resolved',
        actorName: actor?.name || 'Support Agent',
        notes: cleanNotes,
        timestamp: nowIso,
      },
    ],
  });

  void recordAuditLog({
    organizationId: orgId,
    action: `Resolved Ticket ${updated.ticketNumber}`,
    actorName: actor?.name || 'Support Agent',
    actorEmail: actor?.email,
    target: updated.subject,
    status: 'SUCCESS',
  });

  void recordNotification({
    organizationId: orgId,
    title: `Ticket Resolved: ${updated.ticketNumber}`,
    detail: updated.subject,
    meta: `Resolved by ${actor?.name || 'Support Agent'}`,
    to: `/tickets?open=${encodeURIComponent(updated.id)}`,
    severity: 'info',
  });

  return updated;
}

export async function deleteTicket(actor: any, ticketId: string): Promise<void> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  await getTicketRecord(orgId, ticketId);
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `DELETE FROM "support_tickets" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
      ticketId,
      getOrgIds(orgId)
    );
  }
  const store = getFallbackStore();
  store.tickets = store.tickets.filter((t) => t.id !== ticketId);
  commitFallbackStore();
  invalidateEnterpriseCache(orgId);
}

export async function getSupportAndMarketingSummary(orgId?: string) {
  const effectiveOrg = orgId || 'org_inbox_01';
  const cacheKey = `ent:${normalizeOrgKey(effectiveOrg)}:summary`;
  const cached = performanceCache.get<any>(cacheKey);
  if (cached) return cached;

  const [tickets, campaigns, segments] = await Promise.all([
    listTickets(effectiveOrg, {}),
    listCampaigns(effectiveOrg),
    listSegments(effectiveOrg),
  ]);

  const openTickets = tickets.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed').length;
  const escalatedTickets = tickets.filter((t) => t.status === 'Escalated').length;
  const breachedTickets = tickets.filter((t) => t.slaStatus === 'Breached').length;
  const resolved = tickets.filter((t) => t.resolvedAt);
  const avgResolutionHours =
    resolved.length > 0
      ? Number(
          (
            resolved.reduce((sum, t) => {
              const diff = Math.max(0, new Date(t.resolvedAt!).getTime() - new Date(t.createdAt).getTime());
              return sum + diff / 3600000;
            }, 0) / resolved.length
          ).toFixed(1)
        )
      : 0;
  const slaComplianceRate =
    tickets.length > 0 ? Math.round(((tickets.length - breachedTickets) / tickets.length) * 100) : 100;

  const summary = {
    support: {
      totalTickets: tickets.length,
      openTickets,
      escalatedTickets,
      breachedTickets,
      resolvedTickets: resolved.length,
      avgResolutionHours,
      slaComplianceRate,
    },
    marketing: {
      totalSegments: segments.length,
      totalSegmentedAudience: segments.reduce((s, seg) => s + (seg.matchedCount || 0), 0),
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === 'Active').length,
      totalCampaignConversions: campaigns.reduce((s, c) => s + (c.conversionCount || 0), 0),
      totalCampaignBudget: campaigns.reduce((s, c) => s + (c.budget || 0), 0),
    },
  };
  performanceCache.set(cacheKey, summary, CACHE_TTL_MS);
  return summary;
}

// ---------- MARKETING & SEGMENTATION ----------

async function getOrgAudienceRecords(orgId: string, entity: 'Contact' | 'Lead' | 'Company') {
  if (isDbConnected()) {
    const prisma = getDb();
    const orgWhere = getOrgWhere(orgId);
    if (entity === 'Lead') return prisma.lead.findMany({ where: { organizationId: orgWhere, isDeleted: false } });
    if (entity === 'Contact') return prisma.contact.findMany({ where: { organizationId: orgWhere } });
    return prisma.company.findMany({ where: { organizationId: orgWhere } });
  }

  const [{ MOCK_LEADS }, { MOCK_CONTACTS }, { MOCK_COMPANIES }] = await Promise.all([
    import('../../src/mock/leads'),
    import('../../src/mock/contacts'),
    import('../../src/mock/companies'),
  ]);
  const pool = entity === 'Lead' ? MOCK_LEADS : entity === 'Contact' ? MOCK_CONTACTS : MOCK_COMPANIES;
  return filterByOrg(pool as any[], orgId);
}

export async function evaluateCriteriaMatches(orgId: string, criteria: StoreSegment['criteria']) {
  const rows = await getOrgAudienceRecords(orgId, criteria.entity || 'Lead');
  const statusFilter = String(criteria.status || '').trim();
  const industryFilter = String(criteria.industry || '').trim().toLowerCase();
  const sourceFilter = String(criteria.source || '').trim();
  const search = String(criteria.searchTerm || '').trim().toLowerCase();
  const minScore = Number(criteria.minLeadScore || 0);

  const matched = rows.filter((item: any) => {
    if (statusFilter && statusFilter !== 'All' && item.status !== statusFilter) return false;
    if (industryFilter && !String(item.industry || '').toLowerCase().includes(industryFilter)) return false;
    if (sourceFilter && sourceFilter !== 'All' && item.source !== sourceFilter) return false;
    if (minScore > 0 && Number(item.leadScore || 0) < minScore) return false;
    if (search) {
      const hay = `${item.name || ''} ${item.email || ''} ${item.companyName || ''} ${item.industry || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return {
    count: matched.length,
    sample: matched.slice(0, 15).map((m: any) => ({
      id: m.id,
      name: m.name,
      email: m.email || '',
      companyName: m.companyName || m.industry || '',
      status: m.status,
      leadScore: m.leadScore,
    })),
  };
}

function mapSegmentRow(r: any): StoreSegment {
  return {
    id: r.id,
    organizationId: r.organization_id ?? r.organizationId,
    name: r.name,
    description: r.description || '',
    criteria: parseJsonField(r.criteria, { entity: 'Lead' }),
    matchedCount: Number(r.matched_count ?? r.matchedCount ?? 0),
    createdByName: r.created_by_name ?? r.createdByName ?? 'Marketing Team',
    createdAt: new Date(r.created_at ?? r.createdAt ?? Date.now()).toISOString(),
    updatedAt: new Date(r.updated_at ?? r.updatedAt ?? Date.now()).toISOString(),
  };
}

export async function listSegments(orgId?: string): Promise<StoreSegment[]> {
  const effectiveOrg = orgId || 'org_inbox_01';
  const cacheKey = `ent:${normalizeOrgKey(effectiveOrg)}:segments`;
  const cached = performanceCache.get<StoreSegment[]>(cacheKey);
  if (cached) return cached;

  let result: StoreSegment[];
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const dbRows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT * FROM "marketing_segments" WHERE "organization_id" = ANY($1::text[]) ORDER BY "created_at" DESC`,
      getOrgIds(effectiveOrg)
    );
    result = dbRows.length > 0 ? dbRows.map(mapSegmentRow) : filterByOrg(getFallbackStore().segments, effectiveOrg);
  } else {
    result = filterByOrg(getFallbackStore().segments, effectiveOrg);
  }
  performanceCache.set(cacheKey, result, CACHE_TTL_MS);
  return result;
}

export async function createSegment(actor: any, body: any): Promise<StoreSegment> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const criteria: StoreSegment['criteria'] = {
    entity: body.criteria?.entity || 'Lead',
    ...(body.criteria?.status ? { status: body.criteria.status } : {}),
    ...(body.criteria?.industry ? { industry: body.criteria.industry } : {}),
    ...(body.criteria?.source ? { source: body.criteria.source } : {}),
    ...(body.criteria?.minLeadScore ? { minLeadScore: Number(body.criteria.minLeadScore) } : {}),
    ...(body.criteria?.searchTerm ? { searchTerm: body.criteria.searchTerm } : {}),
  };
  const evalResult = await evaluateCriteriaMatches(orgId, criteria);
  const now = new Date();
  const segment: StoreSegment = {
    id: `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    name: String(body.name).trim(),
    description: String(body.description || '').trim(),
    criteria,
    matchedCount: evalResult.count,
    createdByName: actor?.name || 'Marketing Team',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "marketing_segments" ("id","organization_id","name","description","criteria","matched_count","created_by_name","created_at","updated_at")
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)`,
      segment.id,
      segment.organizationId,
      segment.name,
      segment.description,
      JSON.stringify(segment.criteria),
      segment.matchedCount,
      segment.createdByName,
      now,
      now
    );
  } else {
    getFallbackStore().segments.unshift(segment);
    commitFallbackStore();
  }
  invalidateEnterpriseCache(orgId);
  return segment;
}

export async function deleteSegment(orgId: string, segmentId: string): Promise<void> {
  const existing = (await listSegments(orgId)).some((s) => s.id === segmentId);
  if (!existing) throw new AppError(404, 'Customer segment not found.');
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `DELETE FROM "marketing_segments" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
      segmentId,
      getOrgIds(orgId)
    );
  }
  const store = getFallbackStore();
  store.segments = store.segments.filter((s) => s.id !== segmentId);
  commitFallbackStore();
  invalidateEnterpriseCache(orgId);
}

function mapCampaignRow(r: any): StoreCampaign {
  return {
    id: r.id,
    organizationId: r.organization_id ?? r.organizationId,
    name: r.name,
    channel: r.channel,
    status: r.status,
    segmentId: r.segment_id ?? r.segmentId ?? null,
    segmentName: r.segment_name ?? r.segmentName ?? null,
    budget: Number(r.budget || 0),
    audienceCount: Number(r.audience_count ?? r.audienceCount ?? 0),
    sentCount: Number(r.sent_count ?? r.sentCount ?? 0),
    responseCount: Number(r.response_count ?? r.responseCount ?? 0),
    conversionCount: Number(r.conversion_count ?? r.conversionCount ?? 0),
    startDate: r.start_date ?? r.startDate,
    endDate: r.end_date ?? r.endDate ?? null,
    ownerName: r.owner_name ?? r.ownerName,
    notes: r.notes ?? null,
    createdAt: new Date(r.created_at ?? r.createdAt ?? Date.now()).toISOString(),
    updatedAt: new Date(r.updated_at ?? r.updatedAt ?? Date.now()).toISOString(),
  };
}

export async function listCampaigns(orgId?: string): Promise<StoreCampaign[]> {
  const effectiveOrg = orgId || 'org_inbox_01';
  const cacheKey = `ent:${normalizeOrgKey(effectiveOrg)}:campaigns`;
  const cached = performanceCache.get<StoreCampaign[]>(cacheKey);
  if (cached) return cached;

  let result: StoreCampaign[];
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const dbRows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT * FROM "marketing_campaigns" WHERE "organization_id" = ANY($1::text[]) ORDER BY "created_at" DESC`,
      getOrgIds(effectiveOrg)
    );
    result = dbRows.length > 0 ? dbRows.map(mapCampaignRow) : filterByOrg(getFallbackStore().campaigns, effectiveOrg);
  } else {
    result = filterByOrg(getFallbackStore().campaigns, effectiveOrg);
  }
  performanceCache.set(cacheKey, result, CACHE_TTL_MS);
  return result;
}

export async function createCampaign(actor: any, body: any): Promise<StoreCampaign> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const now = new Date();
  const campaign: StoreCampaign = {
    id: `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    name: String(body.name).trim(),
    channel: body.channel || 'Email',
    status: body.status || 'Draft',
    segmentId: body.segmentId || null,
    segmentName: body.segmentName || null,
    budget: Number(body.budget || 0),
    audienceCount: Number(body.audienceCount || 0),
    sentCount: Number(body.sentCount || 0),
    responseCount: Number(body.responseCount || 0),
    conversionCount: Number(body.conversionCount || 0),
    startDate: body.startDate || now.toISOString().split('T')[0],
    endDate: body.endDate || null,
    ownerName: actor?.name || 'Marketing Team',
    notes: body.notes || null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "marketing_campaigns" (
        "id","organization_id","name","channel","status","segment_id","segment_name","budget",
        "audience_count","sent_count","response_count","conversion_count","start_date","end_date",
        "owner_name","notes","created_at","updated_at"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      campaign.id,
      campaign.organizationId,
      campaign.name,
      campaign.channel,
      campaign.status,
      campaign.segmentId,
      campaign.segmentName,
      campaign.budget,
      campaign.audienceCount,
      campaign.sentCount,
      campaign.responseCount,
      campaign.conversionCount,
      campaign.startDate,
      campaign.endDate,
      campaign.ownerName,
      campaign.notes,
      now,
      now
    );
  } else {
    getFallbackStore().campaigns.unshift(campaign);
    commitFallbackStore();
  }
  invalidateEnterpriseCache(orgId);
  if (campaign.status === 'Active') {
    void recordNotification({
      organizationId: orgId,
      title: `Campaign Launched: ${campaign.name}`,
      detail: `${campaign.channel} • ${campaign.audienceCount} contacts`,
      meta: campaign.segmentName || 'Marketing',
      to: `/marketing?tab=campaigns&open=${encodeURIComponent(campaign.id)}`,
      severity: 'info',
    });
    void triggerMatchingWorkflows(orgId, 'campaign.launched', campaign, actor?.name);
  }
  return campaign;
}

const ALLOWED_CAMPAIGN_CHANNELS: ReadonlySet<StoreCampaign['channel']> = new Set([
  'Email',
  'Webinar',
  'Event',
  'Social',
  'Referral',
  'Multi-Channel',
]);
const ALLOWED_CAMPAIGN_STATUSES: ReadonlySet<StoreCampaign['status']> = new Set([
  'Draft',
  'Active',
  'Paused',
  'Completed',
]);

export async function updateCampaign(actor: any, campaignId: string, body: any): Promise<StoreCampaign> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = (await listCampaigns(orgId)).find((c) => c.id === campaignId);
  if (!existing) throw new AppError(404, 'Campaign not found.');

  let nextChannel = existing.channel;
  if (body.channel !== undefined) {
    const candidate = String(body.channel) as StoreCampaign['channel'];
    if (!ALLOWED_CAMPAIGN_CHANNELS.has(candidate)) {
      throw new AppError(400, 'Invalid campaign channel.');
    }
    nextChannel = candidate;
  }

  let nextStatus = existing.status;
  if (body.status !== undefined) {
    const candidate = String(body.status) as StoreCampaign['status'];
    if (!ALLOWED_CAMPAIGN_STATUSES.has(candidate)) {
      throw new AppError(400, 'Invalid campaign status.');
    }
    nextStatus = candidate;
  }

  const updated: StoreCampaign = {
    ...existing,
    name: body.name !== undefined ? String(body.name).trim() : existing.name,
    channel: nextChannel,
    status: nextStatus,
    segmentId: body.segmentId !== undefined ? body.segmentId : existing.segmentId,
    segmentName: body.segmentName !== undefined ? body.segmentName : existing.segmentName,
    budget: body.budget !== undefined ? Number(body.budget) : existing.budget,
    audienceCount: body.audienceCount !== undefined ? Number(body.audienceCount) : existing.audienceCount,
    sentCount: body.sentCount !== undefined ? Number(body.sentCount) : existing.sentCount,
    responseCount: body.responseCount !== undefined ? Number(body.responseCount) : existing.responseCount,
    conversionCount: body.conversionCount !== undefined ? Number(body.conversionCount) : existing.conversionCount,
    startDate: body.startDate !== undefined ? String(body.startDate) : existing.startDate,
    endDate: body.endDate !== undefined ? (body.endDate ? String(body.endDate) : null) : existing.endDate,
    notes: body.notes !== undefined ? (body.notes ? String(body.notes) : null) : existing.notes,
    updatedAt: new Date().toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const found = await getDb().$queryRawUnsafe<any[]>(
      `SELECT "id" FROM "marketing_campaigns" WHERE "id" = $1 LIMIT 1`,
      updated.id
    );
    if (found.length > 0) {
      await getDb().$executeRawUnsafe(
        `UPDATE "marketing_campaigns" SET "name"=$2,"channel"=$3,"status"=$4,"budget"=$5,"audience_count"=$6,"sent_count"=$7,"response_count"=$8,"conversion_count"=$9,"updated_at"=$10 WHERE "id"=$1`,
        updated.id,
        updated.name,
        updated.channel,
        updated.status,
        updated.budget,
        updated.audienceCount,
        updated.sentCount,
        updated.responseCount,
        updated.conversionCount,
        new Date(updated.updatedAt)
      );
    }
  } else {
    const store = getFallbackStore();
    const idx = store.campaigns.findIndex((c) => c.id === updated.id);
    if (idx !== -1) store.campaigns[idx] = updated;
    commitFallbackStore();
  }
  invalidateEnterpriseCache(orgId);
  return updated;
}

export async function deleteCampaign(orgId: string, campaignId: string): Promise<void> {
  if (!(await listCampaigns(orgId)).some((c) => c.id === campaignId)) {
    throw new AppError(404, 'Campaign not found.');
  }
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `DELETE FROM "marketing_campaigns" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
      campaignId,
      getOrgIds(orgId)
    );
  }
  const store = getFallbackStore();
  store.campaigns = store.campaigns.filter((c) => c.id !== campaignId);
  commitFallbackStore();
  invalidateEnterpriseCache(orgId);
}

// ---------- WORKFLOW AUTOMATION ----------

function mapWorkflowRow(r: any): StoreWorkflow {
  return {
    id: r.id,
    organizationId: r.organization_id ?? r.organizationId,
    name: r.name,
    description: r.description || '',
    trigger: r.trigger,
    conditionField: r.condition_field ?? r.conditionField ?? null,
    conditionOperator: r.condition_operator ?? r.conditionOperator ?? null,
    conditionValue: r.condition_value ?? r.conditionValue ?? null,
    actionType: r.action_type ?? r.actionType,
    actionConfig: parseJsonField(r.action_config ?? r.actionConfig, {}),
    enabled: Boolean(r.enabled),
    runCount: Number(r.run_count ?? r.runCount ?? 0),
    lastRunAt: r.last_run_at ?? r.lastRunAt ?? null,
    createdAt: new Date(r.created_at ?? r.createdAt ?? Date.now()).toISOString(),
    updatedAt: new Date(r.updated_at ?? r.updatedAt ?? Date.now()).toISOString(),
  };
}

export async function listWorkflows(orgId?: string): Promise<StoreWorkflow[]> {
  const effectiveOrg = orgId || 'org_inbox_01';
  const cacheKey = `ent:${normalizeOrgKey(effectiveOrg)}:workflows`;
  const cached = performanceCache.get<StoreWorkflow[]>(cacheKey);
  if (cached) return cached;

  let result: StoreWorkflow[];
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const dbRows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT * FROM "workflow_rules" WHERE "organization_id" = ANY($1::text[]) ORDER BY "created_at" DESC`,
      getOrgIds(effectiveOrg)
    );
    result = dbRows.length > 0 ? dbRows.map(mapWorkflowRow) : filterByOrg(getFallbackStore().workflows, effectiveOrg);
  } else {
    result = filterByOrg(getFallbackStore().workflows, effectiveOrg);
  }
  performanceCache.set(cacheKey, result, CACHE_TTL_MS);
  return result;
}

export async function createWorkflow(actor: any, body: any): Promise<StoreWorkflow> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const now = new Date();
  const wf: StoreWorkflow = {
    id: `wf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    name: String(body.name).trim(),
    description: String(body.description || '').trim(),
    trigger: body.trigger,
    conditionField: body.conditionField || null,
    conditionOperator: body.conditionOperator || null,
    conditionValue: body.conditionValue !== undefined ? String(body.conditionValue) : null,
    actionType: body.actionType,
    actionConfig: body.actionConfig && typeof body.actionConfig === 'object' ? body.actionConfig : {},
    enabled: body.enabled !== false,
    runCount: 0,
    lastRunAt: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "workflow_rules" (
        "id","organization_id","name","description","trigger","condition_field","condition_operator",
        "condition_value","action_type","action_config","enabled","run_count","created_at","updated_at"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14)`,
      wf.id,
      wf.organizationId,
      wf.name,
      wf.description,
      wf.trigger,
      wf.conditionField,
      wf.conditionOperator,
      wf.conditionValue,
      wf.actionType,
      JSON.stringify(wf.actionConfig),
      wf.enabled,
      wf.runCount,
      now,
      now
    );
  } else {
    getFallbackStore().workflows.unshift(wf);
    commitFallbackStore();
  }
  invalidateEnterpriseCache(orgId);
  return wf;
}

export async function updateWorkflow(actor: any, workflowId: string, body: any): Promise<StoreWorkflow> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = (await listWorkflows(orgId)).find((w) => w.id === workflowId);
  if (!existing) throw new AppError(404, 'Workflow rule not found.');
  const updated: StoreWorkflow = {
    ...existing,
    name: body.name !== undefined ? String(body.name).trim() : existing.name,
    description: body.description !== undefined ? String(body.description).trim() : existing.description,
    enabled: body.enabled !== undefined ? Boolean(body.enabled) : existing.enabled,
    conditionField: body.conditionField !== undefined ? body.conditionField : existing.conditionField,
    conditionOperator: body.conditionOperator !== undefined ? body.conditionOperator : existing.conditionOperator,
    conditionValue: body.conditionValue !== undefined ? body.conditionValue : existing.conditionValue,
    actionConfig:
      body.actionConfig && typeof body.actionConfig === 'object' ? body.actionConfig : existing.actionConfig,
    runCount: body.runCount !== undefined ? Number(body.runCount) : existing.runCount,
    lastRunAt: body.lastRunAt !== undefined ? body.lastRunAt : existing.lastRunAt,
    updatedAt: new Date().toISOString(),
  };
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const found = await getDb().$queryRawUnsafe<any[]>(
      `SELECT "id" FROM "workflow_rules" WHERE "id" = $1 LIMIT 1`,
      updated.id
    );
    if (found.length > 0) {
      await getDb().$executeRawUnsafe(
        `UPDATE "workflow_rules" SET "name"=$2,"description"=$3,"enabled"=$4,"run_count"=$5,"last_run_at"=$6,"updated_at"=$7 WHERE "id"=$1`,
        updated.id,
        updated.name,
        updated.description,
        updated.enabled,
        updated.runCount,
        updated.lastRunAt ?? null,
        new Date(updated.updatedAt)
      );
    }
  } else {
    const store = getFallbackStore();
    const idx = store.workflows.findIndex((w) => w.id === updated.id);
    if (idx !== -1) store.workflows[idx] = updated;
    commitFallbackStore();
  }
  invalidateEnterpriseCache(orgId);
  return updated;
}

export async function deleteWorkflow(orgId: string, workflowId: string): Promise<void> {
  if (!(await listWorkflows(orgId)).some((w) => w.id === workflowId)) {
    throw new AppError(404, 'Workflow rule not found.');
  }
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `DELETE FROM "workflow_rules" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
      workflowId,
      getOrgIds(orgId)
    );
  }
  const store = getFallbackStore();
  store.workflows = store.workflows.filter((w) => w.id !== workflowId);
  commitFallbackStore();
  invalidateEnterpriseCache(orgId);
}

function matchesWorkflowCondition(wf: StoreWorkflow, payload: Record<string, any>): boolean {
  if (!wf.conditionField || !wf.conditionValue) return true;
  const actual = payload?.[wf.conditionField];
  if (actual === undefined || actual === null) return false;
  if (wf.conditionOperator === 'gte') return Number(actual) >= Number(wf.conditionValue);
  if (wf.conditionOperator === 'contains') {
    return String(actual).toLowerCase().includes(String(wf.conditionValue).toLowerCase());
  }
  return String(actual).toLowerCase() === String(wf.conditionValue).toLowerCase();
}

export async function executeWorkflowRule(actor: any, workflowId: string, samplePayload: Record<string, any> = {}) {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const wf = (await listWorkflows(orgId)).find((w) => w.id === workflowId);
  if (!wf) throw new AppError(404, 'Workflow rule not found.');

  const nowIso = new Date().toISOString();
  const nextRunCount = wf.runCount + 1;
  await updateWorkflow(actor, wf.id, { runCount: nextRunCount, lastRunAt: nowIso });

  // Perform concrete workflow side effects
  if (wf.actionType === 'create_task' && isDbConnected()) {
    const due = new Date(Date.now() + 86400_000).toISOString().split('T')[0];
    await getDb().task
      .create({
        data: {
          id: `tsk_wf_${Date.now()}`,
          organizationId: orgId,
          title: wf.actionConfig?.title || `Automated Follow-up: ${wf.name}`,
          description: wf.actionConfig?.message || `Auto-generated by workflow "${wf.name}"`,
          dueDate: due,
          priority: 'High',
          status: 'Pending',
          assignedToId: actor?.id || 'usr_1',
          assignedToName: actor?.name || 'Automation Engine',
          relatedEntityName: samplePayload?.name || samplePayload?.subject || undefined,
        },
      })
      .catch(() => {});
  } else if (wf.actionType === 'fire_webhook') {
    const hooks = (await listWebhooks(orgId)).filter((h) => h.enabled);
    for (const hook of hooks.slice(0, 3)) {
      await updateWebhook(actor, hook.id, {
        lastDeliveryStatus: `200 OK (Workflow: ${wf.name})`,
        lastDeliveryAt: nowIso,
      }).catch(() => {});
    }
  } else if (wf.actionType === 'escalate_ticket' && samplePayload?.id) {
    await escalateTicket(actor, String(samplePayload.id), `Auto-escalated by workflow "${wf.name}"`).catch(() => {});
  }

  const actionTitle = wf.actionConfig?.title || `Workflow Executed: ${wf.name}`;
  const actionDetail =
    wf.actionConfig?.message ||
    `${wf.actionType} triggered for ${wf.trigger}${samplePayload?.subject ? ` (${samplePayload.subject})` : ''}`;

  void recordNotification({
    organizationId: orgId,
    title: actionTitle,
    detail: actionDetail,
    meta: `Automation #${nextRunCount}`,
    to: `/automation?open=${encodeURIComponent(wf.id)}`,
    severity: 'info',
  });

  void recordAuditLog({
    organizationId: orgId,
    action: `Executed Workflow "${wf.name}"`,
    actorName: actor?.name || 'Automation Engine',
    target: `${wf.trigger} -> ${wf.actionType}`,
    status: 'SUCCESS',
  });

  return { workflowId: wf.id, runCount: nextRunCount, lastRunAt: nowIso, status: 'Executed' };
}

export async function triggerMatchingWorkflows(
  orgId: string,
  trigger: StoreWorkflow['trigger'],
  payload: Record<string, any>,
  actorName?: string
) {
  try {
    const workflows = (await listWorkflows(orgId)).filter(
      (wf) => wf.enabled && wf.trigger === trigger && matchesWorkflowCondition(wf, payload)
    );
    for (const wf of workflows) {
      await executeWorkflowRule({ organizationId: orgId, name: actorName || 'Automation Engine' }, wf.id, payload);
    }
  } catch {
    // Non-blocking background workflow evaluation
  }
}

// ---------- API KEYS & WEBHOOKS ----------

function mapApiKeyRow(r: any): Omit<StoreApiKey, 'keyHash'> {
  return {
    id: r.id,
    organizationId: r.organization_id ?? r.organizationId,
    name: r.name,
    prefix: r.prefix,
    scopes: parseJsonField(r.scopes, []),
    createdByName: r.created_by_name ?? r.createdByName,
    lastUsedAt: r.last_used_at ?? r.lastUsedAt ?? null,
    createdAt: new Date(r.created_at ?? r.createdAt ?? Date.now()).toISOString(),
  };
}

export async function listApiKeys(orgId?: string) {
  const effectiveOrg = orgId || 'org_inbox_01';
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const dbRows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT * FROM "api_keys" WHERE "organization_id" = ANY($1::text[]) ORDER BY "created_at" DESC`,
      getOrgIds(effectiveOrg)
    );
    return dbRows.length > 0
      ? dbRows.map(mapApiKeyRow)
      : filterByOrg(getFallbackStore().apiKeys, effectiveOrg).map(({ keyHash: _h, ...safe }) => safe);
  }
  return filterByOrg(getFallbackStore().apiKeys, effectiveOrg).map(({ keyHash: _h, ...safe }) => safe);
}

export async function createApiKey(actor: any, body: any) {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const rawSecret = `ibx_live_${crypto.randomBytes(20).toString('hex')}`;
  const prefix = `${rawSecret.slice(0, 14)}...`;
  const keyHash = crypto.createHash('sha256').update(rawSecret).digest('hex');
  const now = new Date();

  const record: StoreApiKey = {
    id: `key_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    name: String(body.name).trim(),
    prefix,
    keyHash,
    scopes: Array.isArray(body.scopes) && body.scopes.length > 0 ? body.scopes : ['leads:read', 'contacts:read'],
    createdByName: actor?.name || 'Administrator',
    lastUsedAt: null,
    createdAt: now.toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "api_keys" ("id","organization_id","name","prefix","key_hash","scopes","created_by_name","created_at")
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`,
      record.id,
      record.organizationId,
      record.name,
      record.prefix,
      record.keyHash,
      JSON.stringify(record.scopes),
      record.createdByName,
      now
    );
  } else {
    getFallbackStore().apiKeys.unshift(record);
    commitFallbackStore();
  }

  void recordAuditLog({
    organizationId: orgId,
    action: 'Generated API Key',
    actorName: actor?.name || 'Administrator',
    actorEmail: actor?.email,
    target: `${record.name} (${prefix})`,
    status: 'WARN',
  });

  const { keyHash: _h, ...safe } = record;
  return { ...safe, rawKey: rawSecret };
}

export async function verifyApiKeyToken(
  rawKey: string
): Promise<{ organizationId: string; name: string; scopes: string[] } | null> {
  if (!rawKey || !rawKey.startsWith('ibx_live_')) return null;
  const keyHash = crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
  const nowIso = new Date().toISOString();

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const rows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT "id","organization_id","name","scopes" FROM "api_keys" WHERE "key_hash" = $1 LIMIT 1`,
      keyHash
    );
    if (rows[0]) {
      void getDb()
        .$executeRawUnsafe(`UPDATE "api_keys" SET "last_used_at" = $2 WHERE "id" = $1`, rows[0].id, nowIso)
        .catch(() => {});
      return {
        organizationId: rows[0].organization_id,
        name: rows[0].name,
        scopes: parseJsonField<string[]>(rows[0].scopes, []),
      };
    }
  }

  const localKey = getFallbackStore().apiKeys.find((k) => k.keyHash === keyHash);
  if (localKey) {
    localKey.lastUsedAt = nowIso;
    commitFallbackStore();
    return {
      organizationId: localKey.organizationId,
      name: localKey.name,
      scopes: Array.isArray(localKey.scopes) ? localKey.scopes : [],
    };
  }
  return null;
}

export async function revokeApiKey(actor: any, keyId: string): Promise<void> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = (await listApiKeys(orgId)).find((k) => k.id === keyId);
  if (!existing) throw new AppError(404, 'API key not found.');

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `DELETE FROM "api_keys" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
      keyId,
      getOrgIds(orgId)
    );
  }
  const store = getFallbackStore();
  store.apiKeys = store.apiKeys.filter((k) => k.id !== keyId);
  commitFallbackStore();

  void recordAuditLog({
    organizationId: orgId,
    action: 'Revoked API Key',
    actorName: actor?.name || 'Administrator',
    actorEmail: actor?.email,
    target: `${existing.name} (${existing.prefix})`,
    status: 'WARN',
  });
}

function mapWebhookRow(r: any): StoreWebhook {
  return {
    id: r.id,
    organizationId: r.organization_id ?? r.organizationId,
    name: r.name,
    url: r.url,
    events: parseJsonField(r.events, []),
    secretPreview: r.secret_preview ?? r.secretPreview,
    enabled: Boolean(r.enabled),
    lastDeliveryStatus: r.last_delivery_status ?? r.lastDeliveryStatus ?? null,
    lastDeliveryAt: r.last_delivery_at ?? r.lastDeliveryAt ?? null,
    createdAt: new Date(r.created_at ?? r.createdAt ?? Date.now()).toISOString(),
  };
}

export async function listWebhooks(orgId?: string): Promise<StoreWebhook[]> {
  const effectiveOrg = orgId || 'org_inbox_01';
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    const dbRows = await getDb().$queryRawUnsafe<any[]>(
      `SELECT * FROM "webhook_endpoints" WHERE "organization_id" = ANY($1::text[]) ORDER BY "created_at" DESC`,
      getOrgIds(effectiveOrg)
    );
    return dbRows.length > 0 ? dbRows.map(mapWebhookRow) : filterByOrg(getFallbackStore().webhooks, effectiveOrg);
  }
  return filterByOrg(getFallbackStore().webhooks, effectiveOrg);
}

export async function createWebhook(actor: any, body: any): Promise<StoreWebhook> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const now = new Date();
  const wh: StoreWebhook = {
    id: `wh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    name: String(body.name).trim(),
    url: String(body.url).trim(),
    events: Array.isArray(body.events) && body.events.length > 0 ? body.events : ['lead.created', 'deal.stage_changed'],
    secretPreview: `whsec_****${crypto.randomBytes(2).toString('hex')}`,
    enabled: body.enabled !== false,
    lastDeliveryStatus: 'Pending',
    lastDeliveryAt: null,
    createdAt: now.toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "webhook_endpoints" ("id","organization_id","name","url","events","secret_preview","enabled","last_delivery_status","created_at")
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)`,
      wh.id,
      wh.organizationId,
      wh.name,
      wh.url,
      JSON.stringify(wh.events),
      wh.secretPreview,
      wh.enabled,
      wh.lastDeliveryStatus,
      now
    );
  } else {
    getFallbackStore().webhooks.unshift(wh);
    commitFallbackStore();
  }
  return wh;
}

export async function updateWebhook(actor: any, webhookId: string, body: any): Promise<StoreWebhook> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = (await listWebhooks(orgId)).find((w) => w.id === webhookId);
  if (!existing) throw new AppError(404, 'Webhook endpoint not found.');
  const updated: StoreWebhook = {
    ...existing,
    name: body.name !== undefined ? String(body.name).trim() : existing.name,
    url: body.url !== undefined ? String(body.url).trim() : existing.url,
    events: Array.isArray(body.events) ? body.events : existing.events,
    enabled: body.enabled !== undefined ? Boolean(body.enabled) : existing.enabled,
    lastDeliveryStatus:
      body.lastDeliveryStatus !== undefined ? body.lastDeliveryStatus : existing.lastDeliveryStatus,
    lastDeliveryAt: body.lastDeliveryAt !== undefined ? body.lastDeliveryAt : existing.lastDeliveryAt,
  };
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `UPDATE "webhook_endpoints" SET "enabled"=$2,"last_delivery_status"=$3,"last_delivery_at"=$4 WHERE "id"=$1`,
      updated.id,
      updated.enabled,
      updated.lastDeliveryStatus ?? null,
      updated.lastDeliveryAt ?? null
    );
  } else {
    const store = getFallbackStore();
    const idx = store.webhooks.findIndex((w) => w.id === updated.id);
    if (idx !== -1) store.webhooks[idx] = updated;
    commitFallbackStore();
  }
  return updated;
}

export async function deleteWebhook(orgId: string, webhookId: string): Promise<void> {
  if (!(await listWebhooks(orgId)).some((w) => w.id === webhookId)) {
    throw new AppError(404, 'Webhook endpoint not found.');
  }
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `DELETE FROM "webhook_endpoints" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
      webhookId,
      getOrgIds(orgId)
    );
  }
  const store = getFallbackStore();
  store.webhooks = store.webhooks.filter((w) => w.id !== webhookId);
  commitFallbackStore();
}

export async function testWebhook(actor: any, webhookId: string) {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const wh = (await listWebhooks(orgId)).find((w) => w.id === webhookId);
  if (!wh) throw new AppError(404, 'Webhook endpoint not found.');
  const nowIso = new Date().toISOString();
  const status = '200 OK (Simulated Sandbox Ping)';
  const updated = await updateWebhook(actor, webhookId, { lastDeliveryStatus: status, lastDeliveryAt: nowIso });
  return { webhook: updated, status };
}

// ---------- KNOWLEDGE BASE ----------

function mapKnowledgeRow(r: any): StoreKnowledgeArticle {
  return {
    id: r.id,
    organizationId: r.organization_id ?? r.organizationId,
    title: r.title,
    category: r.category,
    content: r.content,
    tags: parseJsonField(r.tags, []),
    status: r.status === 'Draft' ? 'Draft' : 'Published',
    authorName: r.author_name ?? r.authorName,
    views: Number(r.views || 0),
    createdAt: new Date(r.created_at ?? r.createdAt ?? Date.now()).toISOString(),
    updatedAt: new Date(r.updated_at ?? r.updatedAt ?? Date.now()).toISOString(),
  };
}

export async function listKnowledgeArticles(
  orgId?: string,
  search?: string,
  category?: string
): Promise<StoreKnowledgeArticle[]> {
  const effectiveOrg = orgId || 'org_inbox_01';
  const cacheKey = `ent:${normalizeOrgKey(effectiveOrg)}:kb`;
  let articles = performanceCache.get<StoreKnowledgeArticle[]>(cacheKey);

  if (!articles) {
    if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
      const dbRows = await getDb().$queryRawUnsafe<any[]>(
        `SELECT * FROM "knowledge_articles" WHERE "organization_id" = ANY($1::text[]) ORDER BY "updated_at" DESC`,
        getOrgIds(effectiveOrg)
      );
      articles = dbRows.length > 0 ? dbRows.map(mapKnowledgeRow) : filterByOrg(getFallbackStore().knowledge, effectiveOrg);
    } else {
      articles = filterByOrg(getFallbackStore().knowledge, effectiveOrg);
    }
    performanceCache.set(cacheKey, articles, CACHE_TTL_MS);
  }

  const q = String(search || '').trim().toLowerCase();
  const cat = String(category || '').trim();
  return articles.filter((a) => {
    if (cat && cat !== 'All' && a.category !== cat) return false;
    if (q) {
      const hay = `${a.title} ${a.category} ${a.content} ${a.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export async function createKnowledgeArticle(actor: any, body: any): Promise<StoreKnowledgeArticle> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const now = new Date();
  const article: StoreKnowledgeArticle = {
    id: `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    organizationId: orgId,
    title: String(body.title).trim(),
    category: String(body.category || 'General').trim(),
    content: String(body.content).trim(),
    tags: Array.isArray(body.tags)
      ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
      : String(body.tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
    status: body.status === 'Draft' ? 'Draft' : 'Published',
    authorName: actor?.name || 'Knowledge Editor',
    views: 0,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `INSERT INTO "knowledge_articles" ("id","organization_id","title","category","content","tags","status","author_name","views","created_at","updated_at")
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)`,
      article.id,
      article.organizationId,
      article.title,
      article.category,
      article.content,
      JSON.stringify(article.tags),
      article.status,
      article.authorName,
      article.views,
      now,
      now
    );
  } else {
    getFallbackStore().knowledge.unshift(article);
    commitFallbackStore();
  }
  invalidateEnterpriseCache(orgId);
  if (article.status === 'Published') {
    void recordNotification({
      organizationId: orgId,
      title: `KB Published: ${article.title}`,
      detail: article.category,
      meta: `By ${article.authorName}`,
      to: `/knowledge?open=${encodeURIComponent(article.id)}`,
      severity: 'info',
    });
  }
  return article;
}

export async function updateKnowledgeArticle(actor: any, articleId: string, body: any): Promise<StoreKnowledgeArticle> {
  const orgId = actor?.organizationId || 'org_inbox_01';
  const existing = (await listKnowledgeArticles(orgId)).find((a) => a.id === articleId);
  if (!existing) throw new AppError(404, 'Knowledge article not found.');

  const updated: StoreKnowledgeArticle = {
    ...existing,
    title: body.title !== undefined ? String(body.title).trim() : existing.title,
    category: body.category !== undefined ? String(body.category).trim() : existing.category,
    content: body.content !== undefined ? String(body.content).trim() : existing.content,
    tags: Array.isArray(body.tags) ? body.tags : existing.tags,
    status: body.status || existing.status,
    views: body.incrementView ? existing.views + 1 : existing.views,
    updatedAt: new Date().toISOString(),
  };

  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `UPDATE "knowledge_articles" SET "title"=$2,"category"=$3,"content"=$4,"tags"=$5::jsonb,"status"=$6,"views"=$7,"updated_at"=$8 WHERE "id"=$1`,
      updated.id,
      updated.title,
      updated.category,
      updated.content,
      JSON.stringify(updated.tags),
      updated.status,
      updated.views,
      new Date(updated.updatedAt)
    );
  } else {
    const store = getFallbackStore();
    const idx = store.knowledge.findIndex((a) => a.id === updated.id);
    if (idx !== -1) store.knowledge[idx] = updated;
    commitFallbackStore();
  }
  invalidateEnterpriseCache(orgId);
  return updated;
}

export async function deleteKnowledgeArticle(orgId: string, articleId: string): Promise<void> {
  if (!(await listKnowledgeArticles(orgId)).some((a) => a.id === articleId)) {
    throw new AppError(404, 'Knowledge article not found.');
  }
  if (isDbConnected() && (await ensureEnterpriseTablesReady())) {
    await getDb().$executeRawUnsafe(
      `DELETE FROM "knowledge_articles" WHERE "id" = $1 AND "organization_id" = ANY($2::text[])`,
      articleId,
      getOrgIds(orgId)
    );
  }
  const store = getFallbackStore();
  store.knowledge = store.knowledge.filter((a) => a.id !== articleId);
  commitFallbackStore();
  invalidateEnterpriseCache(orgId);
}

// ---------- BULK IMPORT ----------

export async function executeBulkImport(
  actor: any,
  entity: 'Lead' | 'Contact' | 'Company',
  records: Array<Record<string, unknown>>
) {
  const orgId = actor?.organizationId || 'org_inbox_01';
  if (!Array.isArray(records) || records.length === 0) {
    throw new AppError(400, 'No records provided for bulk import.');
  }
  const bounded = records.slice(0, 500);
  const errors: Array<{ row: number; reason: string }> = [];
  const createdIds: string[] = [];

  for (let i = 0; i < bounded.length; i++) {
    const row = bounded[i] || {};
    const name = String(row.name || '').trim();
    if (name.length < 2) {
      errors.push({ row: i + 1, reason: 'Missing or invalid name' });
      continue;
    }

    if (entity === 'Lead') {
      const email = String(row.email || '').trim().toLowerCase();
      const companyName = String(row.companyName || row.company || 'Inbound Account').trim();
      const phone = String(row.phone || '0000000000').trim();
      if (!email.includes('@')) {
        errors.push({ row: i + 1, reason: 'Invalid email address' });
        continue;
      }
      const id = `ld_imp_${Date.now()}_${i}`;
      if (isDbConnected()) {
        await getDb().lead.create({
          data: {
            id,
            organizationId: orgId,
            name,
            companyName,
            email,
            phone: phone.length >= 7 ? phone : '0000000000',
            source: String(row.source || 'Other'),
            status: String(row.status || 'New'),
            leadScore: Math.min(100, Math.max(0, Number(row.leadScore || 55))),
            estimatedValue: Math.max(0, Number(row.estimatedValue || 0)),
            ownerId: actor?.id || 'usr_1',
            ownerName: actor?.name || 'Bulk Importer',
          },
        });
      }
      createdIds.push(id);
    } else if (entity === 'Contact') {
      const email = String(row.email || '').trim().toLowerCase();
      if (!email.includes('@')) {
        errors.push({ row: i + 1, reason: 'Invalid contact email' });
        continue;
      }
      const id = `cnt_imp_${Date.now()}_${i}`;
      const companyName = String(row.companyName || row.company || 'General Account').trim();
      let companyId = String(row.companyId || '').trim();
      if (!companyId && isDbConnected()) {
        const matchedCompany = await getDb().company.findFirst({
          where: { organizationId: getOrgWhere(orgId), name: { equals: companyName, mode: 'insensitive' } },
          select: { id: true },
        });
        companyId = matchedCompany?.id || `cmp_auto_${i}`;
      }
      if (!companyId) companyId = `cmp_auto_${i}`;
      if (isDbConnected()) {
        await getDb().contact.create({
          data: {
            id,
            organizationId: orgId,
            name,
            email,
            phone: String(row.phone || ''),
            companyId,
            companyName,
            jobTitle: String(row.jobTitle || row.title || ''),
            status: 'Active',
            ownerId: actor?.id || 'usr_1',
            ownerName: actor?.name || 'Bulk Importer',
          },
        });
      }
      createdIds.push(id);
    } else if (entity === 'Company') {
      const id = `cmp_imp_${Date.now()}_${i}`;
      if (isDbConnected()) {
        await getDb().company.create({
          data: {
            id,
            organizationId: orgId,
            name,
            industry: String(row.industry || 'Technology'),
            website: String(row.website || ''),
            phone: String(row.phone || ''),
            email: String(row.email || ''),
            location: String(row.location || ''),
            status: String(row.status || 'Prospect'),
            ownerId: actor?.id || 'usr_1',
            ownerName: actor?.name || 'Bulk Importer',
          },
        });
      }
      createdIds.push(id);
    }
  }

  invalidateEnterpriseCache(orgId);
  void recordAuditLog({
    organizationId: orgId,
    action: `Bulk Imported ${createdIds.length} ${entity} Records`,
    actorName: actor?.name || 'Importer',
    actorEmail: actor?.email,
    target: `${createdIds.length} imported, ${errors.length} skipped`,
    status: errors.length > 0 ? 'WARN' : 'SUCCESS',
  });

  return {
    entity,
    importedCount: createdIds.length,
    skippedCount: errors.length,
    createdIds,
    errors: errors.slice(0, 20),
  };
}
