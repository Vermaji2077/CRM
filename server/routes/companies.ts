import { Router, Response } from 'express';
import { Prisma } from '@prisma/client';
import { getDb } from '../db/connection';
import { validateBody } from '../validators/validate';
import { createCompanySchema, updateCompanySchema } from '../validators/crmValidators';
import { authenticateToken, enforceMethodRbac, AuthenticatedRequest } from '../middleware/auth';
import { getOrgWhere } from '../utils/activityLogger';
import {
  buildSearchOr,
  cleanupEntityActivities,
  executePaginatedQuery,
  parsePaginationParams,
} from '../utils/queryHelpers';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import { assertOwnerReassignmentAllowed, assertRecordOwnership, hasOrgWideWriteAccess } from '../utils/ownershipAcl';
import { normalizeCompanyAnnualRevenueInput } from '../../src/utils/companyRevenue';

const router = Router();
router.use(authenticateToken);
router.use(
  enforceMethodRbac({
    createRoles: ['Super Admin', 'Admin', 'Manager', 'Sales'],
    updateRoles: ['Super Admin', 'Admin', 'Manager', 'Sales'],
    deleteRoles: ['Super Admin', 'Admin'],
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const { search, industry, status, ownerId } = req.query;
    const where: Prisma.CompanyWhereInput = {
      organizationId: getOrgWhere(req.user?.organizationId),
    };

    const searchOr = buildSearchOr(search, ['name', 'industry', 'location', 'email']);
    if (searchOr) where.OR = searchOr;
    if (industry && industry !== 'All') where.industry = String(industry);
    if (status && status !== 'All') where.status = String(status);
    if (ownerId && ownerId !== 'All') where.ownerId = String(ownerId);

    const pagination = parsePaginationParams(req.query);
    const { rows, total } = await executePaginatedQuery(
      (args) =>
        prisma.company.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          ...args,
        }),
      () => prisma.company.count({ where }),
      pagination
    );

    res.json({ success: true, data: rows, meta: pagination.buildMeta(total, rows.length) });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const orgWhere = getOrgWhere(req.user?.organizationId);
    const companyId = req.params.id;
    const [company, contacts, deals] = await Promise.all([
      prisma.company.findFirst({
        where: { id: companyId, organizationId: orgWhere },
      }),
      prisma.contact.findMany({
        where: { companyId, organizationId: orgWhere },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.deal.findMany({
        where: { companyId, organizationId: orgWhere },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    if (!company) throw new AppError(404, 'Company not found.');

    const totalDealValue = deals.reduce((acc, d) => acc + (d.value || 0), 0);
    res.json({ success: true, data: { ...company, contacts, deals, totalDealValue } });
  })
);

router.post(
  '/',
  validateBody(createCompanySchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const orgId = req.user?.organizationId || 'org_inbox_01';
    const id = `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const payload = { ...req.body };
    if (typeof payload.annualRevenue === 'string') {
      payload.annualRevenue = normalizeCompanyAnnualRevenueInput(payload.annualRevenue);
    }
    assertOwnerReassignmentAllowed(req.user, payload.ownerId, undefined, 'company');
    const resolvedOwnerId = hasOrgWideWriteAccess(req.user?.role)
      ? payload.ownerId || req.user?.id || 'usr_1'
      : req.user?.id || 'usr_1';
    const resolvedOwnerName = hasOrgWideWriteAccess(req.user?.role)
      ? payload.ownerName || req.user?.name || 'Account Executive'
      : req.user?.name || 'Account Executive';
    const company = await getDb().company.create({
      data: {
        ...payload,
        id,
        organizationId: orgId,
        ownerId: resolvedOwnerId,
        ownerName: resolvedOwnerName,
      },
    });
    res.status(201).json({ success: true, data: company, message: 'Company account created.' });
  })
);

router.put(
  '/:id',
  validateBody(updateCompanySchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const orgWhere = getOrgWhere(req.user?.organizationId);
    const existing = await prisma.company.findFirst({
      where: { id: req.params.id, organizationId: orgWhere },
      select: { id: true, ownerId: true },
    });
    if (!existing) throw new AppError(404, 'Company not found.');
    assertRecordOwnership(req.user, existing.ownerId, 'company');
    assertOwnerReassignmentAllowed(req.user, req.body.ownerId, existing.ownerId, 'company');

    const payload = { ...req.body };
    if (typeof payload.annualRevenue === 'string') {
      payload.annualRevenue = normalizeCompanyAnnualRevenueInput(payload.annualRevenue);
    }
    const company = await prisma.company.update({
      where: { id: existing.id },
      data: payload,
    });
    res.json({ success: true, data: company, message: 'Company updated.' });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const orgWhere = getOrgWhere(req.user?.organizationId);
    await Promise.all([
      prisma.company.deleteMany({
        where: { id: req.params.id, organizationId: orgWhere },
      }),
      cleanupEntityActivities(orgWhere, 'relatedCompanyId', req.params.id),
    ]);
    res.json({ success: true, data: { id: req.params.id }, message: 'Company deleted.' });
  })
);

export default router;
