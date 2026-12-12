import React from 'react';
import { Trash2 } from 'lucide-react';
import { Lead, LeadSource, LeadStatus } from '../../types';
import { FilterToolbar } from '../common/FilterToolbar';
import { CustomDateRangeInputs, DateRangeSelect } from '../common/DateRangeFilter';
import { AiIntentKeyMap } from './AiScoreIntentBadge';
import { UnifiedSearchMatch } from '../../utils/smartSearch';
import { useLanguage } from '../../context/LanguageContext';

const STATUS_PILLS: Array<LeadStatus | 'All'> = [
  'All',
  'New',
  'Contacted',
  'Qualified',
  'Unqualified',
  'Converted',
];

const SOURCE_OPTIONS: Array<LeadSource | 'All'> = [
  'All',
  'Website',
  'Referral',
  'LinkedIn',
  'Cold Call',
  'Event',
  'Advertisement',
  'Email',
  'Other',
];

interface LeadsFiltersBarProps {
  search: string;
  statusFilter: LeadStatus | 'All';
  sourceFilter: LeadSource | 'All';
  dateRange: string;
  customStartDate: string;
  customEndDate: string;
  minScore: number;
  selectedCount: number;
  canBulkLeads: boolean;
  canUpdateLead: boolean;
  canDeleteLead: boolean;
  onSearchChange: (val: string) => void;
  onSelectMatch: (match: UnifiedSearchMatch) => void;
  onStatusChange: (status: LeadStatus | 'All') => void;
  onSourceChange: (source: LeadSource | 'All') => void;
  onDateRangeChange: (range: string) => void;
  onCustomStartChange: (date: string) => void;
  onCustomEndChange: (date: string) => void;
  onMinScoreChange: (score: number) => void;
  onRefresh: () => void;
  onClearSelection: () => void;
  onBulkStatusChange: (status: LeadStatus) => void;
  onBulkDeleteClick: () => void;
}

export const LeadsFiltersBar: React.FC<LeadsFiltersBarProps> = ({
  search,
  statusFilter,
  sourceFilter,
  dateRange,
  customStartDate,
  customEndDate,
  minScore,
  selectedCount,
  canBulkLeads,
  canUpdateLead,
  canDeleteLead,
  onSearchChange,
  onSelectMatch,
  onStatusChange,
  onSourceChange,
  onDateRangeChange,
  onCustomStartChange,
  onCustomEndChange,
  onMinScoreChange,
  onRefresh,
  onClearSelection,
  onBulkStatusChange,
  onBulkDeleteClick,
}) => {
  const { t, tStatus, tSource } = useLanguage();

  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {STATUS_PILLS.map((status) => {
            const isActive = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => onStatusChange(status)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {status === 'All' ? t('leads.all_statuses', 'All Leads') : tStatus(status)}
              </button>
            );
          })}
        </div>

        <AiIntentKeyMap />
      </div>

      <FilterToolbar
        search={search}
        onSearchChange={onSearchChange}
        searchScope="lead"
        onSelectMatch={onSelectMatch}
        searchPlaceholder={t(
          'leads.search_placeholder',
          'Search leads by name, company, email, phone...'
        )}
        onRefresh={onRefresh}
        refreshTitle={t('common.refresh', 'Refresh list')}
        filters={
          <>
            <select
              aria-label={t('leads.filter_source', 'Filter by lead source')}
              value={sourceFilter}
              onChange={(e) => onSourceChange(e.target.value as LeadSource | 'All')}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              {SOURCE_OPTIONS.map((src) => (
                <option key={src} value={src}>
                  {src === 'All' ? t('leads.all_sources', 'All Sources') : tSource(src)}
                </option>
              ))}
            </select>

            <DateRangeSelect
              value={dateRange}
              onChange={onDateRangeChange}
              ariaLabel={t('leads.filter_date', 'Filter by date window')}
            />

            <select
              aria-label={t('leads.filter_intent', 'Filter by intent score')}
              value={minScore}
              onChange={(e) => onMinScoreChange(Number(e.target.value))}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              <option value={0}>{t('leads.all_scores', 'All Intent Levels')}</option>
              <option value={80}>{t('leads.filter_hot', 'High Intent (80 - 100)')}</option>
              <option value={50}>{t('leads.filter_warm', 'Medium+ Intent (50+)')}</option>
            </select>
          </>
        }
      >
        {dateRange === 'Custom' && (
          <CustomDateRangeInputs
            variant="row"
            startDate={customStartDate}
            endDate={customEndDate}
            onStartChange={onCustomStartChange}
            onEndChange={onCustomEndChange}
            startAriaLabel="Filter leads from date"
            endAriaLabel="Filter leads to date"
          />
        )}
      </FilterToolbar>

      {canBulkLeads && selectedCount > 0 && (
        <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-xl flex items-center justify-between text-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <span id="leads-selected-count" className="font-semibold text-blue-900 dark:text-blue-200">
              {selectedCount} {t('leads.leads_selected', 'leads selected')}
            </span>
            <button
              type="button"
              onClick={onClearSelection}
              className="text-blue-700 dark:text-blue-300 hover:underline font-medium cursor-pointer"
            >
              {t('common.clear', 'Clear')}
            </button>
          </div>
          <div className="flex items-center gap-2">
            {canUpdateLead && (
              <>
                <span className="text-slate-500 dark:text-slate-400">
                  {t('leads.bulk_update_status', 'Bulk Update Status:')}
                </span>
                {(['Contacted', 'Qualified'] as LeadStatus[]).map((targetStatus) => (
                  <button
                    key={targetStatus}
                    type="button"
                    onClick={() => onBulkStatusChange(targetStatus)}
                    className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 rounded text-slate-700 dark:text-slate-300 font-medium cursor-pointer"
                  >
                    {tStatus(targetStatus)}
                  </button>
                ))}
              </>
            )}
            {canDeleteLead && (
              <button
                type="button"
                onClick={onBulkDeleteClick}
                className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white font-medium rounded flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                {t('common.delete', 'Delete')}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
