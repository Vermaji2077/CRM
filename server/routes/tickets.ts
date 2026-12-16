import { Router, Response } from 'express';
import { authenticateToken, enforceMethodRbac, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import {
  createTicket,
  deleteTicket,
  escalateTicket,
  getSupportAndMarketingSummary,
  listTickets,
  resolveTicket,
  updateTicket,
} from '../services/enterpriseService';

const router = Router();
router.use(authenticateToken);
router.use(
  enforceMethodRbac({
    createRoles: ['Super Admin', 'Admin', 'Manager', 'Sales', 'Support Executive'],
    updateRoles: ['Super Admin', 'Admin', 'Manager', 'Support Executive'],
    deleteRoles: ['Super Admin', 'Admin', 'Manager'],
  })
);

router.get(
  '/summary',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const summary = await getSupportAndMarketingSummary(req.user?.organizationId);
    res.json({ success: true, data: summary.support });
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rows = await listTickets(req.user?.organizationId, req.query as Record<string, unknown>);
    res.json({ success: true, data: rows, meta: { total: rows.length } });
  })
);

router.post(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.subject || '').trim()) {
      throw new AppError(400, 'Ticket subject is required.');
    }
    const created = await createTicket(req.user, req.body);
    res.status(201).json({ success: true, data: created, message: `Ticket ${created.ticketNumber} created.` });
  })
);

router.put(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await updateTicket(req.user, req.params.id, req.body);
    res.json({ success: true, data: updated, message: `Ticket ${updated.ticketNumber} updated.` });
  })
);

router.post(
  '/:id/escalate',
  requireRole('Super Admin', 'Admin', 'Manager', 'Support Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await escalateTicket(req.user, req.params.id, req.body?.reason);
    res.json({
      success: true,
      data: updated,
      message: `Ticket ${updated.ticketNumber} escalated to Level ${updated.escalationLevel}.`,
    });
  })
);

router.post(
  '/:id/resolve',
  requireRole('Super Admin', 'Admin', 'Manager', 'Support Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await resolveTicket(req.user, req.params.id, req.body?.resolutionNotes);
    res.json({
      success: true,
      data: updated,
      message: `Ticket ${updated.ticketNumber} resolved.`,
    });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteTicket(req.user, req.params.id);
    res.json({ success: true, data: { id: req.params.id }, message: 'Ticket deleted.' });
  })
);

export default router;
