import { ApiResponse, fetchApi } from './api';

export interface NotificationRecord {
  id: string;
  organizationId: string;
  userId?: string | null;
  title: string;
  detail: string;
  meta: string;
  to: string;
  severity: 'high' | 'medium' | 'info';
  isRead: boolean;
  createdAt: string;
}

export const notificationsService = {
  async getNotifications(limit = 25): Promise<ApiResponse<NotificationRecord[]>> {
    try {
      return await fetchApi<NotificationRecord[]>(`/notifications?limit=${limit}`);
    } catch {
      return { success: false, data: [] };
    }
  },

  async markAsRead(id: string): Promise<void> {
    try {
      await fetchApi(`/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
      });
    } catch {
      // Ignore offline error; local state already updated optimistically
    }
  },

  async markAllAsRead(): Promise<void> {
    try {
      await fetchApi('/notifications/read-all', {
        method: 'PATCH',
      });
    } catch {
      // Ignore offline error; local state already updated optimistically
    }
  },
};
