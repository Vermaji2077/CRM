import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  Calendar,
  DollarSign,
  Target,
  ArrowUpRight,
  RefreshCw,
  Layers,
  Award,
} from 'lucide-react';
import { reportsService, ReportsData } from '../services/reportsService';
import { aiService } from '../services/aiService';
import { RevenueIntelligenceReport } from '../types';
import { RevenueIntelligenceStrip } from '../components/ai/RevenueIntelligenceStrip';
import { CRM_DATA_CHANGED_EVENT } from '../services/api';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { ReportsChartsSection } from '../components/reports/ReportsChartsSection';
import { ReportsLeaderboardAndFunnel } from '../components/reports/ReportsLeaderboardAndFunnel';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { runWithStatusBarRefresh } from '../utils/refreshStatus';

const REPORT_PERIODS = ['This Week', 'This Month', 'This Quarter', 'Year to Date'] as const;
type ReportPeriodTab = (typeof REPORT_PERIODS)[number];

export const Reports: React.FC = () => {
  const { t } = useLanguage();
  const { hasPermission, currentOrg } = useAuth();
  const navigate = useNavigate();
  const [dateRange, setDateRange] = useState<ReportPeriodTab>('This Quarter');
  const [data, setData] = useState<ReportsData | null>(null);
  const [intelligence, setIntelligence] = useState<RevenueIntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const { showToast } = useToast();
  const requestIdRef = useRef(0);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setData(null);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  const fetchReports = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const [res, intelRes] = await Promise.all([
        reportsService.getReportsData(dateRange),
        aiService.getRevenueIntelligence().catch(() => null),
      ]);
      if (reqId !== requestIdRef.current) return;
      if (res.success && res.data) {
        setData(res.data);
      }
      if (intelRes?.success && intelRes.data) {
        setIntelligence(intelRes.data);
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error(err);
      showToast('Error loading analytics reports', 'error');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [dateRange, currentOrg?.id, showToast]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  useEffect(() => {
    const onDataChanged = () => {
      void fetchReports();
    };
    window.addEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
    return () => window.removeEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
  }, [fetchReports]);

  const handleExportSummary = async () => {
    setExporting(true);
    try {
      const filename = await reportsService.exportExecutiveReportCsv(dateRange, data);
      showToast(`Exported ${filename}`);
    } catch {
      showToast('Failed to export analytics CSV', 'error');
    } finally {
      setExporting(false);
    }
  };

  const summary = data?.summary;
  const quotaPct = Math.min(150, summary?.quotaAttainmentPercent ?? 0);

  return (
    <div
      style={{ zoom: 0.9 }}
      className="space-y-5 w-full min-w-0 pb-10"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {t('reports.title', 'Revenue & Pipeline Intelligence')}
            </h1>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-200 dark:border-blue-800 shrink-0">
              Analytics BI
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t(
              'reports.subtitle',
              'Executive quota attainment, channel attribution, pipeline analytics, and sales rep leaderboard.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {/* Period selector */}
          <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1 text-xs shadow-xs">
            {REPORT_PERIODS.map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setDateRange(period)}
                className={`px-2.5 py-1.5 rounded-lg transition-colors font-medium whitespace-nowrap cursor-pointer ${dateRange === period
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
              >
                {period}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void runWithStatusBarRefresh(fetchReports, 'Reports & Analytics')}
            className="p-2 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl shadow-xs transition-colors cursor-pointer"
            title="Refresh Analytics"
            aria-label="Refresh Analytics"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-500' : ''}`} aria-hidden="true" />
          </button>

          {hasPermission('reports.export') && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportSummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exporting ? 'Exporting...' : 'Export Report (CSV)'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Ribbon */}
      {loading && !data ? (
        <LoadingSkeleton count={4} type="cards" />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => navigate('/deals?stage=Won&view=table')}
            aria-label="Won Revenue: view closed won deals"
            className="text-left p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-md transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Won Revenue</span>
              <DollarSign className="w-4 h-4 text-emerald-500" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white mt-1 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
              ₹{summary?.wonRevenueLakhs ?? 0}L
            </p>
            <div className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1.5">
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{summary?.wonDealsCount ?? 0} deals closed won</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/deals')}
            aria-label="Active Pipeline: view deals pipeline"
            className="text-left p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-md transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Active Pipeline</span>
              <Layers className="w-4 h-4 text-blue-500" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white mt-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              ₹{summary?.totalPipelineLakhs ?? 0}L
            </p>
            <div className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 font-semibold mt-1.5">
              <span>
                {summary?.openDealsCount ?? 0} open • Wtd ₹{summary?.weightedPipelineLakhs ?? 0}L
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/deals?stage=Won&view=table')}
            aria-label="Win Conversion: view closed won deals"
            className="text-left p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-purple-300 dark:hover:border-purple-700 hover:shadow-md transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Win Conversion</span>
              <Target className="w-4 h-4 text-purple-500" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white mt-1 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors">
              {summary?.winRatePercent ?? 0}%
            </p>
            <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-1.5">
              <span>
                Won {summary?.wonDealsCount ?? 0} / Closed {(summary?.wonDealsCount ?? 0) + (summary?.lostDealsCount ?? 0)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/leads')}
            aria-label="Active Leads: view leads directory"
            className="text-left p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-amber-300 dark:hover:border-amber-700 hover:shadow-md transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Active Leads</span>
              <Calendar className="w-4 h-4 text-amber-500" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white mt-1 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
              {summary?.activeLeadsCount ?? 0}
            </p>
            <div className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1.5">
              <span>Avg deal size ₹{summary?.averageDealSizeLakhs ?? 0}L</span>
            </div>
          </button>
        </div>
      )}

      {/* Executive Revenue vs Quota Attainment Progress Card */}
      <button
        type="button"
        onClick={() => navigate('/deals?stage=Won&view=table')}
        aria-label="Revenue vs Executive Quota Attainment: view closed won deals"
        className="w-full text-left p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-md transition-all cursor-pointer"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Award className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Revenue vs Executive Quota Attainment ({dateRange})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Booked Closed Won revenue against period organizational quota target
              </p>
            </div>
          </div>

          <div className="flex items-baseline gap-2 font-mono">
            <span className="text-lg font-bold text-slate-900 dark:text-white">
              ₹{summary?.wonRevenueLakhs ?? 0}L
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / ₹{summary?.quotaTargetLakhs ?? 0}L target
            </span>
            <span
              className={`ml-1 text-xs font-bold px-2 py-0.5 rounded-full ${quotaPct >= 100
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                }`}
            >
              {summary?.quotaAttainmentPercent ?? 0}%
            </span>
          </div>
        </div>

        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${quotaPct >= 100
              ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
              : 'bg-gradient-to-r from-blue-600 to-indigo-500'
              }`}
            style={{ width: `${Math.min(100, quotaPct)}%` }}
          />
        </div>
      </button>

      {(data?.supportMetrics || data?.marketingMetrics) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data?.supportMetrics && hasPermission('tickets.read') && (
            <div
              onClick={() => navigate('/tickets')}
              className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition-colors shadow-xs space-y-2 cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 inline-flex items-center gap-1">
                  <span>Support &amp; Ticket Resolution</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                </h3>
                <span className="text-xs font-semibold text-emerald-600">
                  {data.supportMetrics.slaComplianceRate}% SLA Compliance
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-xs pt-1">
                <div>
                  <div className="text-slate-500">Total</div>
                  <div className="font-bold text-slate-900 dark:text-white">{data.supportMetrics.totalTickets}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/tickets?status=Open');
                  }}
                  className="text-left hover:underline cursor-pointer"
                >
                  <div className="text-slate-500">Open</div>
                  <div className="font-bold text-blue-600">{data.supportMetrics.openTickets}</div>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/tickets?status=Escalated');
                  }}
                  className="text-left hover:underline cursor-pointer"
                >
                  <div className="text-slate-500">Escalated</div>
                  <div className="font-bold text-amber-600">{data.supportMetrics.escalatedTickets}</div>
                </button>
                <div>
                  <div className="text-slate-500">Avg Resolution</div>
                  <div className="font-bold text-slate-900 dark:text-white">{data.supportMetrics.avgResolutionHours}h</div>
                </div>
              </div>
            </div>
          )}
          {data?.marketingMetrics && hasPermission('campaigns.read') && (
            <div
              onClick={() => navigate('/marketing')}
              className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-purple-400 transition-colors shadow-xs space-y-2 cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-purple-600 dark:group-hover:text-purple-400 inline-flex items-center gap-1">
                  <span>Marketing &amp; Segmentation</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                </h3>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/marketing?tab=campaigns');
                  }}
                  className="text-xs font-semibold text-purple-600 hover:underline cursor-pointer"
                >
                  {data.marketingMetrics.activeCampaigns} Active Campaigns
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/marketing?tab=segments');
                  }}
                  className="text-left hover:underline cursor-pointer"
                >
                  <div className="text-slate-500">Segments</div>
                  <div className="font-bold text-slate-900 dark:text-white">{data.marketingMetrics.totalSegments}</div>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/marketing?tab=segments');
                  }}
                  className="text-left hover:underline cursor-pointer"
                >
                  <div className="text-slate-500">Segmented Audience</div>
                  <div className="font-bold text-purple-600">{data.marketingMetrics.totalSegmentedAudience}</div>
                </button>
                <div>
                  <div className="text-slate-500">Campaign Conversions</div>
                  <div className="font-bold text-emerald-600">{data.marketingMetrics.totalCampaignConversions}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <RevenueIntelligenceStrip
        intelligence={intelligence}
        loading={loading}
        onNavigate={navigate}
      />

      <ReportsChartsSection data={data} onNavigate={navigate} />

      <ReportsLeaderboardAndFunnel
        data={data}
        dateRange={dateRange}
        onNavigate={navigate}
      />
    </div>
  );
};
