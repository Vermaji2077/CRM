import { Lead, LeadStatus, LeadSource, Activity } from '../types';
import type { mockDb as MockDbType } from '../mock/db';
import { getLoadedMockDb, loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  API_BASE_URL,
  fetchApi,
  getAuthHeaders,
  simulateNetworkLatency,
  notifyCrmDataChanged,
} from './api';
import { isDateInRange } from '../utils/dateFilter';
import { filterAndSortBySmartSearch, leadSearchFields } from '../utils/smartSearch';
import { logActivity } from '../utils/activityLogger';
import { calculatePredictiveLeadScore } from '../utils/leadScoring';

const leadSnapshotCache = new Map<string, Lead>();

function cacheLeadSnapshots(items: Lead[]): void {
  for (const item of items) {
    if (item?.id) {
      leadSnapshotCache.set(item.id, item);
    }
  }
}

async function parseErrorMessage(response: Response, fallbackMsg: string): Promise<string> {
  try {
    const errJson = await response.json();
    if (errJson?.message && typeof errJson.message === 'string') {
      return errJson.message;
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return `${fallbackMsg} (status ${response.status})`;
}

function computeLeadWithInsight(lead: Lead, loadedDb: typeof MockDbType | null = getLoadedMockDb()): Lead {
  const relatedActivities = loadedDb
    ? loadedDb
        .getActivities()
        .filter(a => a.relatedLeadId === lead.id || a.relatedLeadName === lead.name).length
    : 0;
  const effectiveTouches = Math.max(lead.engagementCount || 0, relatedActivities);
  const aiInsight = calculatePredictiveLeadScore({
    title: lead.title,
    companySize: lead.companySize,
    source: lead.source,
    status: lead.status,
    estimatedValue: lead.estimatedValue,
    lastContactedAt: lead.lastContactedAt,
    engagementCount: effectiveTouches,
    email: lead.email,
    phone: lead.phone,
    notes: lead.notes,
  });

  return {
    ...lead,
    leadScore: aiInsight.score,
    aiInsight,
    scoreFactors: aiInsight.factors,
    engagementCount: effectiveTouches,
    updatedAt: new Date().toISOString(),
  };
}

export interface LeadFilterParams {
  search?: string;
  status?: LeadStatus | 'All';
  source?: LeadSource | 'All';
  ownerId?: string | 'All';
  dateRange?: string;
  startDate?: string;
  endDate?: string;
  minScore?: number;
  sortBy?: keyof Lead;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface LeadDetail extends Lead {
  activities?: Activity[];
}

function buildLeadFilterQueryString(
  params: LeadFilterParams,
  includePagination = true
): string {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.status && params.status !== 'All') searchParams.set('status', params.status);
  if (params.source && params.source !== 'All') searchParams.set('source', params.source);
  if (params.ownerId && params.ownerId !== 'All') searchParams.set('ownerId', params.ownerId);
  if (params.dateRange && params.dateRange !== 'All') searchParams.set('dateRange', params.dateRange);
  if (params.startDate) searchParams.set('startDate', params.startDate);
  if (params.endDate) searchParams.set('endDate', params.endDate);
  if (params.minScore && params.minScore > 0) searchParams.set('minScore', String(params.minScore));
  if (includePagination) {
    if (params.sortBy) searchParams.set('sortBy', String(params.sortBy));
    if (params.sortOrder) searchParams.set('sortOrder', params.sortOrder);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.pageSize) searchParams.set('limit', String(params.pageSize));
  }
  return searchParams.toString();
}

function filterMockLeads(mockDb: typeof MockDbType, params: LeadFilterParams = {}): Lead[] {
  let list = mockDb.getLeads();
  cacheLeadSnapshots(list);

  if (params.dateRange && params.dateRange !== 'All') {
    list = list.filter(l =>
      isDateInRange(l.createdAt, params.dateRange!, params.startDate, params.endDate)
    );
  }

  const hasSearch = Boolean(params.search && params.search.trim() !== '');
  if (hasSearch) {
    list = filterAndSortBySmartSearch(list, params.search!, leadSearchFields);
  }

  if (params.status && params.status !== 'All') {
    list = list.filter(l => l.status === params.status);
  }

  if (params.source && params.source !== 'All') {
    list = list.filter(l => l.source === params.source);
  }

  if (params.ownerId && params.ownerId !== 'All') {
    list = list.filter(l => l.ownerId === params.ownerId);
  }

  if (params.minScore !== undefined && params.minScore > 0) {
    list = list.filter(l => l.leadScore >= (params.minScore ?? 0));
  }

  if (!hasSearch || (params.sortBy && params.sortBy !== 'createdAt')) {
    const sortBy = params.sortBy || 'createdAt';
    const sortOrder = params.sortOrder || 'desc';
    list.sort((a, b) => {
      const valA = a[sortBy] ?? '';
      const valB = b[sortBy] ?? '';
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }

  return list;
}

export const leadsService = {
  async getLeads(params: LeadFilterParams = {}): Promise<ApiResponse<Lead[]>> {
    try {
      const queryStr = buildLeadFilterQueryString(params, true);
      const res = await fetchApi<Lead[]>(`/leads${queryStr ? `?${queryStr}` : ''}`);
      if (res.success && Array.isArray(res.data)) {
        cacheLeadSnapshots(res.data);
        return res;
      }
    } catch {
      // Offline / disconnected fallback to local store
    }

    const mockDb = await loadMockDb();
    const list = filterMockLeads(mockDb, params);
    const total = list.length;
    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const paginated = list.slice((page - 1) * pageSize, page * pageSize);

    return simulateNetworkLatency({
      success: true,
      data: paginated,
      meta: {
        total,
        page,
        pageSize,
      },
    });
  },

  async getAllLeadIds(params: LeadFilterParams = {}): Promise<string[]> {
    try {
      const queryStr = buildLeadFilterQueryString(params, false);
      const res = await fetchApi<string[]>(`/leads/ids${queryStr ? `?${queryStr}` : ''}`);
      if (res.success && Array.isArray(res.data)) {
        return res.data;
      }
    } catch {
      // Offline / disconnected fallback to local store
    }

    const mockDb = await loadMockDb();
    return filterMockLeads(mockDb, params).map(l => l.id);
  },

  async getLeadById(id: string): Promise<ApiResponse<LeadDetail>> {
    try {
      const res = await fetchApi<LeadDetail>(`/leads/${id}`);
      if (res.success && res.data) {
        cacheLeadSnapshots([res.data]);
        return res;
      }
    } catch {
      // Fallback to local
    }

    const mockDb = await loadMockDb();
    const lead = mockDb.getLeadById(id) || leadSnapshotCache.get(id);
    if (!lead) {
      throw new Error(`Lead ${id} not found`);
    }

    const activities = mockDb
      .getActivities()
      .filter(a => a.relatedLeadId === id || a.relatedLeadName === lead.name);

    return simulateNetworkLatency({
      success: true,
      data: {
        ...lead,
        activities,
      },
    });
  },

  async createLead(
    leadData: Omit<Lead, 'id' | 'createdAt' | 'updatedAt' | 'organizationId' | 'leadScore'> & {
      leadScore?: number;
    }
  ): Promise<ApiResponse<Lead>> {
    let apiError: Error | null = null;
    try {
      const response = await fetch(`${API_BASE_URL}/leads`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(leadData),
      });
      if (response.ok) {
        const res: ApiResponse<Lead> = await response.json();
        if (res.success && res.data) {
          cacheLeadSnapshots([res.data]);
          notifyCrmDataChanged();
          return res;
        }
      } else if (response.status !== 503) {
        apiError = new Error(await parseErrorMessage(response, 'Failed to create lead'));
      }
    } catch {
      // Network error -> fall through to local offline store
    }
    if (apiError) throw apiError;

    const mockDb = await loadMockDb();
    const localCreated = mockDb.createLead(leadData);
    cacheLeadSnapshots([localCreated]);
    notifyCrmDataChanged();

    await logActivity({
      type: 'Note',
      title: `New Lead Created: ${localCreated.name}`,
      description: `Captured prospect from ${localCreated.companyName} via ${localCreated.source} (AI Score: ${localCreated.leadScore}/100).`,
      performedById: localCreated.ownerId,
      performedByName: localCreated.ownerName,
      entityType: 'Lead',
      entityId: localCreated.id,
      entityName: localCreated.name,
      localOnly: true,
    });

    return simulateNetworkLatency({
      success: true,
      data: localCreated,
      message: 'Lead created successfully',
    });
  },

  async updateLead(id: string, updates: Partial<Lead>): Promise<ApiResponse<Lead>> {
    let apiError: Error | null = null;
    try {
      const response = await fetch(`${API_BASE_URL}/leads/${id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(updates),
      });
      if (response.ok) {
        const res: ApiResponse<Lead> = await response.json();
        if (res.success && res.data) {
          cacheLeadSnapshots([res.data]);
          const loadedDb = getLoadedMockDb();
          if (loadedDb?.getLeadById(id)) {
            loadedDb.updateLead(id, res.data);
          }
          notifyCrmDataChanged();
          return res;
        }
      } else if (response.status !== 503) {
        apiError = new Error(await parseErrorMessage(response, 'Failed to update lead'));
      }
    } catch {
      // Network error -> fall through to offline fallback
    }
    if (apiError) throw apiError;

    const mockDb = await loadMockDb();
    const localUpdated = mockDb.updateLead(id, updates);
    cacheLeadSnapshots([localUpdated]);
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: localUpdated,
      message: 'Lead updated and re-scored successfully',
    });
  },

  async recalculateScore(id: string, leadSnapshot?: Lead): Promise<ApiResponse<Lead>> {
    if (leadSnapshot?.id) {
      leadSnapshotCache.set(leadSnapshot.id, leadSnapshot);
    }

    let apiError: Error | null = null;
    try {
      const response = await fetch(`${API_BASE_URL}/leads/${id}/recalculate`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (response.ok) {
        const res: ApiResponse<Lead> = await response.json();
        if (res.success && res.data) {
          cacheLeadSnapshots([res.data]);
          const loadedDb = getLoadedMockDb();
          if (loadedDb?.getLeadById(id)) {
            loadedDb.updateLead(id, res.data);
          }
          notifyCrmDataChanged();
          return res;
        }
      } else if (response.status !== 503) {
        apiError = new Error(await parseErrorMessage(response, 'Failed to calculate AI score'));
      }
    } catch {
      // Network error -> fall through to offline fallback
    }
    if (apiError) throw apiError;

    // Offline / 503 fallback using local mockDb or cached/passed lead snapshot
    const mockDb = await loadMockDb();
    if (mockDb.getLeadById(id)) {
      const localRecalculated = mockDb.recalculateLeadScore(id);
      cacheLeadSnapshots([localRecalculated]);
      notifyCrmDataChanged();
      return simulateNetworkLatency({
        success: true,
        data: localRecalculated,
        message: `AI Lead Score updated to ${localRecalculated.leadScore}/100`,
      });
    }

    const fallbackLead = leadSnapshot || leadSnapshotCache.get(id);
    if (!fallbackLead) {
      throw new Error('Lead record unavailable offline. Refresh leads and try again.');
    }

    const computedLead = computeLeadWithInsight(fallbackLead, mockDb);
    cacheLeadSnapshots([computedLead]);
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: computedLead,
      message: `AI Lead Score updated to ${computedLead.leadScore}/100`,
    });
  },

  async recalculateAllScores(
    leadsSnapshot?: Lead[]
  ): Promise<ApiResponse<{ count: number; leads: Lead[] }>> {
    if (leadsSnapshot?.length) {
      cacheLeadSnapshots(leadsSnapshot);
    }

    let apiError: Error | null = null;
    try {
      const response = await fetch(`${API_BASE_URL}/leads/recalculate-all`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (response.ok) {
        const res: ApiResponse<{ count: number; leads: Lead[] }> = await response.json();
        if (res.success && res.data?.leads) {
          cacheLeadSnapshots(res.data.leads);
          const loadedDb = getLoadedMockDb();
          if (loadedDb) {
            res.data.leads.forEach(updated => {
              if (loadedDb.getLeadById(updated.id)) {
                loadedDb.updateLead(updated.id, updated);
              }
            });
          }
          notifyCrmDataChanged();
          return res;
        }
      } else if (response.status !== 503) {
        apiError = new Error(
          await parseErrorMessage(response, 'Failed to recalculate AI scores')
        );
      }
    } catch {
      // Network error -> fall through to offline fallback
    }
    if (apiError) throw apiError;

    // Offline / 503 fallback across local mockDb and any cached/passed lead snapshots
    const mockDb = await loadMockDb();
    const mergedMap = new Map<string, Lead>();
    for (const localLead of mockDb.recalculateAllLeadScores()) {
      mergedMap.set(localLead.id, localLead);
    }

    const extraCandidates = [
      ...(leadsSnapshot || []),
      ...Array.from(leadSnapshotCache.values()),
    ];
    for (const candidate of extraCandidates) {
      if (candidate?.id && !mergedMap.has(candidate.id)) {
        mergedMap.set(candidate.id, computeLeadWithInsight(candidate, mockDb));
      }
    }

    const recalculatedLeads = Array.from(mergedMap.values());
    cacheLeadSnapshots(recalculatedLeads);
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: {
        count: recalculatedLeads.length,
        leads: recalculatedLeads,
      },
      message: `Recalculated AI scores for ${recalculatedLeads.length} lead${recalculatedLeads.length === 1 ? '' : 's'}`,
    });
  },

  async deleteLead(id: string): Promise<ApiResponse<{ id: string }>> {
    let apiError: Error | null = null;
    try {
      const response = await fetch(`${API_BASE_URL}/leads/${id}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (response.ok) {
        const res: ApiResponse<{ id: string }> = await response.json();
        if (res.success) {
          leadSnapshotCache.delete(id);
          const loadedDb = getLoadedMockDb();
          if (loadedDb?.getLeadById(id)) {
            loadedDb.deleteLead(id);
          }
          notifyCrmDataChanged();
          return res;
        }
      } else if (response.status !== 503) {
        apiError = new Error(await parseErrorMessage(response, 'Failed to delete lead'));
      }
    } catch {
      // Network error -> fall through to offline fallback
    }
    if (apiError) throw apiError;

    const mockDb = await loadMockDb();
    if (mockDb.getLeadById(id)) {
      mockDb.deleteLead(id);
    }
    leadSnapshotCache.delete(id);
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: { id },
      message: 'Lead deleted successfully',
    });
  },

  async bulkUpdateStatus(ids: string[], status: LeadStatus): Promise<ApiResponse<{ count: number }>> {
    await Promise.all(ids.map((id) => this.updateLead(id, { status })));
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { count: ids.length },
      message: `Updated status for ${ids.length} leads`,
    });
  },

  async bulkDelete(ids: string[]): Promise<ApiResponse<{ count: number }>> {
    await Promise.all(ids.map((id) => this.deleteLead(id)));
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { count: ids.length },
      message: `Deleted ${ids.length} leads`,
    });
  },

  async convertLead(
    leadId: string,
    options: { createDeal?: boolean; dealValue?: number; dealName?: string; dealStage?: string }
  ): Promise<
    ApiResponse<{
      contactId: string;
      companyId: string;
      dealId?: string;
      dealName?: string;
    }>
  > {
    let apiError: Error | null = null;
    try {
      const response = await fetch(`${API_BASE_URL}/leads/${leadId}/convert`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          createDeal: options.createDeal ?? true,
          dealName: options.dealName,
          dealValue: options.dealValue,
          dealStage: options.dealStage || 'Qualified',
        }),
      });

      if (response.ok) {
        const payload = await response.json();
        if (payload.success && payload.data) {
          const loadedDb = getLoadedMockDb();
          if (loadedDb?.getLeadById(leadId)) {
            loadedDb.convertLead(leadId, options);
          }
          notifyCrmDataChanged();
          return {
            success: true,
            data: {
              contactId: payload.data.contact?.id || '',
              companyId: payload.data.company?.id || '',
              dealId: payload.data.deal?.id,
              dealName: payload.data.deal?.name,
            },
            message: payload.message || 'Lead converted successfully',
          };
        }
      } else if (response.status !== 503) {
        apiError = new Error(await parseErrorMessage(response, 'Failed to convert lead'));
      }
    } catch {
      // Network error -> fall through to offline fallback
    }
    if (apiError) throw apiError;

    const mockDb = await loadMockDb();
    const localRes = mockDb.convertLead(leadId, options);
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: {
        contactId: localRes.contact.id,
        companyId: localRes.company.id,
        dealId: localRes.deal?.id,
        dealName: localRes.deal?.name,
      },
      message: 'Lead converted successfully',
    });
  },
};
