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
