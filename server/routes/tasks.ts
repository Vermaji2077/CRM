import { Router, Response } from 'express';
import { Prisma } from '@prisma/client';
import { getDb } from '../db/connection';
import { validateBody } from '../validators/validate';
import { createTaskSchema, updateTaskSchema } from '../validators/crmValidators';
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
import { recordNotification } from '../utils/notificationLogger';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import { assertOwnerReassignmentAllowed, assertRecordOwnership, hasOrgWideWriteAccess } from '../utils/ownershipAcl';

const router = Router();
router.use(authenticateToken);
router.use(
  enforceMethodRbac({
    createRoles: ['Super Admin', 'Admin', 'Manager', 'Sales'],
    updateRoles: ['Super Admin', 'Admin', 'Manager', 'Sales'],
    deleteRoles: ['Super Admin', 'Admin', 'Manager'],
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const { priority, status, assignedToId, relatedEntityId, dateRange, startDate, endDate, search } = req.query;

    const where: Prisma.TaskWhereInput = {
      organizationId: getOrgWhere(req.user?.organizationId),
    };
    const andClauses: Prisma.TaskWhereInput[] = [];

    if (priority && priority !== 'All') where.priority = String(priority);
    if (assignedToId && assignedToId !== 'All') where.assignedToId = String(assignedToId);

    const dueDateFilter: Prisma.StringFilter = {};
    if (status && status !== 'All') {
      if (status === 'Overdue') {
        const todayStr = new Date().toISOString().split('T')[0];
        where.status = { not: 'Completed' };
        dueDateFilter.lt = todayStr;
      } else {
        where.status = String(status);
      }
    }

    const dateBounds = buildDateRangeQuery(dateRange, startDate, endDate);
    if (dateBounds?.start) dueDateFilter.gte = dateBounds.start.toISOString().split('T')[0];
    if (dateBounds?.end) dueDateFilter.lte = dateBounds.end.toISOString().split('T')[0];
    if (Object.keys(dueDateFilter).length > 0) where.dueDate = dueDateFilter;

    if (relatedEntityId && typeof relatedEntityId === 'string' && relatedEntityId.trim()) {
      andClauses.push({ OR: buildRelatedEntityOr(relatedEntityId.trim()) });
    }

    const searchOr = buildSearchOr(search, [
      'title',
      'description',
      'assignedToName',
      'relatedEntityName',
      'relatedCompanyName',
      'relatedLeadName',
      'relatedContactName',
      'relatedDealName',
    ]);
    if (searchOr) andClauses.push({ OR: searchOr });
    if (andClauses.length > 0) where.AND = andClauses;

    const pagination = parsePaginationParams(req.query);
    const { rows, total } = await executePaginatedQuery(
      (args) =>
        prisma.task.findMany({
          where,
          orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
          ...args,
        }),
      () => prisma.task.count({ where }),
      pagination
    );

    res.json({ success: true, data: rows, meta: pagination.buildMeta(total, rows.length) });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const task = await getDb().task.findFirst({
      where: {
        id: req.params.id,
        organizationId: getOrgWhere(req.user?.organizationId),
      },
    });
    if (!task) throw new AppError(404, 'Task not found.');
    res.json({ success: true, data: task });
  })
);

router.post(
  '/',
  validateBody(createTaskSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const orgId = req.user?.organizationId || 'org_inbox_01';
    const id = `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const normalized = normalizeEntityBinding(req.body);

    assertOwnerReassignmentAllowed(req.user, normalized.assignedToId, undefined, 'task');
    const resolvedAssigneeId = hasOrgWideWriteAccess(req.user?.role)
      ? normalized.assignedToId || req.user?.id || 'usr_1'
      : req.user?.id || 'usr_1';
    const resolvedAssigneeName = hasOrgWideWriteAccess(req.user?.role)
      ? normalized.assignedToName || req.user?.name || 'Administrator'
      : req.user?.name || 'Account Executive';

    const task = await getDb().task.create({
      data: {
        ...normalized,
        id,
        organizationId: orgId,
        assignedToName: resolvedAssigneeName,
        assignedToId: resolvedAssigneeId,
      },
    });

    void recordNotification({
      organizationId: orgId,
      title: `New Task: ${task.title}`,
      detail: `Assigned to ${task.assignedToName} • Due ${String(task.dueDate).split('T')[0]}`,
      meta: `${task.priority} Priority`,
      to: `/tasks?open=${encodeURIComponent(task.id)}`,
      severity: task.priority === 'Urgent' || task.priority === 'High' ? 'medium' : 'info',
    });

    res.status(201).json({ success: true, data: task, message: 'Task created successfully.' });
  })
);

router.put(
  '/:id',
  validateBody(updateTaskSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const orgWhere = getOrgWhere(req.user?.organizationId);
    const existing = await prisma.task.findFirst({
      where: { id: req.params.id, organizationId: orgWhere },
      select: { id: true, status: true, assignedToId: true },
    });
    if (!existing) throw new AppError(404, 'Task not found.');
    assertRecordOwnership(req.user, existing.assignedToId, 'task');
    assertOwnerReassignmentAllowed(req.user, req.body.assignedToId, existing.assignedToId, 'task');

    const normalized = normalizeEntityBinding(req.body);
    const updatePayload: Record<string, any> = { ...normalized };
    if (normalized.status === 'Completed' && existing.status !== 'Completed') {
      updatePayload.completedAt = new Date().toISOString();
    } else if (normalized.status && normalized.status !== 'Completed') {
      updatePayload.completedAt = null;
    }

    const task = await prisma.task.update({
      where: { id: existing.id },
      data: updatePayload,
    });

    if (normalized.status === 'Completed' && existing.status !== 'Completed') {
      void logServerActivity({
        organizationId: task.organizationId,
        type: 'Follow-up',
        title: `Task Completed: ${task.title}`,
        description: `Completed task${task.relatedEntityName ? ` for ${task.relatedEntityName}` : ''}.`,
        performedById: req.user?.id || task.assignedToId,
        performedByName: req.user?.name || task.assignedToName,
        relatedEntityId: task.relatedEntityId ?? undefined,
        relatedEntityType: (task.relatedEntityType as any) ?? undefined,
        relatedEntityName: task.relatedEntityName ?? undefined,
      }).catch(() => {});
    }

    res.json({ success: true, data: task, message: 'Task updated.' });
  })
);

router.patch(
  '/:id/toggle',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prisma = getDb();
    const orgWhere = getOrgWhere(req.user?.organizationId);
    const orgList = typeof orgWhere === 'string' ? [orgWhere] : orgWhere.in;
    const nowIso = new Date().toISOString();

    if (!hasOrgWideWriteAccess(req.user?.role)) {
      const ownerCheck = await prisma.task.findFirst({
        where: { id: req.params.id, organizationId: orgWhere },
        select: { id: true, assignedToId: true },
      });
      if (!ownerCheck) throw new AppError(404, 'Task not found.');
      assertRecordOwnership(req.user, ownerCheck.assignedToId, 'task');
    }

    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        organizationId: string;
        title: string;
        description: string | null;
        dueDate: string;
        dueTime: string | null;
        priority: string;
        status: string;
        assignedToName: string;
        assignedToId: string;
        relatedEntityId: string | null;
        relatedEntityType: string | null;
        relatedEntityName: string | null;
        relatedLeadId: string | null;
        relatedLeadName: string | null;
        relatedContactId: string | null;
        relatedContactName: string | null;
        relatedDealId: string | null;
        relatedDealName: string | null;
        relatedCompanyId: string | null;
        relatedCompanyName: string | null;
        completedAt: string | null;
        createdAt: Date;
        updatedAt: Date;
        isNowCompleted: boolean;
      }>
    >`
      WITH prev AS (
        SELECT "id", "status" AS "old_status"
        FROM "tasks"
        WHERE "id" = ${req.params.id}
          AND "organization_id" = ANY(${orgList}::text[])
        LIMIT 1
      ),
      upd AS (
        UPDATE "tasks" t
        SET
          "status" = CASE WHEN prev."old_status" = 'Completed' THEN 'Pending' ELSE 'Completed' END,
          "completed_at" = CASE WHEN prev."old_status" = 'Completed' THEN NULL ELSE ${nowIso} END,
          "updated_at" = NOW()
        FROM prev
        WHERE t."id" = prev."id"
        RETURNING
          t."id",
          t."organization_id" AS "organizationId",
          t."title",
          t."description",
          t."due_date" AS "dueDate",
          t."due_time" AS "dueTime",
          t."priority",
          t."status",
          t."assigned_to_name" AS "assignedToName",
          t."assigned_to_id" AS "assignedToId",
          t."related_entity_id" AS "relatedEntityId",
          t."related_entity_type" AS "relatedEntityType",
          t."related_entity_name" AS "relatedEntityName",
          t."related_lead_id" AS "relatedLeadId",
          t."related_lead_name" AS "relatedLeadName",
          t."related_contact_id" AS "relatedContactId",
          t."related_contact_name" AS "relatedContactName",
          t."related_deal_id" AS "relatedDealId",
          t."related_deal_name" AS "relatedDealName",
          t."related_company_id" AS "relatedCompanyId",
          t."related_company_name" AS "relatedCompanyName",
          t."completed_at" AS "completedAt",
          t."created_at" AS "createdAt",
          t."updated_at" AS "updatedAt",
          (prev."old_status" <> 'Completed') AS "isNowCompleted"
      )
      SELECT * FROM upd
    `;

    const row = rows[0];
    if (!row) throw new AppError(404, 'Task not found.');
    const { isNowCompleted, ...task } = row;

    if (isNowCompleted) {
      void logServerActivity({
        organizationId: task.organizationId,
        type: 'Follow-up',
        title: `Task Completed: ${task.title}`,
        description: `Marked "${task.title}" as completed (${task.priority} priority)${
          task.relatedEntityName ? ` for ${task.relatedEntityName}` : ''
        }.`,
        performedById: req.user?.id || task.assignedToId,
        performedByName: req.user?.name || task.assignedToName,
        relatedEntityId: task.relatedEntityId ?? undefined,
        relatedEntityType: (task.relatedEntityType as any) ?? undefined,
        relatedEntityName: task.relatedEntityName ?? undefined,
        relatedLeadId: task.relatedLeadId ?? undefined,
        relatedLeadName: task.relatedLeadName ?? undefined,
        relatedContactId: task.relatedContactId ?? undefined,
        relatedContactName: task.relatedContactName ?? undefined,
        relatedDealId: task.relatedDealId ?? undefined,
        relatedDealName: task.relatedDealName ?? undefined,
        relatedCompanyId: task.relatedCompanyId ?? undefined,
        relatedCompanyName: task.relatedCompanyName ?? undefined,
      }).catch(() => {});
    }

    res.json({ success: true, data: task, message: `Task marked as ${task.status}.` });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const deleted = await getDb().task.deleteMany({
      where: { id: req.params.id, organizationId: getOrgWhere(req.user?.organizationId) },
    });
    if (deleted.count === 0) throw new AppError(404, 'Task not found.');
    res.json({ success: true, data: { id: req.params.id }, message: 'Task deleted.' });
  })
);

export default router;
