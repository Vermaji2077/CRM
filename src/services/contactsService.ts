import { Contact } from '../types';
import { getLoadedMockDb, loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  fetchApi,
  isOfflineFallbackError,
  simulateNetworkLatency,
  notifyCrmDataChanged,
} from './api';
import { buildQueryString, paginateRecords, sortRecords } from './serviceHelpers';
import { filterAndSortBySmartSearch, contactSearchFields } from '../utils/smartSearch';
import { logActivity } from '../utils/activityLogger';

export interface ContactFilterParams {
  search?: string;
  companyId?: string;
  status?: string;
  ownerId?: string;
  page?: number;
  pageSize?: number;
  sortBy?: keyof Contact;
  sortOrder?: 'asc' | 'desc';
}

export interface ContactDetail extends Contact {
  activities?: any[];
  tasks?: any[];
}

export const contactsService = {
  async getContacts(params: ContactFilterParams = {}): Promise<ApiResponse<Contact[]>> {
    try {
      const queryStr = buildQueryString({
        search: params.search,
        companyId: params.companyId,
        status: params.status,
        ownerId: params.ownerId,
        page: params.page,
        pageSize: params.pageSize,
      });
      const res = await fetchApi<Contact[]>(`/contacts${queryStr ? `?${queryStr}` : ''}`);
      if (res.success && Array.isArray(res.data)) {
        return res;
      }
    } catch {
      // Backend offline fallback
    }

    const mockDb = await loadMockDb();
    let list = mockDb.getContacts();
    const hasSearch = Boolean(params.search && params.search.trim() !== '');

    if (hasSearch) {
      list = filterAndSortBySmartSearch(list, params.search!, contactSearchFields);
    }

    if (params.companyId) list = list.filter(c => c.companyId === params.companyId);
    if (params.status && params.status !== 'All') list = list.filter(c => c.status === params.status);
    if (params.ownerId && params.ownerId !== 'All') list = list.filter(c => c.ownerId === params.ownerId);

    if (!hasSearch) {
      list = sortRecords(list, params.sortBy || 'createdAt', params.sortOrder || 'desc');
    }

    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const { data: paginated, total } = paginateRecords(list, page, pageSize);

    return simulateNetworkLatency({
      success: true,
      data: paginated,
      meta: { total, page, pageSize },
    });
  },

  async getContactById(id: string): Promise<ApiResponse<ContactDetail>> {
    try {
      const res = await fetchApi<ContactDetail>(`/contacts/${id}`);
      if (res.success && res.data) {
        return res;
      }
    } catch {
      // Fallback
    }

    const mockDb = await loadMockDb();
    const contact = mockDb.getContactById(id);
    if (!contact) throw new Error(`Contact ${id} not found`);

    const activities = mockDb.getActivities().filter(a => a.relatedContactId === id || a.relatedContactName === contact.name);
    const tasks = mockDb.getTasks().filter(t => t.relatedContactId === id || t.relatedContactName === contact.name);

    return simulateNetworkLatency({
      success: true,
      data: {
        ...contact,
        activities,
        tasks,
      },
    });
  },

  async createContact(data: Omit<Contact, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>): Promise<ApiResponse<Contact>> {
    try {
      const res = await fetchApi<Contact>('/contacts', {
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
    const localCreated = mockDb.createContact(data);
    notifyCrmDataChanged();

    await logActivity({
      type: 'Note',
      title: `Contact Added: ${localCreated.name}`,
      description: `Added ${localCreated.name}${localCreated.jobTitle ? ` (${localCreated.jobTitle})` : ''} at ${localCreated.companyName}.`,
      performedById: localCreated.ownerId,
      performedByName: localCreated.ownerName,
      entityType: 'Contact',
      entityId: localCreated.id,
      entityName: localCreated.name,
      relatedCompanyId: localCreated.companyId,
      relatedCompanyName: localCreated.companyName,
      localOnly: true,
    });

    return simulateNetworkLatency({
      success: true,
      data: localCreated,
      message: 'Contact created successfully',
    });
  },

  async updateContact(id: string, updates: Partial<Contact>): Promise<ApiResponse<Contact>> {
    try {
      const res = await fetchApi<Contact>(`/contacts/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      if (res.success && res.data) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getContactById(id)) {
          loadedDb.updateContact(id, res.data);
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
    const localUpdated = mockDb.updateContact(id, updates);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: localUpdated,
      message: 'Contact updated successfully',
    });
  },

  async deleteContact(id: string): Promise<ApiResponse<{ id: string }>> {
    try {
      const res = await fetchApi<{ id: string }>(`/contacts/${id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getContactById(id)) {
          loadedDb.deleteContact(id);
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
    mockDb.deleteContact(id);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { id },
      message: 'Contact deleted successfully',
    });
  },
};
