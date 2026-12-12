import { Activity, ActivityType } from '../types';
import { activitiesService } from '../services/activitiesService';
import { loadMockDb } from './mockLoader';
import { notifyCrmDataChanged } from '../services/api';

export type CrmEntityType = 'Lead' | 'Deal' | 'Contact' | 'Company';

export interface LogActivityParams {
  type: ActivityType;
  title: string;
  description: string;
  performedById?: string;
  performedByName?: string;
  occurredAt?: string;
  entityType?: CrmEntityType;
  entityId?: string;
  entityName?: string;
  relatedLeadId?: string;
  relatedLeadName?: string;
  relatedContactId?: string;
  relatedContactName?: string;
  relatedCompanyId?: string;
  relatedCompanyName?: string;
  relatedDealId?: string;
  relatedDealName?: string;
  durationMinutes?: number;
  outcome?: string;
  attendees?: string;
  followUpDate?: string;
  localOnly?: boolean;
}

export function buildEntityLinks(params: {
  entityType?: CrmEntityType;
  entityId?: string;
  entityName?: string;
  relatedLeadId?: string;
  relatedLeadName?: string;
  relatedContactId?: string;
  relatedContactName?: string;
  relatedCompanyId?: string;
  relatedCompanyName?: string;
  relatedDealId?: string;
  relatedDealName?: string;
}) {
  const result: Partial<Activity> = {
    relatedLeadId: params.relatedLeadId,
    relatedLeadName: params.relatedLeadName,
    relatedContactId: params.relatedContactId,
    relatedContactName: params.relatedContactName,
    relatedCompanyId: params.relatedCompanyId,
    relatedCompanyName: params.relatedCompanyName,
    relatedDealId: params.relatedDealId,
    relatedDealName: params.relatedDealName,
  };

  if (params.entityType && (params.entityId || params.entityName)) {
    result.relatedEntityType = params.entityType;
    result.relatedEntityId = params.entityId;
    result.relatedEntityName = params.entityName;

    if (params.entityType === 'Lead') {
      result.relatedLeadId = result.relatedLeadId || params.entityId;
      result.relatedLeadName = result.relatedLeadName || params.entityName;
    } else if (params.entityType === 'Contact') {
      result.relatedContactId = result.relatedContactId || params.entityId;
      result.relatedContactName = result.relatedContactName || params.entityName;
    } else if (params.entityType === 'Company') {
      result.relatedCompanyId = result.relatedCompanyId || params.entityId;
      result.relatedCompanyName = result.relatedCompanyName || params.entityName;
    } else if (params.entityType === 'Deal') {
      result.relatedDealId = result.relatedDealId || params.entityId;
      result.relatedDealName = result.relatedDealName || params.entityName;
    }
  } else {
    if (params.relatedDealId || params.relatedDealName) {
      result.relatedEntityType = 'Deal';
      result.relatedEntityId = params.relatedDealId;
      result.relatedEntityName = params.relatedDealName;
    } else if (params.relatedLeadId || params.relatedLeadName) {
      result.relatedEntityType = 'Lead';
      result.relatedEntityId = params.relatedLeadId;
      result.relatedEntityName = params.relatedLeadName;
    } else if (params.relatedContactId || params.relatedContactName) {
      result.relatedEntityType = 'Contact';
      result.relatedEntityId = params.relatedContactId;
      result.relatedEntityName = params.relatedContactName;
    } else if (params.relatedCompanyId || params.relatedCompanyName) {
      result.relatedEntityType = 'Company';
      result.relatedEntityId = params.relatedCompanyId;
      result.relatedEntityName = params.relatedCompanyName;
    }
  }

  return result;
}

/**
 * Centralized client-side CRM audit logger.
 * Persists activities via /api/activities (with mockDb fallback) and triggers global UI sync.
 */
export async function logActivity(params: LogActivityParams): Promise<Activity | null> {
  try {
    const links = buildEntityLinks(params);
    const payload: Omit<Activity, 'id' | 'organizationId'> = {
      type: params.type,
      title: params.title,
      description: params.description,
      performedById: params.performedById || 'usr_1',
      performedByName: params.performedByName || 'Administrator',
      occurredAt: params.occurredAt || new Date().toISOString(),
      ...links,
      durationMinutes: params.durationMinutes,
      outcome: params.outcome,
      attendees: params.attendees,
      followUpDate: params.followUpDate,
    };

    if (params.localOnly) {
      const mockDb = await loadMockDb();
      const created = mockDb.createActivity(payload);
      notifyCrmDataChanged();
      return created;
    }

    const res = await activitiesService.createActivity(payload);
    return res.data;
  } catch (err) {
    console.warn('logActivity fallback failed:', err);
    return null;
  }
}
