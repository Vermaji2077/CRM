import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import {
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../utils/notificationLogger';
import { asyncHandler } from '../utils/httpHelpers';

const router = Router();
router.use(authenticateToken);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const limitParam = parseInt(String(req.query.limit || '25'), 10);
    const limit = !isNaN(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 25;
    const rows = await getNotifications({
      organizationId: req.user?.organizationId,
      userId: req.user?.id,
      limit,
    });
    const unreadCount = rows.filter((r) => !r.isRead).length;

    res.json({
      success: true,
      data: rows,
      meta: { total: rows.length, unreadCount },
    });
  })
);

router.patch(
  '/read-all',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await markAllNotificationsRead(req.user?.organizationId, req.user?.id);
    res.json({ success: true, message: 'All notifications marked as read.' });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await markNotificationRead(req.params.id, req.user?.organizationId);
    res.json({ success: true, message: 'Notification marked as read.' });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteNotification(req.params.id, req.user?.organizationId);
    res.json({ success: true, message: 'Notification removed.' });
  })
);

export default router;
