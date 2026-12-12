import { Task, TaskPriority, TaskStatus } from '../types';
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
  paginateRecords,
} from './serviceHelpers';
import { isDateInRange } from '../utils/dateFilter';
import { buildEntityLinks, logActivity } from '../utils/activityLogger';

export interface TaskFilterParams {
  search?: string;
  status?: TaskStatus | 'All';
  priority?: TaskPriority | 'All';
  assignedToId?: string | 'All';
  dateRange?: string;
  startDate?: string;
  endDate?: string;
  relatedEntityId?: string;
  relatedLeadId?: string;
  relatedContactId?: string;
  relatedDealId?: string;
  relatedCompanyId?: string;
  page?: number;
  pageSize?: number;
}

export const tasksService = {
  async getTasks(params: TaskFilterParams = {}): Promise<ApiResponse<Task[]>> {
    try {
      const entityId =
        params.relatedEntityId ||
        params.relatedLeadId ||
        params.relatedContactId ||
        params.relatedDealId ||
        params.relatedCompanyId;
      const qs = buildQueryString({
        search: params.search,
        status: params.status,
        priority: params.priority,
        assignedToId: params.assignedToId,
        dateRange: params.dateRange,
        startDate: params.startDate,
        endDate: params.endDate,
        relatedEntityId: entityId,
        page: params.page,
        pageSize: params.pageSize,
      });
      const res = await fetchApi<Task[]>(`/tasks${qs ? `?${qs}` : ''}`);
      if (res.success && Array.isArray(res.data)) {
        return res;
      }
    } catch {
      // Offline fallback
    }

    const mockDb = await loadMockDb();
    let list = [...mockDb.getTasks()];

    if (params.dateRange && params.dateRange !== 'All') {
      list = list.filter((t) =>
        isDateInRange(t.dueDate || t.createdAt, params.dateRange!, params.startDate, params.endDate)
      );
    }

    if (params.search && params.search.trim() !== '') {
      const q = params.search.toLowerCase().trim();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description || '').toLowerCase().includes(q) ||
          (t.assignedToName || '').toLowerCase().includes(q) ||
          (t.relatedEntityName || '').toLowerCase().includes(q) ||
          (t.relatedCompanyName || '').toLowerCase().includes(q) ||
          (t.relatedLeadName || '').toLowerCase().includes(q) ||
          (t.relatedContactName || '').toLowerCase().includes(q) ||
          (t.relatedDealName || '').toLowerCase().includes(q)
      );
    }

    if (params.status && params.status !== 'All') {
      if (params.status === 'Overdue') {
        const todayMidnight = new Date().setHours(0, 0, 0, 0);
        list = list.filter(
          (t) => t.status !== 'Completed' && new Date(t.dueDate).getTime() < todayMidnight
        );
      } else {
        list = list.filter((t) => t.status === params.status);
      }
    }

    if (params.priority && params.priority !== 'All') {
      list = list.filter((t) => t.priority === params.priority);
    }

    if (params.assignedToId && params.assignedToId !== 'All') {
      list = list.filter((t) => t.assignedToId === params.assignedToId);
    }

    list = filterByRelatedEntityParams(list, params);

    list.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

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

  async getTaskById(id: string): Promise<ApiResponse<Task>> {
    try {
      const res = await fetchApi<Task>(`/tasks/${encodeURIComponent(id)}`);
      if (res.success && res.data) {
        return res;
      }
    } catch {
      // Offline fallback
    }

    const mockDb = await loadMockDb();
    const task = mockDb.getTaskById(id);
    if (!task) throw new Error(`Task ${id} not found`);
    return simulateNetworkLatency({
      success: true,
      data: task,
    });
  },

  async createTask(
    data: Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>
  ): Promise<ApiResponse<Task>> {
    const links = buildEntityLinks({
      entityType: data.relatedEntityType,
      entityId: data.relatedEntityId,
      entityName: data.relatedEntityName,
      relatedLeadId: data.relatedLeadId,
      relatedLeadName: data.relatedLeadName,
      relatedContactId: data.relatedContactId,
      relatedContactName: data.relatedContactName,
      relatedDealId: data.relatedDealId,
      relatedDealName: data.relatedDealName,
      relatedCompanyId: data.relatedCompanyId,
      relatedCompanyName: data.relatedCompanyName,
    });
    const payload = { ...data, ...links };

    try {
      const res = await fetchApi<Task>('/tasks', {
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
    const created = mockDb.createTask(payload);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: created,
      message: 'Task created successfully',
    });
  },

  async updateTask(id: string, updates: Partial<Task>): Promise<ApiResponse<Task>> {
    const loadedDb = getLoadedMockDb();
    const existing = loadedDb?.getTaskById(id);
    const links =
      updates.relatedEntityType ||
      updates.relatedEntityId ||
      updates.relatedLeadId ||
      updates.relatedContactId ||
      updates.relatedDealId ||
      updates.relatedCompanyId
        ? buildEntityLinks({
            entityType: updates.relatedEntityType,
            entityId: updates.relatedEntityId,
            entityName: updates.relatedEntityName,
            relatedLeadId: updates.relatedLeadId,
            relatedLeadName: updates.relatedLeadName,
            relatedContactId: updates.relatedContactId,
            relatedContactName: updates.relatedContactName,
            relatedDealId: updates.relatedDealId,
            relatedDealName: updates.relatedDealName,
            relatedCompanyId: updates.relatedCompanyId,
            relatedCompanyName: updates.relatedCompanyName,
          })
        : {};
    const payload: Partial<Task> = { ...updates, ...links };

    if (payload.status === 'Completed' && existing?.status !== 'Completed') {
      payload.completedAt = payload.completedAt || new Date().toISOString();
    } else if (payload.status && payload.status !== 'Completed') {
      payload.completedAt = undefined;
    }

    try {
      const res = await fetchApi<Task>(`/tasks/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res.success && res.data) {
        if (loadedDb && existing) {
          loadedDb.updateTask(id, res.data);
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
    const offlineExisting = existing || mockDb.getTaskById(id);
    const updated = mockDb.updateTask(id, payload);
    if (payload.status === 'Completed' && offlineExisting?.status !== 'Completed') {
      await logActivity({
        type: 'Follow-up',
        title: `Task Completed: ${updated.title}`,
        description: `Completed task${updated.relatedEntityName ? ` for ${updated.relatedEntityName}` : ''}.`,
        performedById: updated.assignedToId,
        performedByName: updated.assignedToName,
        entityType: updated.relatedEntityType,
        entityId: updated.relatedEntityId,
        entityName: updated.relatedEntityName,
        localOnly: true,
      });
    }
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: updated,
      message: 'Task updated successfully',
    });
  },

  async toggleTaskComplete(id: string): Promise<ApiResponse<Task>> {
    const loadedDb = getLoadedMockDb();
    const existing = loadedDb?.getTaskById(id);

    try {
      const res = await fetchApi<Task>(`/tasks/${id}/toggle`, {
        method: 'PATCH',
      });
      if (res.success && res.data) {
        if (loadedDb && existing) {
          loadedDb.updateTask(id, res.data);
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
    const offlineExisting = existing || mockDb.getTaskById(id);
    if (!offlineExisting) throw new Error('Task not found');
    const isNowCompleted = offlineExisting.status !== 'Completed';
    const newStatus: TaskStatus = isNowCompleted ? 'Completed' : 'Pending';
    const completedAt = isNowCompleted ? new Date().toISOString() : undefined;
    const updated = mockDb.updateTask(id, { status: newStatus, completedAt });

    if (isNowCompleted) {
      await logActivity({
        type: 'Follow-up',
        title: `Task Completed: ${updated.title}`,
        description: `Marked "${updated.title}" as completed (${updated.priority} priority)${
          updated.relatedEntityName ? ` for ${updated.relatedEntityName}` : ''
        }.`,
        performedById: updated.assignedToId,
        performedByName: updated.assignedToName,
        entityType: updated.relatedEntityType,
        entityId: updated.relatedEntityId,
        entityName: updated.relatedEntityName,
        relatedLeadId: updated.relatedLeadId,
        relatedLeadName: updated.relatedLeadName,
        relatedContactId: updated.relatedContactId,
        relatedContactName: updated.relatedContactName,
        relatedDealId: updated.relatedDealId,
        relatedDealName: updated.relatedDealName,
        relatedCompanyId: updated.relatedCompanyId,
        relatedCompanyName: updated.relatedCompanyName,
        localOnly: true,
      });
    }

    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: updated,
      message: newStatus === 'Completed' ? 'Task completed' : 'Task marked pending',
    });
  },

  async deleteTask(id: string): Promise<ApiResponse<{ id: string }>> {
    try {
      const res = await fetchApi<{ id: string }>(`/tasks/${id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getTaskById(id)) {
          loadedDb.deleteTask(id);
        }
        notifyCrmDataChanged();
        return {
          success: true,
          data: { id },
          message: 'Task deleted successfully',
        };
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    const mockDb = await loadMockDb();
    mockDb.deleteTask(id);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { id },
      message: 'Task deleted successfully',
    });
  },
};
