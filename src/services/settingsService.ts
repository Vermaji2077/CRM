import {
  Organization,
  PipelineStageConfig,
  CustomFieldConfig,
  Role,
  IntegrityVerificationReport,
} from '../types';
import { getLoadedMockDb, loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  API_BASE_URL,
  fetchApi,
  getActiveOrganizationId,
  getAuthHeaders,
  invalidateClientApiCache,
  isOfflineFallbackError,
  notifyCrmDataChanged,
  setActiveOrganizationStorage,
  simulateNetworkLatency,
} from './api';
import { DEFAULT_ORGANIZATIONS as MOCK_ORGANIZATIONS } from '../constants/crmDefaults';

export interface CustomFieldDefinition {
  id: string;
  label: string;
  key?: string;
  type: string;
  entity: string;
  required?: boolean;
}

export interface ScoringRule {
  id: string;
  criterion: string;
  description: string;
  points: number;
}

export interface ScoringWeights {
  seniority: number;
  companySize: number;
  inboundChannel: number;
  engagement: number;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  user: string;
  target: string;
  ip: string;
  timestamp: string;
  status: 'SUCCESS' | 'WARN' | 'INFO';
}

export interface OrganizationUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'Active' | 'Inactive';
}

export interface OrganizationSettings {
  id?: string;
  orgName: string;
  industry?: string;
  currency: string;
  currencySymbol?: string;
  timezone: string;
  fiscalYearStart: string;
  users: OrganizationUser[];
  customFields: CustomFieldDefinition[];
  scoringRules: ScoringRule[];
  scoringWeights: ScoringWeights;
}

const STORAGE_SETTINGS_KEY = 'inbox_crm_org_settings_v2';

const DEFAULT_SETTINGS: OrganizationSettings = {
  id: 'org_inbox_01',
  orgName: 'Inbox Infotech Pvt. Ltd.',
  industry: 'Enterprise Software & Cloud',
  currency: 'INR',
  currencySymbol: '₹',
  timezone: 'Asia/Kolkata',
  fiscalYearStart: 'April',
  users: [],
  customFields: [],
  scoringWeights: {
    seniority: 30,
    companySize: 25,
    inboundChannel: 25,
    engagement: 20,
  },
  scoringRules: [
    {
      id: 'sr_1',
      criterion: 'Decision-Maker Seniority',
      description: 'C-Level / VP (+30 max), Director (+20), Manager (+10)',
      points: 30,
    },
    {
      id: 'sr_2',
      criterion: 'Company Size / Headcount',
      description: 'Enterprise 500+ (+25), Mid-Market 100-499 (+15), SMB 10-99 (+10)',
      points: 25,
    },
    {
      id: 'sr_3',
      criterion: 'Inbound Acquisition Channel',
      description: 'Referral (+25), Website (+20), LinkedIn / Inbound (+15)',
      points: 25,
    },
    {
      id: 'sr_4',
      criterion: 'Engagement Frequency',
      description: 'Recent touchpoints, calls logged, and demo interactions',
      points: 20,
    },
  ],
};

function getDefaultSettingsForOrg(orgId: string = getActiveOrganizationId()): OrganizationSettings {
  const orgMeta = MOCK_ORGANIZATIONS.find((o) => o.id === orgId);
  const orgUsers = getLoadedMockDb()?.getUsers() ?? [];
  const baseUsers =
    orgUsers.length > 0
      ? orgUsers.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          status: (u.status || 'Active') as 'Active' | 'Inactive',
        }))
      : DEFAULT_SETTINGS.users;

  return {
    ...DEFAULT_SETTINGS,
    id: orgMeta?.id || orgId,
    orgName: orgMeta?.name || DEFAULT_SETTINGS.orgName,
    industry: orgMeta?.industry || DEFAULT_SETTINGS.industry,
    currency: orgMeta?.currency || DEFAULT_SETTINGS.currency,
    currencySymbol: orgMeta?.currencySymbol || DEFAULT_SETTINGS.currencySymbol,
    timezone: orgMeta?.timezone || DEFAULT_SETTINGS.timezone,
    users: baseUsers,
  };
}

function getStorageKeyForActiveOrg(): string {
  return `${STORAGE_SETTINGS_KEY}_${getActiveOrganizationId()}`;
}

function readLocalSettings(): OrganizationSettings {
  const orgDefaults = getDefaultSettingsForOrg();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(getStorageKeyForActiveOrg());
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...orgDefaults,
          ...parsed,
          scoringWeights: {
            ...orgDefaults.scoringWeights,
            ...(parsed.scoringWeights || {}),
          },
        };
      }
    }
  } catch {
    // Ignore storage corruption
  }
  return orgDefaults;
}

function writeLocalSettings(settings: OrganizationSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getStorageKeyForActiveOrg(), JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(content: string, mimeType: string, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

export const settingsService = {
  async getSettings(): Promise<ApiResponse<OrganizationSettings>> {
    const orgDefaults = getDefaultSettingsForOrg();
    try {
      const res = await fetchApi<OrganizationSettings>('/settings/organization');
      if (res.success && res.data) {
        const merged: OrganizationSettings = {
          ...orgDefaults,
          ...res.data,
          scoringWeights: {
            ...orgDefaults.scoringWeights,
            ...(res.data.scoringWeights || {}),
          },
          scoringRules:
            res.data.scoringRules && res.data.scoringRules.length > 0
              ? res.data.scoringRules
              : orgDefaults.scoringRules,
          customFields: Array.isArray(res.data.customFields)
            ? res.data.customFields
            : readLocalSettings().customFields,
        };
        writeLocalSettings(merged);
        return { success: true, data: merged };
      }
    } catch {
      // Offline fallback
    }

    return simulateNetworkLatency({
      success: true,
      data: readLocalSettings(),
    });
  },

  async updateSettings(
    newSettings: OrganizationSettings
  ): Promise<ApiResponse<OrganizationSettings>> {
    try {
      const res = await fetchApi<OrganizationSettings>('/settings/organization', {
        method: 'PUT',
        body: JSON.stringify({
          orgName: newSettings.orgName,
          industry: newSettings.industry,
          currency: newSettings.currency,
          timezone: newSettings.timezone,
          fiscalYearStart: newSettings.fiscalYearStart,
          customFields: newSettings.customFields,
        }),
      });
      if (res.success && res.data) {
        const merged: OrganizationSettings = {
          ...newSettings,
          ...res.data,
        };
        writeLocalSettings(merged);
        notifyCrmDataChanged();
        return {
          success: true,
          data: merged,
          message: res.message || 'Organization settings updated successfully',
        };
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    writeLocalSettings(newSettings);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: newSettings,
      message: 'Settings updated locally',
    });
  },

  async updateScoringRules(
    scoringWeights: ScoringWeights,
    scoringRules: ScoringRule[]
  ): Promise<ApiResponse<{ scoringWeights: ScoringWeights; scoringRules: ScoringRule[] }>> {
    const current = readLocalSettings();
    const updated = { ...current, scoringWeights, scoringRules };

    try {
      const res = await fetchApi<{
        scoringWeights: ScoringWeights;
        scoringRules: ScoringRule[];
      }>('/settings/scoring-rules', {
        method: 'PUT',
        body: JSON.stringify({ scoringWeights, scoringRules }),
      });
      if (res.success && res.data) {
        writeLocalSettings({
          ...updated,
          scoringWeights: res.data.scoringWeights,
          scoringRules: res.data.scoringRules,
        });
        notifyCrmDataChanged();
        return res;
      }
    } catch (err) {
      if (!isOfflineFallbackError(err)) {
        throw err;
      }
    }

    writeLocalSettings(updated);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { scoringWeights, scoringRules },
      message: 'Lead scoring weights saved successfully',
    });
  },

  async exportFullDatabaseCsv(): Promise<string> {
    const today = new Date().toISOString().split('T')[0];
    const filename = `InboxSalesCRM_Backup_${today}.csv`;

    let csvText = '';
    try {
      const res = await fetch(`${API_BASE_URL}/settings/export/csv`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const text = await res.text();
        if (text && text.includes('EntityType,')) {
          csvText = text;
        }
      }
    } catch {
      // Fallback to mockDb CSV export
    }

    if (!csvText) {
      const mockDb = await loadMockDb();
      const dump = mockDb.exportFullDatabase();
      const rows: Array<Array<unknown>> = [
        [
          'EntityType',
          'RecordID',
          'OrganizationId',
          'NameOrTitle',
          'CompanyOrRelated',
          'EmailOrType',
          'PhoneOrValue',
          'StageOrStatus',
          'OwnerOrAssignee',
          'CreatedAt',
          'Details',
        ],
      ];
      for (const l of dump.leads || []) {
        rows.push(['Lead', l.id, l.organizationId, l.name, l.companyName, l.email, l.estimatedValue, l.status, l.ownerName, l.createdAt, l.source]);
      }
      for (const c of dump.contacts || []) {
        rows.push(['Contact', c.id, c.organizationId, c.name, c.companyName, c.email, c.phone || '', c.status, c.ownerName, c.createdAt, c.jobTitle]);
      }
      for (const co of dump.companies || []) {
        rows.push(['Company', co.id, co.organizationId, co.name, co.industry, co.website || '', co.annualRevenue || '', 'Active', co.ownerName, co.createdAt, co.location]);
      }
      for (const d of dump.deals || []) {
        rows.push(['Deal', d.id, d.organizationId, d.name, d.companyName, `${d.probability}%`, d.value, d.stage, d.ownerName, d.createdAt, d.expectedCloseDate]);
      }
      for (const t of dump.tasks || []) {
        rows.push(['Task', t.id, t.organizationId, t.title, t.relatedEntityName || '', t.priority, t.dueDate, t.status, t.assignedToName, t.createdAt, t.description || '']);
      }
      for (const a of dump.activities || []) {
        rows.push(['Activity', a.id, a.organizationId, a.title, a.relatedEntityName || '', a.type, '', 'Logged', a.performedByName, a.occurredAt, a.description]);
      }
      csvText = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    }

    triggerFileDownload(csvText, 'text/csv;charset=utf-8;', filename);
    return filename;
  },

  async exportFullDatabaseJson(): Promise<string> {
    const today = new Date().toISOString().split('T')[0];
    const filename = `InboxSalesCRM_Backup_${today}.json`;

    let jsonText = '';
    try {
      const res = await fetch(`${API_BASE_URL}/settings/export/json`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const text = await res.text();
        if (text && text.trim().startsWith('{')) {
          jsonText = text;
        }
      }
    } catch {
      // Fallback to mockDb JSON export
    }

    if (!jsonText) {
      const mockDb = await loadMockDb();
      const dump = {
        exportedAt: new Date().toISOString(),
        service: 'Inbox Sales CRM Governance Backup (Local)',
        settings: readLocalSettings(),
        data: mockDb.exportFullDatabase(),
      };
      jsonText = JSON.stringify(dump, null, 2);
    }

    triggerFileDownload(jsonText, 'application/json;charset=utf-8;', filename);
    return filename;
  },

  async resetDemoDatabase(): Promise<ApiResponse<null>> {
    getLoadedMockDb()?.resetToDefaults();
    writeLocalSettings({ ...DEFAULT_SETTINGS });

    try {
      const res = await fetchApi<null>('/settings/reset-demo', {
        method: 'POST',
      });
      if (res.success) {
        notifyCrmDataChanged();
        return res;
      }
    } catch {
      // Fallback to mockDb reset
    }

    const mockDb = await loadMockDb();
    mockDb.resetToDefaults();
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: null,
      message: 'Database reset to factory demo state.',
    });
  },

  async getOrganizations(userRole?: Role, userOrgId?: string): Promise<ApiResponse<Organization[]>> {
    try {
      const res = await fetchApi<Organization[]>('/settings/organizations');
      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        return res;
      }
    } catch {
      // Fallback to local organization list
    }
    const mockDb = await loadMockDb();
    const allOrgs = mockDb.getOrganizations();
    if (userRole && userRole !== 'Super Admin') {
      const targetId = userOrgId || getActiveOrganizationId();
      const matched = allOrgs.filter((o) => o.id === targetId);
      return {
        success: true,
        data: matched.length > 0 ? matched : allOrgs.slice(0, 1),
      };
    }
    return {
      success: true,
      data: allOrgs,
    };
  },

  async createOrganization(payload: {
    name: string;
    industry: string;
    currency: string;
    timezone: string;
    fiscalYearStart?: 'April' | 'January';
    plan: 'Starter' | 'Professional' | 'Enterprise';
  }): Promise<ApiResponse<Organization>> {
    const currencyCode = payload.currency.trim().split(' ')[0].toUpperCase();
    const symbolMap: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
    const currencySymbol = symbolMap[currencyCode] || '₹';

    try {
      const res = await fetch(`${API_BASE_URL}/settings/organizations`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...payload, currency: currencyCode }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data: ApiResponse<Organization> = await res.json();
        if (!res.ok) {
          throw new Error(data.message || `Failed to create organization (${res.status})`);
        }
        invalidateClientApiCache();
        notifyCrmDataChanged();
        return data;
      }
    } catch (err: any) {
      if (err instanceof Error && !err.message.toLowerCase().includes('fetch')) {
        throw err;
      }
    }

    const mockDb = await loadMockDb();
    const existingLocal = mockDb
      .getOrganizations()
      .find((o) => o.name.toLowerCase() === payload.name.trim().toLowerCase());
    if (existingLocal) {
      throw new Error(`An organization named "${existingLocal.name}" already exists.`);
    }

    const created = mockDb.createOrganization({
      name: payload.name.trim(),
      industry: payload.industry.trim() || 'Enterprise Software & IT Solutions',
      currency: currencyCode,
      currencySymbol,
      timezone: payload.timezone.trim() || 'Asia/Kolkata (IST +5:30)',
      plan: payload.plan,
    });
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: created,
      message: `Organization "${created.name}" created successfully.`,
    });
  },

  async getActiveOrganizationId(): Promise<ApiResponse<string>> {
    return simulateNetworkLatency({
      success: true,
      data: getLoadedMockDb()?.getActiveOrganizationId() ?? getActiveOrganizationId(),
    });
  },

  async switchOrganization(orgId: string): Promise<ApiResponse<{ activeId: string }>> {
    setActiveOrganizationStorage(orgId);
    getLoadedMockDb()?.setActiveOrganizationId(orgId);
    notifyCrmDataChanged();
    return simulateNetworkLatency({
      success: true,
      data: { activeId: orgId },
      message: 'Switched organization workspace',
    });
  },

  async getPipelineStages(): Promise<ApiResponse<PipelineStageConfig[]>> {
    const mockDb = await loadMockDb();
    return simulateNetworkLatency({
      success: true,
      data: mockDb.getPipelineStages(),
    });
  },

  async updatePipelineStages(
    stages: PipelineStageConfig[]
  ): Promise<ApiResponse<PipelineStageConfig[]>> {
    const mockDb = await loadMockDb();
    mockDb.updatePipelineStages(stages);
    return simulateNetworkLatency({
      success: true,
      data: stages,
      message: 'Pipeline stages updated successfully',
    });
  },

  async getCustomFields(): Promise<ApiResponse<CustomFieldConfig[]>> {
    const mockDb = await loadMockDb();
    return simulateNetworkLatency({
      success: true,
      data: mockDb.getCustomFields(),
    });
  },

  async addCustomField(field: Omit<CustomFieldConfig, 'id'>): Promise<ApiResponse<CustomFieldConfig>> {
    const mockDb = await loadMockDb();
    const created = mockDb.addCustomField(field);
    return simulateNetworkLatency({
      success: true,
      data: created,
      message: 'Custom field added successfully',
    });
  },

  async getAuditLogs(): Promise<ApiResponse<AuditLogEntry[]>> {
    try {
      const res = await fetch(`${API_BASE_URL}/settings/audit-logs`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          return data;
        }
      }
    } catch {
      // Fallback to local security baseline stream
    }

    const orgId = getActiveOrganizationId();
    return simulateNetworkLatency({
      success: true,
      data: [
        {
          id: `audit_local_${orgId}_1`,
          action: 'Authenticated Super Admin Console Session',
          user: 'Tejas Chauhan',
          target: `Workspace (${orgId})`,
          ip: '103.21.14.82',
          timestamp: '18m ago',
          status: 'SUCCESS',
        },
        {
          id: `audit_local_${orgId}_2`,
          action: 'Enforced Admin vs Staff Login Portal Boundary',
          user: 'Security Guardrail',
          target: 'RBAC Portal Gate',
          ip: '10.24.0.12',
          timestamp: '1h ago',
          status: 'INFO',
        },
        {
          id: `audit_local_${orgId}_3`,
          action: 'Blocked Cross-Portal Admin Sign-In Attempt',
          user: 'Rohan Mehta',
          target: 'Admin Tab Gate (Role: Sales)',
          ip: '49.36.112.19',
          timestamp: '3h ago',
          status: 'WARN',
        },
        {
          id: `audit_local_${orgId}_4`,
          action: 'Verified Prisma PostgreSQL TLS & Connection Pool',
          user: 'System Health Monitor',
          target: 'Cloud Postgres Tenant Schema',
          ip: '10.24.0.4',
          timestamp: '6h ago',
          status: 'SUCCESS',
        },
        {
          id: `audit_local_${orgId}_5`,
          action: 'Updated AI Lead Scoring Weight Distribution',
          user: 'Ananya Sharma',
          target: 'Scoring Matrix (30 / 25 / 25 / 20)',
          ip: '103.21.14.95',
          timestamp: '15h ago',
          status: 'INFO',
        },
      ],
    });
  },

  async verifyAuditIntegrity(): Promise<ApiResponse<IntegrityVerificationReport>> {
    const res = await fetch(`${API_BASE_URL}/settings/audit-logs/verify-integrity`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders(),
      cache: 'no-store',
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.message || `Integrity verification failed (${res.status})`);
    }
    return body;
  },
};
