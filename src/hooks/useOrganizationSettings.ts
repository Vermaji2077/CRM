import { useCallback, useEffect, useRef, useState } from 'react';
import {
  settingsService,
  OrganizationSettings,
  AuditLogEntry,
} from '../services/settingsService';
import { authService } from '../services/authService';
import { useAuth } from '../context/AuthContext';

interface UseOrganizationSettingsOptions {
  orgId?: string;
  includeAuditLogs?: boolean;
}

/**
 * Loads workspace settings merged with live user records (and optional audit stream).
 */
export function useOrganizationSettings({
  orgId,
  includeAuditLogs = false,
}: UseOrganizationSettingsOptions = {}) {
  const { currentOrg } = useAuth();
  const activeOrgId = orgId ?? currentOrg?.id;
  const [settings, setSettings] = useState<OrganizationSettings | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const requestIdRef = useRef(0);

  const loadAuditLogs = useCallback(async () => {
    try {
      const logsRes = await settingsService.getAuditLogs();
      if (logsRes.success && Array.isArray(logsRes.data)) {
        setAuditLogs(logsRes.data);
      }
    } catch {
      // Keep existing audit stream
    }
  }, []);

  const reloadSettings = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const [settingsRes, usersRes, logsRes] = await Promise.all([
        settingsService.getSettings(),
        authService.getUsers(),
        includeAuditLogs ? settingsService.getAuditLogs() : Promise.resolve(null),
      ]);

      if (reqId !== requestIdRef.current) return;

      if (settingsRes.data) {
        let loadedUsers = settingsRes.data.users;
        if (usersRes.success && Array.isArray(usersRes.data) && usersRes.data.length > 0) {
          loadedUsers = usersRes.data.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            status: (u.status || 'Active') as 'Active' | 'Inactive',
          }));
        }
        setSettings({ ...settingsRes.data, users: loadedUsers });
      }

      if (logsRes && logsRes.success && Array.isArray(logsRes.data)) {
        setAuditLogs(logsRes.data);
      }
    } catch {
      // Fallback handled by service
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [includeAuditLogs]);

  useEffect(() => {
    setSettings(null);
    if (includeAuditLogs) {
      setAuditLogs([]);
    }
    void reloadSettings();
  }, [activeOrgId, includeAuditLogs, reloadSettings]);

  return {
    settings,
    setSettings,
    auditLogs,
    setAuditLogs,
    loading,
    reloadSettings,
    loadAuditLogs,
  };
}
