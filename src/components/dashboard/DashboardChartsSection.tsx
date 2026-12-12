import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { ReportsData } from '../../services/reportsService';
import { useLanguage } from '../../context/LanguageContext';

interface ChartRevenueRow {
  month: string;
  Actual: number;
  Target: number;
}

interface DashboardChartsSectionProps {
  dateRange: string;
  reports: ReportsData | null;
  chartRevenueData: ChartRevenueRow[];
  maxStageVal: number;
  forecastSharePercent: number;
  onNavigateDeals: () => void;
}

/**
 * Executive revenue bookings vs quota bar chart and pipeline stage distribution panel.
 */
export const DashboardChartsSection: React.FC<DashboardChartsSectionProps> = ({
  dateRange,
  reports,
  chartRevenueData,
  maxStageVal,
  forecastSharePercent,
  onNavigateDeals,
}) => {
  const { t, tStage } = useLanguage();
  const summary = reports?.summary;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
      <div className="lg:col-span-8 min-w-0 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs overflow-hidden">
        <div className="flex items-center justify-between gap-2 mb-3.5 min-w-0">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              {t('dashboard.revenue_chart_title', 'Bookings vs Quota Target (₹ Lakhs)')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {t('dashboard.revenue_chart_subtitle', 'Monthly Won revenue compared against executive targets')}
            </p>
          </div>
          <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
            {dateRange}
          </span>
        </div>

        <div className="h-64 w-full min-w-0 overflow-hidden">
          {reports && (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRevenueData} margin={{ top: 8, right: 10, left: 0, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} tickLine={false} minTickGap={18} />
                <YAxis
                  width={52}
                  stroke="#94a3b8"
                  fontSize={12}
                  tickLine={false}
                  tickFormatter={(val) => `₹${val}L`}
                />
                <Tooltip
                  formatter={(val: number) => [`₹${Number(val).toFixed(1)} Lakhs`]}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderRadius: '8px',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  dataKey="Actual"
                  fill="#3b82f6"
                  radius={[4, 4, 0, 0]}
                  name={t('dashboard.closed_won_legend', 'Won Bookings (₹L)')}
                />
                <Bar
                  dataKey="Target"
                  fill="#94a3b8"
                  radius={[4, 4, 0, 0]}
                  name={t('dashboard.quota_target_legend', 'Quota Target (₹L)')}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="lg:col-span-4 min-w-0 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs flex flex-col justify-between overflow-hidden">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
              {t('dashboard.pipeline_overview', 'Pipeline Distribution')}
            </h2>
            <button
              type="button"
              className="text-xs text-blue-600 dark:text-blue-400 font-medium hover:underline shrink-0"
              onClick={onNavigateDeals}
            >
              {t('dashboard.view_pipeline', 'Kanban Board')} →
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3.5">
            {t('dashboard.pipeline_breakdown_desc', 'Stage-by-stage deal volume and value breakdown')}
          </p>

          <div className="space-y-3">
            {reports?.pipelineByStage.map((st) => (
              <div key={st.stage} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {tStage(st.stage)}{' '}
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">({st.count})</span>
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 font-semibold tabular-nums">
                    ₹{(st.value / 100000).toFixed(1)}L
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, (st.value / maxStageVal) * 100)}%`,
                      backgroundColor: st.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            {t('dashboard.active_forecast', 'Weighted Pipeline Forecast')}
          </span>
          <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
            ₹{summary?.weightedPipelineLakhs ?? 0}L ({forecastSharePercent}%)
          </span>
        </div>
      </div>
    </div>
  );
};
