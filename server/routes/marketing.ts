import { Router, Response } from 'express';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import {
  createCampaign,
  createSegment,
  deleteCampaign,
  deleteSegment,
  evaluateCriteriaMatches,
  getSupportAndMarketingSummary,
  listCampaigns,
  listSegments,
  updateCampaign,
} from '../services/enterpriseService';

const router = Router();
router.use(authenticateToken);

router.get(
  '/summary',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const summary = await getSupportAndMarketingSummary(req.user?.organizationId);
    res.json({ success: true, data: summary.marketing });
  })
);

router.get(
  '/segments',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rows = await listSegments(req.user?.organizationId);
    res.json({ success: true, data: rows, meta: { total: rows.length } });
  })
);

router.post(
  '/segments/preview',
  requireRole('Super Admin', 'Admin', 'Manager', 'Marketing Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const orgId = req.user?.organizationId || 'org_inbox_01';
    const data = await evaluateCriteriaMatches(orgId, req.body?.criteria || { entity: 'Lead' });
    res.json({ success: true, data });
  })
);

router.post(
  '/segments',
  requireRole('Super Admin', 'Admin', 'Manager', 'Marketing Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.name || '').trim()) {
      throw new AppError(400, 'Segment name is required.');
    }
    const created = await createSegment(req.user, req.body);
    res.status(201).json({ success: true, data: created, message: `Segment "${created.name}" created.` });
  })
);

router.delete(
  '/segments/:id',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteSegment(req.user?.organizationId || 'org_inbox_01', req.params.id);
    res.json({ success: true, data: { id: req.params.id }, message: 'Segment deleted.' });
  })
);

router.get(
  '/campaigns',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rows = await listCampaigns(req.user?.organizationId);
    res.json({ success: true, data: rows, meta: { total: rows.length } });
  })
);

router.post(
  '/campaigns',
  requireRole('Super Admin', 'Admin', 'Manager', 'Marketing Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.name || '').trim()) {
      throw new AppError(400, 'Campaign name is required.');
    }
    const created = await createCampaign(req.user, req.body);
    res.status(201).json({ success: true, data: created, message: `Campaign "${created.name}" created.` });
  })
);

router.put(
  '/campaigns/:id',
  requireRole('Super Admin', 'Admin', 'Manager', 'Marketing Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await updateCampaign(req.user, req.params.id, req.body);
    res.json({ success: true, data: updated, message: `Campaign "${updated.name}" updated.` });
  })
);

router.delete(
  '/campaigns/:id',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteCampaign(req.user?.organizationId || 'org_inbox_01', req.params.id);
    res.json({ success: true, data: { id: req.params.id }, message: 'Campaign deleted.' });
  })
);

export default router;
