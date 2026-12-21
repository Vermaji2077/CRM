import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { RevenueIntelligenceReport } from '../../types';
import { formatLakhs } from '../deals/dealUtils';

interface RevenueIntelligenceStripProps {
  intelligence: RevenueIntelligenceReport | null;
  loading?: boolean;
  compact?: boolean;
  onNavigate: (path: string) => void;
}

type IntelligenceTab = 'slippage' | 'accounts' | 'actions';

const RISK_DOT_CLASS: Record<string, string> = {
  Critical: 'bg-rose-500',
  High: 'bg-amber-500',
  Medium: 'bg-sky-500',
  Low: 'bg-emerald-500',
};

const RISK_TEXT_CLASS: Record<string, string> = {
  Critical: 'text-rose-700 dark:text-rose-400',
  High: 'text-amber-700 dark:text-amber-400',
  Medium: 'text-sky-700 dark:text-sky-400',
  Low: 'text-emerald-700 dark:text-emerald-400',
};

/**
 * Clean, tabbed Revenue Intelligence card displaying:
 * - AI-Adjusted Forecast vs Weighted Forecast header summary
 * - Tab 1: Slippage Risks & AI Win Probability
 * - Tab 2: Churn Risk & Expansion Opportunities
 * - Tab 3: Next-Best-Action Routing
 */
export const RevenueIntelligenceStrip: React.FC<RevenueIntelligenceStripProps> = ({
  intelligence,
  loading = false,
  compact = false,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<IntelligenceTab>('slippage');

  if (loading && !intelligence) {
    return (
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse space-y-4">
        <div className="h-5 w-48 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
      </div>
    );
  }

  if (!intelligence || !intelligence.forecast || !Array.isArray(intelligence.churnAndExpansion)) {
    return null;
  }

  const {
    forecast,
    slippageAlerts = [],
    churnAndExpansion = [],
    nextBestActions = [],
    accountScores = [],
    winningChannelStats = [],
  } = intelligence;

  const topChannel = winningChannelStats[0];
  const deltaSign = forecast.forecastDeltaPercent >= 0 ? '+' : '';
  const listMaxHeightClass = compact ? 'max-h-[300px]' : 'max-h-[420px]';

  const tabs: Array<{ id: IntelligenceTab; label: string; count: number }> = [
    { id: 'slippage', label: 'Slippage Alerts', count: slippageAlerts.length },
    { id: 'accounts', label: 'Churn & Expansion', count: churnAndExpansion.length },
    { id: 'actions', label: 'Next-Best Actions', count: nextBestActions.length },
  ];

  const viewAllHref =
    activeTab === 'slippage' ? '/deals' : activeTab === 'accounts' ? '/companies' : '/leads';

  return (
    <section
      aria-label="AI Revenue Intelligence & Predictive Insights"
      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden"
    >
      {/* Clean Header + Minimal Forecast Figures */}
      <div className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Revenue Intelligence
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {forecast.seasonalityLabel} • Avg cycle {forecast.avgSalesCycleDays}d • {forecast.orgHistoricalWinRate}% win rate
          </p>
        </div>

        <div className="flex items-center gap-6 shrink-0 text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Weighted
            </span>
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 text-sm">
              {formatLakhs(forecast.manualWeightedForecast, 1)}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              AI Forecast
            </span>
            <span className="font-mono font-bold text-slate-900 dark:text-white text-sm">
              {formatLakhs(forecast.aiAdjustedForecast, 1)}
              <span
                className={`ml-1.5 text-[11px] font-semibold ${
                  forecast.forecastDeltaPercent >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {deltaSign}
                {forecast.forecastDeltaPercent}%
              </span>
            </span>
          </div>
          <div className="hidden sm:block">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Range
            </span>
            <span className="font-mono font-medium text-slate-600 dark:text-slate-300 text-sm">
              {formatLakhs(forecast.confidenceInterval.low, 0)}–{formatLakhs(forecast.confidenceInterval.high, 0)}
            </span>
          </div>
        </div>
      </div>

      {/* Forecast Driver Strip (full Reports view only) */}
      {!compact && (
        <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            Deal Age:{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">
              {forecast.methodologyFactors.dealAgeAdjustmentPct >= 0 ? '+' : ''}
              {forecast.methodologyFactors.dealAgeAdjustmentPct}%
            </strong>
          </span>
          <span>
            Stage Velocity ({forecast.avgStageVelocityDays}d):{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">
              {forecast.methodologyFactors.stageVelocityAdjustmentPct >= 0 ? '+' : ''}
              {forecast.methodologyFactors.stageVelocityAdjustmentPct}%
            </strong>
          </span>
          <span>
            Rep History:{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">
              {forecast.methodologyFactors.repHistoryAdjustmentPct >= 0 ? '+' : ''}
              {forecast.methodologyFactors.repHistoryAdjustmentPct}%
            </strong>
          </span>
          <span>
            Seasonality:{' '}
            <strong className="font-mono text-slate-700 dark:text-slate-200">
              {forecast.methodologyFactors.seasonalityAdjustmentPct >= 0 ? '+' : ''}
              {forecast.methodologyFactors.seasonalityAdjustmentPct}%
            </strong>
          </span>
          {topChannel && (
            <span className="ml-auto">
              Top Win Channel:{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {topChannel.channel} ({topChannel.winSharePercent}%)
              </strong>
            </span>
          )}
        </div>
      )}

      {/* Minimal Underline Tabs */}
      <div className="px-5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
        <div className="flex items-center gap-5">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
                <span className="ml-1.5 text-[11px] font-mono opacity-75">{tab.count}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onNavigate(viewAllHref)}
          className="text-[11px] font-medium text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
        >
          <span>View all</span>
          <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Hairline Divider Rows (zero nested cards) */}
      <div
        className={`divide-y divide-slate-100 dark:divide-slate-800/80 ${listMaxHeightClass} overflow-y-auto overscroll-contain`}
      >
        {activeTab === 'slippage' &&
          (slippageAlerts.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400 text-center">
              All active opportunities are pacing within stage velocity benchmarks.
            </p>
          ) : (
            slippageAlerts.map((d) => (
              <button
                key={d.dealId}
                type="button"
                onClick={() => onNavigate(`/deals?open=${encodeURIComponent(d.dealId)}`)}
                className="w-full px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex items-center gap-3">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${RISK_DOT_CLASS[d.riskTier] || 'bg-slate-400'}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {d.dealName}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {' '}• {d.companyName}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {d.slippageReasons[0] || `${d.stage} stage • ${d.daysInStage}d dwell`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-5 shrink-0 text-right">
                  <div className="hidden sm:block">
                    <span className="text-[10px] text-slate-400 block">AI Win Prob</span>
                    <span className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {d.aiWinProbability}%
                    </span>
                  </div>
                  <div className="w-16">
                    <span className="text-[10px] text-slate-400 block">Value</span>
                    <span className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                      {formatLakhs(d.value, 1)}
                    </span>
                  </div>
                  <span className={`w-14 text-[11px] font-semibold ${RISK_TEXT_CLASS[d.riskTier] || ''}`}>
                    {d.riskTier}
                  </span>
                </div>
              </button>
            ))
          ))}

        {activeTab === 'accounts' &&
          (churnAndExpansion.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400 text-center">
              No account health or expansion records available yet.
            </p>
          ) : (
            churnAndExpansion.map((acc) => {
              const score = accountScores.find((s) => s.companyId === acc.companyId);
              const isExpansion = acc.tier === 'Healthy' && acc.expansionPlay !== 'None';
              const statusDot =
                acc.tier === 'High Risk'
                  ? 'bg-rose-500'
                  : acc.tier === 'Medium Risk'
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
              return (
                <button
                  key={acc.companyId}
                  type="button"
                  onClick={() => onNavigate(`/companies?open=${encodeURIComponent(acc.companyId)}`)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {acc.company}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {' '}• {acc.renewalWindowLabel}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {isExpansion
                          ? `${acc.expansionPlay} (+${formatLakhs(acc.estimatedExpansionValue, 1)} upside)`
                          : acc.action}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-5 shrink-0 text-right">
                    <div className="hidden sm:block">
                      <span className="text-[10px] text-slate-400 block">Account</span>
                      <span className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {score?.score ?? 50}/100
                      </span>
                    </div>
                    <div className="w-14">
                      <span className="text-[10px] text-slate-400 block">Tickets</span>
                      <span className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                        {acc.openTickets}
                      </span>
                    </div>
                    <span
                      className={`w-20 text-[11px] font-semibold ${
                        acc.tier === 'High Risk'
                          ? 'text-rose-700 dark:text-rose-400'
                          : acc.tier === 'Medium Risk'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {acc.riskScore}% risk
                    </span>
                  </div>
                </button>
              );
            })
          ))}

        {activeTab === 'actions' &&
          (nextBestActions.length === 0 ? (
            <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400 text-center">
              No recommended routing actions queued right now.
            </p>
          ) : (
            nextBestActions.map((nba) => {
              const targetPath =
                nba.targetType === 'Deal'
                  ? `/deals?open=${encodeURIComponent(nba.entityId)}`
                  : nba.targetType === 'Lead'
                  ? `/leads?open=${encodeURIComponent(nba.entityId)}`
                  : `/companies?open=${encodeURIComponent(nba.entityId)}`;
              return (
                <button
                  key={nba.id}
                  type="button"
                  onClick={() => onNavigate(targetPath)}
                  className="w-full px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {nba.entityName}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {' '}• {nba.recommendedChannel}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {nba.actionTitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-5 shrink-0 text-right">
                    <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {nba.recommendedTiming}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 w-28 truncate">
                      {nba.ownerRoutingChanged
                        ? `→ ${nba.recommendedOwnerName}`
                        : nba.recommendedOwnerName}
                    </span>
                  </div>
                </button>
              );
            })
          ))}
      </div>
    </section>
  );
};
