import React from 'react';
import { Save } from 'lucide-react';
import { OrganizationSettings } from '../../services/settingsService';
import { LanguageSelector } from '../common/LanguageSelector';
import { useLanguage } from '../../context/LanguageContext';

interface SettingsOrgTabProps {
  settings: OrganizationSettings;
  saving: boolean;
  onChange: (next: OrganizationSettings) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const SettingsOrgTab: React.FC<SettingsOrgTabProps> = ({
  settings,
  saving,
  onChange,
  onSubmit,
}) => {
  const { t } = useLanguage();

  return (
    <form onSubmit={onSubmit} className="space-y-4 max-w-2xl text-xs">
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Organization Profile &amp; Fiscal Preferences
        </h2>
        <div>
          <label htmlFor="settings-org-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Company / Workspace Name
          </label>
          <input
            id="settings-org-name"
            type="text"
            required
            value={settings.orgName}
            onChange={(e) => onChange({ ...settings, orgName: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="settings-org-currency" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Base Currency
            </label>
            <select
              id="settings-org-currency"
              value={settings.currency}
              onChange={(e) => onChange({ ...settings, currency: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="INR">INR ₹ (Indian Rupee)</option>
              <option value="USD">USD $ (US Dollar)</option>
              <option value="EUR">EUR € (Euro)</option>
            </select>
          </div>
          <div>
            <label htmlFor="settings-org-timezone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Timezone
            </label>
            <select
              id="settings-org-timezone"
              value={settings.timezone}
              onChange={(e) => onChange({ ...settings, timezone: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST +5:30)</option>
              <option value="America/New_York">America/New_York (EST)</option>
              <option value="Europe/London">Europe/London (GMT)</option>
              <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="settings-org-fiscal" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Fiscal Year Calendar
          </label>
          <select
            id="settings-org-fiscal"
            value={settings.fiscalYearStart}
            onChange={(e) => onChange({ ...settings, fiscalYearStart: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="April">April – March (Indian Fiscal Calendar)</option>
            <option value="January">January – December (Calendar Year)</option>
          </select>
        </div>
        <div>
          <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            {t('settings.language_preference', 'Interface Language')}
          </span>
          <div className="flex items-center gap-3">
            <LanguageSelector />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t('settings.select_language', 'Select Interface Language')}
            </span>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg shadow-xs flex items-center gap-2 cursor-pointer"
      >
        <Save className="w-4 h-4" />
        <span>{saving ? 'Saving...' : 'Save Organization Profile'}</span>
      </button>
    </form>
  );
};
