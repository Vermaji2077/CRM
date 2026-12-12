import { AiLeadScoreInsight, LeadScoreBreakdownItem, LeadSource, LeadStatus } from '../types';

export interface LeadScoringInput {
  title?: string;
  companySize?: string;
  source?: LeadSource | string;
  status?: LeadStatus | string;
  estimatedValue?: number;
  lastContactedAt?: string;
  engagementCount?: number;
  email?: string;
  phone?: string;
  notes?: string;
}

/**
 * Predictive AI Lead Scoring Engine (0 - 100)
 *
 * Weights:
 * - Decision-maker seniority: C-level / VP (+30), Director (+20), Manager (+10), Other (+5)
 * - Company size / employee tier: 500+ (+25), 100-499 (+15), 10-99 (+10), <10/Unknown (+5)
 * - Acquisition channel: Referral (+25), Website (+20), Inbound/LinkedIn/Event/Email/Ad (+15), Cold Call/Other (+8)
 * - Engagement frequency: Recent touchpoints / calls logged / active contact (+10)
 * - Commercial fit / estimated deal value: >= 500k (+10), >= 100k (+5)
 */
export function calculatePredictiveLeadScore(input: LeadScoringInput): AiLeadScoreInsight {
  const factors: string[] = [];
  const riskFactors: string[] = [];
  const breakdown: LeadScoreBreakdownItem[] = [];

  // 1. Decision-maker seniority weight (max +30)
  const titleLower = (input.title || '').toLowerCase();
  let seniorityPts = 5;
  let seniorityLabel = 'Individual Contributor / Unspecified Title';

  if (
    /\b(ceo|cto|cfo|coo|cio|cmo|ciso|chief|founder|co-founder|president|vp|vice president|evp|svp|managing director|partner)\b/.test(
      titleLower
    )
  ) {
    seniorityPts = 30;
    seniorityLabel = `Executive Decision Maker (${input.title})`;
    factors.push(`Executive seniority verified (${input.title}): C-level / VP decision authority (+30 pts)`);
  } else if (/\b(director|head|avp)\b/.test(titleLower)) {
    seniorityPts = 20;
    seniorityLabel = `Director / Department Head (${input.title})`;
    factors.push(`Senior leadership role (${input.title}): Director-level budget influence (+20 pts)`);
  } else if (/\b(manager|lead|principal|architect|supervisor)\b/.test(titleLower)) {
    seniorityPts = 10;
    seniorityLabel = `Manager / Team Lead (${input.title})`;
    factors.push(`Operational stakeholder (${input.title}): Manager evaluation access (+10 pts)`);
    riskFactors.push('Mid-level title may require VP/Director executive sign-off');
  } else {
    riskFactors.push(
      input.title
        ? `Non-executive role ("${input.title}") increases stakeholder alignment risk`
        : 'Job title missing — decision-maker seniority not yet confirmed'
    );
  }

  breakdown.push({
    category: 'Decision-Maker Seniority',
    label: seniorityLabel,
    points: seniorityPts,
    maxPoints: 30,
    isPositive: seniorityPts >= 15,
  });

  // 2. Company size / headcount weight (max +25)
  const sizeRaw = (input.companySize || '').toLowerCase().trim();
  let sizePts = 5;
  let sizeLabel = 'Unknown / Micro (<10 staff)';

  if (
    sizeRaw.includes('500+') ||
    sizeRaw.includes('1000') ||
    sizeRaw.includes('500-1000') ||
    sizeRaw.includes('enterprise')
  ) {
    sizePts = 25;
    sizeLabel = `Enterprise Scale (${input.companySize})`;
    factors.push(`Enterprise headcount tier (${input.companySize} employees) fits multi-seat rollout (+25 pts)`);
  } else if (
    sizeRaw.includes('100-499') ||
    sizeRaw.includes('100-500') ||
    sizeRaw.includes('250') ||
    sizeRaw.includes('251-500') ||
    sizeRaw.includes('100+')
  ) {
    sizePts = 15;
    sizeLabel = `Mid-Market Scale (${input.companySize})`;
    factors.push(`Mid-market company size (${input.companySize} employees) shows strong expansion fit (+15 pts)`);
  } else if (
    sizeRaw.includes('10-99') ||
    sizeRaw.includes('51-250') ||
    sizeRaw.includes('50-100') ||
    sizeRaw.includes('11-50') ||
    sizeRaw.includes('10-50')
  ) {
    sizePts = 10;
    sizeLabel = `Growth SMB (${input.companySize})`;
    factors.push(`Growing SMB organization (${input.companySize} employees) (+10 pts)`);
  } else if (!sizeRaw && (input.estimatedValue || 0) >= 800000) {
    // Infer mid-market+ fit when companySize wasn't explicitly captured on legacy records
    sizePts = 15;
    sizeLabel = 'Estimated Mid-Market (Inferred from Deal Size)';
    factors.push('Commercial scope indicates mid-market to enterprise account size (+15 pts)');
  } else {
    riskFactors.push(
      sizeRaw
        ? `Small organization tier (${input.companySize}) may limit expansion seats`
        : 'Company headcount tier not specified — verify employee count during discovery'
    );
  }

  breakdown.push({
    category: 'Company Size Tier',
    label: sizeLabel,
    points: sizePts,
    maxPoints: 25,
    isPositive: sizePts >= 15,
  });

  // 3. Inbound acquisition channel weight (max +25)
  const source = (input.source || 'Website') as string;
  let sourcePts = 8;
  let sourceLabel = source;

  if (source === 'Referral') {
    sourcePts = 25;
    factors.push('Warm Referral acquisition channel yields highest historical win conversion (+25 pts)');
  } else if (source === 'Website') {
    sourcePts = 20;
    factors.push('Direct Website inbound inquiry signals active solution search (+20 pts)');
  } else if (['Inbound', 'LinkedIn', 'Event', 'Email', 'Advertisement'].includes(source)) {
    sourcePts = 15;
    factors.push(`Inbound / engaged channel (${source}) demonstrates active interest (+15 pts)`);
  } else {
    sourcePts = 8;
    riskFactors.push(`Outbound / cold channel (${source}) typically carries higher early drop-off risk`);
  }

  breakdown.push({
    category: 'Acquisition Channel',
    label: sourceLabel,
    points: sourcePts,
    maxPoints: 25,
    isPositive: sourcePts >= 15,
  });

  // 4. Engagement frequency & recent touchpoints (max +10)
  const touches = input.engagementCount || 0;
  const hasRecentContact = Boolean(
    input.lastContactedAt &&
      Date.now() - new Date(input.lastContactedAt).getTime() <= 14 * 24 * 60 * 60 * 1000
  );
  const activeStage = input.status === 'Contacted' || input.status === 'Qualified' || input.status === 'Converted';
  let engagementPts = 0;
  let engagementLabel = 'No recent touchpoints logged';

  if (touches >= 1 || hasRecentContact || activeStage) {
    engagementPts = 10;
    engagementLabel =
      touches > 0
        ? `${touches} logged touchpoint${touches > 1 ? 's' : ''} / calls`
        : activeStage
        ? `Active stage (${input.status}) with recent outreach`
        : 'Contacted within past 14 days';
    factors.push(`Active engagement telemetry: ${engagementLabel} (+10 pts)`);
  } else {
    riskFactors.push('No recent calls, demos, or follow-up touchpoints logged yet');
  }

  breakdown.push({
    category: 'Engagement Frequency',
    label: engagementLabel,
    points: engagementPts,
    maxPoints: 10,
    isPositive: engagementPts > 0,
  });

  // 5. Commercial deal value fit (max +10)
  const estVal = Number(input.estimatedValue || 0);
  let valuePts = 0;
  let valueLabel = estVal > 0 ? `₹${estVal.toLocaleString('en-IN')}` : 'Unspecified';

  if (estVal >= 500000) {
    valuePts = 10;
    factors.push(`Strong commercial value fit (₹${(estVal / 100000).toFixed(1)}L estimated deal) (+10 pts)`);
  } else if (estVal >= 100000) {
    valuePts = 5;
    factors.push(`Standard commercial deal value (₹${(estVal / 100000).toFixed(1)}L) (+5 pts)`);
  } else {
    riskFactors.push('Estimated deal value is below ₹1L or not yet scoped');
  }

  breakdown.push({
    category: 'Commercial Value Fit',
    label: valueLabel,
    points: valuePts,
    maxPoints: 10,
    isPositive: valuePts >= 5,
  });

  // Check contactability risks
  if (!input.phone || input.phone.trim().length < 7) {
    riskFactors.push('Direct phone number missing — outbound follow-up limited to email');
  }

  const rawScore = seniorityPts + sizePts + sourcePts + engagementPts + valuePts;
  const score = Math.max(0, Math.min(100, rawScore));

  const intentLevel: 'High' | 'Medium' | 'Low' =
    score >= 80 ? 'High' : score >= 50 ? 'Medium' : 'Low';

  const recommendedAction =
    intentLevel === 'High'
      ? 'High conversion propensity — qualify immediately, schedule architectural demo, and convert to Pipeline Deal.'
      : intentLevel === 'Medium'
      ? 'Moderate intent — schedule discovery call to confirm executive sponsorship and budget timeline.'
      : 'Early-stage nurture — log discovery outreach, enrich company size, and validate decision-maker title.';

  return {
    score,
    intentLevel,
    factors,
    riskFactors,
    breakdown,
    recommendedAction,
    lastEvaluatedAt: new Date().toISOString(),
  };
}

export function getIntentClassification(score: number): {
  level: 'High' | 'Medium' | 'Low';
  label: string;
  badgeClass: string;
  numericScore: number;
} {
  const numericScore = Number.isFinite(Number(score))
    ? Math.max(0, Math.min(100, Math.round(Number(score))))
    : 0;

  if (numericScore >= 80) {
    return {
      level: 'High',
      label: 'High Intent',
      numericScore,
      badgeClass:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (numericScore >= 50) {
    return {
      level: 'Medium',
      label: 'Medium Intent',
      numericScore,
      badgeClass:
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    level: 'Low',
    label: 'Low Intent',
    numericScore,
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}
