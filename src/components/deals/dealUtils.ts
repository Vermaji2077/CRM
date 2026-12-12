import { Deal, DealStage } from '../../types';
import { STAGE_PROBABILITIES } from '../../services/dealsService';

export interface StageColumnConfig {
  id: DealStage;
  label: string;
  defaultProbability: number;
  dotColor: string;
  accentBorderClass: string;
  badgeClass: string;
  dropBorderClass: string;
}

export const PIPELINE_STAGES: StageColumnConfig[] = [
  {
    id: 'New',
    label: 'New',
    defaultProbability: STAGE_PROBABILITIES.New,
    dotColor: 'bg-slate-500',
    accentBorderClass: 'border-t-slate-400 dark:border-t-slate-500',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dropBorderClass: 'border-slate-500 dark:border-slate-400 bg-slate-200/60 dark:bg-slate-800/70',
  },
  {
    id: 'Qualified',
    label: 'Qualified',
    defaultProbability: STAGE_PROBABILITIES.Qualified,
    dotColor: 'bg-sky-600',
    accentBorderClass: 'border-t-sky-600/80 dark:border-t-sky-400/70',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dropBorderClass: 'border-sky-600 dark:border-sky-400 bg-slate-200/60 dark:bg-slate-800/70',
  },
  {
    id: 'Proposal',
    label: 'Proposal',
    defaultProbability: STAGE_PROBABILITIES.Proposal,
    dotColor: 'bg-amber-600',
    accentBorderClass: 'border-t-amber-600/80 dark:border-t-amber-400/70',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dropBorderClass: 'border-amber-600 dark:border-amber-400 bg-slate-200/60 dark:bg-slate-800/70',
  },
  {
    id: 'Negotiation',
    label: 'Negotiation',
    defaultProbability: STAGE_PROBABILITIES.Negotiation,
    dotColor: 'bg-indigo-600',
    accentBorderClass: 'border-t-indigo-600/80 dark:border-t-indigo-400/70',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dropBorderClass: 'border-indigo-600 dark:border-indigo-400 bg-slate-200/60 dark:bg-slate-800/70',
  },
  {
    id: 'Won',
    label: 'Won',
    defaultProbability: STAGE_PROBABILITIES.Won,
    dotColor: 'bg-emerald-600',
    accentBorderClass: 'border-t-emerald-600/80 dark:border-t-emerald-400/70',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dropBorderClass: 'border-emerald-600 dark:border-emerald-400 bg-slate-200/60 dark:bg-slate-800/70',
  },
  {
    id: 'Lost',
    label: 'Lost',
    defaultProbability: STAGE_PROBABILITIES.Lost,
    dotColor: 'bg-rose-600',
    accentBorderClass: 'border-t-rose-600/80 dark:border-t-rose-400/70',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dropBorderClass: 'border-rose-600 dark:border-rose-400 bg-slate-200/60 dark:bg-slate-800/70',
  },
];

const ACTIVE_PROGRESSION_CHAIN: DealStage[] = ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won'];

export function getNextStage(current: DealStage): DealStage | null {
  const idx = ACTIVE_PROGRESSION_CHAIN.indexOf(current);
  if (idx === -1 || idx >= ACTIVE_PROGRESSION_CHAIN.length - 1) return null;
  return ACTIVE_PROGRESSION_CHAIN[idx + 1];
}

export function formatLakhs(value: number, decimals = 1): string {
  const lakhs = (Number(value) || 0) / 100000;
  return `₹${lakhs.toFixed(decimals)}L`;
}

export function formatINR(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

export function getWeightedValue(deal: Pick<Deal, 'value' | 'probability'>): number {
  return Math.round((Number(deal.value) || 0) * ((Number(deal.probability) || 0) / 100));
}

export function getDaysInStage(deal: Pick<Deal, 'stageUpdatedAt' | 'updatedAt' | 'createdAt'>): number {
  const ref = deal.stageUpdatedAt || deal.updatedAt || deal.createdAt;
  const ts = ref ? Date.parse(ref) : NaN;
  if (isNaN(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / 86400000));
}

export interface ClosingCountdown {
  label: string;
  isOverdue: boolean;
  tone: 'overdue' | 'soon' | 'normal' | 'closed';
  daysDelta: number;
}

export function getClosingCountdown(
  deal: Pick<Deal, 'stage' | 'expectedCloseDate' | 'actualCloseDate'>
): ClosingCountdown {
  if (deal.stage === 'Won' || deal.stage === 'Lost') {
    const closedDate = deal.actualCloseDate
      ? deal.actualCloseDate.split('T')[0]
      : deal.expectedCloseDate;
    return {
      label: `${deal.stage === 'Won' ? 'Won' : 'Closed'} ${closedDate}`,
      isOverdue: false,
      tone: 'closed',
      daysDelta: 0,
    };
  }

  const targetTs = Date.parse(deal.expectedCloseDate);
  if (isNaN(targetTs)) {
    return { label: deal.expectedCloseDate || 'No date', isOverdue: false, tone: 'normal', daysDelta: 0 };
  }

  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const targetDate = new Date(targetTs);
  const targetMidnight = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  ).getTime();

  const daysDelta = Math.round((targetMidnight - todayMidnight) / 86400000);

  if (daysDelta < 0) {
    return {
      label: `Overdue by ${Math.abs(daysDelta)}d`,
      isOverdue: true,
      tone: 'overdue',
      daysDelta,
    };
  }
  if (daysDelta === 0) {
    return {
      label: 'Due today',
      isOverdue: false,
      tone: 'soon',
      daysDelta: 0,
    };
  }
  if (daysDelta <= 7) {
    return {
      label: `${daysDelta}d left`,
      isOverdue: false,
      tone: 'soon',
      daysDelta,
    };
  }
  return {
    label: `${daysDelta}d left`,
    isOverdue: false,
    tone: 'normal',
    daysDelta,
  };
}
