import React, { useEffect, useRef } from 'react';
import { ExternalLink } from 'lucide-react';
import { Lead } from '../../types';
import { Avatar } from '../common/Avatar';
import { StatusBadge } from '../common/StatusBadge';
import { RowActionButtons } from '../common/RowActionButtons';
import { AiScoreIntentBadge } from './AiScoreIntentBadge';
import { useLanguage } from '../../context/LanguageContext';

interface LeadsTableViewProps {
  leads: Lead[];
  totalLeads?: number;
  cellPad: string;
  canBulkLeads: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  selectedIds: string[];
  isSelectingAll?: boolean;
  sortBy: keyof Lead;
  sortOrder: 'asc' | 'desc';
  onToggleSort: (field: keyof Lead, defaultDir?: 'asc' | 'desc') => void;
  onSelectAll: (checked: boolean) => void;
  onSelectOne: (id: string, checked: boolean) => void;
  onInspect: (lead: Lead) => void;
  onEdit: (lead: Lead) => void;
  onConvert: (lead: Lead) => void;
  onDelete: (id: string) => void;
  onOpenScoreBreakdown: (lead: Lead) => void;
  onNavigateDeals: () => void;
}

export const LeadsTableView: React.FC<LeadsTableViewProps> = ({
  leads,
  totalLeads,
  cellPad,
  canBulkLeads,
  canUpdate,
  canDelete,
  selectedIds,
  isSelectingAll = false,
  onToggleSort,
  onSelectAll,
  onSelectOne,
  onInspect,
  onEdit,
  onConvert,
  onDelete,
  onOpenScoreBreakdown,
  onNavigateDeals,
}) => {
  const { t, tSource } = useLanguage();
  const selectAllRef = useRef<HTMLInputElement>(null);
  const effectiveTotal = totalLeads ?? leads.length;
  const allSelected =
    leads.length > 0 &&
    effectiveTotal > 0 &&
    selectedIds.length >= effectiveTotal &&
    leads.every((lead) => selectedIds.includes(lead.id));
  const partiallySelected = selectedIds.length > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = partiallySelected;
    }
  }, [partiallySelected]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold">
            {canBulkLeads && (
              <th className={`${cellPad} w-8`}>
                <input
                  id="leads-select-all-checkbox"
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  disabled={isSelectingAll || leads.length === 0}
                  aria-label="Select all leads"
                  onChange={(e) => onSelectAll(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
                />
              </th>
            )}
            <th
              className={`${cellPad} cursor-pointer hover:text-slate-900 dark:hover:text-white`}
              onClick={() => onToggleSort('name', 'asc')}
            >
              {t('leads.prospect_company', 'Prospect & Company')}
            </th>
            <th className={cellPad}>{t('leads.contact_info', 'Contact Info')}</th>
            <th className={cellPad}>{t('common.status', 'Status')}</th>
            <th
              className={`${cellPad} cursor-pointer hover:text-slate-900 dark:hover:text-white`}
              onClick={() => onToggleSort('leadScore', 'desc')}
            >
              {t('leads.score', 'AI Score')}
            </th>
            <th
              className={`${cellPad} cursor-pointer hover:text-slate-900 dark:hover:text-white`}
              onClick={() => onToggleSort('estimatedValue', 'desc')}
            >
              {t('leads.est_value', 'Est. Value')}
            </th>
            <th className={cellPad}>{t('leads.source', 'Source')}</th>
            <th className={cellPad}>{t('leads.owner', 'Owner')}</th>
            <th className={`${cellPad} text-right`}>{t('common.actions', 'Actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {leads.map((lead) => (
            <tr
              key={lead.id}
              className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                selectedIds.includes(lead.id) ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
              }`}
            >
              {canBulkLeads && (
                <td className={cellPad}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(lead.id)}
                    onChange={(e) => onSelectOne(lead.id, e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </td>
              )}
              <td className={cellPad}>
                <div className="cursor-pointer group" onClick={() => onInspect(lead)}>
                  <p className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {lead.name}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px] truncate">
                    {lead.title ? `${lead.title} • ` : ''}
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {lead.companyName}
                    </span>
                  </p>
                </div>
              </td>
              <td className={cellPad}>
                <p className="text-slate-700 dark:text-slate-300 font-mono text-[11px] truncate">
                  {lead.email}
                </p>
                <p className="text-slate-500 dark:text-slate-400 text-[11px] font-mono">
                  {lead.phone}
                </p>
              </td>
              <td className={cellPad}>
                <StatusBadge status={lead.status} size="sm" />
              </td>
              <td className={cellPad}>
                <AiScoreIntentBadge
                  score={lead.leadScore}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenScoreBreakdown(lead);
                  }}
                />
              </td>
              <td className={`${cellPad} font-mono font-semibold text-slate-900 dark:text-white`}>
                ₹{(lead.estimatedValue / 100000).toFixed(1)}L
              </td>
              <td className={`${cellPad} text-slate-500 dark:text-slate-400`}>
                {tSource(lead.source)}
              </td>
              <td className={cellPad}>
                <div className="flex items-center gap-1.5">
                  <Avatar name={lead.ownerName} size="xs" />
                  <span className="text-slate-700 dark:text-slate-300 truncate max-w-[100px]">
                    {lead.ownerName}
                  </span>
                </div>
              </td>
              <td className={`${cellPad} text-right`}>
                <div className="flex items-center justify-end gap-1.5">
                  {canUpdate && lead.status === 'Qualified' && (
                    <button
                      type="button"
                      onClick={() => onConvert(lead)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors cursor-pointer"
                      title="1-Click Convert Qualified Lead"
                    >
                      {t('leads.convert', 'Convert Lead')}
                    </button>
                  )}
                  {canUpdate && lead.status !== 'Qualified' && lead.status !== 'Converted' && (
                    <button
                      type="button"
                      onClick={() => onConvert(lead)}
                      className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 rounded-md transition-colors cursor-pointer"
                      title={t('leads.convert', 'Convert')}
                    >
                      {t('leads.convert', 'Convert')}
                    </button>
                  )}
                  {lead.status === 'Converted' && (
                    <button
                      type="button"
                      onClick={onNavigateDeals}
                      className="px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-md inline-flex items-center gap-1 cursor-pointer"
                      title="View Created Deal"
                    >
                      <span>Deal</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  <RowActionButtons
                    onEdit={canUpdate ? () => onEdit(lead) : undefined}
                    editTitle="Edit Lead"
                    onView={() => onInspect(lead)}
                    viewTitle={t('leads.inspect', 'Inspect Profile')}
                    onDelete={canDelete ? () => onDelete(lead.id) : undefined}
                    deleteTitle={t('common.delete', 'Delete')}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
