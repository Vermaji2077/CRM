import { Router, Response } from 'express';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { loginRateLimiter, registerRateLimiter } from '../middleware/rateLimit';
import { validateBody } from '../validators/validate';
import {
  approveRegistrationRequestSchema,
  loginSchema,
  registerSchema,
  rejectRegistrationRequestSchema,
  updateUserAccessSchema,
} from '../validators/authValidators';
import {
  approveRegistrationRequest,
  countPendingRegistrationRequests,
  listRegistrationRequests,
  rejectRegistrationRequest,
  RegistrationRequestStatus,
} from '../services/registrationRequestService';
import { asyncHandler } from '../utils/httpHelpers';
import {
  deleteUserAccount,
  listPublicOrganizations,
  listTeamUsers,
  loginUser,
  logoutSession,
  refreshAuthSession,
  registerUser,
  updateUserAccess,
  warmAuthCache,
} from '../services/authService';
import { clearSessionCookie, setSessionCookie } from '../utils/sessionSecurity';

export { warmAuthCache };

const router = Router();

router.get(
  '/organizations',
  asyncHandler(async (_req, res: Response) => {
    const data = await listPublicOrganizations();
    res.json({ success: true, data });
  })
);

router.post(
  '/login',
  loginRateLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res: Response) => {
    try {
      const { user, token, message } = await loginUser(req, req.body);
      setSessionCookie(res, token, req);
      res.json({ success: true, data: { user, token }, message });
    } catch (err: any) {
      if (err?.statusCode) throw err;
      console.error('Login error:', err);
      res.status(500).json({ success: false, message: 'Internal server error during authentication.' });
    }
  })
);

router.post(
  '/register',
  registerRateLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res: Response) => {
    try {
      const result = await registerUser(req, req.body);
      if (result.pendingApproval) {
        res.status(202).json({
          success: true,
          data: {
            pendingApproval: true,
            request: result.request,
          },
          message: result.message,
        });
        return;
      }
      if (!result.isAdminProvision && result.token) {
        setSessionCookie(res, result.token, req);
      }
      res.status(201).json({
        success: true,
        data: { user: result.user, token: result.token },
        message: result.message,
      });
    } catch (err: any) {
      if (err?.statusCode) throw err;
      console.error('Registration error:', err);
      res.status(500).json({ success: false, message: 'Internal server error during account creation.' });
    }
  })
);

router.get(
  '/registration-requests/count',
  authenticateToken,
  requireRole('Super Admin'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const pendingCount = await countPendingRegistrationRequests();
    res.json({ success: true, data: { pendingCount } });
  })
);

router.get(
  '/registration-requests',
  authenticateToken,
  requireRole('Super Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const statusFilter =
      rawStatus === 'Pending' || rawStatus === 'Approved' || rawStatus === 'Rejected'
        ? (rawStatus as RegistrationRequestStatus)
        : undefined;
    const data = await listRegistrationRequests(statusFilter);
    res.json({ success: true, data });
  })
);

router.post(
  '/registration-requests/:id/approve',
  authenticateToken,
  requireRole('Super Admin'),
  validateBody(approveRegistrationRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await approveRegistrationRequest(req, req.user || {}, req.params.id, req.body);
    res.json({
      success: true,
      data: result,
      message: `Approved ${result.user.name} as ${result.user.role}. They can now sign in.`,
    });
  })
);

router.post(
  '/registration-requests/:id/reject',
  authenticateToken,
  requireRole('Super Admin'),
  validateBody(rejectRegistrationRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await rejectRegistrationRequest(
      req,
      req.user || {},
      req.params.id,
      req.body?.note
    );
    res.json({
      success: true,
      data: updated,
      message: `Rejected registration request for ${updated.email}.`,
    });
  })
);

router.get('/me', authenticateToken, (req: AuthenticatedRequest, res: Response): void => {
  res.json({ success: true, data: req.user, message: 'Active session validated.' });
});

router.post(
  '/refresh',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }
    const { user, token } = await refreshAuthSession(req, req.user, req.tokenPayload);
    setSessionCookie(res, token, req);
    res.json({ success: true, data: { user, token }, message: 'Session refreshed.' });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res: Response) => {
    await logoutSession(req);
    clearSessionCookie(res, req);
    res.json({ success: true, data: null, message: 'Logged out successfully.' });
  })
);

router.get(
  '/users',
  authenticateToken,
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { data, meta } = await listTeamUsers(
      req.user?.organizationId,
      req.query as Record<string, unknown>
    );
    res.json({ success: true, data, meta });
  })
);

router.patch(
  '/users/:id',
  authenticateToken,
  requireRole('Super Admin', 'Admin'),
  validateBody(updateUserAccessSchema),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const normalized = await updateUserAccess(req, req.user, req.params.id, req.body);
    res.json({
      success: true,
      data: normalized,
      message: `Updated ${normalized.name} (${normalized.role}, ${normalized.status}).`,
    });
  })
);

router.delete(
  '/users/:id',
  authenticateToken,
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const existingUser = await deleteUserAccount(req.user, req.params.id, req);
    res.json({
      success: true,
      data: { id: existingUser.id },
      message: `Deleted user ${existingUser.name || existingUser.id}.`,
    });
  })
);

export default router;
