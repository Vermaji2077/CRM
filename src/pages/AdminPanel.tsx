import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Building2,
  CheckCircle,
  Cpu,
  Database,
  Download,
  Gauge,
  Lock,
  Plus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useOrganizationSettings } from '../hooks/useOrganizationSettings';
import { settingsService, AuditLogEntry, OrganizationUser } from '../services/settingsService';
import { authService } from '../services/authService';
import { IntegrityVerificationReport, Organization, RegistrationRequestItem, Role } from '../types';
import { AdminUsersTab } from '../components/admin/AdminUsersTab';
import { AdminAuditTab } from '../components/admin/AdminAuditTab';
import { AdminTenantTab } from '../components/admin/AdminTenantTab';
import { AdminAiUsageTab } from '../components/admin/AdminAiUsageTab';
import { InviteUserModal } from '../components/admin/InviteUserModal';
import { AddOrganizationModal } from '../components/admin/AddOrganizationModal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';

type AdminTabId = 'users' | 'ai' | 'security' | 'tenant';

const ADMIN_TABS: Array<{ id: AdminTabId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'users', label: 'User Management & RBAC', icon: Users },
  { id: 'ai', label: 'AI Limits & Cost', icon: Gauge },
  { id: 'security', label: 'Security & Audit Stream', icon: Activity },
  { id: 'tenant', label: 'Organization Profile', icon: Building2 },
];

export const AdminPanel: React.FC = () => {
  const {
    role,
    currentUser,
    organizations,
    currentOrg,
    refreshOrganizations,
    switchOrganization,
  } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const resolveTabFromParam = (val: string | null): AdminTabId => {
    if (val === 'ai' || val === 'security' || val === 'tenant' || val === 'users') return val;
    return 'users';
  };

  const [activeTab, setActiveTab] = useState<AdminTabId>(() =>
    resolveTabFromParam(searchParams.get('tab'))
  );

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab) {
      setActiveTab(resolveTabFromParam(paramTab));
    }
  }, [searchParams]);

  const handleSelectTab = (tabId: AdminTabId) => {
    setActiveTab(tabId);
    const next = new URLSearchParams(searchParams);
    if (tabId === 'users') {
      next.delete('tab');
    } else {
      next.set('tab', tabId);
    }
    setSearchParams(next, { replace: true });
  };
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [isAddOrgOpen, setIsAddOrgOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<OrganizationUser | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [registrationRequests, setRegistrationRequests] = useState<RegistrationRequestItem[]>([]);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [verifyingIntegrity, setVerifyingIntegrity] = useState(false);
  const [integrityReport, setIntegrityReport] = useState<IntegrityVerificationReport | null>(null);

  const isSuperAdmin = role === 'Super Admin';
  const isAdmin = isSuperAdmin || role === 'Admin';
  const pendingRegistrationCount = registrationRequests.filter((r) => r.status === 'Pending').length;

  const loadRegistrationRequests = React.useCallback(async () => {
    if (!isSuperAdmin) return;
    const res = await authService.getRegistrationRequests();
    if (res.success && Array.isArray(res.data)) {
      setRegistrationRequests(res.data);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin) {
      void loadRegistrationRequests();
    }
  }, [isSuperAdmin, loadRegistrationRequests]);

  const {
    settings,
    setSettings,
    auditLogs,
    setAuditLogs,
    loading: settingsLoading,
    reloadSettings,
    loadAuditLogs,
  } = useOrganizationSettings({
    orgId: currentOrg?.id,
    includeAuditLogs: true,
  });

  const appendAuditLog = (action: string, target: string, status: AuditLogEntry['status'] = 'SUCCESS') => {
    const newLog: AuditLogEntry = {
      id: `log_${Date.now()}`,
      action,
      user: currentUser?.name || 'Administrator',
      target,
      ip: '103.21.14.82',
      timestamp: 'Just now',
      status,
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  const handleUpdateUserRole = async (userId: string, targetRole: Role) => {
    if (!settings) return;
    const prevSettings = settings;
    const targetUser = settings.users.find((u) => u.id === userId);
    setSettings({
      ...settings,
      users: settings.users.map((u) => (u.id === userId ? { ...u, role: targetRole } : u)),
    });

    const res = await authService.updateUser(userId, { role: targetRole });
    if (!res.success || !res.data) {
      setSettings(prevSettings);
      showToast(res.message || 'Failed to update user role in database.', 'error');
      return;
    }

    setSettings((curr) =>
      curr
        ? {
            ...curr,
            users: curr.users.map((u) =>
              u.id === userId ? { ...u, role: res.data.role, status: res.data.status || u.status } : u
            ),
          }
        : curr
    );

    appendAuditLog(
      `Modified User Role to ${res.data.role}`,
      targetUser ? `${targetUser.name} (${targetUser.email})` : `User ID: ${userId}`
    );
    showToast(`Saved ${res.data.name}'s role as ${res.data.role} in database`, 'success');
  };

  const handleToggleUserStatus = async (userId: string) => {
    if (!settings) return;
    const targetUser = settings.users.find((u) => u.id === userId);
    if (!targetUser) return;

    const nextStatus: 'Active' | 'Inactive' = targetUser.status === 'Active' ? 'Inactive' : 'Active';
    const prevSettings = settings;
    setSettings({
      ...settings,
      users: settings.users.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u)),
    });

    const res = await authService.updateUser(userId, { status: nextStatus });
    if (!res.success || !res.data) {
      setSettings(prevSettings);
      showToast(res.message || 'Failed to update employee status in database.', 'error');
      return;
    }

    appendAuditLog(
      `Updated Account Status to ${nextStatus}`,
      `${targetUser.name} (${targetUser.email})`,
      nextStatus === 'Active' ? 'SUCCESS' : 'WARN'
    );
    showToast(`Saved ${targetUser.name}'s status (${nextStatus}) in database`, 'info');
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete || !isSuperAdmin) return;
    setIsDeletingUser(true);
    try {
      const res = await authService.deleteUser(userToDelete.id);
      if (!res.success) {
        showToast(res.message || 'Failed to delete user from database.', 'error');
        return;
      }

      setSettings((curr) =>
        curr
          ? {
              ...curr,
              users: curr.users.filter((u) => u.id !== userToDelete.id),
            }
          : curr
      );

      appendAuditLog(
        'Deleted User Account',
        `${userToDelete.name} (${userToDelete.email})`,
        'WARN'
      );
      showToast(`Deleted ${userToDelete.name} (${userToDelete.email})`, 'success');
      setUserToDelete(null);
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleUserCreated = (newUser: OrganizationUser) => {
    showToast(`Registered ${newUser.name} (${newUser.role}) successfully!`, 'success');
    if (settings) {
      const nextSettings = {
        ...settings,
        users: [newUser, ...settings.users.filter((u) => u.email !== newUser.email)],
      };
      setSettings(nextSettings);
      settingsService.updateSettings(nextSettings);
    }
    void loadAuditLogs();
  };

  const handleExportDatabase = async () => {
    try {
      const filename = await settingsService.exportFullDatabaseCsv();
      void loadAuditLogs();
      showToast(`Exported ${filename} successfully`, 'success');
    } catch {
      showToast('Failed to export database backup', 'error');
    }
  };

  const handleOrgCreated = async (createdOrg: Organization, switchToNew: boolean) => {
    await refreshOrganizations(switchToNew ? createdOrg.id : currentOrg?.id);
    if (switchToNew) {
      await switchOrganization(createdOrg.id, createdOrg);
      navigate('/dashboard');
    }
    appendAuditLog(
      `Provisioned Organization Tenant (${createdOrg.plan})`,
      `${createdOrg.name} (${createdOrg.id})`
    );
    showToast(
      switchToNew
        ? `Created "${createdOrg.name}" and switched active workspace!`
        : `Created organization "${createdOrg.name}" successfully!`,
      'success'
    );
  };

  const handleApproveRegistration = async (requestId: string, assignedRole: Role) => {
    setProcessingRequestId(requestId);
    try {
      const res = await authService.approveRegistrationRequest(requestId, { role: assignedRole });
      if (!res.success || !res.data?.user) {
        showToast(res.message || 'Failed to approve registration request.', 'error');
        return;
      }
      showToast(res.message || `Approved ${res.data.user.name} as ${res.data.user.role}.`, 'success');
      await Promise.all([loadRegistrationRequests(), reloadSettings(), loadAuditLogs()]);
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleRejectRegistration = async (requestId: string) => {
    setProcessingRequestId(requestId);
    try {
      const res = await authService.rejectRegistrationRequest(requestId);
      if (!res.success) {
        showToast(res.message || 'Failed to reject registration request.', 'error');
        return;
      }
      showToast(res.message || 'Registration request rejected.', 'success');
      await Promise.all([loadRegistrationRequests(), loadAuditLogs()]);
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleVerifyIntegrity = async () => {
    setVerifyingIntegrity(true);
    try {
      const res = await settingsService.verifyAuditIntegrity();
      if (res.success && res.data) {
        setIntegrityReport(res.data);
        showToast(
          res.message || 'Integrity verification complete.',
          res.data.overallStatus === 'PASS' ? 'success' : 'info'
        );
      }
      await loadAuditLogs();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Integrity verification failed.';
      showToast(msg, 'error');
    } finally {
      setVerifyingIntegrity(false);
    }
  };

  const handleSwitchTenant = async (orgId: string) => {
    if (orgId === currentOrg?.id) return;
    await switchOrganization(orgId);
    navigate('/dashboard');
    showToast('Switched active organization workspace.', 'info');
  };

  if (!isAdmin) {
    return (
      <div className="p-6 max-w-4xl mx-auto mt-10">
        <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-3xl p-8 sm:p-10 shadow-lg text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400 mx-auto mb-4">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Admin Privileges Required</h2>
          <p className="text-slate-600 dark:text-slate-400 mt-2 max-w-md mx-auto text-sm">
            Your current account session is signed in with the <strong>{role}</strong> role, which cannot access system tenant configuration or user access control.
          </p>
        </div>
      </div>
    );
  }

  const metricCards = [
    {
      label: 'Tenant Org',
      value: settings?.orgName || 'Organization',
      subtext: 'Enterprise Tier',
      subtextSuccess: true,
      icon: Building2,
      iconColor: 'text-blue-500',
    },
    {
      label: 'Storage Sync',
      value: 'Active',
      subtext: 'Database Connected',
      subtextSuccess: false,
      icon: Database,
      iconColor: 'text-emerald-500',
    },
    {
      label: 'Inbox AI Service',
      value: 'Groq AI Ready',
      subtext: 'Server Proxy Active',
      subtextSuccess: true,
      icon: Cpu,
      iconColor: 'text-purple-500',
    },
    {
      label: 'Active Staff',
      value: `${settings?.users.length ?? 0} Members`,
      subtext: 'RBAC Enforced',
      subtextSuccess: false,
      icon: Users,
      iconColor: 'text-amber-500',
    },
  ];

  return (
    <div className="w-full min-w-0 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              {t('admin.title', 'System Control')}
            </h1>
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
              {isSuperAdmin ? 'Super Admin Access' : 'Admin Access'}
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t('admin.subtitle', 'Global system health, employee RBAC privileges, tenant policies, and database safeguards.')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isSuperAdmin && (
            <button
              onClick={() => setIsAddOrgOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Organization</span>
            </button>
          )}
          <button
            onClick={handleExportDatabase}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-medium flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4 text-blue-500" />
            <span>Export DB (CSV)</span>
          </button>
        </div>
      </div>

      {/* Real-time System Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {metricCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
                <span className="text-xs font-medium uppercase tracking-wider">{card.label}</span>
                <Icon className={`w-4 h-4 ${card.iconColor}`} />
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white truncate">{card.value}</div>
              <div
                className={`text-[11px] font-medium flex items-center gap-1 mt-1 ${
                  card.subtextSuccess
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {card.label === 'Tenant Org' && <CheckCircle className="w-3 h-3" />}
                <span>{card.subtext}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        {ADMIN_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => handleSelectTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.id === 'users' && isSuperAdmin && pendingRegistrationCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white leading-none">
                  {pendingRegistrationCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {settingsLoading && !settings ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <LoadingSkeleton count={5} />
        </div>
      ) : (
      <>
      {activeTab === 'users' && (
        <AdminUsersTab
          users={settings?.users || []}
          isSuperAdmin={isSuperAdmin}
          currentUserId={currentUser?.id}
          registrationRequests={registrationRequests}
          processingRequestId={processingRequestId}
          onApproveRequest={handleApproveRegistration}
          onRejectRequest={handleRejectRegistration}
          onAddUserClick={() => setIsAddUserOpen(true)}
          onUpdateRole={handleUpdateUserRole}
          onToggleStatus={handleToggleUserStatus}
          onDeleteUser={(user) => setUserToDelete(user)}
        />
      )}

      {activeTab === 'ai' && <AdminAiUsageTab orgId={currentOrg?.id} />}

      {activeTab === 'security' && (
        <AdminAuditTab
          auditLogs={auditLogs}
          verifying={verifyingIntegrity}
          integrityReport={integrityReport}
          onVerifyIntegrity={() => void handleVerifyIntegrity()}
        />
      )}

      {activeTab === 'tenant' && (
        <AdminTenantTab
          settings={settings}
          organizations={organizations}
          activeOrgId={currentOrg?.id}
          isSuperAdmin={isSuperAdmin}
          onAddOrgClick={() => setIsAddOrgOpen(true)}
          onSwitchTenant={handleSwitchTenant}
        />
      )}
      </>
      )}

      <InviteUserModal
        isOpen={isAddUserOpen}
        onClose={() => setIsAddUserOpen(false)}
        title="Add New Employee"
        subtitle="Create a staff account and assign RBAC privileges."
        submitLabel="Save Employee"
        submittingLabel="Saving to Database..."
        allowSuperAdmin={isSuperAdmin}
        organizationId={isSuperAdmin ? currentOrg?.id : currentUser?.organizationId}
        department="Sales Operations"
        onUserCreated={handleUserCreated}
      />

      {isSuperAdmin && (
        <AddOrganizationModal
          isOpen={isAddOrgOpen}
          onClose={() => setIsAddOrgOpen(false)}
          onCreated={handleOrgCreated}
        />
      )}

      {isSuperAdmin && (
        <ConfirmDialog
          isOpen={!!userToDelete}
          onClose={() => {
            if (!isDeletingUser) setUserToDelete(null);
          }}
          onConfirm={handleConfirmDeleteUser}
          title="Delete User Account"
          message={
            userToDelete
              ? `Are you sure you want to permanently delete ${userToDelete.name} (${userToDelete.email})? This action cannot be undone.`
              : ''
          }
          confirmLabel="Delete User"
          isDestructive={true}
          isLoading={isDeletingUser}
        />
      )}
    </div>
  );
};
