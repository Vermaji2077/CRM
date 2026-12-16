import {
  ApiKeyRecord,
  KnowledgeArticle,
  WebhookEndpoint,
  WorkflowActionType,
  WorkflowRule,
  WorkflowTrigger,
} from '../types';
import { ApiResponse, fetchApi, invalidateClientApiCache, notifyCrmDataChanged } from './api';

export const enterpriseService = {
  // Workflows
  async getWorkflows(): Promise<ApiResponse<WorkflowRule[]>> {
    return fetchApi<WorkflowRule[]>('/enterprise/workflows');
  },

  async createWorkflow(payload: {
    name: string;
    description?: string;
    trigger: WorkflowTrigger;
    conditionField?: string;
    conditionOperator?: 'equals' | 'gte' | 'contains';
    conditionValue?: string;
    actionType: WorkflowActionType;
    actionConfig?: Record<string, string>;
    enabled?: boolean;
  }): Promise<ApiResponse<WorkflowRule>> {
    const res = await fetchApi<WorkflowRule>('/enterprise/workflows', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateClientApiCache('/enterprise');
    notifyCrmDataChanged();
    return res;
  },

  async updateWorkflow(id: string, updates: Partial<WorkflowRule>): Promise<ApiResponse<WorkflowRule>> {
    const res = await fetchApi<WorkflowRule>(`/enterprise/workflows/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    invalidateClientApiCache('/enterprise');
    return res;
  },

  async executeWorkflow(id: string): Promise<ApiResponse<{ workflowId: string; runCount: number; lastRunAt: string }>> {
    const res = await fetchApi<{ workflowId: string; runCount: number; lastRunAt: string }>(
      `/enterprise/workflows/${encodeURIComponent(id)}/execute`,
      { method: 'POST', body: JSON.stringify({}) }
    );
    invalidateClientApiCache('/enterprise');
    notifyCrmDataChanged();
    return res;
  },

  async deleteWorkflow(id: string): Promise<ApiResponse<{ id: string }>> {
    const res = await fetchApi<{ id: string }>(`/enterprise/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    invalidateClientApiCache('/enterprise');
    notifyCrmDataChanged();
    return res;
  },

  // API Keys & Webhooks
  async getApiKeys(): Promise<ApiResponse<ApiKeyRecord[]>> {
    return fetchApi<ApiKeyRecord[]>('/enterprise/api-keys');
  },

  async createApiKey(payload: { name: string; scopes: string[] }): Promise<ApiResponse<ApiKeyRecord>> {
    const res = await fetchApi<ApiKeyRecord>('/enterprise/api-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateClientApiCache('/enterprise');
    return res;
  },

  async revokeApiKey(id: string): Promise<ApiResponse<{ id: string }>> {
    const res = await fetchApi<{ id: string }>(`/enterprise/api-keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    invalidateClientApiCache('/enterprise');
    return res;
  },

  async getWebhooks(): Promise<ApiResponse<WebhookEndpoint[]>> {
    return fetchApi<WebhookEndpoint[]>('/enterprise/webhooks');
  },

  async createWebhook(payload: {
    name: string;
    url: string;
    events: string[];
  }): Promise<ApiResponse<WebhookEndpoint>> {
    const res = await fetchApi<WebhookEndpoint>('/enterprise/webhooks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateClientApiCache('/enterprise');
    return res;
  },

  async updateWebhook(id: string, updates: Partial<WebhookEndpoint>): Promise<ApiResponse<WebhookEndpoint>> {
    const res = await fetchApi<WebhookEndpoint>(`/enterprise/webhooks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    invalidateClientApiCache('/enterprise');
    return res;
  },

  async testWebhook(id: string): Promise<ApiResponse<{ webhook: WebhookEndpoint; status: string }>> {
    const res = await fetchApi<{ webhook: WebhookEndpoint; status: string }>(
      `/enterprise/webhooks/${encodeURIComponent(id)}/test`,
      { method: 'POST', body: JSON.stringify({}) }
    );
    invalidateClientApiCache('/enterprise');
    return res;
  },

  async deleteWebhook(id: string): Promise<ApiResponse<{ id: string }>> {
    const res = await fetchApi<{ id: string }>(`/enterprise/webhooks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    invalidateClientApiCache('/enterprise');
    return res;
  },

  // Knowledge Base
  async getKnowledgeArticles(params?: { search?: string; category?: string }): Promise<ApiResponse<KnowledgeArticle[]>> {
    const query = new URLSearchParams();
    if (params?.search?.trim()) query.set('search', params.search.trim());
    if (params?.category && params.category !== 'All') query.set('category', params.category);
    const qs = query.toString();
    return fetchApi<KnowledgeArticle[]>(`/enterprise/knowledge${qs ? `?${qs}` : ''}`);
  },

  async createKnowledgeArticle(payload: {
    title: string;
    category: string;
    content: string;
    tags?: string[] | string;
    status?: 'Published' | 'Draft';
  }): Promise<ApiResponse<KnowledgeArticle>> {
    const res = await fetchApi<KnowledgeArticle>('/enterprise/knowledge', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateClientApiCache('/enterprise');
    notifyCrmDataChanged();
    return res;
  },

  async updateKnowledgeArticle(
    id: string,
    updates: Partial<KnowledgeArticle> & { incrementView?: boolean }
  ): Promise<ApiResponse<KnowledgeArticle>> {
    const res = await fetchApi<KnowledgeArticle>(`/enterprise/knowledge/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    invalidateClientApiCache('/enterprise');
    return res;
  },

  async deleteKnowledgeArticle(id: string): Promise<ApiResponse<{ id: string }>> {
    const res = await fetchApi<{ id: string }>(`/enterprise/knowledge/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    invalidateClientApiCache('/enterprise');
    notifyCrmDataChanged();
    return res;
  },

  // Bulk Import
  async bulkImport(
    entity: 'Lead' | 'Contact' | 'Company',
    records: Array<Record<string, unknown>>
  ): Promise<
    ApiResponse<{
      entity: string;
      importedCount: number;
      skippedCount: number;
      createdIds: string[];
      errors: Array<{ row: number; reason: string }>;
    }>
  > {
    const res = await fetchApi<{
      entity: string;
      importedCount: number;
      skippedCount: number;
      createdIds: string[];
      errors: Array<{ row: number; reason: string }>;
    }>('/enterprise/import/bulk', {
      method: 'POST',
      body: JSON.stringify({ entity, records }),
    });
    invalidateClientApiCache();
    notifyCrmDataChanged();
    return res;
  },
};
