import { Router, Response } from 'express';
import { validateBody } from '../validators/validate';
import {
  createDealSchema,
  updateDealSchema,
  updateDealStageSchema,
  markDealLostSchema,
} from '../validators/crmValidators';
import { authenticateToken, enforceMethodRbac, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler } from '../utils/httpHelpers';
import {
  createDeal,
  deleteDeal,
  getDealById,
  listDeals,
  markDealLost,
  transitionDealStage,
  updateDeal,
} from '../services/dealPipelineService';

const router = Router();
router.use(authenticateToken);
router.use((req, res, next) => {
  if (req.path.endsWith('/stage') || req.path.endsWith('/lost')) {
    next();
    return;
  }
  enforceMethodRbac({
    createRoles: ['Super Admin', 'Admin', 'Manager', 'Sales'],
    updateRoles: ['Super Admin', 'Admin', 'Manager', 'Sales', 'Viewer'],
    deleteRoles: ['Super Admin', 'Admin'],
  })(req, res, next);
});

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { rows, meta } = await listDeals(req.user?.organizationId, req.query as Record<string, unknown>);
    res.json({ success: true, data: rows, meta });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await getDealById(req.user?.organizationId, req.params.id);
    res.json({ success: true, data });
  })
);

router.post(
  '/',
  validateBody(createDealSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await createDeal(req.user, req.body);
    res.status(201).json({ success: true, data, message: 'Deal created successfully.' });
  })
);

router.put(
  '/:id',
  validateBody(updateDealSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await updateDeal(req.user?.organizationId, req.params.id, req.body);
    res.json({ success: true, data, message: 'Deal updated successfully.' });
  })
);

router.patch(
  '/:id/stage',
  validateBody(updateDealStageSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await transitionDealStage(req.user, req.params.id, req.body);
    res.json({
      success: true,
      data: updated,
      message: `Deal stage updated to "${updated.stage}".`,
    });
  })
);

router.post(
  '/:id/lost',
  validateBody(markDealLostSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await markDealLost(req.user, req.params.id, req.body);
    res.json({
      success: true,
      data: updated,
      message: `Deal marked Lost (${req.body.lostReason}).`,
    });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteDeal(req.user?.organizationId, req.params.id);
    res.json({ success: true, data: null, message: 'Deal deleted successfully.' });
  })
);

export default router;
