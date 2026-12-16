import { SupportTicket, TicketPriority, TicketStatus } from '../types';
import { ApiResponse, fetchApi, invalidateClientApiCache, notifyCrmDataChanged } from './api';

export const ticketsService = {
  async getTickets(params?: { status?: string; priority?: string; search?: string }): Promise<ApiResponse<SupportTicket[]>> {
    const query = new URLSearchParams();
    if (params?.status && params.status !== 'All') query.set('status', params.status);
    if (params?.priority && params.priority !== 'All') query.set('priority', params.priority);
    if (params?.search?.trim()) query.set('search', params.search.trim());
    const qs = query.toString();
    return fetchApi<SupportTicket[]>(`/tickets${qs ? `?${qs}` : ''}`);
  },

  async getSummary() {
    return fetchApi<{
      totalTickets: number;
      openTickets: number;
      escalatedTickets: number;
      breachedTickets: number;
      resolvedTickets: number;
      avgResolutionHours: number;
      slaComplianceRate: number;
    }>('/tickets/summary');
  },

  async createTicket(payload: {
    subject: string;
    description: string;
    category?: string;
    priority: TicketPriority;
    assignedToId?: string;
    assignedToName?: string;
    relatedContactName?: string;
    relatedCompanyName?: string;
  }): Promise<ApiResponse<SupportTicket>> {
    const res = await fetchApi<SupportTicket>('/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateClientApiCache('/tickets');
    notifyCrmDataChanged();
    return res;
  },

  async updateTicket(
    id: string,
    updates: Partial<{
      subject: string;
      description: string;
      category: string;
      priority: TicketPriority;
      status: TicketStatus;
      assignedToId: string;
      assignedToName: string;
      notes: string;
    }>
  ): Promise<ApiResponse<SupportTicket>> {
    const res = await fetchApi<SupportTicket>(`/tickets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    invalidateClientApiCache('/tickets');
    notifyCrmDataChanged();
    return res;
  },

  async escalateTicket(id: string, reason: string): Promise<ApiResponse<SupportTicket>> {
    const res = await fetchApi<SupportTicket>(`/tickets/${encodeURIComponent(id)}/escalate`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    invalidateClientApiCache('/tickets');
    notifyCrmDataChanged();
    return res;
  },

  async resolveTicket(id: string, resolutionNotes: string): Promise<ApiResponse<SupportTicket>> {
    const res = await fetchApi<SupportTicket>(`/tickets/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolutionNotes }),
    });
    invalidateClientApiCache('/tickets');
    notifyCrmDataChanged();
    return res;
  },

  async deleteTicket(id: string): Promise<ApiResponse<{ id: string }>> {
    const res = await fetchApi<{ id: string }>(`/tickets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    invalidateClientApiCache('/tickets');
    notifyCrmDataChanged();
    return res;
  },
};
