import { Router, Response } from 'express';
import { Prisma } from '@prisma/client';
import { getDb } from '../db/connection';
import { validateBody } from '../validators/validate';
import { createContactSchema, updateContactSchema } from '../validators/crmValidators';
import { authenticateToken, enforceMethodRbac, AuthenticatedRequest } from '../middleware/auth';
import { logServerActivity, getOrgWhere } from '../utils/activityLogger';
import {
  buildSearchOr,
  cleanupEntityActivities,
  executePaginatedQuery,
  parsePaginationParams,
} from '../utils/queryHelpers';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import { assertOwnerReassignmentAllowed, assertRecordOwnership, hasOrgWideWriteAccess } from '../utils/ownershipAcl';

const router = Router();
router.use(authenticateToken);
router.use(
  enforceMethodRbac({
    createRoles: ['Super Admin', 'Admin', 'Manager', 'Sales', 'Marketing Executive'],
    updateRoles: ['Super Admin', 'Admin', 'Manager', 'Sales', 'Marketing Executive'],
    deleteRoles: ['Super Admin', 'Admin'],
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const { search, companyId, status, ownerId } = req.query;
    const where: Prisma.ContactWhereInput = {
      organizationId: getOrgWhere(req.user?.organizationId),
    };

    const searchOr = buildSearchOr(search, ['name', 'email', 'phone', 'jobTitle', 'companyName', 'location']);
    if (searchOr) where.OR = searchOr;
    if (companyId && companyId !== 'All') where.companyId = String(companyId);
    if (status && status !== 'All') where.status = String(status);
    if (ownerId && ownerId !== 'All') where.ownerId = String(ownerId);

    const pagination = parsePaginationParams(req.query);
    const { rows, total } = await executePaginatedQuery(
      (args) =>
        prisma.contact.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          ...args,
        }),
      () => prisma.contact.count({ where }),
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
    const contactId = req.params.id;
    const [contact, activities, tasks] = await Promise.all([
      prisma.contact.findFirst({
        where: { id: contactId, organizationId: orgWhere },
      }),
      prisma.activity.findMany({
        where: {
          organizationId: orgWhere,
          OR: [{ relatedContactId: contactId }, { relatedEntityId: contactId }],
        },
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        take: 15,
      }),
      prisma.task.findMany({
        where: {
          organizationId: orgWhere,
          OR: [{ relatedContactId: contactId }, { relatedEntityId: contactId }],
        },
        orderBy: { dueDate: 'asc' },
        take: 10,
      }),
    ]);
    if (!contact) throw new AppError(404, 'Contact not found.');

    res.json({ success: true, data: { ...contact, activities, tasks } });
  })
);

router.post(
  '/',
  validateBody(createContactSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const orgId = req.user?.organizationId || 'org_inbox_01';
    const id = `cnt_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

    let companyName = typeof req.body.companyName === 'string' ? req.body.companyName.trim() : '';
    if (req.body.companyId && !companyName) {
      const comp = await prisma.company.findFirst({
        where: { id: req.body.companyId, organizationId: getOrgWhere(orgId) },
        select: { name: true },
      });
      if (comp) companyName = comp.name;
    }

    assertOwnerReassignmentAllowed(req.user, req.body.ownerId, undefined, 'contact');
    const resolvedOwnerId = hasOrgWideWriteAccess(req.user?.role)
      ? req.body.ownerId || req.user?.id || 'usr_1'
      : req.user?.id || 'usr_1';
    const resolvedOwnerName = hasOrgWideWriteAccess(req.user?.role)
      ? req.body.ownerName || req.user?.name || 'Account Executive'
      : req.user?.name || 'Account Executive';

    const contact = await prisma.contact.create({
      data: {
        ...req.body,
        id,
        organizationId: orgId,
        email: String(req.body.email).trim().toLowerCase(),
        companyName: companyName || req.body.companyName || '',
        ownerId: resolvedOwnerId,
        ownerName: resolvedOwnerName,
      },
    });

    void logServerActivity({
      organizationId: orgId,
      type: 'Note',
      title: `Contact Added: ${contact.name}`,
      description: `Added ${contact.name}${contact.jobTitle ? ` (${contact.jobTitle})` : ''} at ${contact.companyName}.`,
      performedById: req.user?.id || contact.ownerId || undefined,
      performedByName: req.user?.name || contact.ownerName || undefined,
      relatedEntityId: contact.id,
      relatedEntityType: 'Contact',
      relatedEntityName: contact.name,
      relatedCompanyId: contact.companyId,
      relatedCompanyName: contact.companyName,
    }).catch(() => {});

    res.status(201).json({ success: true, data: contact, message: 'Contact created successfully.' });
  })
);

router.put(
  '/:id',
  validateBody(updateContactSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const orgWhere = getOrgWhere(req.user?.organizationId);
    const shouldLookupCompany = Boolean(req.body.companyId && !req.body.companyName);
    const [existing, comp] = await Promise.all([
      prisma.contact.findFirst({
        where: { id: req.params.id, organizationId: orgWhere },
        select: { id: true, ownerId: true },
      }),
      shouldLookupCompany
        ? prisma.company.findFirst({
            where: { id: req.body.companyId, organizationId: orgWhere },
            select: { name: true },
          })
        : Promise.resolve(null),
    ]);
    if (!existing) throw new AppError(404, 'Contact not found.');
    assertRecordOwnership(req.user, existing.ownerId, 'contact');
    assertOwnerReassignmentAllowed(req.user, req.body.ownerId, existing.ownerId, 'contact');

    const updateData: Record<string, any> = { ...req.body };
    if (typeof updateData.email === 'string') {
      updateData.email = updateData.email.trim().toLowerCase();
    }
    if (comp) {
      updateData.companyName = comp.name;
    }

    const contact = await prisma.contact.update({
      where: { id: existing.id },
      data: updateData,
    });
    res.json({ success: true, data: contact, message: 'Contact updated.' });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const orgWhere = getOrgWhere(req.user?.organizationId);
    await Promise.all([
      getDb().contact.deleteMany({
        where: { id: req.params.id, organizationId: orgWhere },
      }),
      cleanupEntityActivities(orgWhere, 'relatedContactId', req.params.id),
    ]);
    res.json({ success: true, data: { id: req.params.id }, message: 'Contact deleted.' });
  })
);

export default router;
