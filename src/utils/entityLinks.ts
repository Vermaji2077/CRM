export interface EntityLinkFields {
  relatedEntityId?: string;
  relatedEntityType?: string;
  relatedEntityName?: string;
  relatedDealId?: string;
  relatedDealName?: string;
  relatedLeadId?: string;
  relatedLeadName?: string;
  relatedContactId?: string;
  relatedContactName?: string;
  relatedCompanyId?: string;
  relatedCompanyName?: string;
}

export interface ResolvedEntityTarget {
  type: 'Deal' | 'Lead' | 'Contact' | 'Company' | 'Task' | 'Record';
  id?: string;
  name: string;
  url: string | null;
}

const ROUTE_BY_TYPE: Record<string, string> = {
  deal: '/deals',
  lead: '/leads',
  contact: '/contacts',
  company: '/companies',
  task: '/tasks',
};

/**
 * Resolves a task or activity's linked CRM record into a canonical type, label,
 * and deep-link URL (`?open=<id>` or `?search=<name>`).
 */
export function resolveRelatedEntityTarget(record: EntityLinkFields): ResolvedEntityTarget | null {
  let type: ResolvedEntityTarget['type'] = 'Record';
  let id: string | undefined;
  let name: string | undefined;

  if (record.relatedDealId || record.relatedDealName) {
    type = 'Deal';
    id =
      record.relatedDealId ||
      (record.relatedEntityType === 'Deal' ? record.relatedEntityId : undefined);
    name = record.relatedDealName || record.relatedEntityName;
  } else if (record.relatedLeadId || record.relatedLeadName) {
    type = 'Lead';
    id =
      record.relatedLeadId ||
      (record.relatedEntityType === 'Lead' ? record.relatedEntityId : undefined);
    name = record.relatedLeadName || record.relatedEntityName;
  } else if (record.relatedContactId || record.relatedContactName) {
    type = 'Contact';
    id =
      record.relatedContactId ||
      (record.relatedEntityType === 'Contact' ? record.relatedEntityId : undefined);
    name = record.relatedContactName || record.relatedEntityName;
  } else if (record.relatedCompanyId || record.relatedCompanyName) {
    type = 'Company';
    id =
      record.relatedCompanyId ||
      (record.relatedEntityType === 'Company' ? record.relatedEntityId : undefined);
    name = record.relatedCompanyName || record.relatedEntityName;
  } else if (record.relatedEntityName || record.relatedEntityId) {
    const rawType = (record.relatedEntityType || 'Record').trim();
    const norm = rawType.toLowerCase();
    type =
      norm === 'deal'
        ? 'Deal'
        : norm === 'lead'
          ? 'Lead'
          : norm === 'contact'
            ? 'Contact'
            : norm === 'company'
              ? 'Company'
              : norm === 'task'
                ? 'Task'
                : 'Record';
    id = record.relatedEntityId;
    name = record.relatedEntityName || rawType;
  }

  if (!name && !id) return null;

  const baseRoute = ROUTE_BY_TYPE[type.toLowerCase()];
  let url: string | null = null;
  if (baseRoute) {
    if (id) {
      url = `${baseRoute}?open=${encodeURIComponent(id)}`;
    } else if (name) {
      url = `${baseRoute}?search=${encodeURIComponent(name)}`;
    }
  }

  return { type, id, name: name || type, url };
}

const NOTIFICATION_TITLE_PREFIX_RE =
  /^(?:Active Deal|Overdue Deal|New Deal|Deal Won|Stage Updated|Deal Marked Lost|New Task|Overdue Task|High-Intent Lead|New Lead Captured|Lead Converted|New Ticket|Ticket Escalated|Ticket Resolved|Workflow Executed|Campaign Launched|KB Published):\s*/i;

/**
 * Resolves any notification item into a concrete deep-link URL (`?open=` or `?search=`).
 * Preserves existing query deep-links and upgrades bare module routes using ticket codes or titles.
 */
export function resolveNotificationTarget(item: {
  title: string;
  detail?: string;
  to?: string;
}): string {
  const rawTo = (item.to || '/dashboard').trim() || '/dashboard';
  if (rawTo.includes('?open=') || rawTo.includes('&open=') || rawTo.includes('?search=') || rawTo.includes('&search=')) {
    return rawTo;
  }

  const [basePath, rawQuery = ''] = rawTo.split('?');
  const combinedText = `${item.title || ''} ${item.detail || ''}`;

  if (basePath === '/tickets') {
    const ticketCodeMatch = combinedText.match(/\b(TKT-\d+)\b/i);
    if (ticketCodeMatch) {
      return `/tickets?open=${encodeURIComponent(ticketCodeMatch[1].toUpperCase())}`;
    }
    const afterPrefix = item.title
      .replace(/^(?:New Ticket|Ticket Escalated|Ticket Resolved):?\s*/i, '')
      .trim();
    if (afterPrefix) {
      return `/tickets?search=${encodeURIComponent(afterPrefix)}`;
    }
  }

  const cleanTitle = (item.title || '').replace(NOTIFICATION_TITLE_PREFIX_RE, '').trim();
  const deepSearchRoutes = new Set([
    '/deals',
    '/leads',
    '/tasks',
    '/contacts',
    '/companies',
    '/activities',
    '/marketing',
    '/knowledge',
    '/automation',
  ]);

  if (cleanTitle && deepSearchRoutes.has(basePath)) {
    const sep = rawQuery ? '&' : '?';
    return `${rawTo}${sep}search=${encodeURIComponent(cleanTitle)}`;
  }

  return rawTo;
}

/**
 * Human-readable action label shown beside notification deep-links in TopNav.
 */
export function getNotificationActionLabel(resolvedTo: string): string {
  const pathOnly = resolvedTo.split('?')[0];
  switch (pathOnly) {
    case '/deals':
      return 'Open Deal';
    case '/leads':
      return 'Open Lead';
    case '/tasks':
      return 'Open Task';
    case '/tickets':
      return 'Open Ticket';
    case '/contacts':
      return 'Open Contact';
    case '/companies':
      return 'Open Company';
    case '/marketing':
      return 'Open Campaign';
    case '/knowledge':
      return 'Open Article';
    case '/automation':
      return 'Open Workflow';
    case '/activities':
      return 'View Activity';
    default:
      return 'View';
  }
}
