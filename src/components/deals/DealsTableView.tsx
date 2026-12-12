import React from 'react';
import { ArrowUpDown } from 'lucide-react';
import { Deal } from '../../types';
import { Avatar } from '../common/Avatar';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge } from '../common/StatusBadge';
import { RowActionButtons } from '../common/RowActionButtons';
import { formatLakhs, getClosingCountdown, getDaysInStage, getWeightedValue } from './dealUtils';

type DealSortField = 'value' | 'probability' | 'expectedCloseDate';

interface DealsTableViewProps {
  deals: Deal[];
  canUpdate: boolean;
  canDelete: boolean;
  onToggleSort: (field: DealSortField) => void;
  onOpenDealDetail: (deal: Deal) => void;
  onEditDeal: (deal: Deal) => void;
  onDeleteDeal: (dealId: string) => void;
  footer?: React.ReactNode;
}

export const DealsTableView: React.FC<DealsTableViewProps> = ({
  deals,
  canUpdate,
  canDelete,
  onToggleSort,
  onOpenDealDetail,
  onEditDeal,
  onDeleteDeal,
  footer,
}) => (
  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
    {deals.length === 0 ? (
      <div className="p-8">
        <EmptyState
          title="No matching deals"
          description="Adjust your search, stage, owner, or date filters to see sales opportunities."
        />
      </div>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider font-semibold">
              <th className="py-3.5 px-4 min-w-[230px]">Opportunity</th>
              <th className="py-3.5 px-4 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('value')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white uppercase cursor-pointer"
                >
                  <span>Value & Weighted</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3.5 px-4 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('probability')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white uppercase cursor-pointer"
                >
                  <span>Stage & Prob</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3.5 px-4 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onToggleSort('expectedCloseDate')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white uppercase cursor-pointer"
                >
                  <span>Close Target</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3.5 px-4 whitespace-nowrap">Owner</th>
              <th className="py-3.5 px-4 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {deals.map((deal) => {
              const weighted = getWeightedValue(deal);
              const daysInStage = getDaysInStage(deal);
              const countdown = getClosingCountdown(deal);

              return (
                <tr
                  key={deal.id}
                  className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer ${
                    countdown.isOverdue ? 'bg-rose-50/30 dark:bg-rose-950/10' : ''
                  }`}
                  onClick={() => onOpenDealDetail(deal)}
                >
                  <td className="py-3.5 px-4 max-w-[280px]">
                    <p className="font-semibold text-[13px] text-slate-900 dark:text-white hover:text-blue-600 transition-colors truncate">
                      {deal.name}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 text-xs truncate mt-0.5">
                      {deal.companyName}{deal.contactName ? ` · ${deal.contactName}` : ''}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <p className="tabular-nums font-semibold text-[13px] text-slate-900 dark:text-white">
                      {formatLakhs(deal.value, 2)}
                    </p>
                    <p className="tabular-nums text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Wtd {formatLakhs(weighted, 2)}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={deal.stage} size="sm" />
                      <span className="tabular-nums font-medium text-xs text-slate-600 dark:text-slate-300">
                        {deal.probability}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <p className="tabular-nums text-xs font-medium text-slate-700 dark:text-slate-200">
                      {deal.expectedCloseDate}
                    </p>
                    <p
                      className={`text-xs mt-0.5 ${
                        countdown.tone === 'overdue'
                          ? 'text-rose-600 dark:text-rose-400 font-medium'
                          : countdown.tone === 'soon'
                          ? 'text-amber-600 dark:text-amber-400 font-medium'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {countdown.label} · {daysInStage}d
                    </p>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Avatar name={deal.ownerName} size="xs" />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {deal.ownerName}
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <RowActionButtons
                      onView={() => onOpenDealDetail(deal)}
                      viewTitle="View details"
                      onEdit={canUpdate ? () => onEditDeal(deal) : undefined}
                      editTitle="Edit deal"
                      onDelete={canDelete ? () => onDeleteDeal(deal.id) : undefined}
                      deleteTitle="Delete deal"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
    {deals.length > 0 && footer}
  </div>
);
