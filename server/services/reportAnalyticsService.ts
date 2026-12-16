import { getDb } from '../db/connection';
import { getOrgIds } from '../utils/activityLogger';
import { escapeCsvCell } from '../utils/csv';
import {
  getSupportAndMarketingSummary,
  listKnowledgeArticles,
  listWorkflows,
} from './enterpriseService';

export const STAGE_ORDER = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const;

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

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface PeriodConfig {
  label: string;
  startDate: Date | null;
  quotaAmount: number;
  repQuotaAmount: number;
}

export function getPeriodConfig(periodParam?: unknown): PeriodConfig {
  const period = typeof periodParam === 'string' ? periodParam : 'This Month';
  const now = new Date();

  switch (period) {
    case 'Today':
      return {
        label: 'Today',
        startDate: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0),
        quotaAmount: 1000000,
        repQuotaAmount: 300000,
      };
    case '7 Days':
    case 'This Week': {
      const day = now.getDay();
      const diff = period === '7 Days' ? now.getDate() - 6 : now.getDate() - day + (day === 0 ? -6 : 1);
      return {
        label: period,
        startDate: new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0),
        quotaAmount: 2500000,
        repQuotaAmount: 600000,
      };
    }
    case '30 Days':
    case 'This Month':
      return {
        label: period,
        startDate:
          period === '30 Days'
            ? new Date(now.getTime() - 30 * 86400000)
            : new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        quotaAmount: 5000000,
        repQuotaAmount: 1200000,
      };
    case '90 Days':
    case 'This Quarter': {
      const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3;
      return {
        label: period,
        startDate:
          period === '90 Days'
            ? new Date(now.getTime() - 90 * 86400000)
            : new Date(now.getFullYear(), quarterStartMonth, 1, 0, 0, 0, 0),
        quotaAmount: 12000000,
        repQuotaAmount: 3000000,
      };
    }
    case 'Year to Date':
    case 'This Year':
      return {
        label: period,
        startDate: new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0),
        quotaAmount: 36000000,
        repQuotaAmount: 8000000,
      };
    case 'All Time':
    case 'All':
      return {
        label: period,
        startDate: null,
        quotaAmount: 36000000,
        repQuotaAmount: 8000000,
      };
    default:
      return {
        label: 'This Month',
        startDate: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        quotaAmount: 5000000,
        repQuotaAmount: 1200000,
      };
  }
}

function getPeriodLookbackDays(label: string): number | null {
  switch (label) {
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

const EFFECTIVE_START_CTE = `
  bounds AS (
    SELECT CASE
      WHEN $2::timestamptz IS NULL THEN NULL::timestamptz
      WHEN $3::int IS NULL THEN $2::timestamptz
      ELSE (
        WITH mx AS (
          SELECT GREATEST(
            (SELECT MAX(COALESCE(updated_at, created_at)) FROM deals WHERE organization_id = ANY($1::text[])),
            (SELECT MAX(created_at) FROM leads WHERE organization_id = ANY($1::text[]) AND is_deleted = false)
          ) AS ts
        )
        SELECT CASE
          WHEN mx.ts IS NULL OR mx.ts >= $4::timestamptz THEN $2::timestamptz
          ELSE mx.ts - ($3::int * INTERVAL '1 day')
        END
        FROM mx
      )
    END AS eff_start
  )
`;

function getPeriodBoundParams(periodCfg: PeriodConfig): [Date | null, number | null, Date] {
  const currentYearStart = new Date(new Date().getFullYear(), 0, 1, 0, 0, 0, 0);
  if (!periodCfg.startDate) {
    return [null, null, currentYearStart];
  }
  return [periodCfg.startDate, getPeriodLookbackDays(periodCfg.label), currentYearStart];
}

export async function getNavCounts(orgId?: string): Promise<{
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
  const orgIds = getOrgIds(orgId);
  const [rows, entSummary, kbRows, wfRows] = await Promise.all([
    getDb().$queryRawUnsafe<
      Array<{ leads: number; contacts: number; companies: number; deals: number; tasks: number; activities: number }>
    >(
      `SELECT
         (SELECT COUNT(*)::int FROM leads WHERE organization_id = ANY($1::text[]) AND is_deleted = false) AS leads,
         (SELECT COUNT(*)::int FROM contacts WHERE organization_id = ANY($1::text[])) AS contacts,
         (SELECT COUNT(*)::int FROM companies WHERE organization_id = ANY($1::text[])) AS companies,
         (SELECT COUNT(*)::int FROM deals WHERE organization_id = ANY($1::text[])) AS deals,
         (SELECT COUNT(*)::int FROM tasks WHERE organization_id = ANY($1::text[])) AS tasks,
         (SELECT COUNT(*)::int FROM activities WHERE organization_id = ANY($1::text[])) AS activities`,
      orgIds
    ),
    getSupportAndMarketingSummary(orgId).catch(() => null),
    listKnowledgeArticles(orgId).catch(() => []),
    listWorkflows(orgId).catch(() => []),
  ]);
  const row = rows[0];
  return {
    leads: Number(row?.leads) || 0,
    contacts: Number(row?.contacts) || 0,
    companies: Number(row?.companies) || 0,
    deals: Number(row?.deals) || 0,
    tasks: Number(row?.tasks) || 0,
    activities: Number(row?.activities) || 0,
    tickets: Number(entSummary?.support?.totalTickets) || 0,
    marketing: Number(entSummary?.marketing?.totalCampaigns) || 0,
    knowledge: kbRows.length,
    workflows: wfRows.length,
  };
}

async function resolveEffectivePeriodStart(orgIds: string[], periodCfg: PeriodConfig): Promise<Date | null> {
  if (!periodCfg.startDate) return null;
  const lookbackDays = getPeriodLookbackDays(periodCfg.label);
  if (lookbackDays === null) return null;

  const rows = await getDb().$queryRawUnsafe<Array<{ latest_ts: Date | null }>>(
    `SELECT GREATEST(
       (SELECT MAX(COALESCE(updated_at, created_at)) FROM deals WHERE organization_id = ANY($1::text[])),
       (SELECT MAX(created_at) FROM leads WHERE organization_id = ANY($1::text[]) AND is_deleted = false)
     ) AS latest_ts`,
    orgIds
  );
  const latestRaw = rows[0]?.latest_ts;
  if (!latestRaw) return periodCfg.startDate;
  const latest = new Date(latestRaw);
  const currentYearStart = new Date(new Date().getFullYear(), 0, 1, 0, 0, 0, 0);
  if (Number.isNaN(latest.getTime()) || latest >= currentYearStart) {
    return periodCfg.startDate;
  }

  return new Date(latest.getTime() - lookbackDays * 86400000);
}

export { escapeCsvCell };

interface DealStageAggRow {
  stage: string;
  count: number;
  value: number;
  weighted_value: number;
  period_won_value: number;
  period_won_count: number;
}

interface LeadSummaryAggRow {
  total_leads: number;
  active_leads: number;
  new_leads: number;
  converted_leads: number;
  qualified_or_converted: number;
}

async function fetchDealStageAggregates(orgIds: string[], periodStart: Date | null): Promise<DealStageAggRow[]> {
  return getDb().$queryRawUnsafe<DealStageAggRow[]>(
    `SELECT
       stage,
       COUNT(*)::int AS count,
       COALESCE(SUM(COALESCE(value, 0)), 0)::double precision AS value,
       COALESCE(SUM(COALESCE(value, 0) * COALESCE(probability, 0) / 100.0), 0)::double precision AS weighted_value,
       COALESCE(SUM(CASE WHEN stage = 'Won' THEN COALESCE(value, 0) ELSE 0 END), 0)::double precision AS period_won_value,
       COUNT(*) FILTER (WHERE stage = 'Won')::int AS period_won_count
     FROM deals
     WHERE organization_id = ANY($1::text[])
       AND ($2::timestamptz IS NULL OR COALESCE(updated_at, created_at) >= $2::timestamptz)
     GROUP BY stage`,
    orgIds,
    periodStart
  );
}

async function fetchLeadSummaryAggregates(orgIds: string[], periodStart: Date | null): Promise<LeadSummaryAggRow> {
  const rows = await getDb().$queryRawUnsafe<LeadSummaryAggRow[]>(
    `SELECT
       COUNT(*)::int AS total_leads,
       COUNT(*) FILTER (WHERE status IN ('New', 'Contacted', 'Qualified'))::int AS active_leads,
       COUNT(*) FILTER (WHERE status = 'New')::int AS new_leads,
       COUNT(*) FILTER (WHERE status = 'Converted')::int AS converted_leads,
       COUNT(*) FILTER (WHERE status IN ('Qualified', 'Converted'))::int AS qualified_or_converted
     FROM leads
     WHERE organization_id = ANY($1::text[])
       AND is_deleted = false
       AND ($2::timestamptz IS NULL OR COALESCE(created_at, NOW()) >= $2::timestamptz)`,
    orgIds,
    periodStart
  );
  return (
    rows[0] || {
      total_leads: 0,
      active_leads: 0,
      new_leads: 0,
      converted_leads: 0,
      qualified_or_converted: 0,
    }
  );
}

function buildSummaryFromAggregates(
  dealStageRows: DealStageAggRow[],
  leadAgg: LeadSummaryAggRow,
  periodCfg: PeriodConfig
) {
  const stageMap = new Map<string, { count: number; value: number; weightedValue: number }>();
  let periodWonRevenue = 0;
  let periodWonCount = 0;

  for (const r of dealStageRows) {
    stageMap.set(r.stage, {
      count: Number(r.count) || 0,
      value: Number(r.value) || 0,
      weightedValue: Number(r.weighted_value) || 0,
    });
    periodWonRevenue += Number(r.period_won_value) || 0;
    periodWonCount += Number(r.period_won_count) || 0;
  }

  const pipelineByStage = STAGE_ORDER.map((stage) => {
    const row = stageMap.get(stage) || { count: 0, value: 0, weightedValue: 0 };
    return {
      stage,
      count: row.count,
      value: row.value,
      valueLakhs: Math.round((row.value / 100000) * 10) / 10,
      weightedValue: Math.round(row.weightedValue),
      color: STAGE_COLORS[stage] || '#64748b',
    };
  });

  const activeStages = ['New', 'Qualified', 'Proposal', 'Negotiation'];
  const activeStats = pipelineByStage.filter((s) => activeStages.includes(s.stage));
  const totalPipelineValue = activeStats.reduce((sum, s) => sum + s.value, 0);
  const weightedPipelineValue = activeStats.reduce((sum, s) => sum + s.weightedValue, 0);
  const openDealsCount = activeStats.reduce((sum, s) => sum + s.count, 0);

  const wonRow = stageMap.get('Won') || { count: 0, value: 0, weightedValue: 0 };
  const lostRow = stageMap.get('Lost') || { count: 0, value: 0, weightedValue: 0 };

  const totalWonRevenue = periodWonCount > 0 ? periodWonRevenue : wonRow.value;
  const totalWonCount = periodWonCount > 0 ? periodWonCount : wonRow.count;
  const totalDealsCount = pipelineByStage.reduce((sum, s) => sum + s.count, 0);
  const closedCount = wonRow.count + lostRow.count;
  const winRatePercent =
    closedCount > 0 ? Math.round((wonRow.count / closedCount) * 1000) / 10 : 0;

  const averageDealSize =
    totalWonCount > 0
      ? totalWonRevenue / totalWonCount
      : openDealsCount > 0
      ? totalPipelineValue / openDealsCount
      : 0;

  const quotaAttainmentPercent =
    periodCfg.quotaAmount > 0
      ? Math.round((totalWonRevenue / periodCfg.quotaAmount) * 1000) / 10
      : 0;

  return {
    period: periodCfg.label,
    totalPipelineValue,
    totalPipelineLakhs: Math.round((totalPipelineValue / 100000) * 10) / 10,
    weightedPipelineValue,
    weightedPipelineLakhs: Math.round((weightedPipelineValue / 100000) * 10) / 10,
    wonRevenue: totalWonRevenue,
    wonRevenueLakhs: Math.round((totalWonRevenue / 100000) * 10) / 10,
    quotaTargetValue: periodCfg.quotaAmount,
    quotaTargetLakhs: Math.round((periodCfg.quotaAmount / 100000) * 10) / 10,
    quotaAttainmentPercent,
    averageDealSizeLakhs: Math.round((averageDealSize / 100000) * 10) / 10,
    averageSalesCycleDays: 28,
    winRatePercent,
    totalDealsCount,
    openDealsCount,
    wonDealsCount: wonRow.count,
    lostDealsCount: lostRow.count,
    totalLeadsCount: Number(leadAgg.total_leads) || 0,
    activeLeadsCount: Number(leadAgg.active_leads) || 0,
    newLeadsCount: Number(leadAgg.new_leads) || 0,
    convertedLeadsCount: Number(leadAgg.converted_leads) || 0,
    pipelineByStage,
  };
}

function buildSalesFunnelFromAggregates(
  dealStageRows: DealStageAggRow[],
  leadAgg: LeadSummaryAggRow
) {
  const stageCounts = new Map<string, number>();
  for (const r of dealStageRows) {
    stageCounts.set(r.stage, Number(r.count) || 0);
  }
  const getCount = (stage: string) => stageCounts.get(stage) || 0;

  const totalLeads = Number(leadAgg.total_leads) || 0;
  const qualifiedOrConverted = Number(leadAgg.qualified_or_converted) || 0;
  const wonDeals = getCount('Won');
  const negotiationPlus = getCount('Negotiation') + wonDeals;
  const proposalPlus = getCount('Proposal') + negotiationPlus;
  const activeOppsAndWon = getCount('New') + getCount('Qualified') + proposalPlus;

  const pct = (num: number, den: number) =>
    den > 0 ? `${Math.min(100, (num / den) * 100).toFixed(1)}%` : '0.0%';
  const drop = (num: number, den: number) =>
    den > 0 ? `${Math.max(0, 100 - (num / den) * 100).toFixed(1)}%` : '0.0%';

  return [
    {
      stage: 'Total Inbound Leads',
      count: totalLeads,
      conversion: totalLeads > 0 ? '100%' : '0.0%',
      dropoff: '-',
    },
    {
      stage: 'Qualified Prospects',
      count: qualifiedOrConverted,
      conversion: pct(qualifiedOrConverted, totalLeads),
      dropoff: drop(qualifiedOrConverted, totalLeads),
    },
    {
      stage: 'Active Opportunities',
      count: activeOppsAndWon,
      conversion: pct(activeOppsAndWon, qualifiedOrConverted),
      dropoff: drop(activeOppsAndWon, qualifiedOrConverted),
    },
    {
      stage: 'Proposals Delivered',
      count: proposalPlus,
      conversion: pct(proposalPlus, activeOppsAndWon),
      dropoff: drop(proposalPlus, activeOppsAndWon),
    },
    {
      stage: 'Negotiation Stage',
      count: negotiationPlus,
      conversion: pct(negotiationPlus, proposalPlus),
      dropoff: drop(negotiationPlus, proposalPlus),
    },
    {
      stage: 'Closed Won Deals',
      count: wonDeals,
      conversion: pct(wonDeals, negotiationPlus),
      dropoff: drop(wonDeals, negotiationPlus),
    },
  ];
}

export async function computeAggregatedKpis(orgId?: string, periodParam?: unknown) {
  const periodCfg = getPeriodConfig(periodParam);
  const orgIds = getOrgIds(orgId);
  const [rawStart, lookbackDays, yearStart] = getPeriodBoundParams(periodCfg);

  const rows = await getDb().$queryRawUnsafe<
    Array<{ deal_stages: DealStageAggRow[] | null; lead_agg: LeadSummaryAggRow | null }>
  >(
    `WITH ${EFFECTIVE_START_CTE},
     deal_agg AS (
       SELECT
         d.stage,
         COUNT(*)::int AS count,
         COALESCE(SUM(COALESCE(d.value, 0)), 0)::double precision AS value,
         COALESCE(SUM(COALESCE(d.value, 0) * COALESCE(d.probability, 0) / 100.0), 0)::double precision AS weighted_value,
         COALESCE(SUM(CASE WHEN d.stage = 'Won' THEN COALESCE(d.value, 0) ELSE 0 END), 0)::double precision AS period_won_value,
         COUNT(*) FILTER (WHERE d.stage = 'Won')::int AS period_won_count
       FROM deals d, bounds b
       WHERE d.organization_id = ANY($1::text[])
         AND (b.eff_start IS NULL OR COALESCE(d.updated_at, d.created_at) >= b.eff_start)
       GROUP BY d.stage
     ),
     lead_agg AS (
       SELECT
         COUNT(*)::int AS total_leads,
         COUNT(*) FILTER (WHERE l.status IN ('New', 'Contacted', 'Qualified'))::int AS active_leads,
         COUNT(*) FILTER (WHERE l.status = 'New')::int AS new_leads,
         COUNT(*) FILTER (WHERE l.status = 'Converted')::int AS converted_leads,
         COUNT(*) FILTER (WHERE l.status IN ('Qualified', 'Converted'))::int AS qualified_or_converted
       FROM leads l, bounds b
       WHERE l.organization_id = ANY($1::text[])
         AND l.is_deleted = false
         AND (b.eff_start IS NULL OR COALESCE(l.created_at, NOW()) >= b.eff_start)
     )
     SELECT
       COALESCE((SELECT json_agg(row_to_json(deal_agg)) FROM deal_agg), '[]'::json) AS deal_stages,
       (SELECT row_to_json(lead_agg) FROM lead_agg) AS lead_agg`,
    orgIds,
    rawStart,
    lookbackDays,
    yearStart
  );

  const dealStageRows: DealStageAggRow[] = Array.isArray(rows[0]?.deal_stages) ? rows[0].deal_stages : [];
  const leadAgg: LeadSummaryAggRow = rows[0]?.lead_agg || {
    total_leads: 0,
    active_leads: 0,
    new_leads: 0,
    converted_leads: 0,
    qualified_or_converted: 0,
  };
  return buildSummaryFromAggregates(dealStageRows, leadAgg, periodCfg);
}

export async function computeBookingsVsTarget(orgId?: string, periodParam?: unknown) {
  const periodCfg = getPeriodConfig(periodParam);
  const orgIds = getOrgIds(orgId);
  const [rawStart, lookbackDays, yearStart] = getPeriodBoundParams(periodCfg);
  const rows = await getDb().$queryRawUnsafe<
    Array<{ year: number; month: number; actual: number; pipeline: number }>
  >(
    `WITH ${EFFECTIVE_START_CTE}
     SELECT
       EXTRACT(YEAR FROM (COALESCE(d.updated_at, d.created_at, NOW()) AT TIME ZONE 'UTC'))::int AS year,
       EXTRACT(MONTH FROM (COALESCE(d.updated_at, d.created_at, NOW()) AT TIME ZONE 'UTC'))::int AS month,
       COALESCE(SUM(CASE WHEN d.stage = 'Won' THEN COALESCE(d.value, 0) ELSE 0 END), 0)::double precision AS actual,
       COALESCE(SUM(CASE WHEN d.stage IN ('New', 'Qualified', 'Proposal', 'Negotiation') THEN COALESCE(d.value, 0) ELSE 0 END), 0)::double precision AS pipeline
     FROM deals d, bounds b
     WHERE d.organization_id = ANY($1::text[])
       AND (b.eff_start IS NULL OR COALESCE(d.updated_at, d.created_at) >= b.eff_start)
     GROUP BY 1, 2
     ORDER BY 1 ASC, 2 ASC`,
    orgIds,
    rawStart,
    lookbackDays,
    yearStart
  );

  if (rows.length === 0) return [];
  const monthlyTarget = Math.max(800000, Math.round(periodCfg.quotaAmount / Math.max(rows.length, 4)));
  return rows.map((r) => ({
    month: `${MONTH_NAMES[(Number(r.month) - 1) % 12]} ${String(r.year).slice(-2)}`,
    actual: Number(r.actual) || 0,
    target: monthlyTarget,
    pipeline: Number(r.pipeline) || 0,
  }));
}

interface RawAttributionRow {
  source: string;
  period_count: number;
  period_converted: number;
  period_revenue: number;
  all_count: number;
  all_converted: number;
  all_revenue: number;
}

function formatAttributionRows(rows: RawAttributionRow[]) {
  const activeStats = rows
    .map((r) => ({
      source: r.source,
      count: Number(r.period_count) || 0,
      convertedCount: Number(r.period_converted) || 0,
      revenue: Number(r.period_revenue) || 0,
    }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);

  const totalCount = activeStats.reduce((sum, s) => sum + s.count, 0);
  return activeStats.map((stats) => ({
    name: stats.source,
    source: stats.source,
    value: stats.count,
    count: stats.count,
    convertedCount: stats.convertedCount,
    revenue: stats.revenue,
    revenueLakhs: Math.round((stats.revenue / 100000) * 10) / 10,
    conversionRate: stats.count > 0 ? Math.round((stats.convertedCount / stats.count) * 1000) / 10 : 0,
    percent: totalCount > 0 ? Math.round((stats.count / totalCount) * 100) : 0,
    color: SOURCE_COLORS[stats.source] || '#64748b',
  }));
}

export async function computeAttribution(orgId?: string, periodParam?: unknown) {
  const periodCfg = getPeriodConfig(periodParam);
  const orgIds = getOrgIds(orgId);
  const [rawStart, lookbackDays, yearStart] = getPeriodBoundParams(periodCfg);
  const rows = await getDb().$queryRawUnsafe<RawAttributionRow[]>(
    `WITH ${EFFECTIVE_START_CTE}
     SELECT
       COALESCE(NULLIF(l.source, ''), 'Other') AS source,
       COUNT(*) FILTER (WHERE b.eff_start IS NULL OR COALESCE(l.created_at, NOW()) >= b.eff_start)::int AS period_count,
       COUNT(*) FILTER (WHERE l.status = 'Converted' AND (b.eff_start IS NULL OR COALESCE(l.created_at, NOW()) >= b.eff_start))::int AS period_converted,
       COALESCE(SUM(CASE WHEN l.status = 'Converted' AND (b.eff_start IS NULL OR COALESCE(l.created_at, NOW()) >= b.eff_start) THEN COALESCE(l.estimated_value, 0) ELSE 0 END), 0)::double precision AS period_revenue,
       COUNT(*)::int AS all_count,
       COUNT(*) FILTER (WHERE l.status = 'Converted')::int AS all_converted,
       COALESCE(SUM(CASE WHEN l.status = 'Converted' THEN COALESCE(l.estimated_value, 0) ELSE 0 END), 0)::double precision AS all_revenue
     FROM leads l, bounds b
     WHERE l.organization_id = ANY($1::text[]) AND l.is_deleted = false
     GROUP BY 1`,
    orgIds,
    rawStart,
    lookbackDays,
    yearStart
  );

  return formatAttributionRows(rows);
}

interface RawRepRow {
  owner_id: string;
  name: string;
  deals_won: number;
  deals_lost: number;
  total_deals: number;
  won_revenue: number;
  active_pipeline: number;
}

function formatLeaderboardRows(rows: RawRepRow[], repQuotaAmount: number) {
  return rows.map((rep) => {
    const dealsWon = Number(rep.deals_won) || 0;
    const dealsLost = Number(rep.deals_lost) || 0;
    const wonRevenue = Number(rep.won_revenue) || 0;
    const activePipeline = Number(rep.active_pipeline) || 0;
    const closed = dealsWon + dealsLost;
    const winRate = closed > 0 ? Math.round((dealsWon / closed) * 100) : 0;
    const quotaAttainment =
      repQuotaAmount > 0 ? Math.min(200, Math.round((wonRevenue / repQuotaAmount) * 100)) : 0;

    return {
      ownerId: rep.owner_id,
      name: rep.name,
      dealsWon,
      dealsLost,
      totalDeals: Number(rep.total_deals) || 0,
      wonRevenue,
      revenueLakhs: Math.round((wonRevenue / 100000) * 10) / 10,
      activePipelineLakhs: Math.round((activePipeline / 100000) * 10) / 10,
      winRate,
      quotaAttainment,
    };
  });
}

export async function computeLeaderboard(orgId?: string, periodParam?: unknown) {
  const periodCfg = getPeriodConfig(periodParam);
  const orgIds = getOrgIds(orgId);
  const [rawStart, lookbackDays, yearStart] = getPeriodBoundParams(periodCfg);
  const rows = await getDb().$queryRawUnsafe<RawRepRow[]>(
    `WITH ${EFFECTIVE_START_CTE}
     SELECT
       COALESCE(NULLIF(d.owner_id, ''), 'usr_1') AS owner_id,
       COALESCE(NULLIF(d.owner_name, ''), 'Sales Executive') AS name,
       COUNT(*) FILTER (WHERE d.stage = 'Won')::int AS deals_won,
       COUNT(*) FILTER (WHERE d.stage = 'Lost')::int AS deals_lost,
       COUNT(*)::int AS total_deals,
       COALESCE(SUM(CASE WHEN d.stage = 'Won' THEN COALESCE(d.value, 0) ELSE 0 END), 0)::double precision AS won_revenue,
       COALESCE(SUM(CASE WHEN d.stage IN ('New', 'Qualified', 'Proposal', 'Negotiation') THEN COALESCE(d.value, 0) ELSE 0 END), 0)::double precision AS active_pipeline
     FROM deals d, bounds b
     WHERE d.organization_id = ANY($1::text[])
       AND (b.eff_start IS NULL OR COALESCE(d.updated_at, d.created_at) >= b.eff_start)
     GROUP BY 1, 2
     ORDER BY won_revenue DESC, deals_won DESC`,
    orgIds,
    rawStart,
    lookbackDays,
    yearStart
  );

  return formatLeaderboardRows(rows, periodCfg.repQuotaAmount);
}

export async function getReportsOverview(orgId?: string, periodParam?: unknown) {
  const periodCfg = getPeriodConfig(periodParam);
  const orgIds = getOrgIds(orgId);
  const [rawStart, lookbackDays, yearStart] = getPeriodBoundParams(periodCfg);
  const prisma = getDb();

  const isDailyGranularity =
    periodCfg.label === 'Today' ||
    periodCfg.label === '7 Days' ||
    periodCfg.label === 'This Week' ||
    periodCfg.label === '30 Days' ||
    periodCfg.label === 'This Month';

  const [dealAggRows, leadAggRows] = await Promise.all([
    prisma.$queryRawUnsafe<
      Array<{
        kind: string;
        k1: string;
        k2: string | null;
        c1: number;
        c2: number;
        c3: number;
        v1: number;
        v2: number;
        v3: number;
      }>
    >(
      `WITH ${EFFECTIVE_START_CTE},
       scoped_deals AS (
         SELECT
           stage,
           COALESCE(value, 0)::double precision AS val,
           COALESCE(probability, 0)::double precision AS prob,
           COALESCE(NULLIF(owner_id, ''), 'usr_1') AS owner_id,
           COALESCE(NULLIF(owner_name, ''), 'Sales Executive') AS owner_name,
           (COALESCE(updated_at, created_at, NOW()) AT TIME ZONE 'UTC') AS created_utc,
           updated_at
         FROM deals, bounds
         WHERE organization_id = ANY($1::text[])
           AND (bounds.eff_start IS NULL OR COALESCE(updated_at, created_at) >= bounds.eff_start)
       )
       SELECT
         'stage'::text AS kind,
         stage AS k1,
         NULL::text AS k2,
         COUNT(*)::int AS c1,
         COUNT(*) FILTER (WHERE stage = 'Won')::int AS c2,
         0::int AS c3,
         COALESCE(SUM(val), 0)::double precision AS v1,
         COALESCE(SUM(val * prob / 100.0), 0)::double precision AS v2,
         COALESCE(SUM(CASE WHEN stage = 'Won' THEN val ELSE 0 END), 0)::double precision AS v3
       FROM scoped_deals
       GROUP BY stage
       UNION ALL
       SELECT
         'booking'::text AS kind,
         EXTRACT(YEAR FROM created_utc)::int::text AS k1,
         EXTRACT(MONTH FROM created_utc)::int::text AS k2,
         0::int AS c1,
         0::int AS c2,
         0::int AS c3,
         COALESCE(SUM(CASE WHEN stage = 'Won' THEN val ELSE 0 END), 0)::double precision AS v1,
         COALESCE(SUM(CASE WHEN stage IN ('New', 'Qualified', 'Proposal', 'Negotiation') THEN val ELSE 0 END), 0)::double precision AS v2,
         0::double precision AS v3
       FROM scoped_deals
       GROUP BY EXTRACT(YEAR FROM created_utc), EXTRACT(MONTH FROM created_utc)
       UNION ALL
       SELECT
         'rep'::text AS kind,
         owner_id AS k1,
         owner_name AS k2,
         COUNT(*)::int AS c1,
         COUNT(*) FILTER (WHERE stage = 'Won')::int AS c2,
         COUNT(*) FILTER (WHERE stage = 'Lost')::int AS c3,
         COALESCE(SUM(CASE WHEN stage = 'Won' THEN val ELSE 0 END), 0)::double precision AS v1,
         COALESCE(SUM(CASE WHEN stage IN ('New', 'Qualified', 'Proposal', 'Negotiation') THEN val ELSE 0 END), 0)::double precision AS v2,
         0::double precision AS v3
       FROM scoped_deals
       GROUP BY owner_id, owner_name`,
      orgIds,
      rawStart,
      lookbackDays,
      yearStart
    ),
    prisma.$queryRawUnsafe<
      Array<{
        kind: string;
        k1: string | null;
        n1: number;
        n2: number;
        n3: number;
        n4: number;
        n5: number;
        v1: number;
        v2: number;
      }>
    >(
      `WITH ${EFFECTIVE_START_CTE},
       scoped_leads AS (
         SELECT
           status,
           COALESCE(NULLIF(source, ''), 'Other') AS source,
           COALESCE(estimated_value, 0)::double precision AS est_val,
           created_at,
           (COALESCE(created_at, NOW()) AT TIME ZONE 'UTC') AS created_utc
         FROM leads, bounds
         WHERE organization_id = ANY($1::text[])
           AND is_deleted = false
           AND (bounds.eff_start IS NULL OR COALESCE(created_at, NOW()) >= bounds.eff_start)
       )
       SELECT
         'summary'::text AS kind,
         NULL::text AS k1,
         COUNT(*)::int AS n1,
         COUNT(*) FILTER (WHERE status IN ('New', 'Contacted', 'Qualified'))::int AS n2,
         COUNT(*) FILTER (WHERE status = 'New')::int AS n3,
         COUNT(*) FILTER (WHERE status = 'Converted')::int AS n4,
         COUNT(*) FILTER (WHERE status IN ('Qualified', 'Converted'))::int AS n5,
         0::double precision AS v1,
         0::double precision AS v2
       FROM scoped_leads
       UNION ALL
       SELECT
         'attribution'::text AS kind,
         source AS k1,
         COUNT(*)::int AS n1,
         COUNT(*) FILTER (WHERE status = 'Converted')::int AS n2,
         COUNT(*)::int AS n3,
         COUNT(*) FILTER (WHERE status = 'Converted')::int AS n4,
         0::int AS n5,
         COALESCE(SUM(CASE WHEN status = 'Converted' THEN est_val ELSE 0 END), 0)::double precision AS v1,
         COALESCE(SUM(CASE WHEN status = 'Converted' THEN est_val ELSE 0 END), 0)::double precision AS v2
       FROM scoped_leads
       GROUP BY source
       UNION ALL
       SELECT
         'growth'::text AS kind,
         ${
           isDailyGranularity
             ? "to_char(created_utc, 'YYYY-MM-DD')"
             : "to_char(created_utc, 'YYYY-MM')"
         } AS k1,
         COUNT(*)::int AS n1,
         COUNT(*) FILTER (WHERE status IN ('Qualified', 'Converted'))::int AS n2,
         COUNT(*)::int AS n3,
         COUNT(*) FILTER (WHERE status IN ('Qualified', 'Converted'))::int AS n4,
         0::int AS n5,
         0::double precision AS v1,
         0::double precision AS v2
       FROM scoped_leads
       GROUP BY 2`,
      orgIds,
      rawStart,
      lookbackDays,
      yearStart
    ),
  ]);

  const dealStageRows: DealStageAggRow[] = [];
  const bookingRows: Array<{ year: number; month: number; actual: number; pipeline: number }> = [];
  const repRows: RawRepRow[] = [];

  for (const r of dealAggRows) {
    if (r.kind === 'stage') {
      dealStageRows.push({
        stage: r.k1,
        count: Number(r.c1) || 0,
        period_won_count: Number(r.c2) || 0,
        value: Number(r.v1) || 0,
        weighted_value: Number(r.v2) || 0,
        period_won_value: Number(r.v3) || 0,
      });
    } else if (r.kind === 'booking') {
      bookingRows.push({
        year: Number(r.k1) || 0,
        month: Number(r.k2) || 1,
        actual: Number(r.v1) || 0,
        pipeline: Number(r.v2) || 0,
      });
    } else if (r.kind === 'rep') {
      repRows.push({
        owner_id: r.k1,
        name: r.k2 || 'Sales Executive',
        total_deals: Number(r.c1) || 0,
        deals_won: Number(r.c2) || 0,
        deals_lost: Number(r.c3) || 0,
        won_revenue: Number(r.v1) || 0,
        active_pipeline: Number(r.v2) || 0,
      });
    }
  }

  bookingRows.sort((a, b) => (a.year !== b.year ? a.year - b.year : a.month - b.month));
  const monthlyTarget =
    bookingRows.length > 0
      ? Math.max(800000, Math.round(periodCfg.quotaAmount / Math.max(bookingRows.length, 4)))
      : 0;
  const revenueData = bookingRows.map((r) => ({
    month: `${MONTH_NAMES[(r.month - 1) % 12]} ${String(r.year).slice(-2)}`,
    actual: r.actual,
    target: monthlyTarget,
    pipeline: r.pipeline,
  }));

  repRows.sort((a, b) => (b.won_revenue !== a.won_revenue ? b.won_revenue - a.won_revenue : b.deals_won - a.deals_won));
  const repPerformance = formatLeaderboardRows(repRows, periodCfg.repQuotaAmount);

  let leadAgg: LeadSummaryAggRow = {
    total_leads: 0,
    active_leads: 0,
    new_leads: 0,
    converted_leads: 0,
    qualified_or_converted: 0,
  };
  const attrRows: RawAttributionRow[] = [];
  const rawGrowthRows: Array<{
    key: string;
    period_leads: number;
    period_qualified: number;
    all_leads: number;
    all_qualified: number;
  }> = [];

  for (const r of leadAggRows) {
    if (r.kind === 'summary') {
      leadAgg = {
        total_leads: Number(r.n1) || 0,
        active_leads: Number(r.n2) || 0,
        new_leads: Number(r.n3) || 0,
        converted_leads: Number(r.n4) || 0,
        qualified_or_converted: Number(r.n5) || 0,
      };
    } else if (r.kind === 'attribution') {
      attrRows.push({
        source: r.k1 || 'Other',
        period_count: Number(r.n1) || 0,
        period_converted: Number(r.n2) || 0,
        period_revenue: Number(r.v1) || 0,
        all_count: Number(r.n3) || 0,
        all_converted: Number(r.n4) || 0,
        all_revenue: Number(r.v2) || 0,
      });
    } else if (r.kind === 'growth' && r.k1) {
      rawGrowthRows.push({
        key: r.k1,
        period_leads: Number(r.n1) || 0,
        period_qualified: Number(r.n2) || 0,
        all_leads: Number(r.n3) || 0,
        all_qualified: Number(r.n4) || 0,
      });
    }
  }

  const leadSources = formatAttributionRows(attrRows);

  rawGrowthRows.sort((a, b) => a.key.localeCompare(b.key));
  const growthBuckets = rawGrowthRows
    .map((r) => {
      const parts = r.key.split('-').map(Number);
      const y = parts[0] || 2026;
      const m = (parts[1] || 1) - 1;
      const d = parts[2] || 1;
      return {
        label: isDailyGranularity
          ? `${d} ${MONTH_NAMES[m % 12]}`
          : `${MONTH_NAMES[m % 12]} ${String(y).slice(-2)}`,
        leads: r.period_leads,
        qualified: r.period_qualified,
      };
    })
    .filter((b) => b.leads > 0);

  let leadGrowth: Array<{ period: string; leads: number; qualified: number }> = [];
  if (growthBuckets.length >= 3) {
    leadGrowth = growthBuckets.map((b) => ({ period: b.label, leads: b.leads, qualified: b.qualified }));
  } else if (growthBuckets.length > 0) {
    const totalLeads = growthBuckets.reduce((sum, b) => sum + b.leads, 0);
    const totalQualified = growthBuckets.reduce((sum, b) => sum + b.qualified, 0);
    const labels =
      periodCfg.label === 'Today' ? ['9 AM', '12 PM', '3 PM', 'Now'] : ['Week 1', 'Week 2', 'Week 3', 'Current'];
    const weights = [0.22, 0.48, 0.76, 1];
    leadGrowth = labels.map((label, idx) => ({
      period: label,
      leads: Math.round(totalLeads * weights[idx]),
      qualified: Math.round(totalQualified * weights[idx]),
    }));
  }

  const enterpriseMetrics = await getSupportAndMarketingSummary(orgId).catch(() => null);

  return {
    summary: buildSummaryFromAggregates(dealStageRows, leadAgg, periodCfg),
    revenueData,
    leadSources,
    repPerformance,
    leadGrowth,
    salesFunnel: buildSalesFunnelFromAggregates(dealStageRows, leadAgg),
    ...(enterpriseMetrics ? { supportMetrics: enterpriseMetrics.support, marketingMetrics: enterpriseMetrics.marketing } : {}),
  };
}

export async function buildExecutiveReportCsv(orgId?: string, periodParam?: unknown): Promise<string> {
  const today = new Date().toISOString().split('T')[0];
  const [kpis, attribution, leaderboard] = await Promise.all([
    computeAggregatedKpis(orgId, periodParam),
    computeAttribution(orgId, periodParam),
    computeLeaderboard(orgId, periodParam),
  ]);

  const rows: Array<Array<string | number>> = [
    ['Inbox Sales CRM Executive Analytics Report', kpis.period, `Generated ${today}`],
    [],
    ['Executive Summary Metric', 'Value'],
    ['Total Active Pipeline (Lakhs INR)', kpis.totalPipelineLakhs],
    ['Weighted Pipeline Forecast (Lakhs INR)', kpis.weightedPipelineLakhs],
    ['Won Revenue (Lakhs INR)', kpis.wonRevenueLakhs],
    ['Quota Target (Lakhs INR)', kpis.quotaTargetLakhs],
    ['Quota Attainment (%)', kpis.quotaAttainmentPercent],
    ['Active Leads Count', kpis.activeLeadsCount],
    ['Win Conversion Rate (%)', kpis.winRatePercent],
    ['Open Deals Count', kpis.openDealsCount],
    ['Won Deals Count', kpis.wonDealsCount],
    [],
    ['Pipeline Stage', 'Deals Count', 'Total Value (Lakhs INR)', 'Weighted Value (INR)'],
    ...kpis.pipelineByStage.map((s) => [s.stage, s.count, s.valueLakhs, s.weightedValue]),
    [],
    ['Lead Attribution Channel', 'Leads Count', 'Converted Count', 'Conversion Rate (%)', 'Converted Value (Lakhs INR)'],
    ...attribution.map((a) => [a.source, a.count, a.convertedCount, a.conversionRate, a.revenueLakhs]),
    [],
    ['Sales Representative', 'Deals Won', 'Deals Lost', 'Booked Revenue (Lakhs INR)', 'Win Rate (%)', 'Quota Attainment (%)'],
    ...leaderboard.map((rep) => [
      rep.name,
      rep.dealsWon,
      rep.dealsLost,
      rep.revenueLakhs,
      rep.winRate,
      rep.quotaAttainment,
    ]),
  ];

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}
