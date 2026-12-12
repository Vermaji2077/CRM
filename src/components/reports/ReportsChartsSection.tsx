import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import { CheckCircle2 } from 'lucide-react';
import { ReportsData } from '../../services/reportsService';

const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b'];

interface ReportsChartsSectionProps {
  data: ReportsData | null;
  onNavigate: (to: string) => void;
}

/**
 * Interactive analytics charts for Reports: Revenue vs Quota, Lead Channel Attribution,
 * Pipeline Stage Distribution, and Lead Qualification Velocity.
 */
export const ReportsChartsSection: React.FC<ReportsChartsSectionProps> = ({ data, onNavigate }) => {
  const summary = data?.summary;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Revenue Bookings vs Quota Target (₹ Lakhs)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Actual won revenue generated vs target and open pipeline value (click bars to inspect deals)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/deals')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
            >
              Open Deals →
            </button>
          </div>

          <div className="h-64 w-full">
            {data?.revenueData && data.revenueData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.revenueData.map((r) => ({
                    month: r.month,
                    Actual: Math.round((r.actual / 100000) * 10) / 10,
                    Target: Math.round((r.target / 100000) * 10) / 10,
                    Pipeline: Math.round((r.pipeline / 100000) * 10) / 10,
                  }))}
                  margin={{ top: 8, right: 8, left: -10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} tickLine={false} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={12}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v}L`}
                  />
                  <Tooltip
                    formatter={(val: number) => [`₹${Number(val).toFixed(1)} Lakhs`]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '10px',
                      border: 'none',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="Actual"
                    fill="#3b82f6"
                    radius={[6, 6, 0, 0]}
                    name="Actual Won"
                    className="cursor-pointer"
                    onClick={() => onNavigate('/deals?stage=Won&view=table')}
                  />
                  <Bar
                    dataKey="Target"
                    fill="#94a3b8"
                    radius={[6, 6, 0, 0]}
                    name="Quota Target"
                    className="cursor-pointer"
                    onClick={() => onNavigate('/deals?stage=Won&view=table')}
                  />
                  <Bar
                    dataKey="Pipeline"
                    fill="#8b5cf6"
                    radius={[6, 6, 0, 0]}
                    name="Open Pipeline"
                    className="cursor-pointer"
                    onClick={() => onNavigate('/deals')}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 dark:text-slate-400 text-xs">
                {data ? 'No revenue or pipeline activity recorded in this period.' : 'Loading revenue telemetry...'}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 mb-0.5">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Lead Attribution by Channel
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/leads')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
              >
                All Leads →
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
              Click any slice or channel to filter leads by source
            </p>

            <div className="h-44 w-full relative">
              {data?.leadSources && data.leadSources.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.leadSources}
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={64}
                      paddingAngle={4}
                      dataKey="value"
                      nameKey="name"
                      className="cursor-pointer"
                      onClick={(_entry, index) => {
                        const src = data.leadSources[index];
                        if (src) {
                          onNavigate(`/leads?source=${encodeURIComponent(src.source || src.name)}`);
                        }
                      }}
                    >
                      {data.leadSources.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.color || PIE_COLORS[index % PIE_COLORS.length]}
                          className="cursor-pointer"
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number, _name: string, props: any) => [
                        `${val} leads (${props?.payload?.conversionRate ?? 0}% conv, ₹${
                          props?.payload?.revenueLakhs ?? 0
                        }L)`,
                      ]}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '12px',
                        border: 'none',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-slate-500 dark:text-slate-400 text-xs">
                  No lead attribution data yet.
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2">
              {(data?.leadSources || []).map((s, idx) => (
                <button
                  key={s.name || idx}
                  type="button"
                  onClick={() => onNavigate(`/leads?source=${encodeURIComponent(s.source || s.name)}`)}
                  aria-label={`View ${s.name} leads (${s.count})`}
                  className="flex items-center justify-between gap-1.5 text-xs p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 hover:bg-blue-50 dark:hover:bg-blue-950/30 border border-transparent hover:border-blue-200 dark:hover:border-blue-800 transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: s.color || PIE_COLORS[idx % PIE_COLORS.length] }}
                    />
                    <span className="text-slate-700 dark:text-slate-300 truncate">{s.name}</span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                    {s.count} ({s.conversionRate}%)
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Deal Pipeline by Stage Distribution
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Click any stage bar or card (e.g. Negotiation) to view those deals
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/deals')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
            >
              Kanban Board →
            </button>
          </div>

          <div className="h-52 w-full">
            {data?.pipelineByStage ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.pipelineByStage} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                  <XAxis dataKey="stage" stroke="#94a3b8" fontSize={11} tickLine={false} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={11}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v}L`}
                  />
                  <Tooltip
                    formatter={(val: number) => [`₹${val} Lakhs`]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '12px',
                      border: 'none',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="valueLakhs"
                    fill="#3b82f6"
                    radius={[6, 6, 0, 0]}
                    name="Value (Lakhs)"
                    className="cursor-pointer"
                    onClick={(_barItem, index) => {
                      const stageItem = data.pipelineByStage[index];
                      if (stageItem?.stage) {
                        onNavigate(`/deals?stage=${encodeURIComponent(stageItem.stage)}&view=table`);
                      }
                    }}
                  >
                    {data.pipelineByStage.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} className="cursor-pointer" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : null}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-center">
            {(data?.pipelineByStage || []).map((st) => (
              <button
                key={st.stage}
                type="button"
                onClick={() => onNavigate(`/deals?stage=${encodeURIComponent(st.stage)}&view=table`)}
                aria-label={`View ${st.stage} stage deals (${st.count})`}
                className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 hover:bg-blue-50 dark:hover:bg-blue-950/30 border border-transparent hover:border-blue-200 dark:hover:border-blue-800 transition-colors cursor-pointer"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{st.stage}</div>
                <div className="text-xs font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                  {st.count} deals
                </div>
                <div className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold font-mono">
                  ₹{st.valueLakhs}L
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Inbound Lead Generation &amp; Qualification Velocity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Total inbound prospects vs qualified &amp; converted opportunities
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/leads')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
            >
              Inspect Leads →
            </button>
          </div>

          <div
            role="button"
            tabIndex={0}
            aria-label="Open leads directory from velocity chart"
            onClick={() => onNavigate('/leads')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate('/leads');
              }
            }}
            className="h-52 w-full cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {data?.leadGrowth && data.leadGrowth.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.leadGrowth} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="leadGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="qualGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                  <XAxis dataKey="period" stroke="#94a3b8" fontSize={12} tickLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '10px',
                      border: 'none',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Area
                    type="monotone"
                    dataKey="leads"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#leadGrad)"
                    name="Total Inbound Leads"
                  />
                  <Area
                    type="monotone"
                    dataKey="qualified"
                    stroke="#10b981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#qualGrad)"
                    name="Qualified / Converted"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-500 dark:text-slate-400 text-xs">
                No lead velocity data yet.
              </div>
            )}
          </div>

          <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Converted Leads:</span>
            <button
              type="button"
              onClick={() => onNavigate('/leads?status=Converted')}
              className="font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {summary?.convertedLeadsCount ?? 0} of {summary?.totalLeadsCount ?? 0} Leads →
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
