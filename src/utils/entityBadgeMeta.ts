import { Building2, Contact as ContactIcon, Users } from 'lucide-react';
import { SearchEntityType } from './smartSearch';

export interface SearchEntityBadgeMeta {
  label: 'Contact' | 'Company' | 'Lead';
  Icon: typeof Users;
  pillClass: string;
  badgeClass: string;
}

const ENTITY_BADGE_MAP: Record<SearchEntityType, SearchEntityBadgeMeta> = {
  contact: {
    label: 'Contact',
    Icon: ContactIcon,
    pillClass: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  company: {
    label: 'Company',
    Icon: Building2,
    pillClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  lead: {
    label: 'Lead',
    Icon: Users,
    pillClass: 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
};

/**
 * Shared visual metadata (label, icon, Tailwind pill/badge classes) for CRM entity search results.
 */
export function getSearchEntityBadgeMeta(type: SearchEntityType): SearchEntityBadgeMeta {
  return ENTITY_BADGE_MAP[type] || ENTITY_BADGE_MAP.lead;
}
