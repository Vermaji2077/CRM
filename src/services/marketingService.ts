import {
  CampaignChannel,
  CampaignStatus,
  CustomerSegment,
  MarketingCampaign,
  SegmentCriteria,
} from '../types';
import { ApiResponse, fetchApi, invalidateClientApiCache, notifyCrmDataChanged } from './api';

export const marketingService = {
  async getSummary() {
    return fetchApi<{
      totalSegments: number;
      totalSegmentedAudience: number;
      totalCampaigns: number;
      activeCampaigns: number;
      totalCampaignConversions: number;
      totalCampaignBudget: number;
    }>('/marketing/summary');
  },

  async getSegments(): Promise<ApiResponse<CustomerSegment[]>> {
    return fetchApi<CustomerSegment[]>('/marketing/segments');
  },

  async previewSegment(criteria: SegmentCriteria): Promise<
    ApiResponse<{
      count: number;
      sample: Array<{
        id: string;
        name: string;
        email: string;
        companyName: string;
        status: string;
        leadScore?: number;
      }>;
    }>
  > {
    return fetchApi('/marketing/segments/preview', {
      method: 'POST',
      body: JSON.stringify({ criteria }),
    });
  },

  async createSegment(payload: {
    name: string;
    description?: string;
    criteria: SegmentCriteria;
  }): Promise<ApiResponse<CustomerSegment>> {
    const res = await fetchApi<CustomerSegment>('/marketing/segments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateClientApiCache('/marketing');
    notifyCrmDataChanged();
    return res;
  },

  async deleteSegment(id: string): Promise<ApiResponse<{ id: string }>> {
    const res = await fetchApi<{ id: string }>(`/marketing/segments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    invalidateClientApiCache('/marketing');
    notifyCrmDataChanged();
    return res;
  },

  async getCampaigns(): Promise<ApiResponse<MarketingCampaign[]>> {
    return fetchApi<MarketingCampaign[]>('/marketing/campaigns');
  },

  async createCampaign(payload: {
    name: string;
    channel: CampaignChannel;
    status: CampaignStatus;
    segmentId?: string;
    segmentName?: string;
    budget: number;
    audienceCount: number;
    sentCount?: number;
    responseCount?: number;
    conversionCount?: number;
    startDate: string;
    endDate?: string;
    notes?: string;
  }): Promise<ApiResponse<MarketingCampaign>> {
    const res = await fetchApi<MarketingCampaign>('/marketing/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateClientApiCache('/marketing');
    notifyCrmDataChanged();
    return res;
  },

  async updateCampaign(
    id: string,
    updates: Partial<MarketingCampaign>
  ): Promise<ApiResponse<MarketingCampaign>> {
    const res = await fetchApi<MarketingCampaign>(`/marketing/campaigns/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    invalidateClientApiCache('/marketing');
    notifyCrmDataChanged();
    return res;
  },

  async deleteCampaign(id: string): Promise<ApiResponse<{ id: string }>> {
    const res = await fetchApi<{ id: string }>(`/marketing/campaigns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    invalidateClientApiCache('/marketing');
    notifyCrmDataChanged();
    return res;
  },
};
