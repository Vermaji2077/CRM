import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AiTokenUsageHistoryResponse, AiUserTokenUsageRow } from '../../types';
import { aiService } from '../../services/aiService';
import {
  formatInrFromUsd,
  formatUsdCost,
  getDayKeyForTimezone,
  shiftDayKey,
} from '../../utils/aiTokenUsage';
import { buildCsvString, triggerCsvDownload } from '../../utils/csvExport';
import { useToast } from '../../context/ToastContext';

type RangePreset = 'today' | 'yesterday' | '7d' | '30d' | 'custom';

interface AdminAiUsageHistoryPanelProps {
  orgId?: string;
  knownUsers: AiUserTokenUsageRow[];
  defaultTimezone?: string;
}

export const AdminAiUsageHistoryPanel: React.FC<AdminAiUsageHistoryPanelProps> = ({
  orgId,
  knownUsers,
  defaultTimezone = 'Asia/Kolkata',
}) => {
  const { showToast } = useToast();
  const [preset, setPreset] = useState<RangePreset>('7d');
  const [fromDate, setFromDate] = useState<string>(() =>
    shiftDayKey(getDayKeyForTimezone(Date.now(), defaultTimezone), -6)
  );
  const [toDate, setToDate] = useState<string>(() =>
    getDayKeyForTimezone(Date.now(), defaultTimezone)
  );
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [history, setHistory] = useState<AiTokenUsageHistoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const loadHistory = useCallback(
    async (nextFrom: string, nextTo: string, nextUserId: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await aiService.getTokenUsageHistory({
          from: nextFrom,
          to: nextTo,
          userId: nextUserId || undefined,
        });
        if (res.success && res.data) {
          setHistory(res.data);
          // Default expand yesterday if present and nothing expanded yet, else newest day
          const availableDays = res.data.days.map((d) => d.dayKey);
          setExpandedDay((prev) => {
            if (prev && availableDays.includes(prev)) return prev;
            if (availableDays.includes(res.data!.yesterdayDayKey)) {
              return res.data!.yesterdayDayKey;
            }
            return availableDays.length > 0 ? availableDays[availableDays.length - 1] : null;
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load AI usage history.';
        setErrorMsg(msg);
        showToast(msg, 'error');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadHistory(fromDate, toDate, selectedUserId);
  }, [loadHistory, fromDate, toDate, selectedUserId, orgId]);

  const applyPreset = (nextPreset: Exclude<RangePreset, 'custom'>) => {
    const tz = history?.timezone || defaultTimezone;
    const today = history?.todayDayKey || getDayKeyForTimezone(Date.now(), tz);
    setPreset(nextPreset);
    if (nextPreset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (nextPreset === 'yesterday') {
      const y = shiftDayKey(today, -1);
      setFromDate(y);
      setToDate(y);
    } else if (nextPreset === '7d') {
      setFromDate(shiftDayKey(today, -6));
      setToDate(today);
    } else if (nextPreset === '30d') {
      setFromDate(shiftDayKey(today, -29));
      setToDate(today);
    }
  };

  const userFilterOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const u of knownUsers) {
      map.set(u.userId, { id: u.userId, label: u.userName || u.userEmail || u.userId });
    }
    for (const r of history?.rows || []) {
      if (!map.has(r.userId)) {
        map.set(r.userId, { id: r.userId, label: r.userName || r.userEmail || r.userId });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [knownUsers, history?.rows]);

  const rowsByDay = useMemo(() => {
    const map = new Map<string, AiTokenUsageHistoryResponse['rows']>();
    for (const row of history?.rows || []) {
      const list = map.get(row.dayKey) || [];
      list.push(row);
      map.set(row.dayKey, list);
    }
    return map;
  }, [history?.rows]);

  const daysNewestFirst = useMemo(() => {
    return [...(history?.days || [])].sort((a, b) => b.dayKey.localeCompare(a.dayKey));
  }, [history?.days]);

  const handleExportCsv = () => {
    if (!history || history.rows.length === 0) {
      showToast('No historical rows to export for the selected range.', 'info');
      return;
    }
    const headers = [
      'Date',
      'Timezone',
      'User ID',
      'Employee',
      'Email',
      'Role',
      'Prompt Tokens',
      'Completion Tokens',
      'Total Tokens',
      'Requests',
      'Cost (USD)',
      'Cost (INR)',
      'User Daily Limit Snapshot',
      'Org Daily Limit Snapshot',
      'Input $/1M',
      'Output $/1M',
      'USD/INR Rate',
      'Last Used At',
    ];
    const csvRows = history.rows.map((r) => [
      r.dayKey,
      r.timezone,
      r.userId,
      r.userName,
      r.userEmail,
      r.userRole,
      r.promptTokens,
      r.completionTokens,
      r.totalTokens,
      r.requestCount,
      r.costUsd.toFixed(6),
      (r.costUsd * r.usdToInrRate).toFixed(4),
      r.dailyUserLimitSnapshot,
      r.dailyOrgLimitSnapshot,
      r.inputCostPer1MUsd,
      r.outputCostPer1MUsd,
      r.usdToInrRate,
      r.lastUsedAt,
    ]);
    const csv = buildCsvString([headers, ...csvRows]);
    triggerCsvDownload(`ai-token-history-${history.from}-to-${history.to}.csv`, csv);
    showToast(`Exported ${history.rows.length} historical record(s).`, 'success');
  };

  const todaySummary = history?.comparison.today;
  const yesterdaySummary = history?.comparison.yesterday;
  const tokenDelta = history?.comparison.tokenDelta ?? 0;
  const costDeltaUsd = history?.comparison.costDeltaUsd ?? 0;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Daily Token Usage History</span>
            </h3>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800">
              <ShieldCheck className="w-3 h-3" />
              Super Admin Only
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Clock className="w-3 h-3" />
              {history?.timezone || defaultTimezone}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Stored permanently per day &amp; user in PostgreSQL. Preserved across midnight rollovers and manual quota resets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHistory(fromDate, toDate, selectedUserId)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!history || history.rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-blue-500" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="px-6 py-3 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5">
          {([
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: '7d', label: '7 Days' },
            { id: '30d', label: '30 Days' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => applyPreset(item.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                preset === item.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span>From</span>
            <input
              type="date"
              aria-label="History start date"
              value={fromDate}
              max={toDate}
              onChange={(e) => {
                setPreset('custom');
                setFromDate(e.target.value);
              }}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span>To</span>
            <input
              type="date"
              aria-label="History end date"
              value={toDate}
              min={fromDate}
              onChange={(e) => {
                setPreset('custom');
                setToDate(e.target.value);
              }}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs"
            />
          </label>
        </div>

        <select
          aria-label="Filter history by employee"
          value={selectedUserId}
          onChange={(e) => setSelectedUserId(e.target.value)}
          className="ml-auto px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200"
        >
          <option value="">All Employees</option>
          {userFilterOptions.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5">
        {errorMsg && (
          <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Today vs Yesterday comparison */}
        {todaySummary && yesterdaySummary && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Yesterday ({yesterdaySummary.dayKey})
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono text-slate-900 dark:text-white">
                  {yesterdaySummary.totalTokens.toLocaleString()}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  tokens • {yesterdaySummary.requestCount} msgs
                </span>
              </div>
              <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                {formatUsdCost(yesterdaySummary.costUsd)} ({formatInrFromUsd(yesterdaySummary.costUsd, yesterdaySummary.usdToInrRate)})
                {' • '}Limit {yesterdaySummary.dailyOrgLimitSnapshot.toLocaleString()}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Today ({todaySummary.dayKey})
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono text-slate-900 dark:text-white">
                  {todaySummary.totalTokens.toLocaleString()}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  tokens • {todaySummary.requestCount} msgs
                </span>
              </div>
              <div className="mt-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                {formatUsdCost(todaySummary.costUsd)} ({formatInrFromUsd(todaySummary.costUsd, todaySummary.usdToInrRate)})
                {' • '}Limit {todaySummary.dailyOrgLimitSnapshot.toLocaleString()}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Selected Range Total
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono text-slate-900 dark:text-white">
                  {(history?.totals.totalTokens || 0).toLocaleString()}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  tokens • {history?.totals.requestCount || 0} msgs
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-[11px] font-mono">
                <span className="text-slate-700 dark:text-slate-200">
                  {formatUsdCost(history?.totals.costUsd || 0)}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full font-semibold ${
                    tokenDelta > 0
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                      : tokenDelta < 0
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                  title={`Today vs yesterday cost delta: ${costDeltaUsd >= 0 ? '+' : ''}${formatUsdCost(Math.abs(costDeltaUsd))}`}
                >
                  {tokenDelta > 0 ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : tokenDelta < 0 ? (
                    <TrendingDown className="w-3 h-3" />
                  ) : null}
                  {tokenDelta >= 0 ? '+' : ''}
                  {tokenDelta.toLocaleString()} vs yest.
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Daily Bar Chart */}
        {history && history.days.length > 0 && (
          <div className="h-52 w-full rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={history.days}
                onClick={(state) => {
                  const activeLabel = state?.activeLabel;
                  if (typeof activeLabel === 'string' && activeLabel) {
                    setExpandedDay(activeLabel);
                  }
                }}
              >
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis
                  dataKey="dayKey"
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis tick={{ fontSize: 11 }} width={48} />
                <Tooltip
                  formatter={(value: unknown) => [
                    `${Number(value || 0).toLocaleString()} tokens`,
                    'Total Usage',
                  ]}
                  labelFormatter={(label: unknown) => `Date: ${String(label || '')}`}
                />
                <Bar dataKey="totalTokens" radius={[6, 6, 0, 0]} cursor="pointer">
                  {history.days.map((d) => (
                    <Cell
                      key={d.dayKey}
                      fill={
                        d.dayKey === expandedDay
                          ? '#2563eb'
                          : d.dayKey === history.yesterdayDayKey
                          ? '#6366f1'
                          : '#94a3b8'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Expandable Day-by-Day Table */}
        {loading && !history ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Loading historical token usage...
          </div>
        ) : daysNewestFirst.length === 0 ? (
          <div className="py-8 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-1">
            <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No archived usage recorded for {fromDate} to {toDate}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Every AI request now records a permanent daily snapshot per user (including the limits and pricing active on that day). Past days before this feature was added were not previously archived.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Users</th>
                  <th className="py-2.5 px-4">Tokens</th>
                  <th className="py-2.5 px-4">Messages</th>
                  <th className="py-2.5 px-4">Org Limit (That Day)</th>
                  <th className="py-2.5 px-4 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {daysNewestFirst.map((day) => {
                  const isOpen = expandedDay === day.dayKey;
                  const userRows = rowsByDay.get(day.dayKey) || [];
                  const dayLabel =
                    day.dayKey === history?.todayDayKey
                      ? 'Today'
                      : day.dayKey === history?.yesterdayDayKey
                      ? 'Yesterday'
                      : null;

                  return (
                    <React.Fragment key={day.dayKey}>
                      <tr
                        onClick={() => setExpandedDay(isOpen ? null : day.dayKey)}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <span>{day.dayKey}</span>
                            {dayLabel && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-sans font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                                {dayLabel}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                          {day.activeUsers}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white">
                          {day.totalTokens.toLocaleString()}
                          <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                            ({day.promptTokens.toLocaleString()}p / {day.completionTokens.toLocaleString()}c)
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                          {day.requestCount}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                          {day.dailyOrgLimitSnapshot.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-mono text-right text-slate-900 dark:text-white whitespace-nowrap">
                          {formatUsdCost(day.costUsd)}
                          <span className="ml-1 text-[10px] text-slate-400">
                            ({formatInrFromUsd(day.costUsd, day.usdToInrRate)})
                          </span>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/60 dark:bg-slate-800/25">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900">
                              <table className="w-full text-left text-[11px]">
                                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                                  <tr>
                                    <th className="py-2 px-3">Employee</th>
                                    <th className="py-2 px-3">Role</th>
                                    <th className="py-2 px-3">Used (P / C)</th>
                                    <th className="py-2 px-3">Msgs</th>
                                    <th className="py-2 px-3">User Limit (That Day)</th>
                                    <th className="py-2 px-3 text-right">Cost</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {userRows.map((u) => (
                                    <tr key={`${u.dayKey}-${u.userId}`}>
                                      <td className="py-2 px-3">
                                        <div className="font-semibold text-slate-900 dark:text-white">
                                          {u.userName}
                                        </div>
                                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                          {u.userEmail || u.userId}
                                        </div>
                                      </td>
                                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                        {u.userRole}
                                      </td>
                                      <td className="py-2 px-3 font-mono text-slate-900 dark:text-white">
                                        {u.totalTokens.toLocaleString()}{' '}
                                        <span className="text-slate-400">
                                          ({u.promptTokens.toLocaleString()} / {u.completionTokens.toLocaleString()})
                                        </span>
                                      </td>
                                      <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                                        {u.requestCount}
                                      </td>
                                      <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                                        {u.dailyUserLimitSnapshot.toLocaleString()}
                                      </td>
                                      <td className="py-2 px-3 font-mono text-right text-slate-900 dark:text-white whitespace-nowrap">
                                        {formatUsdCost(u.costUsd)}{' '}
                                        <span className="text-slate-400">
                                          ({formatInrFromUsd(u.costUsd, u.usdToInrRate)})
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
