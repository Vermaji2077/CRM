import React from 'react';
import { ReportsData } from '../../services/reportsService';
import { Avatar } from '../common/Avatar';

const FUNNEL_ROUTES: Record<string, string> = {
  'Total Inbound Leads': '/leads',
  'Qualified Prospects': '/leads?status=Qualified',
  'Active Opportunities': '/deals',
  'Proposals Delivered': '/deals?stage=Proposal&view=table',
  'Negotiation Stage': '/deals?stage=Negotiation&view=table',
  'Closed Won Deals': '/deals?stage=Won&view=table',
};

interface ReportsLeaderboardAndFunnelProps {
  data: ReportsData | null;
  dateRange: string;
  onNavigate: (to: string) => void;
}

/**
 * Sales Representative Quota Leaderboard table and full-cycle conversion funnel grid.
 */
export const ReportsLeaderboardAndFunnel: React.FC<ReportsLeaderboardAndFunnelProps> = ({
  data,
  dateRange,
  onNavigate,
}) => (
  <>
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Sales Representative Leaderboard
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Click any team member to inspect their assigned deals &amp; pipeline ({dateRange})
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
          Period: {dateRange}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold">
              <th className="pb-2.5 px-2.5">Rank & Sales Rep</th>
              <th className="pb-2.5 px-2.5">Deals Closed</th>
              <th className="pb-2.5 px-2.5">Won Revenue</th>
              <th className="pb-2.5 px-2.5">Open Pipeline</th>
              <th className="pb-2.5 px-2.5">Win Ratio</th>
              <th className="pb-2.5 px-2.5">Quota Attainment</th>
              <th className="pb-2.5 px-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.repPerformance || []).length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No sales representative deal activity recorded for {dateRange}.
                </td>
              </tr>
            ) : null}
            {(data?.repPerformance || []).map((rep, idx) => {
              const repTargetUrl = rep.ownerId
                ? `/deals?ownerId=${encodeURIComponent(rep.ownerId)}`
                : `/deals?search=${encodeURIComponent(rep.name)}`;
              return (
                <tr
                  key={rep.name}
                  tabIndex={0}
                  role="link"
                  aria-label={`View deals assigned to ${rep.name}`}
                  onClick={() => onNavigate(repTargetUrl)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate(repTargetUrl);
                    }
                  }}
                  className="hover:bg-blue-50/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer group focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <td className="py-2 px-2.5 flex items-center gap-2.5">
                    <span className="w-5 text-center font-bold text-slate-500 dark:text-slate-400 text-xs">
                      #{idx + 1}
                    </span>
                    <Avatar name={rep.name} size="sm" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white text-xs group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {rep.name}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                        {rep.totalDeals} assigned deals
                      </p>
                    </div>
                  </td>
                  <td className="py-2 px-2.5 text-slate-700 dark:text-slate-300 font-medium font-mono">
                    {rep.dealsWon} won / {rep.dealsLost} lost
                  </td>
                  <td className="py-2 px-2.5 font-bold text-slate-900 dark:text-white font-mono">
                    ₹{rep.revenueLakhs} Lakhs
                  </td>
                  <td className="py-2 px-2.5 text-slate-500 dark:text-slate-400 font-mono">
                    ₹{rep.activePipelineLakhs}L
                  </td>
                  <td className="py-2 px-2.5 font-semibold text-emerald-600 dark:text-emerald-400 font-mono">
                    {rep.winRate}%
                  </td>
                  <td className="py-2 px-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-28 sm:w-36 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            rep.quotaAttainment >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${Math.min(100, rep.quotaAttainment)}%` }}
                        />
                      </div>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">
                        {rep.quotaAttainment}%
                      </span>
                    </div>
                  </td>
                  <td className="py-2 px-2.5 text-right">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        rep.quotaAttainment >= 100
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400'
                          : 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-400'
                      }`}
                    >
                      {rep.quotaAttainment >= 100 ? 'Quota Exceeded' : 'In Progress'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>

    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
      <div className="mb-3">
        <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
          Full-Cycle Sales Conversion Funnel &amp; Stage Drop-Off
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Click any funnel stage to jump directly to its leads or pipeline deals
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {(data?.salesFunnel || []).map((step, idx) => {
          const targetRoute = FUNNEL_ROUTES[step.stage] || '/deals';
          return (
            <button
              key={step.stage}
              type="button"
              onClick={() => onNavigate(targetRoute)}
              aria-label={`Open ${step.stage} (${step.count})`}
              className="text-left p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 hover:border-blue-300 dark:hover:border-blue-700 flex flex-col justify-between transition-all cursor-pointer group"
            >
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Stage {idx + 1}
                </span>
                <p className="font-semibold text-slate-900 dark:text-white text-xs mt-1 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  {step.stage}
                </p>
              </div>

              <div className="mt-2.5 pt-1.5 border-t border-slate-200/60 dark:border-slate-700/60">
                <div className="text-lg font-bold font-mono text-blue-600 dark:text-blue-400">
                  {step.count}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  <span>
                    Conv: <strong className="text-emerald-600 dark:text-emerald-400">{step.conversion}</strong>
                  </span>
                  {step.dropoff !== '-' && (
                    <span className="text-slate-500 dark:text-slate-400">Drop: {step.dropoff}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  </>
);
