import React, { useState } from 'react';
import { Building2, Database, Sliders, Users, Zap } from 'lucide-react';
import {
  settingsService,
  OrganizationSettings,
  OrganizationUser,
  ScoringWeights,
} from '../services/settingsService';
import { useAuth } from '../context/AuthContext';
import { useCrmActions, useCrmCacheStats } from '../context/CrmStoreContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useOrganizationSettings } from '../hooks/useOrganizationSettings';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { InviteUserModal } from '../components/admin/InviteUserModal';
import { SettingsOrgTab } from '../components/settings/SettingsOrgTab';
import { SettingsScoringTab, WEIGHT_SLIDER_DEFS } from '../components/settings/SettingsScoringTab';
import { SettingsFieldsTab } from '../components/settings/SettingsFieldsTab';
import { SettingsTeamTab } from '../components/settings/SettingsTeamTab';
import { SettingsToolsTab } from '../components/settings/SettingsToolsTab';

type SettingsTabId = 'org' | 'team' | 'fields' | 'scoring' | 'api';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'org', label: 'Organization Profile', icon: Building2 },
  { id: 'scoring', label: 'Lead Scoring Rules', icon: Zap },
  { id: 'fields', label: 'Custom CRM Fields', icon: Sliders },
  { id: 'team', label: 'Team & Roles (RBAC)', icon: Users },
  { id: 'api', label: 'Database & API Tools', icon: Database },
];

export const Settings: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('org');
  const [savingOrg, setSavingOrg] = useState(false);
  const [savingWeights, setSavingWeights] = useState(false);
  const [exportingDb, setExportingDb] = useState(false);
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);

  const { hasPermission } = useAuth();
  const { cacheStats } = useCrmCacheStats();
  const { flushWorkspaceCache } = useCrmActions();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const { settings, setSettings, loading } = useOrganizationSettings();

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingOrg(true);
    try {
      const res = await settingsService.updateSettings(settings);
      setSettings(res.data);
      showToast('Organization profile saved!');
    } catch {
      showToast('Failed to save organization settings', 'error');
    } finally {
      setSavingOrg(false);
    }
  };

  const handleWeightSliderChange = (key: keyof ScoringWeights, value: number) => {
    if (!settings) return;
    const nextWeights = { ...settings.scoringWeights, [key]: value };
    const nextRules = WEIGHT_SLIDER_DEFS.map((def, idx) => ({
      id: settings.scoringRules[idx]?.id || `sr_${idx + 1}`,
      criterion: def.criterion,
      description: def.description,
      points: nextWeights[def.key],
    }));
    setSettings({
      ...settings,
      scoringWeights: nextWeights,
      scoringRules: nextRules,
    });
  };

  const handleSaveScoringWeights = async () => {
    if (!settings) return;
    setSavingWeights(true);
    try {
      await settingsService.updateScoringRules(settings.scoringWeights, settings.scoringRules);
      showToast('Lead scoring weightings saved to organization settings!');
    } catch {
      showToast('Failed to save scoring weights', 'error');
    } finally {
      setSavingWeights(false);
    }
  };

  const handleAddCustomField = async (newField: { label: string; type: string; entity: string }) => {
    if (!settings) return;
    const created = {
      id: `cf_${Date.now()}`,
      label: newField.label.trim(),
      key: newField.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      type: newField.type,
      entity: newField.entity,
    };
    const updatedSettings: OrganizationSettings = {
      ...settings,
      customFields: [...settings.customFields, created],
    };
    setSettings(updatedSettings);
    await settingsService.updateSettings(updatedSettings);
    showToast(`Added custom field "${created.label}" to ${created.entity}`);
  };

  const handleRemoveCustomField = async (fieldId: string) => {
    if (!settings) return;
    const updatedSettings: OrganizationSettings = {
      ...settings,
      customFields: settings.customFields.filter((cf) => cf.id !== fieldId),
    };
    setSettings(updatedSettings);
    await settingsService.updateSettings(updatedSettings);
    showToast('Custom field removed');
  };

  const handleUserCreated = (newUser: OrganizationUser) => {
    showToast(`Invited ${newUser.name} successfully!`, 'success');
    if (settings) {
      setSettings({
        ...settings,
        users: [...settings.users, newUser],
      });
    }
  };

  const handleExportFullCsv = async () => {
    setExportingDb(true);
    try {
      const filename = await settingsService.exportFullDatabaseCsv();
      showToast(`Exported ${filename}`);
    } catch {
      showToast('Failed to export database CSV', 'error');
    } finally {
      setExportingDb(false);
    }
  };

  if (!hasPermission('settings.manage')) {
    return (
      <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Access Restricted: Administrator privileges are required to modify workspace settings.
      </div>
    );
  }

  if (loading && !settings) {
    return (
      <div className="w-full min-w-0 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <LoadingSkeleton count={6} />
      </div>
    );
  }

  if (!settings) return null;

  return (
    <div className="space-y-6 w-full min-w-0">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t('settings.title', 'System Settings & Tenant Governance')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {t(
            'settings.subtitle',
            'Configure organization profile, custom CRM fields, AI lead scoring weights, and database backups.'
          )}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 space-x-6 text-xs font-semibold overflow-x-auto">
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'org' && (
        <SettingsOrgTab
          settings={settings}
          saving={savingOrg}
          onChange={setSettings}
          onSubmit={handleSaveOrg}
        />
      )}

      {activeTab === 'scoring' && (
        <SettingsScoringTab
          settings={settings}
          saving={savingWeights}
          onSliderChange={handleWeightSliderChange}
          onSave={handleSaveScoringWeights}
        />
      )}

      {activeTab === 'fields' && (
        <SettingsFieldsTab
          customFields={settings.customFields}
          onAddField={handleAddCustomField}
          onRemoveField={handleRemoveCustomField}
        />
      )}

      {activeTab === 'team' && (
        <SettingsTeamTab
          users={settings.users}
          onInviteClick={() => setIsAddUserModalOpen(true)}
        />
      )}

      {activeTab === 'api' && (
        <SettingsToolsTab
          exportingDb={exportingDb}
          cacheStats={cacheStats}
          onExportCsv={handleExportFullCsv}
          onClearCache={() => {
            flushWorkspaceCache();
            showToast('Client cache cleared and workspace synced');
          }}
        />
      )}

      <InviteUserModal
        isOpen={isAddUserModalOpen}
        onClose={() => setIsAddUserModalOpen(false)}
        title="Invite Team Member"
        subtitle="Grant role-based access privileges to staff."
        submitLabel="Send Invitation"
        submittingLabel="Sending..."
        allowSuperAdmin={true}
        department="Sales"
        onUserCreated={handleUserCreated}
      />
    </div>
  );
};
