import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { User, Role, Organization, Permission } from '../types';
import { authService } from '../services/authService';
import { settingsService } from '../services/settingsService';
import { DEFAULT_ORGANIZATIONS } from '../constants/crmDefaults';
import { getLoadedMockDb } from '../utils/mockLoader';
import { getActiveOrganizationId, setActiveOrganizationStorage } from '../services/api';

interface AuthContextType {
  currentUser: User | null;
  currentOrg: Organization | null;
  role: Role;
  organizations: Organization[];
  permissions: Permission[];
  isAuthenticated: boolean;
  isLoading: boolean;
  hasPermission: (permission: Permission) => boolean;
  login: (email: string, password?: string, targetRole?: 'admin' | 'user' | Role) => Promise<{ success: boolean; message?: string }>;
  register: (data: { name: string; email: string; password: string; role?: Role; department?: string; organizationId?: string; selfRegister?: boolean }) => Promise<{ success: boolean; pendingApproval?: boolean; message?: string }>;
  logout: () => Promise<void>;
  switchRole: (role: Role) => Promise<void>;
  switchUser: (userId: string) => Promise<void>;
  switchOrganization: (orgId: string, orgOverride?: Organization) => Promise<void>;
  refreshOrganizations: (fallbackOrgId?: string, overrideRole?: Role) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialUser = useMemo(
    () =>
      typeof authService.getCachedCurrentUser === 'function'
        ? authService.getCachedCurrentUser()
        : null,
    []
  );
  const hasStoredAuth = authService.isAuthenticated();
  const [currentUser, setCurrentUser] = useState<User | null>(initialUser);
  const [organizations, setOrganizations] = useState<Organization[]>(
    initialUser ? DEFAULT_ORGANIZATIONS : []
  );
  const [currentOrg, setCurrentOrg] = useState<Organization | null>(() => {
    if (!initialUser) return null;
    const activeId = getActiveOrganizationId();
    return (
      DEFAULT_ORGANIZATIONS.find((o) => o.id === activeId) ||
      DEFAULT_ORGANIZATIONS.find((o) => o.id === initialUser.organizationId) ||
      DEFAULT_ORGANIZATIONS[0] ||
      null
    );
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(hasStoredAuth);
  const [isLoading, setIsLoading] = useState<boolean>(hasStoredAuth && !initialUser);

  const refreshOrganizations = useCallback(async (fallbackOrgId?: string, overrideRole?: Role) => {
    try {
      const effectiveRole = overrideRole || currentUser?.role || 'Viewer';
      const userHomeOrgId = fallbackOrgId || currentUser?.organizationId;
      const [orgsRes, activeOrgIdRes] = await Promise.all([
        settingsService.getOrganizations(effectiveRole, userHomeOrgId),
        settingsService.getActiveOrganizationId(),
      ]);

      const scopedOrgs =
        effectiveRole === 'Super Admin'
          ? orgsRes.data
          : orgsRes.data.filter((o) => o.id === userHomeOrgId);
      const finalOrgs = scopedOrgs.length > 0 ? scopedOrgs : orgsRes.data.slice(0, 1);

      setOrganizations(finalOrgs);

      const targetId =
        effectiveRole === 'Super Admin'
          ? fallbackOrgId || activeOrgIdRes.data
          : userHomeOrgId || activeOrgIdRes.data;
      const activeOrg = finalOrgs.find((o) => o.id === targetId) || finalOrgs[0] || null;
      if (activeOrg) {
        setActiveOrganizationStorage(activeOrg.id);
        getLoadedMockDb()?.setActiveOrganizationId(activeOrg.id);
      }
      setCurrentOrg(activeOrg);
    } catch {
      // Keep non-blocking organization metadata
    }
  }, [currentUser?.role, currentUser?.organizationId]);

  const loadData = async (isActive: () => boolean = () => true) => {
    try {
      const userRes = await authService.getCurrentUser();
      if (!isActive()) return;
      setCurrentUser(userRes.data);
      const authed = !!userRes.data && authService.isAuthenticated();
      setIsAuthenticated(authed);
      if (authed) {
        await refreshOrganizations(userRes.data?.organizationId, userRes.data?.role);
      }
    } catch {
      if (!isActive()) return;
      setIsAuthenticated(false);
      setCurrentUser(null);
    } finally {
      if (isActive()) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    void loadData(() => active);
    return () => {
      active = false;
    };
  }, []);

  const role: Role = currentUser?.role || 'Viewer';
  const permissions = useMemo(
    () => authService.getPermissionsForRole(role),
    [role]
  );

  const hasPermission = useCallback(
    (permission: Permission) => permissions.includes(permission),
    [permissions]
  );

  const login = useCallback(
    async (
      email: string,
      password?: string,
      targetRole?: 'admin' | 'user' | Role
    ) => {
      const res = await authService.login(email, password, targetRole);
      if (res.success && res.data) {
        setCurrentUser(res.data);
        setIsAuthenticated(true);
        await refreshOrganizations(res.data.organizationId, res.data.role);
        return { success: true, message: res.message };
      }
      return {
        success: false,
        message: res.message || 'Invalid credentials. Please check your email or password.',
      };
    },
    [refreshOrganizations]
  );

  const register = useCallback(
    async (data: {
      name: string;
      email: string;
      password: string;
      role?: Role;
      department?: string;
      organizationId?: string;
      selfRegister?: boolean;
    }) => {
      const res = await authService.register(data, { autoLogin: true });
      if (res.success && res.pendingApproval) {
        return {
          success: true,
          pendingApproval: true,
          message: res.message,
        };
      }
      if (res.success && res.data) {
        setCurrentUser(res.data);
        setIsAuthenticated(true);
        await refreshOrganizations(res.data.organizationId, res.data.role);
        return { success: true, message: res.message };
      }
      return {
        success: false,
        message: res.message || 'Registration failed.',
      };
    },
    [refreshOrganizations]
  );

  const logout = useCallback(async () => {
    await authService.logout();
    setCurrentUser(null);
    setCurrentOrg(null);
    setOrganizations([]);
    setIsAuthenticated(false);
  }, []);

  const switchRole = useCallback(
    async (newRole: Role) => {
      const res = await authService.switchRole(newRole);
      setCurrentUser(res.data);
      await refreshOrganizations(res.data?.organizationId, res.data?.role);
    },
    [refreshOrganizations]
  );

  const switchUser = useCallback(
    async (userId: string) => {
      const res = await authService.switchUser(userId);
      setCurrentUser(res.data);
      await refreshOrganizations(res.data?.organizationId, res.data?.role);
    },
    [refreshOrganizations]
  );

  const switchOrganization = useCallback(
    async (orgId: string, orgOverride?: Organization) => {
      if (role !== 'Super Admin') {
        return;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('inbox:org-switched', { detail: { orgId } }));
      }
      setActiveOrganizationStorage(orgId);
      const found =
        orgOverride ||
        organizations.find((o) => o.id === orgId) ||
        getLoadedMockDb()?.getOrganizations().find((o) => o.id === orgId) ||
        DEFAULT_ORGANIZATIONS.find((o) => o.id === orgId);
      if (found) {
        setCurrentOrg(found);
        if (!organizations.some((o) => o.id === found.id)) {
          setOrganizations((prev) => [...prev, found]);
        }
      }
      await settingsService.switchOrganization(orgId);
    },
    [role, organizations]
  );

  const contextValue = useMemo<AuthContextType>(
    () => ({
      currentUser,
      currentOrg,
      role,
      organizations,
      permissions,
      isAuthenticated,
      isLoading,
      hasPermission,
      login,
      register,
      logout,
      switchRole,
      switchUser,
      switchOrganization,
      refreshOrganizations,
    }),
    [
      currentUser,
      currentOrg,
      role,
      organizations,
      permissions,
      isAuthenticated,
      isLoading,
      hasPermission,
      login,
      register,
      logout,
      switchRole,
      switchUser,
      switchOrganization,
      refreshOrganizations,
    ]
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
};
