import {
  AccountScoreInsight,
  Activity,
  ChurnExpansionAccountInsight,
  Company,
  Contact,
  Deal,
  DealIntelligenceInsight,
  DealStage,
  Lead,
  NextBestActionRecommendation,
  PipelineForecastRepBreakdown,
  PipelineForecastSummary,
  RankedLeadInsight,
  RevenueIntelligenceReport,
  SupportTicket,
  Task,
  User,
} from '../types';
import { calculatePredictiveLeadScore } from './leadScoring';

export interface RevenueIntelligenceInput {
  deals: Deal[];
  leads: Lead[];
  companies: Company[];
  contacts?: Contact[];
  activities?: Activity[];
  tickets?: SupportTicket[];
  tasks?: Task[];
  users?: Array<Pick<User, 'id' | 'name' | 'role' | 'status'>>;
  referenceDate?: Date;
}

const STAGE_BENCHMARK_DAYS: Record<DealStage, number> = {
  New: 7,
  Qualified: 14,
  Proposal: 14,
  Negotiation: 10,
  Won: 0,
  Lost: 0,
};

const STAGE_DEFAULT_PROB: Record<DealStage, number> = {
  New: 15,
  Qualified: 35,
  Proposal: 60,
  Negotiation: 80,
  Won: 100,
  Lost: 0,
};

const MS_PER_DAY = 86_400_000;

function clamp(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, value));
}

function parseTs(raw?: string | null): number | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function daysBetween(earlierTs: number | null, laterTs: number): number {
  if (!earlierTs || !Number.isFinite(earlierTs)) return 0;
  return Math.max(0, Math.floor((laterTs - earlierTs) / MS_PER_DAY));
}

function getQuarterEndIso(now: Date): string {
  const quarterEndMonth = Math.floor(now.getUTCMonth() / 3) * 3 + 3;
  const end = new Date(Date.UTC(now.getUTCFullYear(), quarterEndMonth, 0, 23, 59, 59));
  return end.toISOString().split('T')[0];
}

function isDealMatchingActivity(deal: Deal, act: Activity): boolean {
  if (act.relatedDealId && act.relatedDealId === deal.id) return true;
  if (act.relatedEntityType === 'Deal' && act.relatedEntityId === deal.id) return true;
  if (act.relatedCompanyId && deal.companyId && act.relatedCompanyId === deal.companyId) return true;
  if (act.relatedContactId && deal.contactId && act.relatedContactId === deal.contactId) return true;
  const co = deal.companyName.trim().toLowerCase();
  const rel = (act.relatedCompanyName || act.relatedEntityName || '').trim().toLowerCase();
  return Boolean(co && rel && rel === co);
}

function isCompanyMatchingActivity(company: Company, act: Activity): boolean {
  if (act.relatedCompanyId && act.relatedCompanyId === company.id) return true;
  if (act.relatedEntityType === 'Company' && act.relatedEntityId === company.id) return true;
  const co = company.name.trim().toLowerCase();
  const rel = (act.relatedCompanyName || act.relatedEntityName || '').trim().toLowerCase();
  return Boolean(co && rel && (rel === co || rel.includes(co)));
}

function isCompanyMatchingTicket(company: Company, ticket: SupportTicket): boolean {
  if (ticket.relatedCompanyId && ticket.relatedCompanyId === company.id) return true;
  const co = company.name.trim().toLowerCase();
  const rel = (ticket.relatedCompanyName || '').trim().toLowerCase();
  return Boolean(co && rel && (rel === co || rel.includes(co)));
}

function parseEmployeesTier(employees?: string): number {
  const raw = (employees || '').toLowerCase();
  if (!raw) return 1;
  if (raw.includes('1000') || raw.includes('500+') || raw.includes('500-1000') || raw.includes('enterprise')) {
    return 4;
  }
  if (raw.includes('100-499') || raw.includes('100-500') || raw.includes('250') || raw.includes('100+')) {
    return 3;
  }
  if (raw.includes('10-99') || raw.includes('50-100') || raw.includes('11-50')) {
    return 2;
  }
  return 1;
}

function parseAnnualRevenueMillions(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.toLowerCase().replace(/,/g, '');
  const numMatch = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return 0;
  const n = Number.parseFloat(numMatch[1]);
  if (!Number.isFinite(n)) return 0;
  if (cleaned.includes('cr') || cleaned.includes('crore')) return n * 10;
  if (cleaned.includes('b') || cleaned.includes('billion')) return n * 1000;
  if (cleaned.includes('m') || cleaned.includes('million')) return n;
  if (cleaned.includes('l') || cleaned.includes('lakh')) return n * 0.1;
  return n >= 1000 ? n / 1_000_000 : n;
}

/**
 * Computes seasonal multiplier from historical won deals across calendar quarters,
 * blended smoothly with standard B2B SaaS quarter pacing.
 */
function computeSeasonality(wonDeals: Deal[], now: Date): { multiplier: number; label: string } {
  const currentQ = Math.floor(now.getUTCMonth() / 3) + 1;
  const monthInQuarter = (now.getUTCMonth() % 3) + 1; // 1, 2, 3
  const quarterTotals = [0, 0, 0, 0];

  for (const deal of wonDeals) {
    const ts = parseTs(deal.actualCloseDate || deal.updatedAt || deal.createdAt);
    if (!ts) continue;
    const qIdx = Math.floor(new Date(ts).getUTCMonth() / 3);
    quarterTotals[qIdx] += Number(deal.value || 0);
  }

  const activeQuarters = quarterTotals.filter((v) => v > 0);
  const currentQValue = quarterTotals[currentQ - 1];
  const cadenceLabel =
    monthInQuarter === 3
      ? `Q${currentQ} Close-Month Surge`
      : monthInQuarter === 1
      ? `Q${currentQ} Early Ramp`
      : `Q${currentQ} Mid-Quarter Pacing`;

  if (activeQuarters.length >= 2 && currentQValue > 0) {
    const avgQuarter = activeQuarters.reduce((s, v) => s + v, 0) / activeQuarters.length;
    const ratio = avgQuarter > 0 ? currentQValue / avgQuarter : 1;
    const blended = clamp(0.88, 1.16, Number((0.65 + ratio * 0.35).toFixed(3)));
    return {
      multiplier: Number(blended.toFixed(2)),
      label: `${cadenceLabel} (${blended >= 1 ? '+' : ''}${Math.round((blended - 1) * 100)}% seasonal)`,
    };
  }

  const baselineByMonthInQ = monthInQuarter === 3 ? 1.08 : monthInQuarter === 1 ? 0.95 : 1.0;
  return {
    multiplier: baselineByMonthInQ,
    label: `${cadenceLabel} (${baselineByMonthInQ >= 1 ? '+' : ''}${Math.round((baselineByMonthInQ - 1) * 100)}% seasonal)`,
  };
}

/**
 * Generates unified Revenue Intelligence across all 5 predictive CRM capabilities:
 * 1. AI-assisted revenue & pipeline forecasting (deal age, stage velocity, rep history, seasonality)
 * 2. Opportunity win-probability & slippage alerts
 * 3. Lead & account scoring
 * 4. Churn & expansion modeling
 * 5. Next-best-action routing grounded in historical wins
 */
export function buildRevenueIntelligenceReport(input: RevenueIntelligenceInput): RevenueIntelligenceReport {
  const now = input.referenceDate || new Date();
  const nowTs = now.getTime();
  const todayIso = now.toISOString().split('T')[0];
  const quarterEndIso = getQuarterEndIso(now);

  const deals = input.deals || [];
  const leads = input.leads || [];
  const companies = input.companies || [];
  const contacts = input.contacts || [];
  const activities = input.activities || [];
  const tickets = input.tickets || [];
  const users = input.users || [];

  const openDeals = deals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
  const wonDeals = deals.filter((d) => d.stage === 'Won');
  const lostDeals = deals.filter((d) => d.stage === 'Lost');

  const closedTotal = wonDeals.length + lostDeals.length;
  const orgHistoricalWinRate =
    closedTotal > 0 ? Math.round((wonDeals.length / closedTotal) * 100) : 50;

  // Empirical average sales cycle from Won deals
  const cycleLengths = wonDeals
    .map((d) => {
      const startTs = parseTs(d.createdAt);
      const endTs = parseTs(d.actualCloseDate || d.updatedAt);
      if (!startTs || !endTs || endTs < startTs) return null;
      return Math.max(1, Math.round((endTs - startTs) / MS_PER_DAY));
    })
    .filter((v): v is number => v !== null);

  const avgSalesCycleDays =
    cycleLengths.length > 0
      ? Math.round(cycleLengths.reduce((s, d) => s + d, 0) / cycleLengths.length)
      : 32;

  // Rep historical win-rate & velocity tracking
  const repHistoryMap = new Map<
    string,
    { ownerId: string; ownerName: string; won: number; lost: number; cycles: number[] }
  >();
  for (const deal of deals) {
    const key = deal.ownerId || deal.ownerName || 'unassigned';
    const entry = repHistoryMap.get(key) || {
      ownerId: deal.ownerId || key,
      ownerName: deal.ownerName || 'Sales Rep',
      won: 0,
      lost: 0,
      cycles: [],
    };
    if (deal.stage === 'Won') {
      entry.won += 1;
      const startTs = parseTs(deal.createdAt);
      const endTs = parseTs(deal.actualCloseDate || deal.updatedAt);
      if (startTs && endTs && endTs >= startTs) {
        entry.cycles.push(Math.max(1, Math.round((endTs - startTs) / MS_PER_DAY)));
      }
    } else if (deal.stage === 'Lost') {
      entry.lost += 1;
    }
    repHistoryMap.set(key, entry);
  }

  const seasonality = computeSeasonality(wonDeals, now);

  // 1 & 2. Evaluate each open deal for dynamic win probability, slippage & AI forecast
  let sumStageAgeImpact = 0;
  let sumVelocityImpact = 0;
  let sumRepImpact = 0;
  let totalDaysInStage = 0;

  const dealInsights: DealIntelligenceInsight[] = openDeals.map((deal) => {
    const createdTs = parseTs(deal.createdAt) || nowTs;
    const stageTs = parseTs(deal.stageUpdatedAt || deal.updatedAt || deal.createdAt) || createdTs;
    const dealAgeDays = daysBetween(createdTs, nowTs);
    const daysInStage = daysBetween(stageTs, nowTs);
    totalDaysInStage += daysInStage;

    const matchingActivities = activities.filter((act) => isDealMatchingActivity(deal, act));
    let latestTouchTs: number | null = null;
    let recent14d = 0;
    for (const act of matchingActivities) {
      const ts = parseTs(act.occurredAt);
      if (!ts) continue;
      if (!latestTouchTs || ts > latestTouchTs) latestTouchTs = ts;
      if (nowTs - ts <= 14 * MS_PER_DAY) recent14d += 1;
    }
    const daysSinceLastTouch = latestTouchTs ? daysBetween(latestTouchTs, nowTs) : null;

    const stageSla = STAGE_BENCHMARK_DAYS[deal.stage] || 14;
    const baseProb = Number(deal.probability) > 0 ? Number(deal.probability) : STAGE_DEFAULT_PROB[deal.stage];

    // Deal Age multiplier
    const dealAgeFactor =
      dealAgeDays <= avgSalesCycleDays
        ? 1.03
        : dealAgeDays <= avgSalesCycleDays * 1.5
        ? 0.93
        : 0.80;

    // Stage Velocity multiplier
    const stageVelocityFactor =
      daysInStage <= stageSla
        ? 1.04
        : daysInStage <= stageSla * 1.8
        ? 0.88
        : 0.74;

    // Rep History multiplier
    const repStat = repHistoryMap.get(deal.ownerId || deal.ownerName || 'unassigned');
    const repClosed = repStat ? repStat.won + repStat.lost : 0;
    const repWinPct = repClosed >= 2 && repStat ? (repStat.won / repClosed) * 100 : orgHistoricalWinRate;
    const repHistoryFactor =
      repClosed >= 2
        ? clamp(0.82, 1.18, (repWinPct + 25) / (orgHistoricalWinRate + 25))
        : 1.0;

    // Stakeholder Engagement multiplier
    const hasContact = Boolean(deal.contactId || (deal.contactName && deal.contactName.trim()));
    const engagementFactor =
      recent14d >= 2 && hasContact
        ? 1.08
        : recent14d >= 1 && hasContact
        ? 1.0
        : !hasContact && recent14d === 0
        ? 0.82
        : 0.90;

    sumStageAgeImpact += (dealAgeFactor - 1) * 100;
    sumVelocityImpact += (stageVelocityFactor - 1) * 100;
    sumRepImpact += (repHistoryFactor - 1) * 100;

    const aiWinProbability = clamp(
      5,
      96,
      Math.round(baseProb * dealAgeFactor * stageVelocityFactor * repHistoryFactor * engagementFactor)
    );
    const aiForecastValue = Math.round(
      Number(deal.value || 0) * (aiWinProbability / 100) * seasonality.multiplier
    );

    const expectedClose = (deal.expectedCloseDate || '').split('T')[0];
    const isOverdue = Boolean(expectedClose && expectedClose < todayIso);
    const slipsPastQuarterEnd = Boolean(expectedClose && expectedClose > quarterEndIso);
    const stuckInStage = daysInStage > stageSla;
    const missingStakeholderEngagement = !hasContact || recent14d === 0;

    const slippageReasons: string[] = [];
    let slippageRiskScore = 10;

    if (isOverdue) {
      slippageRiskScore += 35;
      slippageReasons.push(`Close date ${expectedClose} is overdue`);
    } else if (slipsPastQuarterEnd && (deal.stage === 'Proposal' || deal.stage === 'Negotiation')) {
      slippageRiskScore += 22;
      slippageReasons.push(`Expected close (${expectedClose}) slips past quarter-end (${quarterEndIso})`);
    }
    if (stuckInStage) {
      slippageRiskScore += Math.min(28, 12 + (daysInStage - stageSla) * 2);
      slippageReasons.push(`Stuck ${daysInStage}d in ${deal.stage} (${stageSla}d velocity target)`);
    }
    if (missingStakeholderEngagement) {
      slippageRiskScore += hasContact ? 18 : 26;
      slippageReasons.push(
        hasContact
          ? 'No stakeholder engagement logged in past 14 days'
          : 'Missing primary stakeholder contact + zero recent engagement'
      );
    }
    if (dealAgeDays > avgSalesCycleDays * 1.4) {
      slippageRiskScore += 12;
      slippageReasons.push(`Deal age (${dealAgeDays}d) exceeds org average cycle (${avgSalesCycleDays}d)`);
    }

    slippageRiskScore = clamp(0, 99, slippageRiskScore);
    const riskTier: DealIntelligenceInsight['riskTier'] =
      slippageRiskScore >= 70
        ? 'Critical'
        : slippageRiskScore >= 48
        ? 'High'
        : slippageRiskScore >= 28
        ? 'Medium'
        : 'Low';

    const recommendedAction = isOverdue
      ? 'Reset Mutual Action Plan with economic buyer and lock revised close date within 24h.'
      : missingStakeholderEngagement
      ? 'Log multi-threaded stakeholder call/demo and attach decision-maker contact.'
      : stuckInStage
      ? `Unblock ${deal.stage} stage bottleneck via executive sponsor review.`
      : 'Maintain cadence toward signed commercial approval.';

    return {
      dealId: deal.id,
      dealName: deal.name,
      companyId: deal.companyId,
      companyName: deal.companyName,
      ownerName: deal.ownerName || 'Unassigned',
      stage: deal.stage,
      value: Number(deal.value || 0),
      stageProbability: baseProb,
      aiWinProbability,
      probabilityDelta: aiWinProbability - baseProb,
      aiForecastValue,
      dealAgeDays,
      daysInStage,
      daysSinceLastTouch,
      recentTouchpoints14d: recent14d,
      missingStakeholderEngagement,
      stuckInStage,
      isOverdue,
      slipsPastQuarterEnd,
      slippageRiskScore,
      riskTier,
      slippageReasons,
      recommendedAction,
    };
  });

  dealInsights.sort((a, b) => b.slippageRiskScore - a.slippageRiskScore || b.value - a.value);

  const rawPipelineValue = openDeals.reduce((s, d) => s + Number(d.value || 0), 0);
  const manualWeightedForecast = openDeals.reduce(
    (s, d) => s + Math.round(Number(d.value || 0) * (Number(d.probability || 0) / 100)),
    0
  );
  const aiAdjustedForecast = dealInsights.reduce((s, d) => s + d.aiForecastValue, 0);
  const forecastDeltaPercent =
    manualWeightedForecast > 0
      ? Math.round(((aiAdjustedForecast - manualWeightedForecast) / manualWeightedForecast) * 100)
      : 0;

  const quarterEndForecast = dealInsights
    .filter((d) => {
      const targetDeal = openDeals.find((od) => od.id === d.dealId);
      const closeYmd = (targetDeal?.expectedCloseDate || '').split('T')[0];
      return !closeYmd || closeYmd <= quarterEndIso;
    })
    .reduce((s, d) => s + d.aiForecastValue, 0);

  const repForecastMap = new Map<string, PipelineForecastRepBreakdown>();
  for (const deal of openDeals) {
    const key = deal.ownerId || deal.ownerName || 'unassigned';
    const insight = dealInsights.find((di) => di.dealId === deal.id);
    const repStat = repHistoryMap.get(key);
    const closedSample = repStat ? repStat.won + repStat.lost : 0;
    const histWinRate =
      closedSample > 0 && repStat ? Math.round((repStat.won / closedSample) * 100) : orgHistoricalWinRate;
    const repMultiplier =
      closedSample >= 2
        ? Number(clamp(0.82, 1.18, (histWinRate + 25) / (orgHistoricalWinRate + 25)).toFixed(2))
        : 1.0;

    const existing = repForecastMap.get(key) || {
      ownerId: deal.ownerId || key,
      ownerName: deal.ownerName || 'Unassigned',
      openDeals: 0,
      rawPipeline: 0,
      manualWeighted: 0,
      aiForecast: 0,
      historicalWinRate: histWinRate,
      closedSampleSize: closedSample,
      repMultiplier,
    };
    existing.openDeals += 1;
    existing.rawPipeline += Number(deal.value || 0);
    existing.manualWeighted += Math.round(Number(deal.value || 0) * (Number(deal.probability || 0) / 100));
    existing.aiForecast += insight?.aiForecastValue || 0;
    repForecastMap.set(key, existing);
  }

  const openCount = Math.max(1, openDeals.length);
  const forecast: PipelineForecastSummary = {
    rawPipelineValue,
    manualWeightedForecast,
    aiAdjustedForecast,
    forecastDeltaPercent,
    quarterEndForecast,
    confidenceInterval: {
      low: Math.round(aiAdjustedForecast * 0.84),
      expected: aiAdjustedForecast,
      high: Math.min(rawPipelineValue, Math.round(aiAdjustedForecast * 1.16)),
    },
    avgSalesCycleDays,
    avgStageVelocityDays: Math.round(totalDaysInStage / openCount),
    orgHistoricalWinRate,
    seasonalityLabel: seasonality.label,
    seasonalityMultiplier: seasonality.multiplier,
    methodologyFactors: {
      dealAgeAdjustmentPct: Math.round(sumStageAgeImpact / openCount),
      stageVelocityAdjustmentPct: Math.round(sumVelocityImpact / openCount),
      repHistoryAdjustmentPct: Math.round(sumRepImpact / openCount),
      seasonalityAdjustmentPct: Math.round((seasonality.multiplier - 1) * 100),
    },
    repForecasts: Array.from(repForecastMap.values()).sort((a, b) => b.aiForecast - a.aiForecast),
  };

  const slippageAlerts = dealInsights.filter(
    (d) => d.riskTier === 'Critical' || d.riskTier === 'High' || d.slippageReasons.length > 0
  );

  // 3. Lead & Account Scoring
  const leadQueue: RankedLeadInsight[] = leads
    .filter((l) => l.status !== 'Unqualified' && l.status !== 'Converted')
    .map((lead) => {
      const insight = calculatePredictiveLeadScore({
        title: lead.title,
        companySize: lead.companySize,
        source: lead.source,
        status: lead.status,
        estimatedValue: lead.estimatedValue,
        lastContactedAt: lead.lastContactedAt,
        engagementCount: lead.engagementCount,
        email: lead.email,
        phone: lead.phone,
        notes: lead.notes,
      });
      return {
        leadId: lead.id,
        name: lead.name,
        companyName: lead.companyName,
        ownerName: lead.ownerName,
        source: lead.source,
        status: lead.status,
        estimatedValue: Number(lead.estimatedValue || 0),
        score: insight.score,
        intentLevel: insight.intentLevel,
        recommendedAction: insight.recommendedAction,
        topFactors: insight.factors.slice(0, 2),
      };
    })
    .sort((a, b) => b.score - a.score || b.estimatedValue - a.estimatedValue);

  const accountScores: AccountScoreInsight[] = companies.map((company) => {
    const compDeals = deals.filter(
      (d) => d.companyId === company.id || d.companyName.toLowerCase() === company.name.toLowerCase()
    );
    const activePipelineValue = compDeals
      .filter((d) => d.stage !== 'Won' && d.stage !== 'Lost')
      .reduce((s, d) => s + Number(d.value || 0), 0);
    const wonRevenue = compDeals
      .filter((d) => d.stage === 'Won')
      .reduce((s, d) => s + Number(d.value || 0), 0);

    const compContacts = contacts.filter(
      (c) => c.companyId === company.id || c.companyName.toLowerCase() === company.name.toLowerCase()
    );
    const executiveContacts = compContacts.filter((c) =>
      /\b(ceo|cto|cfo|coo|cio|cmo|vp|vice president|director|head|founder|president)\b/i.test(
        c.jobTitle || ''
      )
    ).length;

    const recentTouchpoints30d = activities.filter((act) => {
      if (!isCompanyMatchingActivity(company, act)) return false;
      const ts = parseTs(act.occurredAt);
      return ts ? nowTs - ts <= 30 * MS_PER_DAY : false;
    }).length;

    const sizeTier = parseEmployeesTier(company.employees);
    const revMillions = parseAnnualRevenueMillions(company.annualRevenue);
    const signals: string[] = [];
    let score = 20;

    const sizePts = sizeTier * 6;
    score += sizePts;
    if (sizeTier >= 3) signals.push(`Mid-market/Enterprise tier (${company.employees})`);

    if (revMillions >= 10) {
      score += 15;
      signals.push('Strong revenue footprint');
    } else if (revMillions > 0) {
      score += 8;
    }

    if (wonRevenue > 0) {
      score += 18;
      signals.push('Proven closed-won commercial history');
    } else if (activePipelineValue > 0) {
      score += 14;
      signals.push('Active pipeline deal in motion');
    }

    if (executiveContacts > 0) {
      score += 12;
      signals.push(`${executiveContacts} executive stakeholder(s) mapped`);
    }

    if (recentTouchpoints30d >= 2) {
      score += 12;
      signals.push(`${recentTouchpoints30d} touchpoints in last 30d`);
    } else if (recentTouchpoints30d === 1) {
      score += 6;
    }

    if (company.status === 'Churned') score -= 25;
    else if (company.status === 'Customer' || company.status === 'Partner') score += 8;

    score = clamp(5, 100, score);
    const tier: AccountScoreInsight['tier'] =
      score >= 80
        ? 'Strategic'
        : score >= 62
        ? 'High Growth'
        : score >= 42
        ? 'Core'
        : 'Nurture';

    const conversionLikelihood: AccountScoreInsight['conversionLikelihood'] =
      score >= 70 ? 'High' : score >= 45 ? 'Medium' : 'Low';

    return {
      companyId: company.id,
      companyName: company.name,
      industry: company.industry,
      status: company.status,
      ownerName: company.ownerName || 'Unassigned',
      score,
      tier,
      conversionLikelihood,
      activePipelineValue,
      wonRevenue,
      executiveContacts,
      recentTouchpoints30d,
      signals,
    };
  });
  accountScores.sort((a, b) => b.score - a.score || b.activePipelineValue - a.activePipelineValue);

  // 4. Churn & Expansion Modeling
  const churnAndExpansion: ChurnExpansionAccountInsight[] = companies.map((company) => {
    const compTickets = tickets.filter((tk) => isCompanyMatchingTicket(company, tk));
    const openOrEscalated = compTickets.filter(
      (tk) => tk.status !== 'Resolved' && tk.status !== 'Closed'
    );
    const escalatedTickets = openOrEscalated.filter(
      (tk) => tk.status === 'Escalated' || Number(tk.escalationLevel || 0) > 0
    ).length;
    const recent14dTickets = compTickets.filter((tk) => {
      const ts = parseTs(tk.createdAt);
      return ts ? nowTs - ts <= 14 * MS_PER_DAY : false;
    }).length;
    const recentTicketSpike = recent14dTickets >= 2 || escalatedTickets >= 1;
    const negativeSentimentTickets = openOrEscalated.filter(
      (tk) => tk.sentiment === 'Negative'
    ).length;
    const slaBreaches = openOrEscalated.filter(
      (tk) => tk.slaStatus === 'Breached' || tk.slaStatus === 'At Risk'
    ).length;

    const compActs = activities.filter((act) => isCompanyMatchingActivity(company, act));
    let latestTouchTs: number | null = null;
    for (const act of compActs) {
      const ts = parseTs(act.occurredAt);
      if (ts && (!latestTouchTs || ts > latestTouchTs)) latestTouchTs = ts;
    }
    const daysSinceLastTouch = latestTouchTs ? daysBetween(latestTouchTs, nowTs) : null;
    const usageDropDetected =
      company.status === 'Churned' ||
      ((company.status === 'Customer' || company.status === 'Partner') &&
        (daysSinceLastTouch === null || daysSinceLastTouch >= 21));

    // Estimate annual renewal date from latest Won deal or account onboarding date
    const compWonDeals = wonDeals
      .filter((d) => d.companyId === company.id || d.companyName.toLowerCase() === company.name.toLowerCase())
      .sort((a, b) => (b.actualCloseDate || b.updatedAt).localeCompare(a.actualCloseDate || a.updatedAt));
    const anchorTs = parseTs(compWonDeals[0]?.actualCloseDate || compWonDeals[0]?.updatedAt || company.createdAt);
    let renewalDaysRemaining: number | null = null;
    let renewalWindowLabel = 'Prospect / Pre-Contract';
    if (anchorTs && (company.status === 'Customer' || company.status === 'Partner')) {
      const anchorDate = new Date(anchorTs);
      const nextRenewal = new Date(
        Date.UTC(now.getUTCFullYear(), anchorDate.getUTCMonth(), anchorDate.getUTCDate())
      );
      if (nextRenewal.getTime() < nowTs) {
        nextRenewal.setUTCFullYear(now.getUTCFullYear() + 1);
      }
      renewalDaysRemaining = Math.max(0, Math.round((nextRenewal.getTime() - nowTs) / MS_PER_DAY));
      renewalWindowLabel =
        renewalDaysRemaining <= 30
          ? `Due in ${renewalDaysRemaining}d`
          : renewalDaysRemaining <= 60
          ? `Upcoming (${renewalDaysRemaining}d)`
          : `${renewalDaysRemaining}d to renewal`;
    }

    let riskScore = company.status === 'Churned' ? 88 : company.status === 'Prospect' ? 24 : 16;
    riskScore += openOrEscalated.length * 14;
    riskScore += escalatedTickets * 10;
    riskScore += negativeSentimentTickets * 14;
    riskScore += slaBreaches * 10;
    if (recentTicketSpike) riskScore += 8;
    if (usageDropDetected && company.status !== 'Churned') riskScore += 16;
    if (renewalDaysRemaining !== null && renewalDaysRemaining <= 45 && openOrEscalated.length > 0) {
      riskScore += 10;
    }
    riskScore = clamp(4, 98, riskScore);

    const tier: ChurnExpansionAccountInsight['tier'] =
      riskScore >= 68 ? 'High Risk' : riskScore >= 42 ? 'Medium Risk' : 'Healthy';

    const action =
      tier === 'High Risk'
        ? slaBreaches > 0 || escalatedTickets > 0
          ? 'Trigger executive save play: resolve SLA escalation & schedule sponsor QBR within 24h'
          : 'Launch retention save play: re-engage inactive buyer & run product adoption workshop'
        : tier === 'Medium Risk'
        ? 'Proactive Customer Success check-in within 72h & clear open support queue'
        : renewalDaysRemaining !== null && renewalDaysRemaining <= 60
        ? 'Lock multi-year renewal early & present quarterly ROI summary'
        : 'Maintain adoption cadence & evaluate expansion opportunity';

    // Expansion / Upsell / Cross-Sell scoring for healthy accounts
    const baseWonRev = compWonDeals.reduce((s, d) => s + Number(d.value || 0), 0);
    const sizeTier = parseEmployeesTier(company.employees);
    let expansionScore = 15;
    if (company.status === 'Customer' || company.status === 'Partner') expansionScore += 25;
    if (tier === 'Healthy') expansionScore += 22;
    else if (tier === 'Medium Risk') expansionScore += 6;
    else expansionScore -= 20;
    if (sizeTier >= 3) expansionScore += 18;
    if (baseWonRev > 0) expansionScore += 15;
    if (daysSinceLastTouch !== null && daysSinceLastTouch <= 14) expansionScore += 10;
    expansionScore = clamp(0, 98, expansionScore);

    let expansionPlay: ChurnExpansionAccountInsight['expansionPlay'] = 'None';
    let estimatedExpansionValue = 0;
    let expansionRationale = 'Focus on stabilization / onboarding before expansion pitch.';

    if (tier !== 'High Risk' && expansionScore >= 55) {
      if (renewalDaysRemaining !== null && renewalDaysRemaining <= 60) {
        expansionPlay = 'Renewal Lock-In';
        estimatedExpansionValue = Math.round(Math.max(250000, baseWonRev * 0.25));
        expansionRationale = `Healthy account within ${renewalDaysRemaining}d renewal window — bundle multi-year uplift.`;
      } else if (sizeTier >= 3) {
        expansionPlay = 'Multi-Team Seat Expansion';
        estimatedExpansionValue = Math.round(Math.max(300000, baseWonRev * 0.35));
        expansionRationale = `Enterprise/mid-market footprint (${company.employees || '100+'}) with low ticket friction fits department rollout.`;
      } else if (baseWonRev > 0) {
        expansionPlay = 'Cross-Sell Add-On';
        estimatedExpansionValue = Math.round(Math.max(175000, baseWonRev * 0.2));
        expansionRationale = 'Active customer with positive health signals ready for analytics/automation add-on.';
      } else {
        expansionPlay = 'Upsell Enterprise Tier';
        estimatedExpansionValue = 250000;
        expansionRationale = 'Engaged healthy account eligible for enterprise tier upgrade.';
      }
    }

    return {
      companyId: company.id,
      company: company.name,
      status: company.status,
      ownerName: company.ownerName || 'Customer Success',
      openTickets: openOrEscalated.length,
      escalatedTickets,
      recentTicketSpike,
      negativeSentimentTickets,
      slaBreaches,
      daysSinceLastTouch,
      usageDropDetected,
      renewalDaysRemaining,
      renewalWindowLabel,
      riskScore,
      tier,
      action,
      expansionScore,
      expansionPlay,
      estimatedExpansionValue,
      expansionRationale,
    };
  });
  churnAndExpansion.sort((a, b) => b.riskScore - a.riskScore || b.expansionScore - a.expansionScore);

  // 5. Historical Next-Best-Action Routing
  const wonDealIds = new Set(wonDeals.map((d) => d.id));
  const wonCompanyIds = new Set(wonDeals.map((d) => d.companyId));
  const channelCounts = new Map<string, number>();
  let wonHourSum = 0;
  let wonHourCount = 0;

  for (const act of activities) {
    const matchedWon =
      (act.relatedDealId && wonDealIds.has(act.relatedDealId)) ||
      (act.relatedCompanyId && wonCompanyIds.has(act.relatedCompanyId));
    if (!matchedWon) continue;
    const ch = act.type || 'Call';
    channelCounts.set(ch, (channelCounts.get(ch) || 0) + 1);
    const ts = parseTs(act.occurredAt);
    if (ts) {
      wonHourSum += new Date(ts).getHours();
      wonHourCount += 1;
    }
  }

  const totalWonTouchpoints = Array.from(channelCounts.values()).reduce((s, c) => s + c, 0);
  const winningChannelStats =
    totalWonTouchpoints > 0
      ? Array.from(channelCounts.entries())
          .map(([channel, wonAppearances]) => ({
            channel,
            wonAppearances,
            winSharePercent: Math.round((wonAppearances / totalWonTouchpoints) * 100),
          }))
          .sort((a, b) => b.wonAppearances - a.wonAppearances)
      : [
          { channel: 'Demo', wonAppearances: 0, winSharePercent: 42 },
          { channel: 'Call', wonAppearances: 0, winSharePercent: 33 },
          { channel: 'Email', wonAppearances: 0, winSharePercent: 25 },
        ];

  const topChannelRaw = winningChannelStats[0]?.channel || 'Demo';
  const primaryChannel: NextBestActionRecommendation['recommendedChannel'] =
    topChannelRaw === 'Call' || topChannelRaw === 'Email' || topChannelRaw === 'Meeting' || topChannelRaw === 'Demo'
      ? topChannelRaw
      : 'Demo';
  const avgWinningHour = wonHourCount > 0 ? Math.round(wonHourSum / wonHourCount) : 10;
  const bestTimeWindow =
    avgWinningHour < 12
      ? 'Morning (9:30 AM – 11:30 AM)'
      : avgWinningHour < 16
      ? 'Early Afternoon (2:00 PM – 4:00 PM)'
      : 'Late Afternoon (4:00 PM – 5:30 PM)';

  // Identify highest-converting rep across closed deals (filtered to active Sales/Manager/Admin if users list present)
  const activeSalesNames = new Set(
    users
      .filter((u) => u.status === 'Active' && ['Sales', 'Manager', 'Admin', 'Super Admin'].includes(u.role))
      .map((u) => u.name)
  );
  const topPerformingRep = Array.from(repHistoryMap.values())
    .filter((r) => r.won > 0 && (activeSalesNames.size === 0 || activeSalesNames.has(r.ownerName)))
    .sort((a, b) => {
      const rateA = a.won / Math.max(1, a.won + a.lost);
      const rateB = b.won / Math.max(1, b.won + b.lost);
      return rateB - rateA || b.won - a.won;
    })[0];

  const nextBestActions: NextBestActionRecommendation[] = [];

  for (const dealAlert of slippageAlerts.slice(0, 25)) {
    const repStat = repHistoryMap.get(dealAlert.ownerName) || Array.from(repHistoryMap.values()).find((r) => r.ownerName === dealAlert.ownerName);
    const repTotal = repStat ? repStat.won + repStat.lost : 0;
    const repWinPct = repTotal >= 2 && repStat ? Math.round((repStat.won / repTotal) * 100) : orgHistoricalWinRate;
    const shouldCoSellRoute =
      Boolean(topPerformingRep) &&
      topPerformingRep!.ownerName !== dealAlert.ownerName &&
      (dealAlert.riskTier === 'Critical' || repWinPct < orgHistoricalWinRate - 10);
    const targetOwner = shouldCoSellRoute ? topPerformingRep!.ownerName : dealAlert.ownerName;

    nextBestActions.push({
      id: `nba_deal_${dealAlert.dealId}`,
      targetType: 'Deal',
      entityId: dealAlert.dealId,
      entityName: dealAlert.dealName,
      companyName: dealAlert.companyName,
      priority: dealAlert.riskTier === 'Critical' ? 'Urgent' : 'High',
      actionTitle: dealAlert.recommendedAction,
      recommendedChannel: dealAlert.missingStakeholderEngagement ? primaryChannel : 'Call',
      recommendedTiming:
        dealAlert.riskTier === 'Critical' ? `Immediate today • ${bestTimeWindow}` : `Within 24h • ${bestTimeWindow}`,
      currentOwnerName: dealAlert.ownerName,
      recommendedOwnerName: targetOwner,
      ownerRoutingChanged: shouldCoSellRoute,
      historicalEvidence: `${winningChannelStats[0].channel} leads ${winningChannelStats[0].winSharePercent}% of won deals • Rep historical win rate ${repWinPct}%`,
      expectedImpact: `Mitigates ${dealAlert.slippageRiskScore}% slippage risk on ₹${(dealAlert.value / 100000).toFixed(1)}L`,
    });
  }

  for (const hotLead of leadQueue.slice(0, 15)) {
    const shouldAssignTop =
      Boolean(topPerformingRep) &&
      (!hotLead.ownerName || hotLead.ownerName === 'Unassigned') ;
    const recOwner = shouldAssignTop ? topPerformingRep!.ownerName : hotLead.ownerName || topPerformingRep?.ownerName || 'Sales Executive';
    nextBestActions.push({
      id: `nba_lead_${hotLead.leadId}`,
      targetType: 'Lead',
      entityId: hotLead.leadId,
      entityName: hotLead.name,
      companyName: hotLead.companyName,
      priority: hotLead.score >= 80 ? 'Urgent' : 'High',
      actionTitle: `Fast-track discovery ${primaryChannel} to convert ${hotLead.score}/100 intent lead`,
      recommendedChannel: primaryChannel,
      recommendedTiming: `Within 4h • ${bestTimeWindow}`,
      currentOwnerName: hotLead.ownerName || 'Unassigned',
      recommendedOwnerName: recOwner,
      ownerRoutingChanged: shouldAssignTop,
      historicalEvidence: `${hotLead.source} channel + ${winningChannelStats[0].channel} sequence drives highest won conversion`,
      expectedImpact: `Advances ₹${(hotLead.estimatedValue / 100000).toFixed(1)}L estimated pipeline`,
    });
  }

  for (const acc of churnAndExpansion.filter((c) => c.tier === 'High Risk' || c.expansionPlay !== 'None').slice(0, 15)) {
    const isSave = acc.tier === 'High Risk';
    nextBestActions.push({
      id: `nba_acc_${acc.companyId}`,
      targetType: 'Account',
      entityId: acc.companyId,
      entityName: acc.company,
      companyName: acc.company,
      priority: isSave ? 'Urgent' : 'Medium',
      actionTitle: isSave ? acc.action : `${acc.expansionPlay}: ${acc.expansionRationale}`,
      recommendedChannel: isSave ? 'Executive QBR' : 'Meeting',
      recommendedTiming: isSave ? `Within 24h • ${bestTimeWindow}` : `This week • ${bestTimeWindow}`,
      currentOwnerName: acc.ownerName,
      recommendedOwnerName: acc.ownerName,
      ownerRoutingChanged: false,
      historicalEvidence: isSave
        ? `${acc.openTickets} open ticket(s), ${acc.negativeSentimentTickets} negative sentiment`
        : `${acc.expansionScore}/100 expansion readiness`,
      expectedImpact: isSave
        ? `Protects account (${acc.riskScore}% churn risk)`
        : `+₹${(acc.estimatedExpansionValue / 100000).toFixed(1)}L expansion upside`,
    });
  }

  return {
    generatedAt: now.toISOString(),
    forecast,
    dealInsights,
    slippageAlerts,
    leadQueue,
    accountScores,
    churnAndExpansion,
    nextBestActions,
    winningChannelStats,
  };
}
