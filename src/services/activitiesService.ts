import { Activity, ActivityType } from '../types';
import { getLoadedMockDb, loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  fetchApi,
  isOfflineFallbackError,
  notifyCrmDataChanged,
  simulateNetworkLatency,
} from './api';
import {
  buildQueryString,
  filterByRelatedEntityParams,
  matchesRelatedEntity,
  paginateRecords,
} from './serviceHelpers';
import { isDateInRange } from '../utils/dateFilter';

export interface ActivityFilterParams {
  type?: ActivityType | 'All';
  search?: string;
  dateRange?: string;
  startDate?: string;
  endDate?: string;
  relatedEntityId?: string;
  relatedLeadId?: string;
  relatedContactId?: string;
  relatedCompanyId?: string;
  relatedDealId?: string;
  performedById?: string;
  page?: number;
  pageSize?: number;
}

export const activitiesService = {
  async getActivities(params: ActivityFilterParams = {}): Promise<ApiResponse<Activity[]>> {
    try {
      const entityFilter =
        params.relatedEntityId ||
        params.relatedLeadId ||
        params.relatedContactId ||
        params.relatedCompanyId ||
        params.relatedDealId;
      const qs = buildQueryString({
        type: params.type,
        search: params.search,
        dateRange: params.dateRange,
        startDate: params.startDate,
        endDate: params.endDate,
        performedById: params.performedById,
        relatedEntityId: entityFilter,
        page: params.page,
        pageSize: params.pageSize,
      });
      const res = await fetchApi<Activity[]>(`/activities${qs ? `?${qs}` : ''}`);
      if (res.success && Array.isArray(res.data)) {
        return res;
      }
    } catch {
      // Offline fallback
    }

    const mockDb = await loadMockDb();
    let list = [...mockDb.getActivities()];

    if (params.dateRange && params.dateRange !== 'All') {
      list = list.filter((a) =>
        isDateInRange(a.occurredAt, params.dateRange!, params.startDate, params.endDate)
      );
    }

    if (params.type && params.type !== 'All') {
      list = list.filter((a) => a.type === params.type);
    }

    if (params.search && params.search.trim() !== '') {
      const q = params.search.toLowerCase().trim();
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.performedByName.toLowerCase().includes(q) ||
          (a.relatedEntityName || '').toLowerCase().includes(q) ||
          (a.relatedCompanyName || '').toLowerCase().includes(q) ||
          (a.attendees || '').toLowerCase().includes(q)
      );
    }

    list = filterByRelatedEntityParams(list, params);
    if (params.performedById && params.performedById !== 'All') {
      list = list.filter((a) => a.performedById === params.performedById);
    }

    list.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

    const { data: pagedData, total } = paginateRecords(list, params.page, params.pageSize);
    list = pagedData;

    return simulateNetworkLatency({
      success: true,
      data: list,
      meta: {
        total,
        page: params.page,
        pageSize: params.pageSize,
      },
    });
  },

  async getActivitiesByEntity(entityId: string): Promise<ApiResponse<Activity[]>> {
    try {
      const res = await fetchApi<Activity[]>(`/activities/entity/${encodeURIComponent(entityId)}`);
      if (res.success && Array.isArray(res.data)) {
        const loadedDb = getLoadedMockDb();
        if (res.data.length > 0 || !loadedDb || loadedDb.getActivities().length === 0) {
          return res;
        }
      }
    } catch {
      // Offline fallback to mockDb
    }

    const mockDb = await loadMockDb();
    const list = mockDb
      .getActivities()
      .filter((a) => matchesRelatedEntity(a, entityId))
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

    return simulateNetworkLatency({
      success: true,
      data: list,
      meta: { total: list.length },
    });
  },

  async createActivity(
    data: Omit<Activity, 'id' | 'organizationId'>
  ): Promise<ApiResponse<Activity>> {
    try {
      const res = await fetchApi<Activity>('/activities', {
        method: 'POST',
        body: JSON.stringify(data),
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
    const created = mockDb.createActivity(data);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: created,
      message: 'Activity recorded successfully',
    });
  },
};
