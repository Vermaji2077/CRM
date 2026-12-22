import { Router, Response } from 'express';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { aiRateLimiter } from '../middleware/rateLimit';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import {
  getProviderStatuses,
  runAnalyzeDocumentCopilot,
  runChatCopilot,
  runChurnPredictionCopilot,
  runClassifyTicketCopilot,
  runDraftEmailCopilot,
  runKnowledgeBaseAssistantCopilot,
  runPipelineAuditCopilot,
  runRiskAnalysisCopilot,
  runSentimentCopilot,
  runSummarizeConversationCopilot,
} from '../services/aiCopilotService';
import { getOrganizationRevenueIntelligence } from '../services/revenueIntelligenceService';
import {
  ensureOrgTokenStoreLoaded,
  getOrgTokenQuotaSummary,
  getOrgTokenUsageHistory,
  saveOrgTokenStoreNow,
  updateOrgTokenLimit,
} from '../services/aiTokenUsageService';
import { isValidDayKey } from '../../src/utils/aiTokenUsage';
import { getDb, isDbConnected } from '../db/connection';
import { usersDb } from '../db/usersDb';
import { getOrgWhere } from '../utils/activityLogger';
import { extractClientIp, recordAuditLog } from '../utils/auditLogger';

async function loadOrgUsersForQuota(orgId?: string) {
  if (isDbConnected()) {
    try {
      const dbUsers = await getDb().user.findMany({
        where: { organizationId: getOrgWhere(orgId) },
        select: { id: true, name: true, email: true, role: true },
        orderBy: { name: 'asc' },
      });
      if (dbUsers.length > 0) return dbUsers;
    } catch {
      // Fall through to local store
    }
  }
  const targetOrg = orgId || 'org_inbox_01';
  return usersDb
    .list(targetOrg)
    .map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role }));
}

const router = Router();
router.use(authenticateToken);
router.use(aiRateLimiter);

router.get(
  '/providers',
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const data = await getProviderStatuses();
    res.json({ success: true, data });
  })
);

router.post(
  '/chat',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const prompt = String(req.body?.prompt || req.body?.message || '').trim();
    if (!prompt) {
      throw new AppError(400, 'Prompt is required.');
    }
    const data = await runChatCopilot(req, prompt);
    if (data?.provider !== 'crm-token-limit-guard') {
      await saveOrgTokenStoreNow(req.user?.organizationId);
    }
    res.json({ success: true, data });
  })
);

router.post(
  '/draft-email',
  requireRole('Super Admin', 'Admin', 'Manager', 'Sales', 'Support Executive', 'Marketing Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await runDraftEmailCopilot(req);
    if (data?.provider !== 'crm-token-limit-guard') {
      await saveOrgTokenStoreNow(req.user?.organizationId);
    }
    res.json({ success: true, data });
  })
);

router.post(
  '/pipeline-audit',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await runPipelineAuditCopilot(req);
    if (data?.provider !== 'crm-token-limit-guard') {
      await saveOrgTokenStoreNow(req.user?.organizationId);
    }
    res.json({ success: true, data });
  })
);

router.post(
  '/risk-analysis',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await runRiskAnalysisCopilot(req);
    if (data?.provider !== 'crm-token-limit-guard') {
      await saveOrgTokenStoreNow(req.user?.organizationId);
    }
    res.json({ success: true, data });
  })
);

router.post(
  '/analyze-document',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const fileName = String(req.body?.fileName || '').trim();
    const hasContent = Boolean(req.body?.textContent || req.body?.base64Data || req.body?.dataUrl);
    if (!fileName || !hasContent) {
      throw new AppError(400, 'An uploaded document or image payload with fileName is required.');
    }
    const data = await runAnalyzeDocumentCopilot(req);
    if (data?.provider !== 'crm-token-limit-guard') {
      await saveOrgTokenStoreNow(req.user?.organizationId);
    }
    res.json({ success: true, data });
  })
);

router.post(
  '/classify-ticket',
  requireRole('Super Admin', 'Admin', 'Manager', 'Sales', 'Support Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.subject || req.body?.description || '').trim()) {
      throw new AppError(400, 'Ticket subject or description is required.');
    }
    const data = await runClassifyTicketCopilot(req);
    res.json({ success: true, data });
  })
);

router.post(
  '/sentiment',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.text || '').trim()) {
      throw new AppError(400, 'Text is required for sentiment analysis.');
    }
    const data = await runSentimentCopilot(req);
    res.json({ success: true, data });
  })
);

router.post(
  '/summarize-conversation',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.text || '').trim()) {
      throw new AppError(400, 'Conversation text is required for summarization.');
    }
    const data = await runSummarizeConversationCopilot(req);
    res.json({ success: true, data });
  })
);

router.post(
  '/churn-prediction',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await runChurnPredictionCopilot(req);
    if (data?.provider !== 'crm-token-limit-guard') {
      await saveOrgTokenStoreNow(req.user?.organizationId);
    }
    res.json({ success: true, data });
  })
);

router.get(
  '/revenue-intelligence',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await getOrganizationRevenueIntelligence(req.user?.organizationId);
    res.json({ success: true, data });
  })
);

router.get(
  '/token-usage',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    await ensureOrgTokenStoreLoaded(req.user?.organizationId);
    const isAdmin = req.user?.role === 'Super Admin' || req.user?.role === 'Admin';
    const includeUsers = isAdmin && req.query.includeUsers === 'true';
    const orgUsers = includeUsers ? await loadOrgUsersForQuota(req.user?.organizationId) : undefined;
    const data = getOrgTokenQuotaSummary(req.user?.organizationId, {
      actor: req.user,
      includeUsers,
      orgUsers,
    });
    res.json({ success: true, data });
  })
);

router.get(
  '/token-usage/admin',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    await ensureOrgTokenStoreLoaded(req.user?.organizationId);
    const orgUsers = await loadOrgUsersForQuota(req.user?.organizationId);
    const data = getOrgTokenQuotaSummary(req.user?.organizationId, {
      actor: req.user,
      includeUsers: true,
      orgUsers,
    });
    res.json({ success: true, data });
  })
);

router.get(
  '/token-usage/history',
  requireRole('Super Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawFrom = typeof req.query.from === 'string' ? req.query.from.trim() : undefined;
    const rawTo = typeof req.query.to === 'string' ? req.query.to.trim() : undefined;
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : undefined;

    if (rawFrom && !isValidDayKey(rawFrom)) {
      throw new AppError(400, 'Invalid "from" date. Use YYYY-MM-DD format.');
    }
    if (rawTo && !isValidDayKey(rawTo)) {
      throw new AppError(400, 'Invalid "to" date. Use YYYY-MM-DD format.');
    }
    if (rawFrom && rawTo) {
      const fromMs = Date.parse(`${rawFrom}T00:00:00Z`);
      const toMs = Date.parse(`${rawTo}T00:00:00Z`);
      const spanDays = Math.abs(toMs - fromMs) / 86_400_000;
      if (spanDays > 366) {
        throw new AppError(400, 'Date range cannot exceed 366 days.');
      }
    }

    const data = await getOrgTokenUsageHistory(req.user?.organizationId, {
      from: rawFrom,
      to: rawTo,
      userId: userId || undefined,
    });
    res.json({ success: true, data });
  })
);

router.put(
  '/token-usage/limit',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    await ensureOrgTokenStoreLoaded(req.user?.organizationId);
    const {
      tokenLimit,
      dailyOrgLimit,
      dailyUserLimit,
      targetUserId,
      userDailyLimit,
      pricing,
      resetUsage,
      resetDailyUsage,
    } = req.body || {};

    const hasAnyChange =
      tokenLimit !== undefined ||
      dailyOrgLimit !== undefined ||
      dailyUserLimit !== undefined ||
      targetUserId !== undefined ||
      pricing !== undefined ||
      Boolean(resetUsage) ||
      Boolean(resetDailyUsage);

    if (!hasAnyChange) {
      throw new AppError(400, 'Provide at least one AI limit, pricing, or reset option.');
    }

    const validateLimitField = (val: unknown, label: string): number => {
      const parsed = Number(val);
      if (!Number.isFinite(parsed) || parsed < 100 || parsed > 50_000_000) {
        throw new AppError(400, `${label} must be between 100 and 50,000,000 tokens.`);
      }
      return Math.round(parsed);
    };

    const payload: Parameters<typeof updateOrgTokenLimit>[1] = {
      resetUsage: Boolean(resetUsage),
      resetDailyUsage: Boolean(resetDailyUsage),
    };

    if (tokenLimit !== undefined) payload.tokenLimit = validateLimitField(tokenLimit, 'Cycle token limit');
    if (dailyOrgLimit !== undefined) {
      payload.dailyOrgLimit = validateLimitField(dailyOrgLimit, 'Organization daily limit');
    }
    if (dailyUserLimit !== undefined) {
      payload.dailyUserLimit = validateLimitField(dailyUserLimit, 'Default user daily limit');
    }
    if (typeof targetUserId === 'string' && targetUserId.trim()) {
      payload.targetUserId = targetUserId.trim();
      if (userDailyLimit === null) {
        payload.userDailyLimit = null;
      } else if (userDailyLimit !== undefined) {
        payload.userDailyLimit = validateLimitField(userDailyLimit, 'User daily limit');
      }
    }
    if (pricing && typeof pricing === 'object') {
      const nextPricing: Record<string, number> = {};
      if (pricing.inputCostPer1MUsd !== undefined) {
        const v = Number(pricing.inputCostPer1MUsd);
        if (!Number.isFinite(v) || v < 0 || v > 1000) {
          throw new AppError(400, 'Input cost per 1M tokens must be between 0 and 1000 USD.');
        }
        nextPricing.inputCostPer1MUsd = v;
      }
      if (pricing.outputCostPer1MUsd !== undefined) {
        const v = Number(pricing.outputCostPer1MUsd);
        if (!Number.isFinite(v) || v < 0 || v > 1000) {
          throw new AppError(400, 'Output cost per 1M tokens must be between 0 and 1000 USD.');
        }
        nextPricing.outputCostPer1MUsd = v;
      }
      if (pricing.usdToInrRate !== undefined) {
        const v = Number(pricing.usdToInrRate);
        if (!Number.isFinite(v) || v < 1 || v > 500) {
          throw new AppError(400, 'USD to INR rate must be between 1 and 500.');
        }
        nextPricing.usdToInrRate = v;
      }
      payload.pricing = nextPricing;
    }

    const orgUsers = await loadOrgUsersForQuota(req.user?.organizationId);
    const data = updateOrgTokenLimit(req.user?.organizationId, payload, orgUsers);
    await saveOrgTokenStoreNow(req.user?.organizationId);

    void recordAuditLog({
      organizationId: req.user?.organizationId || 'org_inbox_01',
      action: 'Updated AI Chatbot Limits / Cost Policy',
      actorName: req.user?.name || 'Administrator',
      actorEmail: req.user?.email,
      target: `Org Daily: ${data.dailyOrgLimit?.toLocaleString()} • User Daily: ${data.dailyUserLimit?.toLocaleString()}`,
      ip: extractClientIp(req),
      status: 'INFO',
    });

    res.json({ success: true, data });
  })
);

router.post(
  '/kb-ask',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.question || req.body?.prompt || '').trim()) {
      throw new AppError(400, 'Question is required for Knowledge Base Assistant.');
    }
    const data = await runKnowledgeBaseAssistantCopilot(req);
    if (data?.provider !== 'crm-token-limit-guard') {
      await saveOrgTokenStoreNow(req.user?.organizationId);
    }
    res.json({ success: true, data });
  })
);

export default router;
