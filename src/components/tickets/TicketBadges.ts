import { TicketPriority } from '../../types';

export const PRIORITY_BADGE: Record<TicketPriority, string> = {
  Urgent: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  High: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  Medium: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  Low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const SLA_BADGE: Record<string, string> = {
  'On Track': 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  'At Risk': 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  Breached: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  Met: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
};
