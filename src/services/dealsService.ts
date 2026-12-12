import { Activity, Company, Contact, Deal, DealStage } from '../types';
import { getLoadedMockDb, loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  API_BASE_URL,
  fetchApi,
  getAuthHeaders,
  isOfflineFallbackError,
  notifyCrmDataChanged,
  simulateNetworkLatency,
} from './api';
import { buildQueryString, sortRecords } from './serviceHelpers';
import { isDateInRange } from '../utils/dateFilter';

export const STAGE_PROBABILITIES: Record<DealStage, number> = {
  New: 10,
  Qualified: 30,
  Proposal: 60,
  Negotiation: 75,
  Won: 100,
  Lost: 0,
};

export const LOSS_REASONS = [
  'Price Too High',
  'Competitor Won',
  'Budget Frozen',
  'Features Missing',
  'No Decision',
] as const;

export type LossReason = (typeof LOSS_REASONS)[number];

export interface DealFilterParams {
  search?: string;
  stage?: DealStage | 'All';
  ownerId?: string | 'All';
  dateRange?: string;
  startDate?: string;
  endDate?: string;
  companyId?: string;
  minAmount?: number;
  sortBy?: keyof Deal;
  sortOrder?: 'asc' | 'desc';
}

export interface DealDetail extends Deal {
  company?: Company | null;
  contact?: Contact | null;
  activities?: Activity[];
}

function formatINR(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

export const dealsService = {
  async getDeals(params: DealFilterParams = {}): Promise<ApiResponse<Deal[]>> {
    try {
      const queryStr = buildQueryString({
        search: params.search,
        stage: params.stage,
        ownerId: params.ownerId,
        companyId: params.companyId,
        dateRange: params.dateRange,
        startDate: params.startDate,
        endDate: params.endDate,
        sortBy: params.sortBy ? String(params.sortBy) : undefined,
        sortOrder: params.sortOrder,
      });
      const res = await fetchApi<Deal[]>(`/deals${queryStr ? `?${queryStr}` : ''}`);
      if (res.success && Array.isArray(res.data)) {
        let merged = res.data;
        if (params.minAmount !== undefined) {
          merged = merged.filter(d => d.value >= (params.minAmount ?? 0));
        }
        return {
          ...res,
          data: merged,
          meta: { total: merged.length },
        };
      }
    } catch {
      // Offline / disconnected fallback
    }

    const mockDb = await loadMockDb();
    let list = [...mockDb.getDeals()];

    if (params.dateRange && params.dateRange !== 'All') {
      list = list.filter(d =>
        isDateInRange(d.createdAt, params.dateRange!, params.startDate, params.endDate)
      );
    }

    if (params.search && params.search.trim() !== '') {
      const q = params.search.toLowerCase().trim();
      list = list.filter(
        d =>
          d.name.toLowerCase().includes(q) ||
          d.companyName.toLowerCase().includes(q) ||
          (d.contactName || '').toLowerCase().includes(q) ||
          (d.ownerName || '').toLowerCase().includes(q)
      );
    }

    if (params.stage && params.stage !== 'All') {
      list = list.filter(d => d.stage === params.stage);
    }

    if (params.ownerId && params.ownerId !== 'All') {
      list = list.filter(d => d.ownerId === params.ownerId);
    }

    if (params.companyId) {
      list = list.filter(d => d.companyId === params.companyId);
    }

    if (params.minAmount !== undefined) {
      list = list.filter(d => d.value >= (params.minAmount ?? 0));
    }

    list = sortRecords(list, params.sortBy || 'updatedAt', params.sortOrder || 'desc');

    return simulateNetworkLatency({
      success: true,
      data: list,
      meta: { total: list.length },
    });
  },

  async getDealById(id: string): Promise<ApiResponse<DealDetail>> {
    try {
      const res = await fetchApi<DealDetail>(`/deals/${id}`);
      if (res.success && res.data) {
        return res;
      }
    } catch {
      // Fallback to mockDb
    }

    const mockDb = await loadMockDb();
    const deal = mockDb.getDealById(id);
    if (!deal) throw new Error(`Deal ${id} not found`);

    const company = deal.companyId ? mockDb.getCompanyById(deal.companyId) || null : null;
    const contact = deal.contactId ? mockDb.getContactById(deal.contactId) || null : null;
    const activities = mockDb
      .getActivities()
      .filter(a => a.relatedDealId === deal.id || a.relatedDealName === deal.name);

    return simulateNetworkLatency({
      success: true,
      data: {
        ...deal,
        company,
        contact,
        activities,
      },
    });
  },

  async createDeal(
    data: Omit<Deal, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>
  ): Promise<ApiResponse<Deal>> {
    const nowIso = new Date().toISOString();
    const payload = {
      ...data,
      probability:
        typeof data.probability === 'number'
          ? data.probability
          : STAGE_PROBABILITIES[data.stage],
      stageUpdatedAt: data.stageUpdatedAt || nowIso,
      actualCloseDate:
        data.stage === 'Won' || data.stage === 'Lost'
          ? data.actualCloseDate || nowIso
          : data.actualCloseDate,
    };

    try {
      const res = await fetchApi<Deal>('/deals', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.success && res.data) {
        notifyCrmDataChanged();
        return res;
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    const mockDb = await loadMockDb();
    const created = mockDb.createDeal(payload);
    mockDb.createActivity({
      type: 'Note',
      title: `Deal Created: ${created.name}`,
      description: `Created deal worth ${formatINR(created.value)} in stage ${created.stage} (${created.probability}% probability).`,
      performedById: created.ownerId,
      performedByName: created.ownerName,
      occurredAt: nowIso,
      relatedDealId: created.id,
      relatedDealName: created.name,
      relatedCompanyId: created.companyId,
      relatedCompanyName: created.companyName,
    });
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: created,
      message: 'Deal created successfully',
    });
  },

  async updateDeal(id: string, updates: Partial<Deal>): Promise<ApiResponse<Deal>> {
    const nowIso = new Date().toISOString();
    const loadedDb = getLoadedMockDb();
    const existing = loadedDb?.getDealById(id);
    const enrichedUpdates: Partial<Deal> = { ...updates };

    if (updates.stage && existing && updates.stage !== existing.stage) {
      enrichedUpdates.stageUpdatedAt = nowIso;
      if (updates.stage === 'Won' || updates.stage === 'Lost') {
        enrichedUpdates.actualCloseDate = updates.actualCloseDate || nowIso;
      }
    }

    try {
      const res = await fetchApi<Deal>(`/deals/${id}`, {
        method: 'PUT',
        body: JSON.stringify(enrichedUpdates),
      });
      if (res.success && res.data) {
        if (existing) {
          loadedDb?.updateDeal(id, res.data);
        }
        notifyCrmDataChanged();
        return res;
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    const mockDb = await loadMockDb();
    const offlineExisting = existing || mockDb.getDealById(id);
    if (updates.stage && offlineExisting && updates.stage !== offlineExisting.stage) {
      enrichedUpdates.stageUpdatedAt = nowIso;
      if (updates.stage === 'Won' || updates.stage === 'Lost') {
        enrichedUpdates.actualCloseDate = updates.actualCloseDate || nowIso;
      }
    }
    const updated = mockDb.updateDeal(id, enrichedUpdates);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: updated,
      message: 'Deal updated successfully',
    });
  },

  async updateDealStage(
    id: string,
    stage: DealStage,
    options?: { probability?: number; lostReason?: string; notes?: string }
  ): Promise<ApiResponse<Deal>> {
    const nowIso = new Date().toISOString();
    const finalProb =
      typeof options?.probability === 'number'
        ? options.probability
        : STAGE_PROBABILITIES[stage];

    try {
      const res = await fetchApi<Deal>(`/deals/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage,
          probability: finalProb,
          lostReason: options?.lostReason,
          notes: options?.notes,
        }),
      });
      if (res.success && res.data) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getDealById(id)) {
          loadedDb.updateDeal(id, res.data);
        }
        notifyCrmDataChanged();
        return res;
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    const mockDb = await loadMockDb();
    const updated = mockDb.updateDeal(id, {
      stage,
      probability: finalProb,
      stageUpdatedAt: nowIso,
      actualCloseDate: stage === 'Won' || stage === 'Lost' ? nowIso : undefined,
      ...(options?.lostReason ? { lostReason: options.lostReason } : {}),
      ...(options?.notes ? { notes: options.notes } : {}),
    });

    const activityTitle =
      stage === 'Won'
        ? `Deal Closed WON: ${updated.name}`
        : `Deal Stage Changed: ${updated.name}`;
    const activityDescription =
      stage === 'Won'
        ? `Deal ${updated.name} closed WON for ${formatINR(updated.value)}`
        : `Stage progressed to ${stage} (${finalProb}% win probability).`;

    mockDb.createActivity({
      type: 'Note',
      title: activityTitle,
      description: activityDescription,
      performedById: updated.ownerId,
      performedByName: updated.ownerName,
      occurredAt: nowIso,
      relatedDealId: updated.id,
      relatedDealName: updated.name,
      relatedCompanyId: updated.companyId,
      relatedCompanyName: updated.companyName,
    });
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: updated,
      message: `Deal moved to ${stage}`,
    });
  },

  async markDealLost(
    id: string,
    lostReason: LossReason,
    notes?: string
  ): Promise<ApiResponse<Deal>> {
    const nowIso = new Date().toISOString();

    try {
      const res = await fetchApi<Deal>(`/deals/${id}/lost`, {
        method: 'POST',
        body: JSON.stringify({ lostReason, notes }),
      });
      if (res.success && res.data) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getDealById(id)) {
          loadedDb.updateDeal(id, res.data);
        }
        notifyCrmDataChanged();
        return res;
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    const mockDb = await loadMockDb();
    const updated = mockDb.updateDeal(id, {
      stage: 'Lost',
      probability: 0,
      lostReason,
      actualCloseDate: nowIso,
      stageUpdatedAt: nowIso,
      ...(notes && notes.trim() ? { notes: notes.trim() } : {}),
    });

    mockDb.createActivity({
      type: 'Note',
      title: `Deal Closed LOST: ${updated.name}`,
      description: `Loss Reason: ${lostReason}${notes && notes.trim() ? ` — ${notes.trim()}` : ''}`,
      performedById: updated.ownerId,
      performedByName: updated.ownerName,
      occurredAt: nowIso,
      relatedDealId: updated.id,
      relatedDealName: updated.name,
      relatedCompanyId: updated.companyId,
      relatedCompanyName: updated.companyName,
    });
    notifyCrmDataChanged();

    return simulateNetworkLatency({
      success: true,
      data: updated,
      message: `Deal marked Lost (${lostReason})`,
    });
  },

  async deleteDeal(id: string): Promise<ApiResponse<{ id: string }>> {
    try {
      const res = await fetchApi<{ id: string }>(`/deals/${id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getDealById(id)) {
          loadedDb.deleteDeal(id);
        }
        notifyCrmDataChanged();
        return {
          success: true,
          data: { id },
          message: 'Deal deleted successfully',
        };
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    const mockDb = await loadMockDb();
    mockDb.deleteDeal(id);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { id },
      message: 'Deal deleted successfully',
    });
  },
};
