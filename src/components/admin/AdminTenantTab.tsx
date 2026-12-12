import React from 'react';
import { Plus } from 'lucide-react';
import { Organization } from '../../types';
import { OrganizationSettings } from '../../services/settingsService';

interface AdminTenantTabProps {
  settings: OrganizationSettings | null;
  organizations: Organization[];
  activeOrgId?: string;
  isSuperAdmin: boolean;
  onAddOrgClick: () => void;
  onSwitchTenant: (orgId: string) => void;
}

export const AdminTenantTab: React.FC<AdminTenantTabProps> = ({
  settings,
  organizations,
  activeOrgId,
  isSuperAdmin,
  onAddOrgClick,
  onSwitchTenant,
}) => {
  const readonlyFields = [
    { label: 'Organization Name', value: settings?.orgName || '', mono: false, bold: true },
    { label: 'Primary Currency', value: settings?.currency || 'INR', mono: false, bold: false },
    { label: 'Timezone', value: settings?.timezone || 'Asia/Kolkata', mono: false, bold: false },
    {
      label: 'Database Isolation Model',
      value: `Tenant Schema Binding (${settings?.id || 'org_inbox_01'})`,
      mono: true,
      bold: false,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Workspace Configuration</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Multi-tenant metadata governing all records and calculations in this workspace.
            </p>
          </div>
          {isSuperAdmin && (
            <button
              onClick={onAddOrgClick}
              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>New Organization</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {readonlyFields.map((field, idx) => {
            const fieldId = `tenant-readonly-${idx}`;
            return (
              <div key={field.label}>
                <label
                  htmlFor={fieldId}
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  {field.label}
                </label>
                <input
                  id={fieldId}
                  type="text"
                  disabled
                  value={field.value}
                  className={`w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm cursor-not-allowed ${
                    field.bold ? 'font-semibold' : ''
                  } ${field.mono ? 'font-mono' : ''}`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {isSuperAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xs space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Tenant Organizations Directory
              </h3>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                Super Admin Only
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Provision new isolated CRM workspaces or switch the active organization context.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {organizations.map((org) => {
              const isActive = (activeOrgId || settings?.id) === org.id;
              return (
                <div
                  key={org.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    isActive
                      ? 'border-purple-400 dark:border-purple-700 bg-purple-50/40 dark:bg-purple-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {org.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {org.industry}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                      {org.plan}
                    </span>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {org.currency} ({org.currencySymbol}) • {org.id}
                    </span>
                    {isActive ? (
                      <span className="px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px] shrink-0">
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSwitchTenant(org.id)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 font-semibold text-[11px] shrink-0 cursor-pointer"
                      >
                        Switch
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
