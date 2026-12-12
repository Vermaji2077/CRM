import { Response } from 'express';
import { getDb, isDbConnected } from '../db/connection';

export type ActivityRelationColumn =
  | 'relatedLeadId'
  | 'relatedContactId'
  | 'relatedCompanyId'
  | 'relatedDealId';

export async function cleanupEntityActivities(
  orgWhere: string | { in: string[] },
  relationColumn: ActivityRelationColumn,
  entityId: string
): Promise<void> {
  await getDb()
    .activity.deleteMany({
      where: {
        organizationId: orgWhere,
        OR: [{ [relationColumn]: entityId }, { relatedEntityId: entityId }],
      },
    })
    .catch(() => {});
}

export function ensureDbConnected(res: Response): boolean {
  if (!isDbConnected()) {
    res.status(503).json({
      success: false,
      message: 'Database disconnected. Using client fallback.',
    });
    return false;
  }
  return true;
}

export interface ParsedPagination {
  pageNum: number;
  limitNum: number;
  hasPagination: boolean;
  prismaArgs: { skip?: number; take?: number };
  buildMeta: (total: number, rowsLength: number) => {
    total: number;
    page: number;
    pageSize: number;
  };
}

export function parsePaginationParams(
  query: Record<string, unknown>,
  defaultLimit?: number
): ParsedPagination {
  const rawPage = query.page;
  const rawLimit = query.limit ?? query.pageSize;

  const parsedPage = parseInt(String(rawPage ?? ''), 10);
  const parsedLimit = parseInt(String(rawLimit ?? ''), 10);

  if (defaultLimit !== undefined) {
    const pageNum = Math.max(1, Number.isNaN(parsedPage) ? 1 : parsedPage);
    const limitNum = Math.max(1, Number.isNaN(parsedLimit) ? defaultLimit : parsedLimit);
    return {
      pageNum,
      limitNum,
      hasPagination: true,
      prismaArgs: { skip: (pageNum - 1) * limitNum, take: limitNum },
      buildMeta: (total) => ({ total, page: pageNum, pageSize: limitNum }),
    };
  }

  const hasPagination = !Number.isNaN(parsedPage) && !Number.isNaN(parsedLimit) && parsedLimit > 0;
  return {
    pageNum: !Number.isNaN(parsedPage) ? parsedPage : 1,
    limitNum: parsedLimit,
    hasPagination,
    prismaArgs: hasPagination ? { skip: (parsedPage - 1) * parsedLimit, take: parsedLimit } : {},
    buildMeta: (total, rowsLength) => ({
      total,
      page: !Number.isNaN(parsedPage) ? parsedPage : 1,
      pageSize: !Number.isNaN(parsedLimit) ? parsedLimit : rowsLength,
    }),
  };
}

/**
 * Runs paginated list query and total count in parallel (1 network RTT),
 * or skips COUNT(*) completely when fetching unpaginated collections.
 */
export async function executePaginatedQuery<T>(
  findRows: (args: { skip?: number; take?: number }) => Promise<T[]>,
  countTotal: () => Promise<number>,
  pagination: ParsedPagination
): Promise<{ rows: T[]; total: number }> {
  if (!pagination.hasPagination || pagination.prismaArgs.take === undefined) {
    const rows = await findRows(pagination.prismaArgs);
    return { rows, total: rows.length };
  }

  const [rows, total] = await Promise.all([
    findRows(pagination.prismaArgs),
    countTotal(),
  ]);
  return { rows, total };
}

export function buildSearchOr(
  search: unknown,
  fields: readonly string[]
): Array<Record<string, { contains: string; mode: 'insensitive' }>> | undefined {
  if (typeof search !== 'string' || !search.trim()) return undefined;
  const term = search.trim();
  return fields.map((field) => ({
    [field]: { contains: term, mode: 'insensitive' as const },
  }));
}

export function buildRelatedEntityOr(entityId: string) {
  return [
    { relatedEntityId: entityId },
    { relatedLeadId: entityId },
    { relatedContactId: entityId },
    { relatedCompanyId: entityId },
    { relatedDealId: entityId },
  ];
}

export function parseSortParams(
  sortBy: unknown,
  sortOrder: unknown,
  allowedFields: ReadonlySet<string>,
  defaultField: string
): { sortField: string; sortDir: 'asc' | 'desc' } {
  const sortField = typeof sortBy === 'string' && allowedFields.has(sortBy) ? sortBy : defaultField;
  const sortDir = sortOrder === 'asc' ? 'asc' : 'desc';
  return { sortField, sortDir };
}
