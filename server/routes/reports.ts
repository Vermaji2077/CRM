import { Router, Response } from 'express';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { performanceCache, normalizeOrgKey } from '../utils/performanceCache';
import { asyncHandler } from '../utils/httpHelpers';
import {
  buildExecutiveReportCsv,
  computeAggregatedKpis,
  computeAttribution,
  computeBookingsVsTarget,
  computeLeaderboard,
  getNavCounts,
  getPeriodConfig,
  getReportsOverview,
} from '../services/reportAnalyticsService';

const inflightReportCsv = new Map<string, Promise<string>>();

const router = Router();
router.use(authenticateToken);

router.get(
  '/nav-counts',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await getNavCounts(req.user?.organizationId);
    res.json({ success: true, data });
  })
);

router.get(
  '/overview',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await getReportsOverview(req.user?.organizationId, req.query.period);
    res.json({ success: true, data });
  })
);

router.get(
  '/kpis',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await computeAggregatedKpis(req.user?.organizationId, req.query.period);
    res.json({ success: true, data });
  })
);

router.get(
  '/bookings-vs-target',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await computeBookingsVsTarget(req.user?.organizationId, req.query.period);
    res.json({ success: true, data });
  })
);

router.get(
  '/attribution',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await computeAttribution(req.user?.organizationId, req.query.period);
    res.json({ success: true, data });
  })
);

router.get(
  '/leaderboard',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await computeLeaderboard(req.user?.organizationId, req.query.period);
    res.json({ success: true, data });
  })
);

router.get(
  '/export/csv',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const orgId = req.user?.organizationId;
    const period = req.query.period;
    const periodCfg = getPeriodConfig(period);
    const orgKey = normalizeOrgKey(orgId);
    const exportCacheKey = `ctx:${orgKey}:reports:export_csv:${periodCfg.label}`;
    const today = new Date().toISOString().split('T')[0];

    let csv = performanceCache.get<string>(exportCacheKey);
    if (!csv) {
      let pending = inflightReportCsv.get(exportCacheKey);
      if (!pending) {
        pending = buildExecutiveReportCsv(orgId, period)
          .then((builtCsv) => {
            performanceCache.set(exportCacheKey, builtCsv, 15_000);
            return builtCsv;
          })
          .finally(() => {
            inflightReportCsv.delete(exportCacheKey);
          });
        inflightReportCsv.set(exportCacheKey, pending);
      }
      csv = await pending;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="InboxSalesCRM_Report_${today}.csv"`
    );
    res.send(csv);
  })
);

export default router;
