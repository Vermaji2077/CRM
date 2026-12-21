import { Router, Response } from 'express';
import { validateBody } from '../validators/validate';
import { convertLeadSchema, createLeadSchema, updateLeadSchema } from '../validators/crmValidators';
import { authenticateToken, requireRole, enforceMethodRbac, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler } from '../utils/httpHelpers';
import {
  convertLead,
  createLead,
  deleteLead,
  getLeadById,
  listLeadIds,
  listLeads,
  recalculateAllLeads,
  recalculateSingleLead,
  updateLead,
} from '../services/leadLifecycleService';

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
    const { rows, meta } = await listLeads(req.user?.organizationId, req.query as Record<string, unknown>);
    res.json({ success: true, data: rows, meta });
  })
);

router.get(
  '/ids',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { ids, meta } = await listLeadIds(req.user?.organizationId, req.query as Record<string, unknown>);
    res.json(meta ? { success: true, data: ids, meta } : { success: true, data: ids });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await getLeadById(req.user?.organizationId, req.params.id);
    res.json({ success: true, data });
  })
);

router.post(
  '/',
  validateBody(createLeadSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await createLead(req.user, req.body);
    res.status(201).json({ success: true, data, message: 'Lead created and scored successfully.' });
  })
);

router.put(
  '/:id',
  validateBody(updateLeadSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await updateLead(req.user?.organizationId, req.params.id, req.body, req.user);
    res.json({ success: true, data, message: 'Lead updated and re-scored successfully.' });
  })
);

router.post(
  '/recalculate-all',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await recalculateAllLeads(req.user?.organizationId);
    if (result.count === 0) {
      res.json({
        success: true,
        data: { count: 0, leads: [] },
        message: 'No active leads found to recalculate.',
      });
      return;
    }
    res.json({
      success: true,
      data: result,
      message: `Recalculated AI scores for ${result.count} lead${result.count === 1 ? '' : 's'}.`,
    });
  })
);

router.post(
  '/:id/recalculate',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { updated, rawInsight } = await recalculateSingleLead(req.user?.organizationId, req.params.id);
    res.json({
      success: true,
      data: updated,
      message: `AI score recalculated: ${rawInsight.score}/100 (${rawInsight.intentLevel} Intent).`,
    });
  })
);

router.post(
  '/:id/convert',
  requireRole('Super Admin', 'Admin'),
  validateBody(convertLeadSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { lead, result } = await convertLead(req.user, req.params.id, req.body);
    res.json({
      success: true,
      data: result,
      message: `Lead "${lead.name}" successfully converted!`,
    });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteLead(req.user?.organizationId, req.params.id, req.query.hard === 'true');
    res.json({ success: true, data: { id: req.params.id }, message: 'Lead deleted successfully.' });
  })
);

export default router;
