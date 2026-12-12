import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { SearchBar } from './SearchBar';
import { SearchEntityType, UnifiedSearchMatch } from '../../utils/smartSearch';
import { runWithStatusBarRefresh } from '../../utils/refreshStatus';

interface FilterToolbarProps {
  search?: string;
  onSearchChange?: (val: string) => void;
  searchScope?: 'all' | 'lead' | 'deal' | 'contact' | 'company' | 'task';
  onSelectMatch?: (match: UnifiedSearchMatch) => void;
  searchPlaceholder?: string;
  onRefresh?: () => Promise<unknown> | void;
  refreshTitle?: string;
  filters?: React.ReactNode;
  children?: React.ReactNode;
}

export const FilterToolbar: React.FC<FilterToolbarProps> = ({
  search = '',
  onSearchChange,
  searchScope,
  onSelectMatch,
  searchPlaceholder,
  onRefresh,
  refreshTitle = 'Refresh list',
  filters,
  children,
}) => {
  const [refreshing, setRefreshing] = useState(false);

  const effectiveScope: SearchEntityType | undefined =
    searchScope === 'lead' || searchScope === 'contact' || searchScope === 'company'
      ? searchScope
      : undefined;

  const handleRefreshClick = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await runWithStatusBarRefresh(onRefresh);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2.5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {onSearchChange && (
          <SearchBar
            value={search}
            onChange={onSearchChange}
            scope={effectiveScope}
            onSelectMatch={onSelectMatch}
            placeholder={searchPlaceholder}
            className="w-full sm:w-64 lg:w-72 shrink-0"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {filters}
          </div>

          {onRefresh && (
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshClick}
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ml-auto disabled:opacity-60"
              title={refreshTitle}
              aria-label={refreshTitle}
            >
              <RefreshCw
                aria-hidden="true"
                className={`w-4 h-4 ${refreshing ? 'animate-spin text-blue-600 dark:text-blue-400' : ''}`}
              />
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
};
