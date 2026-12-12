/**
 * Shared client-side query string, sorting, pagination, and entity-relation helpers
 * used across CRM service modules and offline fallback paths.
 */

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>
): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || value === 'All') {
      continue;
    }
    searchParams.set(key, String(value));
  }
  return searchParams.toString();
}

export function sortRecords<T>(
  list: T[],
  sortBy: keyof T,
  sortOrder: 'asc' | 'desc' = 'desc'
): T[] {
  return [...list].sort((a, b) => {
    const valA = a[sortBy] ?? '';
    const valB = b[sortBy] ?? '';
    if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
    if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });
}

export function paginateRecords<T>(
  list: T[],
  page?: number,
  pageSize?: number
): { data: T[]; total: number } {
  const total = list.length;
  if (!page || !pageSize) {
    return { data: list, total };
  }
  const start = (page - 1) * pageSize;
  return {
    data: list.slice(start, start + pageSize),
    total,
  };
}

export interface RelatedEntityLinkable {
  relatedEntityId?: string;
  relatedLeadId?: string;
  relatedContactId?: string;
  relatedCompanyId?: string;
  relatedDealId?: string;
}

export function matchesRelatedEntity<T extends RelatedEntityLinkable>(
  record: T,
  entityId: string
): boolean {
  return (
    record.relatedEntityId === entityId ||
    record.relatedLeadId === entityId ||
    record.relatedContactId === entityId ||
    record.relatedCompanyId === entityId ||
    record.relatedDealId === entityId
  );
}

export function filterByRelatedEntityParams<T extends RelatedEntityLinkable>(
  list: T[],
  params: RelatedEntityLinkable
): T[] {
  const ids = [
    params.relatedEntityId,
    params.relatedLeadId,
    params.relatedContactId,
    params.relatedDealId,
    params.relatedCompanyId,
  ].filter((id): id is string => Boolean(id));

  if (ids.length === 0) return list;
  return list.filter((item) => ids.every((id) => matchesRelatedEntity(item, id)));
}
