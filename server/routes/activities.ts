import { Router, Response } from 'express';
import { Prisma } from '@prisma/client';
import { getDb } from '../db/connection';
import { validateBody } from '../validators/validate';
import { createActivitySchema } from '../validators/crmValidators';
import { authenticateToken, enforceMethodRbac, AuthenticatedRequest } from '../middleware/auth';
import {
  buildDateRangeQuery,
  getOrgWhere,
  logServerActivity,
  normalizeEntityBinding,
} from '../utils/activityLogger';
import {
  buildRelatedEntityOr,
  buildSearchOr,
  executePaginatedQuery,
  parsePaginationParams,
} from '../utils/queryHelpers';
import { asyncHandler, AppError } from '../utils/httpHelpers';

const router = Router();
router.use(authenticateToken);
router.use(
  enforceMethodRbac({
    createRoles: ['Super Admin', 'Admin', 'Manager', 'Sales'],
    updateRoles: ['Super Admin', 'Admin', 'Manager'],
    deleteRoles: ['Super Admin', 'Admin', 'Manager'],
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const { type, dateRange, startDate, endDate, performedById, relatedEntityId, search } = req.query;

    const where: Prisma.ActivityWhereInput = {
      organizationId: getOrgWhere(req.user?.organizationId),
    };
    const andClauses: Prisma.ActivityWhereInput[] = [];

    if (type && type !== 'All') where.type = String(type);
    if (performedById && performedById !== 'All') where.performedById = String(performedById);
    if (relatedEntityId && typeof relatedEntityId === 'string' && relatedEntityId.trim()) {
      andClauses.push({ OR: buildRelatedEntityOr(relatedEntityId.trim()) });
    }

    const searchOr = buildSearchOr(search, [
      'title',
      'description',
      'performedByName',
      'attendees',
      'relatedEntityName',
      'relatedCompanyName',
      'relatedLeadName',
      'relatedContactName',
      'relatedDealName',
    ]);
    if (searchOr) andClauses.push({ OR: searchOr });

    const dateBounds = buildDateRangeQuery(dateRange, startDate, endDate);
    if (dateBounds) {
      where.occurredAt = {
        ...(dateBounds.start ? { gte: dateBounds.start.toISOString() } : {}),
        ...(dateBounds.end ? { lte: dateBounds.end.toISOString() } : {}),
      };
    }

    if (andClauses.length > 0) where.AND = andClauses;

    const pagination = parsePaginationParams(req.query, 150);
    const { rows, total } = await executePaginatedQuery(
      (args) =>
        prisma.activity.findMany({
          where,
          orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
          ...args,
        }),
      () => prisma.activity.count({ where }),
      pagination
    );

    res.json({ success: true, data: rows, meta: pagination.buildMeta(total, rows.length) });
  })
);

router.get(
  '/entity/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const entityId = req.params.id;
    const rows = await getDb().activity.findMany({
      where: {
        organizationId: getOrgWhere(req.user?.organizationId),
        OR: buildRelatedEntityOr(entityId),
      },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    res.json({ success: true, data: rows, meta: { total: rows.length } });
  })
);

router.post(
  '/',
  validateBody(createActivitySchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const orgId = req.user?.organizationId || 'org_inbox_01';
    const normalized = normalizeEntityBinding(req.body);

    const activity = await logServerActivity({
      ...normalized,
      organizationId: orgId,
      performedById: normalized.performedById || req.user?.id || 'usr_1',
      performedByName: normalized.performedByName || req.user?.name || 'Administrator',
      occurredAt: normalized.occurredAt || new Date().toISOString(),
    });

    res.status(201).json({ success: true, data: activity, message: 'Activity logged.' });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const deleted = await getDb().activity.deleteMany({
      where: {
        id: req.params.id,
        organizationId: getOrgWhere(req.user?.organizationId),
      },
    });
    if (deleted.count === 0) throw new AppError(404, 'Activity not found.');
    res.json({ success: true, data: { id: req.params.id }, message: 'Activity deleted.' });
  })
);

export default router;
