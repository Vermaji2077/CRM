import React from 'react';
import { AlertCircle, IndianRupee, TrendingUp, Trophy } from 'lucide-react';
import { formatLakhs } from './dealUtils';

export interface DealPipelineMetrics {
  activeCount: number;
  activeTotal: number;
  weightedTotal: number;
  wonTotal: number;
  wonCount: number;
  overdueCount: number;
  winRate: number;
  aiAdjustedForecast?: number;
  forecastDeltaPercent?: number;
  slippageCount?: number;
}

interface DealPipelineMetricsBarProps {
  metrics: DealPipelineMetrics;
}

/**
 * Executive revenue velocity KPI strip rendered above the Deals Kanban/Table views.
 */
export const DealPipelineMetricsBar: React.FC<DealPipelineMetricsBarProps> = ({ metrics }) => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span>Active Pipeline Value</span>
        <IndianRupee className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" />
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-lg font-bold font-mono text-slate-900 dark:text-white">
          {formatLakhs(metrics.activeTotal, 2)}
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{metrics.activeCount} open</span>
      </div>
    </div>

    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span>{metrics.aiAdjustedForecast !== undefined ? 'AI Forecast' : 'Weighted Forecast'}</span>
        <TrendingUp className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
      </div>
      <div className="mt-1 flex items-baseline gap-2 min-w-0">
        <span className="text-lg font-bold font-mono text-slate-900 dark:text-white shrink-0">
          {formatLakhs(metrics.aiAdjustedForecast ?? metrics.weightedTotal, 2)}
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
          {metrics.aiAdjustedForecast !== undefined
            ? `${(metrics.forecastDeltaPercent || 0) >= 0 ? '+' : ''}${metrics.forecastDeltaPercent || 0}% vs wtd`
            : 'prob-adjusted'}
        </span>
      </div>
    </div>

    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span>Closed Won Revenue</span>
        <Trophy className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
          {formatLakhs(metrics.wonTotal, 2)}
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {metrics.wonCount} won • {metrics.winRate}% win rate
        </span>
      </div>
    </div>

    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span>Closing Attention</span>
        <AlertCircle
          aria-hidden="true"
          className={`w-3.5 h-3.5 ${
            metrics.overdueCount > 0 ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400'
          }`}
        />
      </div>
      <div className="mt-1 flex items-baseline gap-2 min-w-0">
        <span
          className={`text-lg font-bold font-mono shrink-0 ${
            metrics.overdueCount > 0
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }`}
        >
          {metrics.overdueCount}
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
          overdue{typeof metrics.slippageCount === 'number' ? ` • ${metrics.slippageCount} at risk` : ''}
        </span>
      </div>
    </div>
  </div>
);
