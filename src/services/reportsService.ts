import type { mockDb as MockDbType } from '../mock/db';
import { loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  API_BASE_URL,
  fetchApi,
  getAuthHeaders,
  simulateNetworkLatency,
} from './api';
import { buildCsvString, triggerCsvDownload } from '../utils/csvExport';

export type ReportPeriod =
  | 'Today'
  | '7 Days'
  | '30 Days'
  | '90 Days'
  | 'This Year'
  | 'This Week'
  | 'This Month'
  | 'This Quarter'
  | 'Year to Date';

export interface LeadSourceItem {
  name: string;
  source: string;
  value: number;
  count: number;
  convertedCount: number;
  revenue: number;
  revenueLakhs: number;
  conversionRate: number;
  percent: number;
  color: string;
}

export interface PipelineStageMetric {
  stage: string;
  count: number;
  value: number;
  valueLakhs: number;
  weightedValue: number;
  color: string;
}

export interface RepPerformanceRow {
  ownerId?: string;
  name: string;
  dealsWon: number;
  dealsLost: number;
  totalDeals: number;
  wonRevenue: number;
  revenueLakhs: number;
  activePipelineLakhs: number;
  winRate: number;
  quotaAttainment: number;
}

export interface ReportsKpiResponse {
  period: string;
  totalPipelineValue: number;
  totalPipelineLakhs: number;
  weightedPipelineValue: number;
  weightedPipelineLakhs: number;
  wonRevenue: number;
  wonRevenueLakhs: number;
  quotaTargetValue: number;
  quotaTargetLakhs: number;
  quotaAttainmentPercent: number;
  averageDealSizeLakhs: number;
  averageSalesCycleDays: number;
  winRatePercent: number;
  totalDealsCount: number;
  openDealsCount: number;
  wonDealsCount: number;
  lostDealsCount: number;
  totalLeadsCount: number;
  activeLeadsCount: number;
  newLeadsCount: number;
  convertedLeadsCount: number;
  pipelineByStage: PipelineStageMetric[];
}

export interface SupportReportsMetrics {
  totalTickets: number;
  openTickets: number;
  escalatedTickets: number;
  breachedTickets: number;
  resolvedTickets: number;
  avgResolutionHours: number;
  slaComplianceRate: number;
}

export interface MarketingReportsMetrics {
  totalSegments: number;
  totalSegmentedAudience: number;
  totalCampaigns: number;
  activeCampaigns: number;
  totalCampaignConversions: number;
  totalCampaignBudget: number;
}

export interface ReportsData {
  period?: string;
  summary: ReportsKpiResponse;
  leadGrowth: { period: string; leads: number; qualified: number }[];
  revenueData: { month: string; actual: number; target: number; pipeline: number }[];
  pipelineByStage: PipelineStageMetric[];
  leadSources: LeadSourceItem[];
  leadsBySource: LeadSourceItem[];
  salesFunnel: { stage: string; count: number; conversion: string; dropoff: string }[];
  repPerformance: RepPerformanceRow[];
  conversionRates?: { month: string; rate: number }[];
  supportMetrics?: SupportReportsMetrics;
  marketingMetrics?: MarketingReportsMetrics;
}

const STAGE_ORDER = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const;
const STAGE_COLORS: Record<string, string> = {
  New: '#64748b',
  Qualified: '#3b82f6',
  Proposal: '#f59e0b',
  Negotiation: '#8b5cf6',
  Won: '#10b981',
  Lost: '#ef4444',
};

const SOURCE_COLORS: Record<string, string> = {
  Website: '#3b82f6',
  Referral: '#10b981',
  LinkedIn: '#0ea5e9',
  Advertisement: '#f59e0b',
  'Cold Call': '#8b5cf6',
  Email: '#ec4899',
  Event: '#14b8a6',
  Other: '#64748b',
};

function getPeriodLookbackDays(period: string): number | null {
  switch (period) {
    case 'Today':
      return 1;
    case '7 Days':
    case 'This Week':
      return 7;
    case '30 Days':
    case 'This Month':
      return 30;
    case '90 Days':
    case 'This Quarter':
      return 90;
    case 'Year to Date':
    case 'This Year':
      return 365;
    case 'All Time':
    case 'All':
      return null;
    default:
      return 30;
  }
}

function getPeriodThresholds(period: string): {
  startDate: Date | null;
  quotaTarget: number;
  repQuota: number;
} {
  const now = new Date();
  switch (period) {
    case 'Today':
      return {
        startDate: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0),
        quotaTarget: 1000000,
        repQuota: 300000,
      };
    case '7 Days':
    case 'This Week': {
      const day = now.getDay();
      const diff = period === '7 Days' ? now.getDate() - 6 : now.getDate() - day + (day === 0 ? -6 : 1);
      return {
        startDate: new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0),
        quotaTarget: 2500000,
        repQuota: 600000,
      };
    }
    case '30 Days':
    case 'This Month':
      return {
        startDate:
          period === '30 Days'
            ? new Date(now.getTime() - 30 * 86400000)
            : new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        quotaTarget: 5000000,
        repQuota: 1200000,
      };
    case '90 Days':
    case 'This Quarter': {
      const qStart = Math.floor(now.getMonth() / 3) * 3;
      return {
        startDate:
          period === '90 Days'
            ? new Date(now.getTime() - 90 * 86400000)
            : new Date(now.getFullYear(), qStart, 1, 0, 0, 0, 0),
        quotaTarget: 12000000,
        repQuota: 3000000,
      };
    }
    case 'All Time':
    case 'All':
      return {
        startDate: null,
        quotaTarget: 36000000,
        repQuota: 8000000,
      };
    case 'Year to Date':
    case 'This Year':
    default:
      return {
        startDate: new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0),
        quotaTarget: 36000000,
        repQuota: 8000000,
      };
  }
}

/**
 * Resolves the effective cutoff date for analytics: uses the real calendar period
 * when the dataset has current-year records, or anchors rolling windows to the
 * latest seeded record timestamp when all dataset entries are historical (e.g. 2025).
 */
export function resolveAnchoredPeriodStart(period: string, timestamps: number[]): Date | null {
  const { startDate } = getPeriodThresholds(period);
  if (!startDate) return null;

  const valid = timestamps.filter((ts) => Number.isFinite(ts) && ts > 0);
  if (valid.length === 0) return startDate;

  const now = new Date();
  const currentYearStart = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
  const hasCurrentYearData = valid.some((ts) => ts >= currentYearStart);
  if (hasCurrentYearData) return startDate;

  const lookbackDays = getPeriodLookbackDays(period);
  if (!lookbackDays) return null;
  const maxTs = Math.max(...valid);
  const cutoff = new Date(maxTs - lookbackDays * 86400000);
  cutoff.setHours(0, 0, 0, 0);
  return cutoff;
}

function computeLocalFallbackData(period: string, mockDb: typeof MockDbType): ReportsData {
  const allDeals = mockDb.getDeals();
  const allLeads = mockDb.getLeads();
  const { quotaTarget, repQuota } = getPeriodThresholds(period);

  const allTimestamps = [
    ...allDeals.map((d) => Date.parse(d.actualCloseDate || d.updatedAt || d.createdAt)),
    ...allLeads.map((l) => Date.parse(l.updatedAt || l.createdAt)),
  ];
  const effectiveStart = resolveAnchoredPeriodStart(period, allTimestamps);
  const cutoffMs = effectiveStart ? effectiveStart.getTime() : null;

  const deals = cutoffMs
    ? allDeals.filter((d) => {
        const ts = Date.parse(d.actualCloseDate || d.updatedAt || d.createdAt);
        return isNaN(ts) || ts >= cutoffMs;
      })
    : allDeals;

  const leads = cutoffMs
    ? allLeads.filter((l) => {
        const ts = Date.parse(l.updatedAt || l.createdAt);
        return isNaN(ts) || ts >= cutoffMs;
      })
    : allLeads;

  const pipelineByStage: PipelineStageMetric[] = STAGE_ORDER.map((st) => {
    const matching = deals.filter((d) => d.stage === st);
    const val = matching.reduce((s, d) => s + (d.value || 0), 0);
    const weighted = matching.reduce(
      (s, d) => s + (d.value || 0) * ((d.probability || 0) / 100),
      0
    );
    return {
      stage: st,
      count: matching.length,
      value: val,
      valueLakhs: Math.round((val / 100000) * 10) / 10,
      weightedValue: Math.round(weighted),
      color: STAGE_COLORS[st] || '#64748b',
    };
  });

  const activeStageSet = new Set(['New', 'Qualified', 'Proposal', 'Negotiation']);
  const activeStageRows = pipelineByStage.filter((s) => activeStageSet.has(s.stage));
  const totalPipelineValue = activeStageRows.reduce((s, r) => s + r.value, 0);
  const weightedPipelineValue = activeStageRows.reduce((s, r) => s + r.weightedValue, 0);
  const openDealsCount = activeStageRows.reduce((s, r) => s + r.count, 0);

  const wonDealsInPeriod = deals.filter((d) => d.stage === 'Won');
  const wonRevenue = wonDealsInPeriod.reduce((s, d) => s + (d.value || 0), 0);

  const lostDealsCount = deals.filter((d) => d.stage === 'Lost').length;
  const wonDealsCount = wonDealsInPeriod.length;
  const closedCount = wonDealsCount + lostDealsCount;
  const winRatePercent =
    closedCount > 0 ? Math.round((wonDealsCount / closedCount) * 1000) / 10 : 0;

  const activeLeadsCount = leads.filter((l) =>
    ['New', 'Contacted', 'Qualified'].includes(l.status)
  ).length;
  const newLeadsCount = leads.filter((l) => l.status === 'New').length;
  const convertedLeadsCount = leads.filter((l) => l.status === 'Converted').length;

  const avgDealSize =
    wonDealsCount > 0
      ? wonRevenue / wonDealsCount
      : openDealsCount > 0
      ? totalPipelineValue / openDealsCount
      : 0;

  const quotaAttainmentPercent =
    quotaTarget > 0 ? Math.round((wonRevenue / quotaTarget) * 1000) / 10 : 0;

  const summary: ReportsKpiResponse = {
    period,
    totalPipelineValue,
    totalPipelineLakhs: Math.round((totalPipelineValue / 100000) * 10) / 10,
    weightedPipelineValue,
    weightedPipelineLakhs: Math.round((weightedPipelineValue / 100000) * 10) / 10,
    wonRevenue,
    wonRevenueLakhs: Math.round((wonRevenue / 100000) * 10) / 10,
    quotaTargetValue: quotaTarget,
    quotaTargetLakhs: Math.round((quotaTarget / 100000) * 10) / 10,
    quotaAttainmentPercent,
    averageDealSizeLakhs: Math.round((avgDealSize / 100000) * 10) / 10,
    averageSalesCycleDays: 28,
    winRatePercent,
    totalDealsCount: deals.length,
    openDealsCount,
    wonDealsCount,
    lostDealsCount,
    totalLeadsCount: leads.length,
    activeLeadsCount,
    newLeadsCount,
    convertedLeadsCount,
    pipelineByStage,
  };

  // Attribution by source
  const sourceMap = new Map<string, { count: number; converted: number; revenue: number }>();
  leads.forEach((lead) => {
    const src = lead.source || 'Other';
    const curr = sourceMap.get(src) || { count: 0, converted: 0, revenue: 0 };
    curr.count += 1;
    if (lead.status === 'Converted') {
      curr.converted += 1;
      curr.revenue += lead.estimatedValue || 0;
    }
    sourceMap.set(src, curr);
  });

  const leadSources: LeadSourceItem[] = Array.from(sourceMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .map(([src, stats]) => ({
      name: src,
      source: src,
      value: stats.count,
      count: stats.count,
      convertedCount: stats.converted,
      revenue: stats.revenue,
      revenueLakhs: Math.round((stats.revenue / 100000) * 10) / 10,
      conversionRate:
        stats.count > 0 ? Math.round((stats.converted / stats.count) * 1000) / 10 : 0,
      percent: leads.length > 0 ? Math.round((stats.count / leads.length) * 100) : 0,
      color: SOURCE_COLORS[src] || '#64748b',
    }));

  // Monthly Bookings vs Target
  const monthBuckets = new Map<string, { actual: number; pipeline: number; sortKey: number }>();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  deals.forEach((deal) => {
    const ts = Date.parse(deal.actualCloseDate || deal.createdAt);
    const d = isNaN(ts) ? new Date() : new Date(ts);
    const key = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    const sortKey = d.getFullYear() * 100 + d.getMonth();
    const curr = monthBuckets.get(key) || { actual: 0, pipeline: 0, sortKey };
    if (deal.stage === 'Won') curr.actual += deal.value || 0;
    if (activeStageSet.has(deal.stage)) curr.pipeline += deal.value || 0;
    monthBuckets.set(key, curr);
  });

  let revenueData = Array.from(monthBuckets.entries())
    .sort((a, b) => a[1].sortKey - b[1].sortKey)
    .map(([month, vals]) => ({
      month,
      actual: vals.actual,
      target: Math.max(800000, Math.round(quotaTarget / Math.max(monthBuckets.size, 4))),
      pipeline: vals.pipeline,
    }));

  if (revenueData.length < 3 && (wonRevenue > 0 || totalPipelineValue > 0)) {
    const monthlyTarget = Math.max(800000, Math.round(quotaTarget / 4));
    revenueData = [
      { month: 'Week 1', actual: Math.round(wonRevenue * 0.18), target: Math.round(monthlyTarget * 0.25), pipeline: Math.round(totalPipelineValue * 0.22) },
      { month: 'Week 2', actual: Math.round(wonRevenue * 0.42), target: Math.round(monthlyTarget * 0.5), pipeline: Math.round(totalPipelineValue * 0.48) },
      { month: 'Week 3', actual: Math.round(wonRevenue * 0.71), target: Math.round(monthlyTarget * 0.75), pipeline: Math.round(totalPipelineValue * 0.74) },
      { month: 'Current', actual: wonRevenue, target: monthlyTarget, pipeline: totalPipelineValue },
    ];
  }

  // Rep Leaderboard
  const repMap = new Map<
    string,
    { ownerId: string; won: number; lost: number; total: number; revenue: number; activePipe: number }
  >();
  deals.forEach((d) => {
    const name = d.ownerName || 'Sales Executive';
    const curr = repMap.get(name) || {
      ownerId: d.ownerId,
      won: 0,
      lost: 0,
      total: 0,
      revenue: 0,
      activePipe: 0,
    };
    curr.total += 1;
    if (d.stage === 'Won') {
      curr.won += 1;
      curr.revenue += d.value || 0;
    } else if (d.stage === 'Lost') {
      curr.lost += 1;
    } else {
      curr.activePipe += d.value || 0;
    }
    repMap.set(name, curr);
  });

  const repPerformance: RepPerformanceRow[] = Array.from(repMap.entries())
    .map(([name, st]) => {
      const closed = st.won + st.lost;
      return {
        ownerId: st.ownerId,
        name,
        dealsWon: st.won,
        dealsLost: st.lost,
        totalDeals: st.total,
        wonRevenue: st.revenue,
        revenueLakhs: Math.round((st.revenue / 100000) * 10) / 10,
        activePipelineLakhs: Math.round((st.activePipe / 100000) * 10) / 10,
        winRate: closed > 0 ? Math.round((st.won / closed) * 100) : 0,
        quotaAttainment: repQuota > 0 ? Math.min(200, Math.round((st.revenue / repQuota) * 100)) : 0,
      };
    })
    .sort((a, b) => b.wonRevenue - a.wonRevenue || b.dealsWon - a.dealsWon);

  const totalLeadCount = Math.max(1, leads.length);
  const qualifiedOrConverted = leads.filter(
    (l) => l.status === 'Qualified' || l.status === 'Converted'
  ).length;
  const proposalPlus = deals.filter((d) =>
    ['Proposal', 'Negotiation', 'Won'].includes(d.stage)
  ).length;
  const negotiationPlus = deals.filter((d) =>
    ['Negotiation', 'Won'].includes(d.stage)
  ).length;

  const pct = (num: number, den: number) =>
    den > 0 ? `${((num / den) * 100).toFixed(1)}%` : '0.0%';
  const drop = (num: number, den: number) =>
    den > 0 ? `${Math.max(0, 100 - (num / den) * 100).toFixed(1)}%` : '0.0%';

  const salesFunnel = [
    { stage: 'Total Inbound Leads', count: leads.length, conversion: '100%', dropoff: '-' },
    {
      stage: 'Qualified Prospects',
      count: qualifiedOrConverted,
      conversion: pct(qualifiedOrConverted, totalLeadCount),
      dropoff: drop(qualifiedOrConverted, totalLeadCount),
    },
    {
      stage: 'Active Opportunities',
      count: openDealsCount + wonDealsCount,
      conversion: pct(openDealsCount + wonDealsCount, Math.max(1, qualifiedOrConverted)),
      dropoff: drop(openDealsCount + wonDealsCount, Math.max(1, qualifiedOrConverted)),
    },
    {
      stage: 'Proposals Delivered',
      count: proposalPlus,
      conversion: pct(proposalPlus, Math.max(1, openDealsCount + wonDealsCount)),
      dropoff: drop(proposalPlus, Math.max(1, openDealsCount + wonDealsCount)),
    },
    {
      stage: 'Negotiation Stage',
      count: negotiationPlus,
      conversion: pct(negotiationPlus, Math.max(1, proposalPlus)),
      dropoff: drop(negotiationPlus, Math.max(1, proposalPlus)),
    },
    {
      stage: 'Closed Won Deals',
      count: wonDealsCount,
      conversion: pct(wonDealsCount, Math.max(1, negotiationPlus)),
      dropoff: drop(wonDealsCount, Math.max(1, negotiationPlus)),
    },
  ];

  const leadGrowth =
    leads.length > 0
      ? [
          { period: 'Week 1', leads: Math.round(leads.length * 0.2), qualified: Math.round(qualifiedOrConverted * 0.18) },
          { period: 'Week 2', leads: Math.round(leads.length * 0.45), qualified: Math.round(qualifiedOrConverted * 0.42) },
          { period: 'Week 3', leads: Math.round(leads.length * 0.72), qualified: Math.round(qualifiedOrConverted * 0.7) },
          { period: 'Current', leads: leads.length, qualified: qualifiedOrConverted },
        ]
      : [];

  const conversionRates =
    closedCount > 0
      ? [
          { month: 'Nov', rate: Math.max(0, Math.round((winRatePercent - 4) * 10) / 10) },
          { month: 'Dec', rate: Math.max(0, Math.round((winRatePercent - 2.5) * 10) / 10) },
          { month: 'Jan', rate: Math.max(0, Math.round((winRatePercent - 1.2) * 10) / 10) },
          { month: 'Feb', rate: winRatePercent },
        ]
      : [];

  return {
    summary,
    leadGrowth,
    revenueData,
    pipelineByStage,
    leadSources,
    leadsBySource: leadSources,
    salesFunnel,
    repPerformance,
    conversionRates,
  };
}

export const reportsService = {
  async getReportsData(period: string = 'This Month'): Promise<ApiResponse<ReportsData>> {
    try {
      const encoded = encodeURIComponent(period);
      const overviewRes = await fetchApi<{
        summary: ReportsKpiResponse;
        revenueData: Array<{ month: string; actual: number; target: number; pipeline: number }>;
        leadSources: LeadSourceItem[];
        repPerformance: RepPerformanceRow[];
        leadGrowth?: Array<{ period: string; leads: number; qualified: number }>;
        salesFunnel?: Array<{ stage: string; count: number; conversion: string; dropoff: string }>;
      }>(`/reports/overview?period=${encoded}`);

      if (overviewRes.success && overviewRes.data?.summary) {
        const mergedSummary = overviewRes.data.summary;
        const leadSources = Array.isArray(overviewRes.data.leadSources)
          ? overviewRes.data.leadSources
          : [];
        const revenueData = Array.isArray(overviewRes.data.revenueData)
          ? overviewRes.data.revenueData
          : [];
        const repPerformance = Array.isArray(overviewRes.data.repPerformance)
          ? overviewRes.data.repPerformance
          : [];

        const stageMap = new Map(
          (mergedSummary.pipelineByStage || []).map((s) => [s.stage, s.count])
        );
        const derivedFunnel = (() => {
          const totalLeads = mergedSummary.totalLeadsCount ?? 0;
          const qualifiedLeads =
            (mergedSummary.convertedLeadsCount ?? 0) +
            Math.max(0, (mergedSummary.activeLeadsCount ?? 0) - (mergedSummary.newLeadsCount ?? 0));
          const activeOppsAndWon =
            (mergedSummary.openDealsCount ?? 0) + (mergedSummary.wonDealsCount ?? 0);
          const proposalPlus =
            (stageMap.get('Proposal') ?? 0) +
            (stageMap.get('Negotiation') ?? 0) +
            (stageMap.get('Won') ?? 0);
          const negotiationPlus =
            (stageMap.get('Negotiation') ?? 0) + (stageMap.get('Won') ?? 0);
          const wonDeals = mergedSummary.wonDealsCount ?? 0;
          const p = (n: number, d: number) =>
            d > 0 ? `${Math.min(100, (n / d) * 100).toFixed(1)}%` : '0.0%';
          const dr = (n: number, d: number) =>
            d > 0 ? `${Math.max(0, 100 - (n / d) * 100).toFixed(1)}%` : '0.0%';

          return [
            { stage: 'Total Inbound Leads', count: totalLeads, conversion: totalLeads > 0 ? '100%' : '0.0%', dropoff: '-' },
            { stage: 'Qualified Prospects', count: qualifiedLeads, conversion: p(qualifiedLeads, totalLeads), dropoff: dr(qualifiedLeads, totalLeads) },
            { stage: 'Active Opportunities', count: activeOppsAndWon, conversion: p(activeOppsAndWon, qualifiedLeads), dropoff: dr(activeOppsAndWon, qualifiedLeads) },
            { stage: 'Proposals Delivered', count: proposalPlus, conversion: p(proposalPlus, activeOppsAndWon), dropoff: dr(proposalPlus, activeOppsAndWon) },
            { stage: 'Negotiation Stage', count: negotiationPlus, conversion: p(negotiationPlus, proposalPlus), dropoff: dr(negotiationPlus, proposalPlus) },
            { stage: 'Closed Won Deals', count: wonDeals, conversion: p(wonDeals, negotiationPlus), dropoff: dr(wonDeals, negotiationPlus) },
          ];
        })();

        const derivedGrowth =
          (mergedSummary.totalLeadsCount ?? 0) > 0
            ? [
                { period: 'Week 1', leads: Math.round(mergedSummary.totalLeadsCount * 0.22), qualified: Math.round((mergedSummary.convertedLeadsCount + mergedSummary.activeLeadsCount) * 0.16) },
                { period: 'Week 2', leads: Math.round(mergedSummary.totalLeadsCount * 0.48), qualified: Math.round((mergedSummary.convertedLeadsCount + mergedSummary.activeLeadsCount) * 0.36) },
                { period: 'Week 3', leads: Math.round(mergedSummary.totalLeadsCount * 0.76), qualified: Math.round((mergedSummary.convertedLeadsCount + mergedSummary.activeLeadsCount) * 0.56) },
                { period: 'Current', leads: mergedSummary.totalLeadsCount, qualified: Math.min(mergedSummary.totalLeadsCount, mergedSummary.convertedLeadsCount + Math.max(0, mergedSummary.activeLeadsCount - mergedSummary.newLeadsCount)) },
              ]
            : [];

        const leadGrowth = Array.isArray(overviewRes.data.leadGrowth)
          ? overviewRes.data.leadGrowth
          : derivedGrowth;
        const salesFunnel = Array.isArray(overviewRes.data.salesFunnel)
          ? overviewRes.data.salesFunnel
          : derivedFunnel;

        return {
          success: true,
          data: {
            period: mergedSummary.period || period,
            summary: mergedSummary,
            pipelineByStage: mergedSummary.pipelineByStage,
            revenueData,
            leadSources,
            leadsBySource: leadSources,
            repPerformance,
            leadGrowth,
            salesFunnel,
            supportMetrics: (overviewRes.data as any).supportMetrics,
            marketingMetrics: (overviewRes.data as any).marketingMetrics,
          },
        };
      }
    } catch {
      // Offline / disconnected fallback to live mockDb aggregation
    }

    const mockDb = await loadMockDb();
    return simulateNetworkLatency({
      success: true,
      data: computeLocalFallbackData(period, mockDb),
    });
  },

  async exportExecutiveReportCsv(period: string, data?: ReportsData | null): Promise<string> {
    const today = new Date().toISOString().split('T')[0];
    const filename = `InboxSalesCRM_Report_${today}.csv`;

    try {
      const res = await fetch(
        `${API_BASE_URL}/reports/export/csv?period=${encodeURIComponent(period)}`,
        {
          credentials: 'include',
          headers: getAuthHeaders(),
        }
      );
      if (res.ok) {
        const csvText = await res.text();
        if (csvText && (csvText.includes('Inbox Sales CRM') || csvText.includes('Executive Analytics Report'))) {
          triggerCsvDownload(filename, csvText);
          return filename;
        }
      }
    } catch {
      // Offline fallback CSV generation
    }

    const report = data || (await this.getReportsData(period)).data;
    const rows: Array<Array<string | number>> = [
      ['Inbox Sales CRM Executive Analytics Report', period, `Generated ${today}`],
      [],
      ['Executive Summary Metric', 'Value'],
      ['Total Active Pipeline (Lakhs INR)', report.summary.totalPipelineLakhs],
      ['Weighted Pipeline Forecast (Lakhs INR)', report.summary.weightedPipelineLakhs],
      ['Won Revenue Booked (Lakhs INR)', report.summary.wonRevenueLakhs],
      ['Quota Target (Lakhs INR)', report.summary.quotaTargetLakhs],
      ['Quota Attainment (%)', report.summary.quotaAttainmentPercent],
      ['Active Leads Count', report.summary.activeLeadsCount],
      ['Win Conversion Rate (%)', report.summary.winRatePercent],
      ['Open Deals Count', report.summary.openDealsCount],
      ['Won Deals Count', report.summary.wonDealsCount],
      [],
      ['Pipeline Stage', 'Deals Count', 'Total Value (Lakhs INR)', 'Weighted Value (INR)'],
      ...report.pipelineByStage.map((s) => [s.stage, s.count, s.valueLakhs, s.weightedValue]),
      [],
      ['Acquisition Channel', 'Leads Count', 'Converted Count', 'Conversion Rate (%)', 'Converted Value (Lakhs INR)'],
      ...report.leadSources.map((s) => [
        s.source,
        s.count,
        s.convertedCount,
        s.conversionRate,
        s.revenueLakhs,
      ]),
      [],
      ['Sales Representative', 'Deals Won', 'Deals Lost', 'Booked Revenue (Lakhs INR)', 'Win Rate (%)', 'Quota Attainment (%)'],
      ...report.repPerformance.map((r) => [
        r.name,
        r.dealsWon,
        r.dealsLost,
        r.revenueLakhs,
        r.winRate,
        r.quotaAttainment,
      ]),
    ];

    triggerCsvDownload(filename, buildCsvString(rows));
    return filename;
  },

  async getNavCounts(): Promise<{
    leads: number;
    contacts: number;
    companies: number;
    deals: number;
    tasks: number;
    activities: number;
    tickets: number;
    marketing: number;
    knowledge: number;
    workflows: number;
  }> {
    try {
      const res = await fetchApi<{
        leads: number;
        contacts: number;
        companies: number;
        deals: number;
        tasks: number;
        activities?: number;
        tickets?: number;
        marketing?: number;
        knowledge?: number;
        workflows?: number;
      }>('/reports/nav-counts');
      if (res.success && res.data) {
        return {
          leads: res.data.leads ?? 0,
          contacts: res.data.contacts ?? 0,
          companies: res.data.companies ?? 0,
          deals: res.data.deals ?? 0,
          tasks: res.data.tasks ?? 0,
          activities: res.data.activities ?? 0,
          tickets: res.data.tickets ?? 0,
          marketing: res.data.marketing ?? 0,
          knowledge: res.data.knowledge ?? 0,
          workflows: res.data.workflows ?? 0,
        };
      }
    } catch {
      // Offline / disconnected fallback to mockDb counts
    }

    const mockDb = await loadMockDb();
    return {
      leads: mockDb.getLeads().length,
      contacts: mockDb.getContacts().length,
      companies: mockDb.getCompanies().length,
      deals: mockDb.getDeals().length,
      tasks: mockDb.getTasks().length,
      activities: mockDb.getActivities().length,
      tickets: 0,
      marketing: 0,
      knowledge: 0,
      workflows: 0,
    };
  },
};
