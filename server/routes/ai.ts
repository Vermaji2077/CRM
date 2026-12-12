import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import {
  getProviderStatuses,
  runAnalyzeDocumentCopilot,
  runChatCopilot,
  runDraftEmailCopilot,
  runPipelineAuditCopilot,
  runRiskAnalysisCopilot,
} from '../services/aiCopilotService';

const router = Router();
router.use(authenticateToken);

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
    res.json({ success: true, data });
  })
);

router.post(
  '/draft-email',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await runDraftEmailCopilot(req);
    res.json({ success: true, data });
  })
);

router.post(
  '/pipeline-audit',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await runPipelineAuditCopilot(req);
    res.json({ success: true, data });
  })
);

router.post(
  '/risk-analysis',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await runRiskAnalysisCopilot(req);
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
    res.json({ success: true, data });
  })
);

export default router;
