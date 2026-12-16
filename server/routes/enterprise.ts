import { Router, Response } from 'express';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { asyncHandler, AppError } from '../utils/httpHelpers';
import {
  createApiKey,
  createKnowledgeArticle,
  createWebhook,
  createWorkflow,
  deleteKnowledgeArticle,
  deleteWebhook,
  deleteWorkflow,
  executeBulkImport,
  executeWorkflowRule,
  listApiKeys,
  listKnowledgeArticles,
  listWebhooks,
  listWorkflows,
  revokeApiKey,
  testWebhook,
  updateKnowledgeArticle,
  updateWebhook,
  updateWorkflow,
} from '../services/enterpriseService';

const router = Router();
router.use(authenticateToken);

// --- Workflow Automation ---
router.get(
  '/workflows',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await listWorkflows(req.user?.organizationId);
    res.json({ success: true, data });
  })
);

router.post(
  '/workflows',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.name || '').trim() || !req.body?.trigger || !req.body?.actionType) {
      throw new AppError(400, 'Workflow name, trigger, and action type are required.');
    }
    const created = await createWorkflow(req.user, req.body);
    res.status(201).json({ success: true, data: created, message: `Workflow "${created.name}" created.` });
  })
);

router.put(
  '/workflows/:id',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await updateWorkflow(req.user, req.params.id, req.body);
    res.json({ success: true, data: updated, message: `Workflow "${updated.name}" updated.` });
  })
);

router.post(
  '/workflows/:id/execute',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await executeWorkflowRule(req.user, req.params.id, req.body || {});
    res.json({ success: true, data, message: 'Workflow executed successfully.' });
  })
);

router.delete(
  '/workflows/:id',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteWorkflow(req.user?.organizationId || 'org_inbox_01', req.params.id);
    res.json({ success: true, data: { id: req.params.id }, message: 'Workflow deleted.' });
  })
);

// --- API Keys & Webhooks ---
router.get(
  '/api-keys',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await listApiKeys(req.user?.organizationId);
    res.json({ success: true, data });
  })
);

router.post(
  '/api-keys',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.name || '').trim()) {
      throw new AppError(400, 'API key name is required.');
    }
    const created = await createApiKey(req.user, req.body);
    res.status(201).json({ success: true, data: created, message: 'API key generated.' });
  })
);

router.delete(
  '/api-keys/:id',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await revokeApiKey(req.user, req.params.id);
    res.json({ success: true, data: { id: req.params.id }, message: 'API key revoked.' });
  })
);

router.get(
  '/webhooks',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await listWebhooks(req.user?.organizationId);
    res.json({ success: true, data });
  })
);

router.post(
  '/webhooks',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.name || '').trim() || !String(req.body?.url || '').trim()) {
      throw new AppError(400, 'Webhook name and target URL are required.');
    }
    const created = await createWebhook(req.user, req.body);
    res.status(201).json({ success: true, data: created, message: 'Webhook endpoint added.' });
  })
);

router.put(
  '/webhooks/:id',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await updateWebhook(req.user, req.params.id, req.body);
    res.json({ success: true, data: updated, message: 'Webhook endpoint updated.' });
  })
);

router.post(
  '/webhooks/:id/test',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await testWebhook(req.user, req.params.id);
    res.json({ success: true, data, message: 'Webhook test delivery completed.' });
  })
);

router.delete(
  '/webhooks/:id',
  requireRole('Super Admin', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteWebhook(req.user?.organizationId || 'org_inbox_01', req.params.id);
    res.json({ success: true, data: { id: req.params.id }, message: 'Webhook endpoint deleted.' });
  })
);

// --- Knowledge Base ---
router.get(
  '/knowledge',
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await listKnowledgeArticles(
      req.user?.organizationId,
      req.query.search ? String(req.query.search) : undefined,
      req.query.category ? String(req.query.category) : undefined
    );
    res.json({ success: true, data });
  })
);

router.post(
  '/knowledge',
  requireRole('Super Admin', 'Admin', 'Manager', 'Support Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!String(req.body?.title || '').trim() || !String(req.body?.content || '').trim()) {
      throw new AppError(400, 'Article title and content are required.');
    }
    const created = await createKnowledgeArticle(req.user, req.body);
    res.status(201).json({ success: true, data: created, message: 'Knowledge article published.' });
  })
);

router.put(
  '/knowledge/:id',
  requireRole('Super Admin', 'Admin', 'Manager', 'Support Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const updated = await updateKnowledgeArticle(req.user, req.params.id, req.body);
    res.json({ success: true, data: updated, message: 'Knowledge article updated.' });
  })
);

router.delete(
  '/knowledge/:id',
  requireRole('Super Admin', 'Admin', 'Manager'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteKnowledgeArticle(req.user?.organizationId || 'org_inbox_01', req.params.id);
    res.json({ success: true, data: { id: req.params.id }, message: 'Knowledge article deleted.' });
  })
);

// --- Bulk CSV / Excel Import ---
router.post(
  '/import/bulk',
  requireRole('Super Admin', 'Admin', 'Manager', 'Marketing Executive'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const entity = req.body?.entity;
    if (entity !== 'Lead' && entity !== 'Contact' && entity !== 'Company') {
      throw new AppError(400, 'Bulk import entity must be Lead, Contact, or Company.');
    }
    const result = await executeBulkImport(req.user, entity, req.body?.records || []);
    res.status(201).json({
      success: true,
      data: result,
      message: `Imported ${result.importedCount} ${entity} record(s).`,
    });
  })
);

export default router;
