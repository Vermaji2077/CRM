import { Company } from '../types';
import { getLoadedMockDb, loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  fetchApi,
  isOfflineFallbackError,
  simulateNetworkLatency,
  notifyCrmDataChanged,
} from './api';
import { buildQueryString, paginateRecords, sortRecords } from './serviceHelpers';
import { filterAndSortBySmartSearch, companySearchFields } from '../utils/smartSearch';

export interface CompanyFilterParams {
  search?: string;
  industry?: string;
  status?: string;
  ownerId?: string;
  page?: number;
  pageSize?: number;
  sortBy?: keyof Company;
  sortOrder?: 'asc' | 'desc';
}

export interface CompanyDetail extends Company {
  contacts?: any[];
  deals?: any[];
  totalDealValue?: number;
}

export const companiesService = {
  async getCompanies(params: CompanyFilterParams = {}): Promise<ApiResponse<Company[]>> {
    try {
      const queryStr = buildQueryString({
        search: params.search,
        industry: params.industry,
        status: params.status,
        ownerId: params.ownerId,
        page: params.page,
        pageSize: params.pageSize,
      });
      const res = await fetchApi<Company[]>(`/companies${queryStr ? `?${queryStr}` : ''}`);
      if (res.success && Array.isArray(res.data)) {
        return res;
      }
    } catch {
      // Backend offline fallback
    }

    const mockDb = await loadMockDb();
    let list = mockDb.getCompanies();
    const hasSearch = Boolean(params.search && params.search.trim() !== '');

    if (hasSearch) {
      list = filterAndSortBySmartSearch(list, params.search!, companySearchFields);
    }

    if (params.industry && params.industry !== 'All') list = list.filter(c => c.industry === params.industry);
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

  async getCompanyById(id: string): Promise<ApiResponse<CompanyDetail>> {
    try {
      const res = await fetchApi<CompanyDetail>(`/companies/${id}`);
      if (res.success && res.data) {
        return res;
      }
    } catch {
      // Fallback
    }

    const mockDb = await loadMockDb();
    const company = mockDb.getCompanyById(id);
    if (!company) throw new Error(`Company ${id} not found`);

    const contacts = mockDb.getContacts().filter(c => c.companyId === id);
    const deals = mockDb.getDeals().filter(d => d.companyId === id);
    const totalDealValue = deals.reduce((acc, d) => acc + (d.value || 0), 0);

    return simulateNetworkLatency({
      success: true,
      data: {
        ...company,
        contacts,
        deals,
        totalDealValue,
      },
    });
  },

  async createCompany(data: Omit<Company, 'id' | 'createdAt' | 'updatedAt' | 'organizationId'>): Promise<ApiResponse<Company>> {
    try {
      const res = await fetchApi<Company>('/companies', {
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
    const localCreated = mockDb.createCompany(data);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: localCreated,
      message: 'Company created successfully',
    });
  },

  async updateCompany(id: string, updates: Partial<Company>): Promise<ApiResponse<Company>> {
    try {
      const res = await fetchApi<Company>(`/companies/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      if (res.success && res.data) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getCompanyById(id)) {
          loadedDb.updateCompany(id, res.data);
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
    const localUpdated = mockDb.updateCompany(id, updates);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: localUpdated,
      message: 'Company updated successfully',
    });
  },

  async deleteCompany(id: string): Promise<ApiResponse<{ id: string }>> {
    try {
      const res = await fetchApi<{ id: string }>(`/companies/${id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        const loadedDb = getLoadedMockDb();
        if (loadedDb?.getCompanyById(id)) {
          loadedDb.deleteCompany(id);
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
    mockDb.deleteCompany(id);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { id },
      message: 'Company deleted successfully',
    });
  },
};
