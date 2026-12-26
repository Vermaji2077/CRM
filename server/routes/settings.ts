import { Router, Response } from 'express';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { validateBody } from '../validators/validate';
import {
  createOrganizationSchema,
  updateOrganizationSettingsSchema,
  updateScoringRulesSchema,
} from '../validators/crmValidators';
import { getAuditLogs, getAuditLogsPage } from '../utils/auditLogger';
import { verifySystemIntegrity } from '../services/integrityService';
import { parsePaginationParams } from '../utils/queryHelpers';
import { asyncHandler, requireDbMiddleware } from '../utils/httpHelpers';
import {
  createTenantOrganization,
  deleteTenantOrganization,
  exportGovernanceCsv,
  exportGovernanceJson,
  getOrganizationSettings,
  listAccessibleOrganizations,
  resetDemoDatabase,
  updateOrganizationSettings,
  updateScoringRules,
} from '../services/settingsGovernanceService';

const router = Router();
router.use(authenticateToken);

router.get(
  '/organizations',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await listAccessibleOrganizations(req.user?.organizationId, req.user?.role);
    res.json({ success: true, data });
  })
);

router.post(
  '/organizations',
  requireRole('Super Admin'),
  requireDbMiddleware,
  validateBody(createOrganizationSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const created = await createTenantOrganization(req, req.user, req.body);
    res.status(201).json({
      success: true,
      data: created,
      message: `Organization "${created.name}" created successfully.`,
    });
  })
);

router.delete(
  '/organizations/:id',
  requireRole('Super Admin'),
  requireDbMiddleware,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const id = await deleteTenantOrganization(req.params.id, req.user?.organizationId);
    res.json({
      success: true,
      data: { id },
      message: 'Organization deleted successfully.',
    });
  })
);

router.get(
  '/organization',
  requireDbMiddleware,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await getOrganizationSettings(req.user?.organizationId, req.user?.role);
    res.json({ success: true, data });
  })
);

router.put(
  '/organization',
  requireRole('Super Admin', 'Admin'),
  requireDbMiddleware,
  validateBody(updateOrganizationSettingsSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await updateOrganizationSettings(req, req.user, req.body);
    res.json({
      success: true,
      data,
      message: 'Organization settings updated successfully.',
    });
  })
);

router.put(
  '/scoring-rules',
  requireRole('Super Admin', 'Admin'),
  requireDbMiddleware,
  validateBody(updateScoringRulesSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await updateScoringRules(req, req.user, req.body);
    res.json({
      success: true,
      data,
      message: 'Lead scoring weights updated and saved.',
    });
  })
);

router.get(
  '/export/csv',
  requireRole('Super Admin', 'Admin'),
  requireDbMiddleware,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { filename, content } = await exportGovernanceCsv(req, req.user);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  })
);

router.get(
  '/export/json',
  requireRole('Super Admin', 'Admin'),
  requireDbMiddleware,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { filename, content } = await exportGovernanceJson(req, req.user);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  })
);

router.post(
  '/reset-demo',
  requireRole('Super Admin'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    await resetDemoDatabase();
    res.json({
      success: true,
      message: 'Database reset and re-seeded to demo state.',
    });
  })
);

router.get(
  '/audit-logs',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const pagination = parsePaginationParams(req.query);
    if (pagination.hasPagination) {
      const { items, total } = await getAuditLogsPage(req.user?.organizationId, {
        skip: pagination.prismaArgs.skip,
        limit: pagination.prismaArgs.take,
      });
      res.json({
        success: true,
        data: items,
        meta: pagination.buildMeta(total, items.length),
      });
      return;
    }

    const logs = await getAuditLogs(req.user?.organizationId);
    res.json({
      success: true,
      data: logs,
      meta: { total: logs.length },
    });
  })
);

router.post(
  '/audit-logs/verify-integrity',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const report = await verifySystemIntegrity(req.user?.organizationId, req.user, req);
    res.json({
      success: true,
      data: report,
      message:
        report.overallStatus === 'PASS'
          ? `All ${report.checks.length} integrity checks passed (${report.durationMs}ms).`
          : `Integrity scan complete: ${report.checks.filter((c) => c.status === 'WARN').length} item(s) need attention.`,
    });
  })
);

export default router;
