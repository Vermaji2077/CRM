import { getDb } from '../db/connection';

export type ActivityType = 'Meeting' | 'Call' | 'Email' | 'Demo' | 'Note' | 'Follow-up';

export function getOrgIds(userOrgId?: string): string[] {
  const org = userOrgId || 'org_inbox_01';
  return [org];
}

export function getOrgWhere(userOrgId?: string): string | { in: string[] } {
  const orgIds = getOrgIds(userOrgId);
  return orgIds.length > 1 ? { in: orgIds } : orgIds[0];
}

export const getOrgFilter = getOrgIds;

export interface ServerEntityBinding {
  relatedEntityId?: string;
  relatedEntityType?: 'Lead' | 'Deal' | 'Contact' | 'Company';
  relatedEntityName?: string;
  relatedLeadId?: string;
  relatedLeadName?: string;
  relatedContactId?: string;
  relatedContactName?: string;
  relatedDealId?: string;
  relatedDealName?: string;
  relatedCompanyId?: string;
  relatedCompanyName?: string;
}

/**
 * Normalizes entity link fields so both unified (`relatedEntity*`) and typed
 * (`relatedLeadId`, `relatedContactId`, `relatedDealId`, `relatedCompanyId`) lookups match.
 */
export function normalizeEntityBinding<T extends ServerEntityBinding>(input: T): T {
  const normalized: ServerEntityBinding = { ...input };

  if (normalized.relatedEntityType && (normalized.relatedEntityId || normalized.relatedEntityName)) {
    const id = normalized.relatedEntityId;
    const name = normalized.relatedEntityName;
    if (normalized.relatedEntityType === 'Lead') {
      normalized.relatedLeadId = normalized.relatedLeadId || id;
      normalized.relatedLeadName = normalized.relatedLeadName || name;
    } else if (normalized.relatedEntityType === 'Contact') {
      normalized.relatedContactId = normalized.relatedContactId || id;
      normalized.relatedContactName = normalized.relatedContactName || name;
    } else if (normalized.relatedEntityType === 'Deal') {
      normalized.relatedDealId = normalized.relatedDealId || id;
      normalized.relatedDealName = normalized.relatedDealName || name;
    } else if (normalized.relatedEntityType === 'Company') {
      normalized.relatedCompanyId = normalized.relatedCompanyId || id;
      normalized.relatedCompanyName = normalized.relatedCompanyName || name;
    }
  } else {
    if (normalized.relatedDealId || normalized.relatedDealName) {
      normalized.relatedEntityType = 'Deal';
      normalized.relatedEntityId = normalized.relatedDealId;
      normalized.relatedEntityName = normalized.relatedDealName;
    } else if (normalized.relatedLeadId || normalized.relatedLeadName) {
      normalized.relatedEntityType = 'Lead';
      normalized.relatedEntityId = normalized.relatedLeadId;
      normalized.relatedEntityName = normalized.relatedLeadName;
    } else if (normalized.relatedContactId || normalized.relatedContactName) {
      normalized.relatedEntityType = 'Contact';
      normalized.relatedEntityId = normalized.relatedContactId;
      normalized.relatedEntityName = normalized.relatedContactName;
    } else if (normalized.relatedCompanyId || normalized.relatedCompanyName) {
      normalized.relatedEntityType = 'Company';
      normalized.relatedEntityId = normalized.relatedCompanyId;
      normalized.relatedEntityName = normalized.relatedCompanyName;
    }
  }

  return normalized as T;
}

export interface LogServerActivityInput extends ServerEntityBinding {
  organizationId: string;
  type: ActivityType;
  title: string;
  description: string;
  performedById?: string;
  performedByName?: string;
  occurredAt?: string;
  durationMinutes?: number;
  outcome?: string;
  attendees?: string;
  followUpDate?: string;
}

export async function logServerActivity(input: LogServerActivityInput) {
  const normalized = normalizeEntityBinding(input);
  const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  return getDb().activity.create({
    data: {
      ...normalized,
      id,
      performedById: normalized.performedById || 'usr_1',
      performedByName: normalized.performedByName || 'Administrator',
      occurredAt: normalized.occurredAt || new Date().toISOString(),
    },
  });
}

export function buildDateRangeQuery(dateRange?: unknown, startDate?: unknown, endDate?: unknown) {
  if (!dateRange || dateRange === 'All') return null;
  const now = new Date();
  let start: Date | null = null;
  let end: Date | null = null;

  if (dateRange === 'Today') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  } else if (dateRange === 'This Week') {
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    start = new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), diff + 6, 23, 59, 59, 999);
  } else if (dateRange === 'This Month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  } else if (dateRange === 'Custom') {
    if (typeof startDate === 'string' && startDate) {
      start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
    }
    if (typeof endDate === 'string' && endDate) {
      end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
    }
  }

  if (!start && !end) return null;
  const range: { start?: Date; end?: Date } = {};
  if (start && !isNaN(start.getTime())) range.start = start;
  if (end && !isNaN(end.getTime())) range.end = end;
  return range.start || range.end ? range : null;
}
