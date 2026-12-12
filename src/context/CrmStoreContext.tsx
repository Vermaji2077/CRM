import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  crmCache,
  CacheStats,
  CrmSlice,
  ALL_CRM_SLICES,
} from '../utils/cacheManager';
import { notifyCrmDataChanged, CRM_DATA_CHANGED_EVENT } from '../services/api';
import { notificationsService } from '../services/notificationsService';
import { useAuth } from './AuthContext';

export interface CrmNotificationItem {
  id: string;
  title: string;
  detail: string;
  meta: string;
  to: string;
  severity?: 'high' | 'medium' | 'info';
  isRead?: boolean;
  createdAt?: string;
}

export interface CrmNotificationsValue {
  notifications: CrmNotificationItem[];
  unreadCount: number;
  notificationsRead: boolean;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
}

export interface CrmCacheStatsValue {
  cacheStats: CacheStats;
  sliceVersions: Record<CrmSlice, number>;
  getSliceVersion: (slice: CrmSlice) => number;
}

export interface CrmActionsValue {
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  publishNotifications: (items: CrmNotificationItem[]) => void;
  invalidateSlice: (slice: CrmSlice) => void;
  flushWorkspaceCache: () => void;
}

export interface CrmStoreContextValue
  extends CrmNotificationsValue,
    CrmCacheStatsValue,
    CrmActionsValue {}

const fallbackSliceVersions = ALL_CRM_SLICES.reduce((acc, slice) => {
  acc[slice] = 1;
  return acc;
}, {} as Record<CrmSlice, number>);

const defaultActionsValue: CrmActionsValue = {
  markNotificationRead: () => {},
  markAllNotificationsRead: () => {},
  publishNotifications: () => {},
  invalidateSlice: (slice) => {
    notifyCrmDataChanged(slice);
  },
  flushWorkspaceCache: () => {
    crmCache.clearAll(false);
    notifyCrmDataChanged();
  },
};

const defaultNotificationsValue: CrmNotificationsValue = {
  notifications: [],
  unreadCount: 0,
  notificationsRead: false,
  markNotificationRead: () => {},
  markAllNotificationsRead: () => {},
};

const defaultCacheStatsValue: CrmCacheStatsValue = {
  cacheStats: crmCache.getStats(),
  sliceVersions: fallbackSliceVersions,
  getSliceVersion: () => 1,
};

const CrmActionsContext = createContext<CrmActionsValue>(defaultActionsValue);
const CrmNotificationsContext = createContext<CrmNotificationsValue>(defaultNotificationsValue);
const CrmCacheStatsContext = createContext<CrmCacheStatsValue>(defaultCacheStatsValue);

export const CrmStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, currentOrg } = useAuth();
  const [cacheStats, setCacheStats] = useState<CacheStats>(() => crmCache.getStats());
  const [notifications, setNotifications] = useState<CrmNotificationItem[]>([]);
  const hasDbNotificationsRef = useRef(false);

  // Subscribe only CacheStatsContext listeners when cache entries write or invalidate
  useEffect(() => {
    return crmCache.subscribe(() => {
      setCacheStats(crmCache.getStats());
    });
  }, []);

  const fetchPersistedNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    const res = await notificationsService.getNotifications(25);
    if (res.success && Array.isArray(res.data)) {
      hasDbNotificationsRef.current = true;
      setNotifications(res.data);
    }
  }, [isAuthenticated]);

  // Load persisted notifications from PostgreSQL when authenticated or tenant switches; reset on logout
  const wasAuthenticatedRef = useRef(isAuthenticated);
  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      crmCache.clearAll(true);
      hasDbNotificationsRef.current = false;
      setNotifications([]);
      setCacheStats(crmCache.getStats());
    } else if (isAuthenticated) {
      void fetchPersistedNotifications();
    }
    wasAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated, currentOrg?.id, fetchPersistedNotifications]);

  // Refresh database notifications cleanly when CRM records mutate
  useEffect(() => {
    const handleDataSync = () => {
      setCacheStats(crmCache.getStats());
      if (isAuthenticated) {
        void fetchPersistedNotifications();
      }
    };
    window.addEventListener(CRM_DATA_CHANGED_EVENT, handleDataSync);
    return () => window.removeEventListener(CRM_DATA_CHANGED_EVENT, handleDataSync);
  }, [isAuthenticated, fetchPersistedNotifications]);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isRead: true } : item))
    );
    void notificationsService.markAsRead(id);
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
    void notificationsService.markAllAsRead();
  }, []);

  const publishNotifications = useCallback((items: CrmNotificationItem[]) => {
    if (hasDbNotificationsRef.current) return;
    setNotifications(items);
  }, []);

  const invalidateSlice = useCallback(
    (slice: CrmSlice) => {
      crmCache.invalidateSlice(slice, currentOrg?.id);
      notifyCrmDataChanged(slice, currentOrg?.id);
    },
    [currentOrg?.id]
  );

  const flushWorkspaceCache = useCallback(() => {
    crmCache.clearAll(false);
    notifyCrmDataChanged(undefined, currentOrg?.id);
    setCacheStats(crmCache.getStats());
  }, [currentOrg?.id]);

  const getSliceVersion = useCallback(
    (slice: CrmSlice) => cacheStats.sliceVersions[slice] ?? 1,
    [cacheStats.sliceVersions]
  );

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.isRead).length,
    [notifications]
  );
  const notificationsRead = notifications.length > 0 && unreadCount === 0;

  const actionsValue = useMemo<CrmActionsValue>(
    () => ({
      markNotificationRead,
      markAllNotificationsRead,
      publishNotifications,
      invalidateSlice,
      flushWorkspaceCache,
    }),
    [
      markNotificationRead,
      markAllNotificationsRead,
      publishNotifications,
      invalidateSlice,
      flushWorkspaceCache,
    ]
  );

  const notificationsValue = useMemo<CrmNotificationsValue>(
    () => ({
      notifications,
      unreadCount,
      notificationsRead,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [notifications, unreadCount, notificationsRead, markNotificationRead, markAllNotificationsRead]
  );

  const cacheStatsValue = useMemo<CrmCacheStatsValue>(
    () => ({
      cacheStats,
      sliceVersions: cacheStats.sliceVersions,
      getSliceVersion,
    }),
    [cacheStats, getSliceVersion]
  );

  return (
    <CrmActionsContext.Provider value={actionsValue}>
      <CrmNotificationsContext.Provider value={notificationsValue}>
        <CrmCacheStatsContext.Provider value={cacheStatsValue}>
          {children}
        </CrmCacheStatsContext.Provider>
      </CrmNotificationsContext.Provider>
    </CrmActionsContext.Provider>
  );
};

export function useCrmActions(): CrmActionsValue {
  return useContext(CrmActionsContext);
}

export function useCrmNotifications(): CrmNotificationsValue {
  return useContext(CrmNotificationsContext);
}

export function useCrmCacheStats(): CrmCacheStatsValue {
  return useContext(CrmCacheStatsContext);
}

export function useCrmStore(): CrmStoreContextValue {
  const actions = useContext(CrmActionsContext);
  const notifs = useContext(CrmNotificationsContext);
  const cache = useContext(CrmCacheStatsContext);
  return useMemo<CrmStoreContextValue>(
    () => ({
      ...cache,
      ...notifs,
      ...actions,
    }),
    [cache, notifs, actions]
  );
}
