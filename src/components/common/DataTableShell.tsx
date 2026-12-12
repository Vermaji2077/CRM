import React from 'react';
import { EmptyState } from './EmptyState';
import { LoadingSkeleton } from './LoadingSkeleton';
import { Pagination } from './Pagination';

interface DataTableShellProps {
  loading: boolean;
  isEmpty: boolean;
  skeletonCount?: number;
  skeletonType?: 'table-rows' | 'cards' | 'kpi';
  emptyTitle: string;
  emptyDescription: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  showPagination?: boolean;
  children: React.ReactNode;
}

/**
 * Shared CRM list container handling loading skeletons, empty states, table/card content,
 * and pagination consistently across directory pages.
 */
export const DataTableShell: React.FC<DataTableShellProps> = ({
  loading,
  isEmpty,
  skeletonCount = 10,
  skeletonType = 'table-rows',
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  showPagination = true,
  children,
}) => (
  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
    {loading ? (
      <LoadingSkeleton count={skeletonCount} type={skeletonType} />
    ) : isEmpty ? (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
      />
    ) : (
      children
    )}

    {showPagination && (
      <Pagination
        currentPage={currentPage}
        totalItems={totalItems}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    )}
  </div>
);
