import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { ReportsData } from '../../services/reportsService';
import { Activity, Deal, Lead, Task } from '../../types';
import { Avatar } from '../common/Avatar';
import { PriorityBadge } from '../common/PriorityBadge';
import { formatLakhs } from '../deals/dealUtils';
import { resolveRelatedEntityTarget } from '../../utils/entityLinks';

export interface UrgentDealAlertItem {
  deal: Deal;
  countdown: { isOverdue: boolean; label: string; tone: string };
  reason: string;
}

interface DashboardActionFeedsProps {
  dateRange?: string;
  reports: ReportsData | null;
  urgentDealAlerts: UrgentDealAlertItem[];
  activities: Activity[];
  topLeads: Lead[];
  tasks: Task[];
  totalOpenTasks: number;
  busyIds?: Record<string, boolean>;
  canConvertLeads?: boolean;
  canUpdateTasks?: boolean;
  canViewDeals?: boolean;
  onNavigate: (to: string) => void;
  onConvertLead: (leadId: string, leadName: string) => void;
  onToggleTask: (taskId: string) => void;
}

/**
 * Dashboard lower operational widgets: urgent deal alerts, recent touchpoints,
 * high-intent AI leads, upcoming tasks, and top sales performers.
 */
export const DashboardActionFeeds: React.FC<DashboardActionFeedsProps> = ({
  dateRange,
  reports,
  urgentDealAlerts,
  activities,
  topLeads,
  tasks,
  totalOpenTasks,
  busyIds = {},
  canConvertLeads = true,
  canUpdateTasks = true,
  canViewDeals = true,
  onNavigate,
  onConvertLead,
  onToggleTask,
}) => {
  const { t, tActivityType, tStatus } = useLanguage();
  const summary = reports?.summary;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
        {canViewDeals && (
        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
              Urgent Deal Alerts ({urgentDealAlerts.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/deals')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
            >
              Open Pipeline →
            </button>
          </div>

          {urgentDealAlerts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No overdue or stalled deals right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {urgentDealAlerts.map(({ deal, countdown, reason }) => (
                <button
                  key={deal.id}
                  type="button"
                  onClick={() => onNavigate(`/deals?open=${encodeURIComponent(deal.id)}`)}
                  aria-label={`Open urgent deal ${deal.name} for ${deal.companyName}`}
                  className="w-full text-left py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 truncate">
                      {deal.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {deal.companyName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="tabular-nums font-semibold text-[13px] text-slate-900 dark:text-slate-100">
                      {formatLakhs(deal.value)}
                    </p>
                    <p
                      className={`text-xs mt-0.5 ${
                        countdown.isOverdue
                          ? 'text-rose-600 dark:text-rose-400 font-medium'
                          : 'text-amber-600 dark:text-amber-400 font-medium'
                      }`}
                    >
                      {reason}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
        )}

        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
              {t('dashboard.recent_activities', 'Recent Touchpoints')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/activities')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
            >
              {t('dashboard.view_activities', 'View All')} →
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activities.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No touchpoints logged{dateRange ? ` in ${dateRange}` : ''}.
              </div>
            ) : (
              activities.map((act) => {
                const target = resolveRelatedEntityTarget(act);
                const activityUrl =
                  target?.url || `/activities?open=${encodeURIComponent(act.id)}`;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => onNavigate(activityUrl)}
                    aria-label={`View activity ${act.title}`}
                    className="w-full text-left py-2 first:pt-0 last:pb-0 flex items-center gap-2.5 cursor-pointer hover:bg-blue-50/60 dark:hover:bg-slate-800/60 rounded-lg px-2 -mx-2 transition-colors group"
                  >
                    <Avatar name={act.performedByName} size="xs" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {act.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {tActivityType(act.type)} by {act.performedByName}
                        {target ? ` • ${target.type}: ${target.name}` : ''}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              {t('dashboard.high_intent_leads', 'High-Intent AI Leads')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/leads')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline tabular-nums shrink-0"
            >
              All ({summary?.totalLeadsCount ?? 0})
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {topLeads.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No high-intent leads matched{dateRange ? ` in ${dateRange}` : ''}.
              </div>
            ) : (
              topLeads.map((lead) => {
              const openLeadUrl = `/leads?open=${encodeURIComponent(lead.id)}`;
              return (
                <div
                  key={lead.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 min-w-0"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate(openLeadUrl)}
                    aria-label={`Inspect lead ${lead.name} from ${lead.companyName}`}
                    className="min-w-0 flex-1 text-left rounded-lg px-2 py-1 -mx-2 -my-1 hover:bg-blue-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer group focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <p className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {lead.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {lead.companyName} • Score {lead.leadScore}%
                    </p>
                  </button>
                  <div className="text-right shrink-0">
                    <p className="text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      ₹{(lead.estimatedValue / 100000).toFixed(1)}L
                    </p>
                    <div className="flex items-center justify-end gap-2 mt-0.5 text-xs">
                      {lead.status !== 'Converted' ? (
                        canConvertLeads ? (
                          <button
                            type="button"
                            disabled={Boolean(busyIds[lead.id])}
                            onClick={() => onConvertLead(lead.id, lead.name)}
                            className="text-blue-600 dark:text-blue-400 font-medium hover:underline disabled:opacity-50 inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            {t('leads.convert', 'Convert')} <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500">{tStatus(lead.status)}</span>
                        )
                      ) : (
                        <span className="text-emerald-600 font-medium">{tStatus('Converted')}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
              })
            )}
          </div>
        </div>

        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              {t('dashboard.upcoming_tasks', 'Upcoming Action Tasks')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/tasks')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline tabular-nums shrink-0"
            >
              View Board ({totalOpenTasks})
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {tasks.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No open tasks scheduled{dateRange ? ` in ${dateRange}` : ''}.
              </div>
            ) : (
              tasks.map((task) => {
              const openTaskUrl = `/tasks?open=${encodeURIComponent(task.id)}`;
              return (
                <div key={task.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-2.5">
                  {canUpdateTasks && (
                    <button
                      type="button"
                      disabled={Boolean(busyIds[task.id])}
                      onClick={() => onToggleTask(task.id)}
                      className="mt-1.5 w-4 h-4 rounded border border-slate-300 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-400 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                      aria-label={`Complete task ${task.title}`}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate(openTaskUrl)}
                    aria-label={`Open task ${task.title}`}
                    className="flex-1 min-w-0 flex items-start justify-between gap-2 text-left rounded-lg px-2 py-1 -mx-1 -my-1 hover:bg-blue-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer group focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {task.relatedEntityName || task.relatedCompanyName || task.assignedToName} • Due{' '}
                        <span className="tabular-nums">{task.dueDate.split('T')[0]}</span>
                      </p>
                    </div>
                    <PriorityBadge priority={task.priority} />
                  </button>
                </div>
              );
              })
            )}
          </div>
        </div>

        <div className="md:col-span-2 lg:col-span-1 min-w-0 overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Top Sales Performers
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/reports')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
            >
              Leaderboard →
            </button>
          </div>

          <div className="space-y-2.5">
            {(reports?.repPerformance || []).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No sales activity recorded{dateRange ? ` in ${dateRange}` : ''}.
              </div>
            ) : (
              (reports?.repPerformance || []).slice(0, 4).map((rep, idx) => {
              const repTargetUrl = rep.ownerId
                ? `/deals?ownerId=${encodeURIComponent(rep.ownerId)}`
                : `/deals?search=${encodeURIComponent(rep.name)}`;
              return (
                <button
                  key={rep.name}
                  type="button"
                  onClick={() => onNavigate(repTargetUrl)}
                  aria-label={`View deals assigned to ${rep.name}`}
                  className="w-full text-left space-y-1.5 rounded-lg px-2 py-1.5 -mx-2 hover:bg-blue-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer group focus-visible:outline-2 focus-visible:outline-blue-600 block"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-4 text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        #{idx + 1}
                      </span>
                      <Avatar name={rep.name} size="xs" />
                      <span className="font-medium text-[13px] text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {rep.name}
                      </span>
                    </div>
                    <span className="tabular-nums font-semibold text-[13px] text-slate-900 dark:text-slate-100 shrink-0">
                      ₹{rep.revenueLakhs}L
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          rep.quotaAttainment >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                        }`}
                        style={{ width: `${Math.min(100, rep.quotaAttainment)}%` }}
                      />
                    </div>
                    <span className="text-xs tabular-nums font-medium text-slate-500 dark:text-slate-400 w-9 text-right">
                      {rep.quotaAttainment}%
                    </span>
                  </div>
                </button>
              );
              })
            )}
          </div>
        </div>
      </div>
    </>
  );
};
