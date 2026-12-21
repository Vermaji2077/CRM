import React, { useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronUp } from 'lucide-react';
import { AiTokenQuotaSummary } from '../../types';
import { formatInrFromUsd, formatUsdCost } from '../../utils/aiTokenUsage';

interface AiTokenUsageBarProps {
  quota: AiTokenQuotaSummary | null;
  canManageLimit: boolean;
  compact?: boolean;
  onManageLimits?: () => void;
}

const STATUS_STYLE_MAP: Record<
  AiTokenQuotaSummary['forecastStatus'],
  { bar: string; dot: string; text: string }
> = {
  Healthy: {
    bar: 'bg-blue-600 dark:bg-blue-500',
    dot: 'bg-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-400',
  },
  'Approaching Limit': {
    bar: 'bg-amber-500',
    dot: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-400',
  },
  Critical: {
    bar: 'bg-rose-500',
    dot: 'bg-rose-500',
    text: 'text-rose-700 dark:text-rose-400',
  },
  'Limit Reached': {
    bar: 'bg-rose-600',
    dot: 'bg-rose-600',
    text: 'text-rose-700 dark:text-rose-400',
  },
};

function formatCompactTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return value.toLocaleString();
}

/**
 * Read-only daily user token usage bar shared by FloatingAiChatbot and AiAssistant.
 * Displays strictly the signed-in user's daily allowed limit and remaining tokens.
 * Organization limits, pricing, and overrides live inside System Control -> AI Limits & Cost.
 */
export const AiTokenUsageBar: React.FC<AiTokenUsageBarProps> = ({
  quota,
  canManageLimit,
  compact = false,
  onManageLimits,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!quota) return null;

  const userDaily = quota.currentUserDaily;
  const userLimit = userDaily?.dailyLimit ?? quota.dailyUserLimit ?? 10_000;
  const userUsed = userDaily?.tokensUsedToday ?? 0;
  const userRemaining = userDaily?.tokensRemainingToday ?? Math.max(0, userLimit - userUsed);
  const userPercent =
    userDaily?.usagePercent ??
    Math.min(100, Math.round((userUsed / Math.max(1, userLimit)) * 1000) / 10);
  const userRequests = userDaily?.requestsToday ?? 0;
  const userCostUsd = userDaily?.costTodayUsd ?? 0;
  const fxRate = quota.costSummary?.pricing.usdToInrRate ?? 84;

  const isOrgPoolExhausted =
    quota.tokensRemaining <= 0 ||
    (typeof quota.dailyOrgTokensRemaining === 'number' && quota.dailyOrgTokensRemaining <= 0);

  const userStatus: AiTokenQuotaSummary['forecastStatus'] =
    userRemaining <= 0 || isOrgPoolExhausted
      ? 'Limit Reached'
      : userPercent >= 90
      ? 'Critical'
      : userPercent >= 70
      ? 'Approaching Limit'
      : 'Healthy';

  const statusDisplayLabel =
    isOrgPoolExhausted && userRemaining > 0 ? 'Org Limit Reached' : userStatus;

  const styles = STATUS_STYLE_MAP[userStatus];
  const percentLabel = userUsed > 0 && userPercent === 0 ? '<0.1%' : `${userPercent}%`;
  const barWidth = userUsed > 0 ? Math.max(0.5, Math.min(100, userPercent)) : 0;

  if (compact) {
    return (
      <div
        aria-label="Your Daily AI Token Limit"
        className="bg-slate-50 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 shrink-0"
      >
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center gap-2 min-w-0 text-left hover:opacity-80 transition-opacity cursor-pointer"
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`} aria-hidden="true" />
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
              {formatCompactTokens(userUsed)} / {formatCompactTokens(userLimit)}
            </span>
            <span className="text-slate-400">•</span>
            <span className="text-slate-500 dark:text-slate-400 truncate">
              {formatCompactTokens(userRemaining)} left today
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className={`text-[10px] font-semibold ${styles.text}`}>
              {percentLabel}
            </span>
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? 'Hide daily limit details' : 'Show daily limit details'}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="w-full h-0.5 bg-slate-200/80 dark:bg-slate-800">
          <div
            className={`h-full transition-all duration-300 ${styles.bar}`}
            style={{ width: `${barWidth}%` }}
          />
        </div>

        {expanded && (
          <div className="px-3 py-2.5 space-y-2 text-[11px] bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800/80">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <span className="text-[10px] text-slate-400 block">Status</span>
                <span className={`font-semibold ${styles.text}`}>{statusDisplayLabel}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Msgs Today</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {userRequests.toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Your Cost</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {formatUsdCost(userCostUsd)}
                </span>
              </div>
            </div>

            {isOrgPoolExhausted && userRemaining > 0 && (
              <p className="text-[10px] text-rose-600 dark:text-rose-400 leading-relaxed">
                Your personal allowance has tokens left, but the organization&apos;s shared AI budget is exhausted. Ask an Admin to raise or reset it.
              </p>
            )}

            {quota.lastRequestUsage && quota.lastRequestUsage.totalTokens > 0 && (
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                Last reply: +{quota.lastRequestUsage.totalTokens.toLocaleString()} tokens • Resets at UTC midnight
              </p>
            )}

            {canManageLimit && onManageLimits && (
              <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onManageLimits}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <span>Manage limits &amp; cost in System Control</span>
                  <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Full-width read-only horizontal strip showing strictly the user's daily allowed limit
  return (
    <div
      aria-label="Your Daily AI Token Limit"
      className="px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Your Daily Usage
            </span>
            <span className="font-mono font-bold text-slate-900 dark:text-white">
              {userUsed.toLocaleString()}
              <span className="text-slate-400 font-normal"> / {userLimit.toLocaleString()}</span>
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Remaining Today
            </span>
            <span
              className={`font-mono font-bold ${
                userRemaining === 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {userRemaining.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Messages Today
            </span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {userRequests.toLocaleString()}
            </span>
          </div>
          <div className="hidden sm:block">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
              Your Cost Today
            </span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {formatUsdCost(userCostUsd)}
              <span className="text-slate-400 font-normal">
                {' '}({formatInrFromUsd(userCostUsd, fxRate)})
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${styles.text}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${styles.dot}`} aria-hidden="true" />
            {statusDisplayLabel}
          </span>
          {canManageLimit && onManageLimits && (
            <button
              type="button"
              onClick={onManageLimits}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 transition-colors cursor-pointer"
            >
              <span>Manage in System Control</span>
              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${styles.bar}`}
          style={{ width: `${barWidth}%` }}
        />
      </div>
      {isOrgPoolExhausted && userRemaining > 0 && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400">
          Your personal daily allowance still has {userRemaining.toLocaleString()} tokens left, but the organization&apos;s shared AI limit has been reached.
        </p>
      )}
    </div>
  );
};
