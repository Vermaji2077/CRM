import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DollarSign,
  Download,
  Gauge,
  RefreshCw,
  RotateCcw,
  Save,
  Users,
} from 'lucide-react';
import { AiTokenQuotaSummary } from '../../types';
import { aiService } from '../../services/aiService';
import {
  calculateTokenCostUsd,
  formatInrFromUsd,
  formatUsdCost,
} from '../../utils/aiTokenUsage';
import { buildCsvString, triggerCsvDownload } from '../../utils/csvExport';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { LoadingSkeleton } from '../common/LoadingSkeleton';
import { AdminAiUsageHistoryPanel } from './AdminAiUsageHistoryPanel';

const QUOTA_PRESETS = [
  { label: 'Conservative', dailyOrg: 25_000, dailyUser: 5_000, cycle: 500_000 },
  { label: 'Balanced', dailyOrg: 50_000, dailyUser: 10_000, cycle: 1_000_000 },
  { label: 'Enterprise', dailyOrg: 200_000, dailyUser: 30_000, cycle: 5_000_000 },
] as const;

interface AdminAiUsageTabProps {
  orgId?: string;
}

const STATUS_DOT_MAP: Record<AiTokenQuotaSummary['forecastStatus'], string> = {
  Healthy: 'bg-emerald-500',
  'Approaching Limit': 'bg-amber-500',
  Critical: 'bg-rose-500',
  'Limit Reached': 'bg-rose-600',
};

const STATUS_TEXT_MAP: Record<AiTokenQuotaSummary['forecastStatus'], string> = {
  Healthy: 'text-emerald-700 dark:text-emerald-400',
  'Approaching Limit': 'text-amber-700 dark:text-amber-400',
  Critical: 'text-rose-700 dark:text-rose-400',
  'Limit Reached': 'text-rose-700 dark:text-rose-400',
};

export const AdminAiUsageTab: React.FC<AdminAiUsageTabProps> = ({ orgId }) => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'Super Admin';
  const [quota, setQuota] = useState<AiTokenQuotaSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [resetting, setResetting] = useState<'daily' | 'cycle' | null>(null);

  // Editable policy inputs
  const [dailyOrgLimit, setDailyOrgLimit] = useState('');
  const [dailyUserLimit, setDailyUserLimit] = useState('');
  const [cycleLimit, setCycleLimit] = useState('');
  const [inputCostRate, setInputCostRate] = useState('');
  const [outputCostRate, setOutputCostRate] = useState('');
  const [usdToInrRate, setUsdToInrRate] = useState('');

  // Inline per-user custom daily limit drafts
  const [userLimitDrafts, setUserLimitDrafts] = useState<Record<string, string>>({});

  const hydrateInputs = useCallback((data: AiTokenQuotaSummary) => {
    setDailyOrgLimit(String(data.dailyOrgLimit ?? 50_000));
    setDailyUserLimit(String(data.dailyUserLimit ?? 10_000));
    setCycleLimit(String(data.tokenLimit));
    const pricing = data.costSummary?.pricing;
    setInputCostRate(String(pricing?.inputCostPer1MUsd ?? 0.15));
    setOutputCostRate(String(pricing?.outputCostPer1MUsd ?? 0.6));
    setUsdToInrRate(String(pricing?.usdToInrRate ?? 84));
    const drafts: Record<string, string> = {};
    for (const row of data.userUsage || []) {
      drafts[row.userId] = String(row.dailyLimit);
    }
    setUserLimitDrafts(drafts);
  }, []);

  const loadUsage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await aiService.getAdminTokenUsage();
      if (res.success && res.data) {
        setQuota(res.data);
        hydrateInputs(res.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load AI usage metrics.';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [hydrateInputs, showToast]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage, orgId]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDailyOrg = Number(dailyOrgLimit);
    const parsedDailyUser = Number(dailyUserLimit);
    const parsedCycle = Number(cycleLimit);
    const parsedInput = Number(inputCostRate);
    const parsedOutput = Number(outputCostRate);
    const parsedFx = Number(usdToInrRate);

    if (
      !Number.isFinite(parsedDailyOrg) ||
      parsedDailyOrg < 100 ||
      !Number.isFinite(parsedDailyUser) ||
      parsedDailyUser < 100 ||
      !Number.isFinite(parsedCycle) ||
      parsedCycle < 100
    ) {
      showToast('All token limits must be at least 100 tokens.', 'error');
      return;
    }

    if (
      !Number.isFinite(parsedInput) ||
      parsedInput < 0 ||
      !Number.isFinite(parsedOutput) ||
      parsedOutput < 0 ||
      !Number.isFinite(parsedFx) ||
      parsedFx < 1
    ) {
      showToast('Enter valid non-negative pricing rates and FX rate (>= 1).', 'error');
      return;
    }

    setSavingPolicy(true);
    try {
      const res = await aiService.updateTokenUsageLimit({
        dailyOrgLimit: Math.round(parsedDailyOrg),
        dailyUserLimit: Math.round(parsedDailyUser),
        tokenLimit: Math.round(parsedCycle),
        pricing: {
          inputCostPer1MUsd: parsedInput,
          outputCostPer1MUsd: parsedOutput,
          usdToInrRate: parsedFx,
        },
      });
      if (res.success && res.data) {
        setQuota(res.data);
        hydrateInputs(res.data);
        showToast('AI chatbot daily limits & pricing updated.', 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update AI limits.';
      showToast(msg, 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveUserLimit = async (userId: string, overrideValue: number | null) => {
    if (overrideValue !== null && (!Number.isFinite(overrideValue) || overrideValue < 100)) {
      showToast('User daily limit must be at least 100 tokens.', 'error');
      return;
    }
    setSavingUserId(userId);
    try {
      const res = await aiService.updateTokenUsageLimit({
        targetUserId: userId,
        userDailyLimit: overrideValue === null ? null : Math.round(overrideValue),
      });
      if (res.success && res.data) {
        setQuota(res.data);
        hydrateInputs(res.data);
        showToast(
          overrideValue === null
            ? 'User reset to default daily limit.'
            : 'Custom user daily limit saved.',
          'success'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save user limit.';
      showToast(msg, 'error');
    } finally {
      setSavingUserId(null);
    }
  };

  const handleReset = async (scope: 'daily' | 'cycle') => {
    setResetting(scope);
    try {
      const res = await aiService.updateTokenUsageLimit(
        scope === 'daily' ? { resetDailyUsage: true } : { resetUsage: true }
      );
      if (res.success && res.data) {
        setQuota(res.data);
        hydrateInputs(res.data);
        showToast(
          scope === 'daily' ? 'Reset today’s AI usage counters.' : 'Reset full AI cycle usage.',
          'success'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reset usage.';
      showToast(msg, 'error');
    } finally {
      setResetting(null);
    }
  };

  const estimatedMonthlyBudget = useMemo(() => {
    const cap = Math.max(0, Number(dailyOrgLimit) || 0);
    const monthlyTokens = cap * 30;
    const inRate = Math.max(0, Number(inputCostRate) || 0);
    const outRate = Math.max(0, Number(outputCostRate) || 0);
    const fx = Math.max(1, Number(usdToInrRate) || 84);
    const est = calculateTokenCostUsd(
      Math.round(monthlyTokens * 0.45),
      Math.round(monthlyTokens * 0.55),
      { inputCostPer1MUsd: inRate, outputCostPer1MUsd: outRate, usdToInrRate: fx }
    );
    return { usd: est.totalCostUsd, fx };
  }, [dailyOrgLimit, inputCostRate, outputCostRate, usdToInrRate]);

  if (loading && !quota) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <LoadingSkeleton count={5} />
      </div>
    );
  }

  if (!quota) {
    return (
      <div className="p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
        Unable to load AI chatbot usage metrics.
      </div>
    );
  }

  const dailyOrgUsed = quota.dailyOrgTokensUsed ?? 0;
  const dailyOrgCap = quota.dailyOrgLimit ?? 50_000;
  const dailyOrgPct = quota.dailyOrgUsagePercent ?? 0;
  const defaultUserCap = quota.dailyUserLimit ?? 10_000;
  const cost = quota.costSummary;
  const fxRate = cost?.pricing.usdToInrRate ?? 84;
  const userRows = quota?.userUsage || [];
  const activeTodayCount = userRows.filter((u) => u.tokensUsedToday > 0).length;

  const handleExportUsageCsv = () => {
    if (!quota) return;
    const today = quota.currentDayKey || new Date().toISOString().slice(0, 10);
    const rows: Array<Array<string | number>> = [
      [
        'Employee',
        'Email',
        'Role',
        'Daily Limit',
        'Custom Override',
        'Tokens Used Today',
        'Remaining Today',
        'Requests Today',
        'Cost Today (USD)',
        'Total Tokens Used',
        'Total Requests',
        'Total Cost (USD)',
        'Total Cost (INR)',
      ],
      ...userRows.map((u) => [
        u.userName,
        u.userEmail,
        String(u.role),
        u.dailyLimit,
        u.hasCustomLimit ? 'Yes' : 'No',
        u.tokensUsedToday,
        u.tokensRemainingToday,
        u.requestsToday,
        u.costTodayUsd.toFixed(6),
        u.totalTokensUsed,
        u.totalRequests,
        u.totalCostUsd.toFixed(6),
        (u.totalCostUsd * fxRate).toFixed(2),
      ]),
    ];
    const filename = `InboxCRM_AI_Usage_${today}.csv`;
    triggerCsvDownload(filename, buildCsvString(rows));
    showToast(`Exported ${filename}`, 'success');
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Org Used Today</span>
            <Gauge className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
            {dailyOrgUsed.toLocaleString()}
            <span className="text-xs font-normal text-slate-400"> / {dailyOrgCap.toLocaleString()}</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
            <div
              className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all"
              style={{ width: `${Math.min(100, dailyOrgPct)}%` }}
            />
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
            {(quota.dailyOrgTokensRemaining ?? Math.max(0, dailyOrgCap - dailyOrgUsed)).toLocaleString()} remaining • {quota.dailyOrgRequests ?? 0} msgs
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Default User / Day</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
            {defaultUserCap.toLocaleString()} <span className="text-xs font-normal text-slate-400">tok</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
            {activeTodayCount} of {userRows.length} staff active today ({quota.currentDayKey || 'UTC'})
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">AI Cost Used</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
            {cost ? formatUsdCost(cost.totalCostUsd) : '$0.0000'}
            <span className="text-xs font-normal text-slate-400 ml-1.5">
              ({cost ? formatInrFromUsd(cost.totalCostUsd, fxRate) : '₹0.00'})
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
            Today: {cost ? formatUsdCost(cost.dailyCostUsd) : '$0.0000'} ({cost ? formatInrFromUsd(cost.dailyCostUsd, fxRate) : '₹0.00'})
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">30-Day Est. Cost</span>
            <DollarSign className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
            {cost ? formatUsdCost(cost.projectedMonthlyCostUsd) : '$0.0000'}
            <span className="text-xs font-normal text-slate-400 ml-1.5">
              ({cost ? formatInrFromUsd(cost.projectedMonthlyCostUsd, fxRate) : '₹0.00'})
            </span>
          </div>
          <div className={`text-[11px] font-medium flex items-center gap-1.5 mt-2 ${STATUS_TEXT_MAP[quota.forecastStatus]}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_MAP[quota.forecastStatus]}`} />
            <span>{quota.forecastStatus} • {quota.requestCount.toLocaleString()} total msgs</span>
          </div>
        </div>
      </div>

      {/* Quota & Pricing Controls */}
      <form
        onSubmit={handleSavePolicy}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Daily Limits &amp; AI Cost Configuration
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enforced across the floating chatbot, AI Assistant, and document/KB copilots. Daily counters reset at UTC midnight.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            {QUOTA_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setDailyOrgLimit(String(preset.dailyOrg));
                  setDailyUserLimit(String(preset.dailyUser));
                  setCycleLimit(String(preset.cycle));
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void loadUsage()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label htmlFor="ai-daily-org-limit" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Organization Daily Limit (tokens/day)
            </label>
            <input
              id="ai-daily-org-limit"
              type="number"
              min={100}
              max={50000000}
              step={100}
              value={dailyOrgLimit}
              onChange={(e) => setDailyOrgLimit(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm"
            />
          </div>

          <div>
            <label htmlFor="ai-daily-user-limit" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Default User Daily Limit (tokens/day)
            </label>
            <input
              id="ai-daily-user-limit"
              type="number"
              min={100}
              max={50000000}
              step={100}
              value={dailyUserLimit}
              onChange={(e) => setDailyUserLimit(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm"
            />
          </div>

          <div>
            <label htmlFor="ai-cycle-limit" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Monthly Cycle Limit (tokens / 30d)
            </label>
            <input
              id="ai-cycle-limit"
              type="number"
              min={100}
              max={50000000}
              step={100}
              value={cycleLimit}
              onChange={(e) => setCycleLimit(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm"
            />
          </div>

          <div>
            <label htmlFor="ai-input-cost-rate" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Input Token Rate (USD / 1M tokens)
            </label>
            <input
              id="ai-input-cost-rate"
              type="number"
              min={0}
              max={1000}
              step={0.01}
              value={inputCostRate}
              onChange={(e) => setInputCostRate(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm"
            />
          </div>

          <div>
            <label htmlFor="ai-output-cost-rate" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Output Token Rate (USD / 1M tokens)
            </label>
            <input
              id="ai-output-cost-rate"
              type="number"
              min={0}
              max={1000}
              step={0.01}
              value={outputCostRate}
              onChange={(e) => setOutputCostRate(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm"
            />
          </div>

          <div>
            <label htmlFor="ai-fx-rate" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              USD → INR Conversion Rate
            </label>
            <input
              id="ai-fx-rate"
              type="number"
              min={1}
              max={500}
              step={0.5}
              value={usdToInrRate}
              onChange={(e) => setUsdToInrRate(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm"
            />
          </div>
        </div>

        {/* Token & Cost Breakdown Note */}
        {cost && (
          <div className="px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
            <span>
              Prompt:{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {quota.promptTokensUsed.toLocaleString()}
              </strong>{' '}
              ({formatUsdCost(cost.promptCostUsd)})
            </span>
            <span>
              Completion:{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {quota.completionTokensUsed.toLocaleString()}
              </strong>{' '}
              ({formatUsdCost(cost.completionCostUsd)})
            </span>
            <span>
              Avg / msg:{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {quota.avgTokensPerRequest.toLocaleString()} tok
              </strong>{' '}
              ({formatUsdCost(cost.avgCostPerRequestUsd)})
            </span>
            <span>
              Max 30d Budget:{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {formatUsdCost(estimatedMonthlyBudget.usd)}
              </strong>{' '}
              ({formatInrFromUsd(estimatedMonthlyBudget.usd, estimatedMonthlyBudget.fx)})
            </span>
            <span className="ml-auto text-slate-500 dark:text-slate-400">{quota.forecastSummary}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resetting !== null}
              onClick={() => void handleReset('daily')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetting === 'daily' ? 'Resetting...' : "Reset Today's Usage"}</span>
            </button>
            <button
              type="button"
              disabled={resetting !== null}
              onClick={() => void handleReset('cycle')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-800 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-60 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetting === 'cycle' ? 'Resetting...' : 'Reset Cycle Totals'}</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={savingPolicy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-sm disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingPolicy ? 'Saving...' : 'Save Limits & Pricing'}</span>
          </button>
        </div>
      </form>

      {/* Per-User Daily Limits & Cost Breakdown Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Per-User Daily Limits &amp; Cost Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Override any employee&apos;s daily token quota or leave on the organization default.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {userRows.length} users
            </span>
            <button
              type="button"
              onClick={handleExportUsageCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-500" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50/95 dark:bg-slate-800/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">Employee</th>
                <th className="py-3 px-4 whitespace-nowrap">Role</th>
                <th className="py-3 px-4 whitespace-nowrap">Used Today</th>
                <th className="py-3 px-4 whitespace-nowrap">Remaining</th>
                <th className="py-3 px-4 whitespace-nowrap">Cost Today</th>
                <th className="py-3 px-4 whitespace-nowrap">Total Cost</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Daily Limit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {userRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                    No organization users found.
                  </td>
                </tr>
              ) : (
                userRows.map((row) => {
                  const draftVal = userLimitDrafts[row.userId] ?? String(row.dailyLimit);
                  const isSavingRow = savingUserId === row.userId;
                  return (
                    <tr key={row.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{row.userName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.userEmail || row.userId}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.role}
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {row.tokensUsedToday.toLocaleString()}
                          </span>
                          <span className="text-slate-400 text-[11px]">
                            ({row.requestsToday} msgs
                            {dailyOrgUsed > 0
                              ? ` • ${Math.round((row.tokensUsedToday / dailyOrgUsed) * 100)}%`
                              : ''}
                            )
                          </span>
                        </div>
                        <div className="w-28 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-1">
                          <div
                            className={`h-full rounded-full ${
                              row.usagePercentToday >= 90
                                ? 'bg-rose-500'
                                : row.usagePercentToday >= 70
                                ? 'bg-amber-500'
                                : 'bg-blue-600 dark:bg-blue-500'
                            }`}
                            style={{ width: `${Math.min(100, row.usagePercentToday)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <span
                          className={
                            row.tokensRemainingToday === 0
                              ? 'font-semibold text-rose-600 dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }
                        >
                          {row.tokensRemainingToday.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {formatUsdCost(row.costTodayUsd)}
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap text-slate-900 dark:text-white">
                        {formatUsdCost(row.totalCostUsd)}
                        <span className="text-slate-400 text-[10px] ml-1">
                          ({formatInrFromUsd(row.totalCostUsd, fxRate)})
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={100}
                            max={50000000}
                            step={100}
                            aria-label={`Daily token limit for ${row.userName}`}
                            value={draftVal}
                            onChange={(e) =>
                              setUserLimitDrafts((prev) => ({
                                ...prev,
                                [row.userId]: e.target.value,
                              }))
                            }
                            className="w-24 px-2 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={isSavingRow}
                            onClick={() => void handleSaveUserLimit(row.userId, Number(draftVal))}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            Save
                          </button>
                          {row.hasCustomLimit && (
                            <button
                              type="button"
                              disabled={isSavingRow}
                              onClick={() => void handleSaveUserLimit(row.userId, null)}
                              title="Reset to organization default"
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                            >
                              Default
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Super Admin-Only Historical Daily Usage & Limit Audit */}
      {isSuperAdmin && (
        <AdminAiUsageHistoryPanel
          orgId={orgId}
          knownUsers={userRows}
          defaultTimezone={quota.timezone || 'Asia/Kolkata'}
        />
      )}
    </div>
  );
};
