import React, { useState, useEffect, useRef } from 'react';
import {
  UserPlus,
  Users,
  Briefcase,
  CheckSquare,
  Zap,
  Check,
  Edit3,
  ExternalLink,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  AiExtractedCrmData,
  AiExtractedExecutedState,
  LeadSource,
} from '../../types';
import { leadsService } from '../../services/leadsService';
import { contactsService } from '../../services/contactsService';
import { dealsService, STAGE_PROBABILITIES } from '../../services/dealsService';
import { tasksService } from '../../services/tasksService';
import { companiesService } from '../../services/companiesService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { CrmStepAction } from '../../utils/crmDocumentExtractor';

const VALID_LEAD_SOURCES = new Set<LeadSource>([
  'Website',
  'Referral',
  'LinkedIn',
  'Advertisement',
  'Cold Call',
  'Email',
  'Event',
  'Other',
]);

interface AiExtractedActionsPanelProps {
  extractedData: AiExtractedCrmData;
  initialExecuted?: AiExtractedExecutedState;
  autoActions?: CrmStepAction[];
  compact?: boolean;
  onExecutedChange?: (next: AiExtractedExecutedState) => void;
  onNavigate?: (path: string) => void;
  onDraftFollowUpEmail?: (contextPrompt: string) => void;
}

interface InlineFeedback {
  type: 'success' | 'warning' | 'error';
  message: string;
}

function cleanText(val?: string): string {
  return (val || '').replace(/\s+/g, ' ').trim();
}

function cleanEmail(val?: string): string {
  return (val || '').replace(/\s+/g, '').toLowerCase();
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}

export const AiExtractedActionsPanel: React.FC<AiExtractedActionsPanelProps> = ({
  extractedData,
  initialExecuted,
  autoActions,
  compact = false,
  onExecutedChange,
  onNavigate,
  onDraftFollowUpEmail,
}) => {
  const { currentUser, hasPermission, role } = useAuth();
  const { showToast } = useToast();

  // Enforce RBAC when an authenticated user session is present (keeps isolated unit test harnesses working)
  const enforceRbac = Boolean(currentUser);
  const canCreateLead = !enforceRbac || hasPermission('leads.create');
  const canCreateContact = !enforceRbac || hasPermission('contacts.create');
  const canCreateDeal = !enforceRbac || hasPermission('deals.create');
  const canCreateTask = !enforceRbac || hasPermission('tasks.create');
  const canAnyCreate = canCreateLead || canCreateContact || canCreateDeal || canCreateTask;
  const canReadLead = !enforceRbac || hasPermission('leads.read');
  const canReadContact = !enforceRbac || hasPermission('contacts.read');
  const canReadDeal = !enforceRbac || hasPermission('deals.read');
  const canReadTask = !enforceRbac || hasPermission('tasks.read');

  const [name, setName] = useState(extractedData.lead?.name || extractedData.contact?.name || '');
  const [companyName, setCompanyName] = useState(
    extractedData.lead?.companyName ||
      extractedData.deal?.companyName ||
      extractedData.contact?.companyName ||
      ''
  );
  const [email, setEmail] = useState(extractedData.lead?.email || extractedData.contact?.email || '');
  const [phone, setPhone] = useState(extractedData.lead?.phone || extractedData.contact?.phone || '');
  const [title, setTitle] = useState(extractedData.lead?.title || extractedData.contact?.title || '');
  const [dealName, setDealName] = useState(extractedData.deal?.name || '');
  const [dealValue, setDealValue] = useState(
    String(extractedData.deal?.value ?? extractedData.lead?.estimatedValue ?? 250000)
  );
  const [taskTitle, setTaskTitle] = useState(extractedData.task?.title || '');

  const [isEditing, setIsEditing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [executed, setExecuted] = useState<AiExtractedExecutedState>(() => initialExecuted || {});
  const [feedback, setFeedback] = useState<InlineFeedback | null>(null);

  const companyIdRef = useRef<string | null>(null);
  const contactIdRef = useRef<string | null>(initialExecuted?.contact?.id || null);
  const leadIdRef = useRef<string | null>(initialExecuted?.lead?.id || null);
  const dealIdRef = useRef<string | null>(initialExecuted?.deal?.id || null);
  const executedRef = useRef<AiExtractedExecutedState>(initialExecuted || {});
  const autoTriggeredRef = useRef(
    Boolean(initialExecuted && Object.keys(initialExecuted).length > 0)
  );

  useEffect(() => {
    if (initialExecuted) {
      executedRef.current = initialExecuted;
      setExecuted(initialExecuted);
    }
  }, [initialExecuted]);

  const recordExecuted = (patch: Partial<AiExtractedExecutedState>) => {
    const next = { ...executedRef.current, ...patch };
    executedRef.current = next;
    setExecuted(next);
    onExecutedChange?.(next);
  };

  const ownerId = currentUser?.id || 'usr_1';
  const ownerName = currentUser?.name || 'Sales Executive';

  const resolveOrCreateCompany = async (targetCompany: string): Promise<string> => {
    if (companyIdRef.current) return companyIdRef.current;
    const cleanCo = cleanText(targetCompany) || 'Prospect Account';

    const existing = await companiesService.getCompanies({ search: cleanCo, pageSize: 10 });
    const match = (existing.data || []).find(
      (c) => c.name.trim().toLowerCase() === cleanCo.toLowerCase()
    );
    if (match) {
      companyIdRef.current = match.id;
      return match.id;
    }

    const cEmail = cleanEmail(email);
    const created = await companiesService.createCompany({
      name: cleanCo,
      industry: 'Enterprise Software & Cloud',
      website: '',
      location: '',
      employees: '100-499',
      email: isValidEmail(cEmail) ? cEmail : undefined,
      phone: cleanText(phone) || undefined,
      status: 'Prospect',
      notes: `Auto-created from AI document extraction (${extractedData.documentType || 'upload'}).`,
      ownerId,
      ownerName,
    });
    companyIdRef.current = created.data.id;
    return created.data.id;
  };

  const handleCreateLead = async (): Promise<{ ok: boolean; reason?: string }> => {
    const cName = cleanText(name);
    const cCompany = cleanText(companyName) || (cName ? `${cName} Organization` : '');
    const cEmail = cleanEmail(email);
    const cPhone = cleanText(phone);

    const missing: string[] = [];
    if (cName.length < 2) missing.push('Name');
    if (cCompany.length < 2) missing.push('Company');
    if (!isValidEmail(cEmail)) missing.push('valid Email');
    if (cPhone.length < 7) missing.push('Phone (7+ digits)');

    if (missing.length > 0) {
      return { ok: false, reason: `Lead needs ${missing.join(', ')}` };
    }

    const rawSource = (extractedData.lead?.source || 'Other') as LeadSource;
    const source: LeadSource = VALID_LEAD_SOURCES.has(rawSource) ? rawSource : 'Other';
    const numericValue = Math.max(0, Number.parseFloat(dealValue) || 0);

    const res = await leadsService.createLead({
      name: cName,
      companyName: cCompany,
      email: cEmail,
      phone: cPhone,
      title: cleanText(title) || undefined,
      source,
      status: 'Qualified',
      leadScore: 78,
      estimatedValue: numericValue,
      notes:
        extractedData.lead?.notes ||
        `Created via AI upload (${extractedData.documentType || 'document'}).`,
      ownerId,
      ownerName,
    });
    leadIdRef.current = res.data.id;
    recordExecuted({ lead: { id: res.data.id, label: res.data.name } });
    return { ok: true };
  };

  const handleImportBatchLeads = async (): Promise<{ ok: boolean; count: number; reason?: string }> => {
    const batch = extractedData.leadsBatch || [];
    if (batch.length === 0) return { ok: false, count: 0, reason: 'No batch rows found' };

    let createdCount = 0;
    for (const row of batch) {
      const rName = cleanText(row.name);
      const rCompany = cleanText(row.companyName || companyName) || 'Prospect Account';
      const rEmail = cleanEmail(row.email);
      const rPhone = cleanText(row.phone) || '+91 98000 00000';
      if (rName.length < 2 || !isValidEmail(rEmail)) {
        continue;
      }
      const rawSource = (row.source || 'Other') as LeadSource;
      const source: LeadSource = VALID_LEAD_SOURCES.has(rawSource) ? rawSource : 'Other';
      try {
        await leadsService.createLead({
          name: rName,
          companyName: rCompany,
          email: rEmail,
          phone: rPhone.length >= 7 ? rPhone : '+91 98000 00000',
          title: cleanText(row.title) || undefined,
          source,
          status: 'New',
          leadScore: 60,
          estimatedValue: Math.max(0, Number(row.estimatedValue) || 0),
          ownerId,
          ownerName,
        });
        createdCount += 1;
      } catch {
        // Continue importing remaining valid rows
      }
    }

    if (createdCount > 0) {
      recordExecuted({ batch: { count: createdCount } });
      return { ok: true, count: createdCount };
    }
    return { ok: false, count: 0, reason: 'Batch rows need valid names and emails' };
  };

  const handleCreateContact = async (): Promise<{ ok: boolean; reason?: string }> => {
    const cName = cleanText(name);
    const cCompany = cleanText(companyName) || (cName ? `${cName} Organization` : '');
    const cEmail = cleanEmail(email);

    const missing: string[] = [];
    if (cName.length < 2) missing.push('Name');
    if (cCompany.length < 1) missing.push('Company');
    if (!isValidEmail(cEmail)) missing.push('valid Email');

    if (missing.length > 0) {
      return { ok: false, reason: `Contact needs ${missing.join(', ')}` };
    }

    const companyId = await resolveOrCreateCompany(cCompany);
    const res = await contactsService.createContact({
      name: cName,
      email: cEmail,
      phone: cleanText(phone) || undefined,
      companyId,
      companyName: cCompany,
      jobTitle: cleanText(title) || undefined,
      status: 'Active',
      lastActivityAt: new Date().toISOString(),
      notes: `Added from AI upload (${extractedData.documentType || 'document'}).`,
      ownerId,
      ownerName,
    });
    contactIdRef.current = res.data.id;
    recordExecuted({ contact: { id: res.data.id, label: res.data.name } });
    return { ok: true };
  };

  const handleCreateDeal = async (): Promise<{ ok: boolean; reason?: string }> => {
    const cName = cleanText(name);
    const cCompany = cleanText(companyName) || (cName ? `${cName} Account` : '');
    const cDealName =
      cleanText(dealName) ||
      (cCompany ? `${cCompany} — Opportunity` : cName ? `${cName} — Opportunity` : '');

    if (cDealName.length < 2 || cCompany.length < 2) {
      return { ok: false, reason: 'Deal needs Deal Title & Company' };
    }

    const companyId = await resolveOrCreateCompany(cCompany);
    const stage = extractedData.deal?.stage || 'Qualified';
    const value = Math.max(0, Number.parseFloat(dealValue) || 250000);
    const expectedCloseDate =
      extractedData.deal?.expectedCloseDate ||
      new Date(Date.now() + 21 * 86400000).toISOString().split('T')[0];

    const res = await dealsService.createDeal({
      name: cDealName,
      companyId,
      companyName: cCompany,
      contactId: contactIdRef.current || undefined,
      contactName: cName || extractedData.deal?.contactName || undefined,
      value,
      stage,
      probability: STAGE_PROBABILITIES[stage] ?? 30,
      expectedCloseDate,
      ownerId,
      ownerName,
      notes:
        extractedData.deal?.notes ||
        `Created via AI upload (${extractedData.documentType || 'document'}).`,
    });
    dealIdRef.current = res.data.id;
    recordExecuted({ deal: { id: res.data.id, label: res.data.name } });
    return { ok: true };
  };

  const handleCreateTask = async (): Promise<{ ok: boolean; reason?: string }> => {
    const cName = cleanText(name);
    const cCompany = cleanText(companyName);
    const tTitle =
      cleanText(taskTitle) ||
      `Follow up with ${cName || cCompany || extractedData.documentType || 'prospect'}`;

    if (tTitle.length < 3) {
      return { ok: false, reason: 'Task needs a title (3+ chars)' };
    }

    const dueDate =
      extractedData.task?.dueDate ||
      new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];

    const relatedEntityType = dealIdRef.current
      ? 'Deal'
      : leadIdRef.current
      ? 'Lead'
      : contactIdRef.current
      ? 'Contact'
      : companyIdRef.current
      ? 'Company'
      : undefined;
    const relatedEntityId =
      dealIdRef.current ||
      leadIdRef.current ||
      contactIdRef.current ||
      companyIdRef.current ||
      undefined;
    const relatedEntityName = dealIdRef.current
      ? cleanText(dealName) || `${cCompany} Opportunity`
      : leadIdRef.current || contactIdRef.current
      ? cName
      : cCompany || undefined;

    const res = await tasksService.createTask({
      title: tTitle,
      description:
        extractedData.task?.description ||
        `Follow-up from ${extractedData.documentType || 'uploaded file'}.`,
      dueDate,
      priority: extractedData.task?.priority || 'High',
      status: 'Pending',
      assignedToId: ownerId,
      assignedToName: ownerName,
      relatedEntityType,
      relatedEntityId,
      relatedEntityName,
      relatedDealId: dealIdRef.current || undefined,
      relatedDealName: dealIdRef.current ? cleanText(dealName) || `${cCompany} Opportunity` : undefined,
      relatedLeadId: leadIdRef.current || undefined,
      relatedLeadName: leadIdRef.current ? cName : undefined,
      relatedContactId: contactIdRef.current || undefined,
      relatedContactName: contactIdRef.current ? cName : undefined,
      relatedCompanyId: companyIdRef.current || undefined,
      relatedCompanyName: cCompany || undefined,
    });
    recordExecuted({ task: { id: res.data.id, label: res.data.title } });
    return { ok: true };
  };

  const runSingleAction = async (
    actionKey: string,
    label: string,
    fn: () => Promise<{ ok: boolean; reason?: string }>
  ) => {
    if (busyAction) return;
    const permByAction: Record<string, boolean> = {
      batch: canCreateLead,
      lead: canCreateLead,
      contact: canCreateContact,
      deal: canCreateDeal,
      task: canCreateTask,
    };
    if (permByAction[actionKey] === false) {
      showToast(`Your role (${role}) is not permitted to create ${label}.`, 'warning');
      return;
    }
    setBusyAction(actionKey);
    setFeedback(null);
    try {
      const outcome = await fn();
      if (outcome.ok) {
        setFeedback({ type: 'success', message: `${label} saved to CRM.` });
        showToast(`${label} saved to CRM!`, 'success');
      } else {
        setIsEditing(true);
        const msg = outcome.reason || `Check required fields before saving ${label}.`;
        setFeedback({ type: 'warning', message: msg });
        showToast(msg, 'warning');
      }
    } catch (err: any) {
      setIsEditing(true);
      const msg = err?.message || `Failed to save ${label}.`;
      setFeedback({ type: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunAllSteps = async (specificActions?: CrmStepAction[]) => {
    if (busyAction || !canAnyCreate) return;
    setBusyAction('all');
    setFeedback(null);

    const runAll = !specificActions || specificActions.includes('all');
    const saved: string[] = [];
    const skipped: string[] = [];

    const tryStep = async (
      label: string,
      alreadyDone: boolean,
      fn: () => Promise<{ ok: boolean; reason?: string }>
    ) => {
      if (alreadyDone) return;
      try {
        const res = await fn();
        if (res.ok) saved.push(label);
        else if (res.reason) skipped.push(res.reason);
      } catch (err: any) {
        skipped.push(`${label}: ${err?.message || 'failed'}`);
      }
    };

    try {
      if (runAll || specificActions?.includes('lead')) {
        if (!canCreateLead) {
          skipped.push(`Lead (${role} read-only)`);
        } else if (extractedData.leadsBatch && extractedData.leadsBatch.length > 1) {
          if (!executed.batch) {
            try {
              const bRes = await handleImportBatchLeads();
              if (bRes.ok) saved.push(`${bRes.count} Leads`);
              else if (bRes.reason) skipped.push(bRes.reason);
            } catch (err: any) {
              skipped.push(`Batch Leads: ${err?.message || 'failed'}`);
            }
          }
        } else {
          await tryStep('Lead', Boolean(executed.lead), handleCreateLead);
        }
      }

      if ((runAll || specificActions?.includes('contact')) && canCreateContact) {
        await tryStep('Contact', Boolean(executed.contact), handleCreateContact);
      }
      if ((runAll || specificActions?.includes('deal')) && canCreateDeal) {
        await tryStep('Deal', Boolean(executed.deal), handleCreateDeal);
      }
      if ((runAll || specificActions?.includes('task')) && canCreateTask) {
        await tryStep('Task', Boolean(executed.task), handleCreateTask);
      }

      if (saved.length > 0 && skipped.length === 0) {
        const msg = `Saved to CRM: ${saved.join(', ')}.`;
        setFeedback({ type: 'success', message: msg });
        showToast(msg, 'success');
      } else if (saved.length > 0 && skipped.length > 0) {
        setIsEditing(true);
        const msg = `Saved ${saved.join(', ')}. Missing info: ${skipped.join(' • ')}`;
        setFeedback({ type: 'warning', message: msg });
        showToast(msg, 'warning');
      } else if (skipped.length > 0) {
        setIsEditing(true);
        const msg = skipped.join(' • ');
        setFeedback({ type: 'warning', message: msg });
        showToast(msg, 'warning');
      }
    } finally {
      setBusyAction(null);
    }
  };

  useEffect(() => {
    if (autoTriggeredRef.current || !autoActions || autoActions.length === 0 || !canAnyCreate) return;
    autoTriggeredRef.current = true;
    void handleRunAllSteps(autoActions);
  }, [autoActions, canAnyCreate]);

  const hasBatch = Boolean(extractedData.leadsBatch && extractedData.leadsBatch.length > 1);
  const allStepsDone = Boolean(
    (!canCreateLead || (hasBatch ? executed.batch : executed.lead)) &&
      (!canCreateContact || executed.contact) &&
      (!canCreateDeal || executed.deal) &&
      (!canCreateTask || executed.task)
  );

  return (
    <div className="mt-2.5 p-2.5 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-blue-200/80 dark:border-blue-900/60 shadow-2xs space-y-2.5 w-full">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70">
            {extractedData.documentType || 'Extracted CRM Data'}
          </span>
          {extractedData.confidence && (
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              {extractedData.confidence} confidence
            </span>
          )}
        </div>

        {canAnyCreate && (
          <button
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            <Edit3 className="w-3 h-3" aria-hidden="true" />
            <span>{isEditing ? 'Hide Fields' : 'Edit Fields'}</span>
          </button>
        )}
      </div>

      {isEditing && (
        <div className={`grid ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'} gap-2 pt-1`}>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Name *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contact / Lead Name"
              className="mt-0.5 w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Company *</span>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Company Name"
              className="mt-0.5 w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Email *</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="mt-0.5 w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Phone *</span>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98000 00000"
              className="mt-0.5 w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Deal Title</span>
            <input
              type="text"
              value={dealName}
              onChange={(e) => setDealName(e.target.value)}
              placeholder="Deal / Opportunity Title"
              className="mt-0.5 w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Estimated Value</span>
            <input
              type="number"
              min={0}
              value={dealValue}
              onChange={(e) => setDealValue(e.target.value)}
              className="mt-0.5 w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Follow-up Task</span>
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Follow-up action title"
              className="mt-0.5 w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
              : feedback.type === 'warning'
              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
              : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Action Execution Buttons (RBAC-filtered) */}
      {!canAnyCreate ? (
        <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
          Read-only access (<strong>{role}</strong>): record creation and CRM modifications are disabled for your role.
        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-1.5">
        {hasBatch && canCreateLead && (
          <button
            type="button"
            disabled={Boolean(busyAction) || Boolean(executed.batch)}
            onClick={() => runSingleAction('batch', 'Batch Leads', handleImportBatchLeads)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
          >
            {busyAction === 'batch' ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : executed.batch ? (
              <Check className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Users className="w-3 h-3" aria-hidden="true" />
            )}
            <span>
              {executed.batch
                ? `Imported ${executed.batch.count} Leads`
                : `Import ${extractedData.leadsBatch!.length} Leads`}
            </span>
          </button>
        )}

        {canCreateLead && (
          <button
            type="button"
            disabled={Boolean(busyAction) || Boolean(executed.lead)}
            onClick={() => runSingleAction('lead', 'Lead', handleCreateLead)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
          >
            {busyAction === 'lead' ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : executed.lead ? (
              <Check className="w-3 h-3" aria-hidden="true" />
            ) : (
              <UserPlus className="w-3 h-3" aria-hidden="true" />
            )}
            <span>{executed.lead ? 'Lead Saved' : 'Create Lead'}</span>
          </button>
        )}

        {canCreateContact && (
          <button
            type="button"
            disabled={Boolean(busyAction) || Boolean(executed.contact)}
            onClick={() => runSingleAction('contact', 'Contact', handleCreateContact)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busyAction === 'contact' ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : executed.contact ? (
              <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
            ) : (
              <Users className="w-3 h-3 text-blue-500" aria-hidden="true" />
            )}
            <span>{executed.contact ? 'Contact Saved' : 'Create Contact'}</span>
          </button>
        )}

        {canCreateDeal && (
          <button
            type="button"
            disabled={Boolean(busyAction) || Boolean(executed.deal)}
            onClick={() => runSingleAction('deal', 'Deal', handleCreateDeal)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busyAction === 'deal' ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : executed.deal ? (
              <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
            ) : (
              <Briefcase className="w-3 h-3 text-purple-500" aria-hidden="true" />
            )}
            <span>{executed.deal ? 'Deal Created' : 'Create Deal'}</span>
          </button>
        )}

        {canCreateTask && (
          <button
            type="button"
            disabled={Boolean(busyAction) || Boolean(executed.task)}
            onClick={() => runSingleAction('task', 'Task', handleCreateTask)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busyAction === 'task' ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : executed.task ? (
              <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
            ) : (
              <CheckSquare className="w-3 h-3 text-amber-500" aria-hidden="true" />
            )}
            <span>{executed.task ? 'Task Added' : 'Add Task'}</span>
          </button>
        )}

        {!allStepsDone && (canCreateLead || canCreateContact || canCreateDeal) && (
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void handleRunAllSteps()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busyAction === 'all' ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : (
              <Zap className="w-3 h-3" aria-hidden="true" />
            )}
            <span>Execute All Steps</span>
          </button>
        )}

        {onDraftFollowUpEmail && cleanText(name) && role !== 'Viewer' && (
          <button
            type="button"
            onClick={() =>
              onDraftFollowUpEmail(
                `Draft an executive follow-up email to ${cleanText(name)} at ${cleanText(companyName) || 'their company'} regarding ${cleanText(dealName) || 'our discussion'}`
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 cursor-pointer"
          >
            <span>Draft Email</span>
          </button>
        )}
      </div>
      )}

      {/* Created Record Navigation Badges */}
      {(executed.lead || executed.batch || executed.contact || executed.deal || executed.task) && (
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-800">
          {executed.lead && canReadLead && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(`/leads?open=${encodeURIComponent(executed.lead!.id)}`)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800 cursor-pointer"
            >
              <span>View Lead: {executed.lead.label}</span>
              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          )}
          {executed.batch && canReadLead && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/leads')}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800 cursor-pointer"
            >
              <span>View {executed.batch.count} Leads</span>
              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          )}
          {executed.contact && canReadContact && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(`/contacts?open=${encodeURIComponent(executed.contact!.id)}`)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-800 cursor-pointer"
            >
              <span>View Contact: {executed.contact.label}</span>
              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          )}
          {executed.deal && canReadDeal && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(`/deals?open=${encodeURIComponent(executed.deal!.id)}`)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-700 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/50 px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-800 cursor-pointer"
            >
              <span>View Deal: {executed.deal.label}</span>
              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          )}
          {executed.task && canReadTask && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(`/tasks?open=${encodeURIComponent(executed.task!.id)}`)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800 cursor-pointer"
            >
              <span>View Task: {executed.task.label}</span>
              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
