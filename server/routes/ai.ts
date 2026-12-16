import { Router, Response } from 'express';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middleware/auth';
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
  requireRole('Super Admin', 'Admin', 'Manager', 'Sales', 'Support Executive', 'Marketing Executive'),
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
    res.json({ success: true, data });
  })
);

export default router;
