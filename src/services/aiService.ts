import { AiChatMessage, CrmFormType, Role } from '../types';
import { ROLE_PERMISSIONS } from '../constants/crmDefaults';
import type { mockDb as MockDbType } from '../mock/db';
import { getLoadedMockDb, loadMockDb } from '../utils/mockLoader';
import {
  ApiResponse,
  API_BASE_URL,
  getAuthHeaders,
  simulateNetworkLatency,
} from './api';
import {
  CRM_SCOPE_REFUSAL_MESSAGE,
  buildCrmGreetingMessage,
  collectCrmEntityNames,
  evaluateCrmPromptScope,
  evaluateRoleMutationIntent,
  getCrmScopeRefusalMessage,
} from '../utils/crmAiGuardrails';
import {
  CRM_FORM_SCHEMAS,
  buildFormFillMarkdown,
  detectFormFillIntent,
  extractFormFillFromPrompt,
} from '../utils/crmFormFillExtractor';
import {
  AiChatLanguage,
  getChatbotUiStrings,
  getNextStepSuggestions,
  resolveAiChatLanguage,
} from '../utils/aiChatbotLanguages';
import {
  CrmAiContextSnapshot,
  buildContextualEntityCards,
  buildDraftEmailMarkdown,
  buildPipelineAuditMarkdown,
  buildRiskAnalysisMarkdown,
  buildSmartCrmFallback,
  extractCrmLookupTerms,
  summarizeDealsByStage,
} from '../utils/crmAiResponseFormatter';
import {
  buildDocumentAnalysisMarkdown,
  extractCrmDataFromText,
  hasExtractedCrmData,
} from '../utils/crmDocumentExtractor';

export type AiClientContext = CrmAiContextSnapshot;

function buildLocalContextSnapshot(mockDb: typeof MockDbType, searchPrompt?: string): AiClientContext {
  const deals = mockDb.getDeals();
  const leads = mockDb.getLeads();
  const contacts = mockDb.getContacts();
  const companies = mockDb.getCompanies();
  const users = mockDb.getUsers();
  const activities = mockDb.getActivities();
  const tasks = mockDb.getTasks();
  const orgs = mockDb.getOrganizations();
  const activeOrg =
    orgs.find((o) => o.id === mockDb.getActiveOrganizationId()) || orgs[0];

  const terms = searchPrompt ? extractCrmLookupTerms(searchPrompt).slice(0, 4) : [];
  const matchesTerm = (...fields: Array<string | undefined>) =>
    terms.length > 0 &&
    fields.some((f) => {
      if (!f) return false;
      const lower = f.toLowerCase();
      return terms.some((t) => lower.includes(t));
    });

  const matchedContacts =
    terms.length > 0
      ? contacts
          .filter((c) => matchesTerm(c.name, c.email, c.companyName, c.jobTitle))
          .slice(0, 6)
          .map((c) => ({
            id: c.id,
            name: c.name,
            email: c.email,
            phone: c.phone,
            companyId: c.companyId,
            companyName: c.companyName,
            jobTitle: c.jobTitle,
            status: c.status,
            ownerName: c.ownerName,
          }))
      : [];

  const matchedLeads =
    terms.length > 0
      ? leads
          .filter((l) => matchesTerm(l.name, l.email, l.companyName, l.title))
          .slice(0, 6)
          .map((l) => ({
            id: l.id,
            name: l.name,
            companyName: l.companyName,
            email: l.email,
            phone: l.phone,
            title: l.title,
            leadScore: l.leadScore,
            status: l.status,
            source: l.source,
            estimatedValue: l.estimatedValue,
            ownerName: l.ownerName,
          }))
      : [];

  const matchedDeals =
    terms.length > 0
      ? deals
          .filter((d) => matchesTerm(d.name, d.companyName, d.contactName))
          .slice(0, 6)
          .map((d) => ({
            id: d.id,
            name: d.name,
            companyName: d.companyName,
            value: d.value,
            stage: d.stage,
            probability: d.probability,
            expectedCloseDate: d.expectedCloseDate,
            contactName: d.contactName || 'Executive Stakeholder',
          }))
      : [];

  const matchedCompanies =
    terms.length > 0
      ? companies
          .filter((co) => matchesTerm(co.name, co.industry, co.location))
          .slice(0, 5)
          .map((co) => ({
            id: co.id,
            name: co.name,
            industry: co.industry,
            status: co.status,
            location: co.location,
            email: co.email,
            phone: co.phone,
            annualRevenue: co.annualRevenue,
          }))
      : [];

  const matchedTasks =
    terms.length > 0
      ? tasks
          .filter((t) => matchesTerm(t.title, t.relatedEntityName, t.assignedToName))
          .slice(0, 5)
          .map((t) => ({
            id: t.id,
            title: t.title,
            priority: t.priority,
            status: t.status,
            dueDate: t.dueDate,
            assignedToName: t.assignedToName,
            relatedEntityName: t.relatedEntityName || t.relatedDealName || t.relatedCompanyName || t.relatedLeadName,
          }))
      : [];

  const matchedTeamMembers =
    terms.length > 0
      ? users
          .filter((u) => matchesTerm(u.name, u.email, u.department))
          .slice(0, 5)
          .map((u) => ({
            id: u.id,
            name: u.name,
            role: u.role,
            department: u.department,
            email: u.email,
            status: u.status,
          }))
      : [];

  const openDeals = deals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');
  const wonDeals = deals.filter((d) => d.stage === 'Won');
  const lostDeals = deals.filter((d) => d.stage === 'Lost');

  const todayYmd = new Date().toISOString().split('T')[0];
  const stalledDeals = [...openDeals]
    .sort((a, b) => {
      const aUrgent =
        a.stage === 'Negotiation' || (a.expectedCloseDate && a.expectedCloseDate < todayYmd) ? 1 : 0;
      const bUrgent =
        b.stage === 'Negotiation' || (b.expectedCloseDate && b.expectedCloseDate < todayYmd) ? 1 : 0;
      if (aUrgent !== bUrgent) return bUrgent - aUrgent;
      return (b.value || 0) - (a.value || 0);
    })
    .slice(0, 5)
    .map((d) => ({
      id: d.id,
      name: d.name,
      companyName: d.companyName,
      value: d.value,
      stage: d.stage,
      probability: d.probability,
      expectedCloseDate: d.expectedCloseDate,
      contactName: d.contactName || 'Executive Stakeholder',
    }));

  const hotLeads = [...leads]
    .filter((l) => l.status !== 'Unqualified' && l.status !== 'Converted')
    .sort((a, b) => (b.leadScore || 0) - (a.leadScore || 0))
    .slice(0, 6)
    .map((l) => ({
      id: l.id,
      name: l.name,
      companyName: l.companyName,
      leadScore: l.leadScore,
      status: l.status,
      source: l.source,
      estimatedValue: l.estimatedValue,
    }));

  const recentTouchpoints = [...activities]
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .slice(0, 6)
    .map((a) => ({
      type: a.type,
      title: a.title,
      performedByName: a.performedByName,
      occurredAt: a.occurredAt,
      relatedEntityName: a.relatedEntityName || a.relatedCompanyName || a.relatedDealName || '',
    }));

  const openTasks = [...tasks]
    .filter((t) => t.status !== 'Completed')
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''))
    .slice(0, 8)
    .map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate,
      assignedToName: t.assignedToName,
      relatedEntityName: t.relatedEntityName || t.relatedDealName || t.relatedCompanyName || t.relatedLeadName,
    }));

  let activeUserName: string | undefined;
  let activeUserRole: string | undefined;
  if (typeof localStorage !== 'undefined') {
    try {
      const rawUser = localStorage.getItem('inbox_crm_auth_user_v2');
      if (rawUser) {
        const parsedUser = JSON.parse(rawUser);
        activeUserName = parsedUser?.name;
        activeUserRole = parsedUser?.role;
      }
    } catch {
      // Ignore malformed stored user metadata
    }
  }

  return {
    userName: activeUserName,
    userRole: activeUserRole,
    organizationId: activeOrg?.id || mockDb.getActiveOrganizationId(),
    organizationName: activeOrg?.name || 'Inbox Infotech Pvt. Ltd.',
    currency: `${activeOrg?.currency || 'INR'} ${activeOrg?.currencySymbol || '₹'}`,
    activePipelineValue: openDeals.reduce((s, d) => s + (d.value || 0), 0),
    weightedPipelineValue: Math.round(
      openDeals.reduce((s, d) => s + (d.value || 0) * ((d.probability || 0) / 100), 0)
    ),
    wonRevenue: wonDeals.reduce((s, d) => s + (d.value || 0), 0),
    wonCount: wonDeals.length,
    lostCount: lostDeals.length,
    stalledDeals,
    hotLeads,
    recentTouchpoints,
    dealsByStage: summarizeDealsByStage(openDeals),
    openTasks,
    matchedContacts,
    matchedLeads,
    matchedDeals,
    matchedCompanies,
    matchedTasks,
    matchedTeamMembers,
  };
}

function buildOfflineResponse(
  endpoint: 'chat' | 'draft-email' | 'pipeline-audit' | 'risk-analysis',
  prompt: string,
  ctx: AiClientContext,
  history?: Array<{ sender?: string; text?: string }>,
  language?: AiChatLanguage,
  activeRoute?: string,
  activeFormType?: CrmFormType | null
): AiChatMessage {
  const targetLang = resolveAiChatLanguage(language, prompt);
  const ui = getChatbotUiStrings(targetLang);

  if (endpoint === 'chat' || (endpoint === 'draft-email' && prompt.trim())) {
    const scopeCheck = evaluateCrmPromptScope(prompt, {
      entityNames: collectCrmEntityNames(ctx),
      hasPriorCrmHistory: endpoint === 'draft-email' || Boolean(history && history.length > 0),
      organizationName: ctx.organizationName,
      language,
      userName: ctx.userName,
      userRole: ctx.userRole,
    });

    if (
      (endpoint === 'chat' && (scopeCheck.action !== 'allow' || scopeCheck.category === 'casual')) ||
      (endpoint === 'draft-email' && scopeCheck.action === 'refuse')
    ) {
      const isGreeting = scopeCheck.action === 'greeting' || scopeCheck.category === 'casual';
      return {
        id: `ai_local_${Date.now()}`,
        sender: 'assistant',
        provider: isGreeting ? 'crm-greeting-dummy' : 'crm-scope-guard',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: isGreeting
          ? scopeCheck.message || buildCrmGreetingMessage(ctx.organizationName, targetLang, ctx.userName, ctx.userRole)
          : scopeCheck.message || getCrmScopeRefusalMessage(targetLang) || CRM_SCOPE_REFUSAL_MESSAGE,
        suggestedActions: [
          ui.quickActions.hotLeads.label,
          ui.quickActions.riskAnalysis.label,
          ui.quickActions.draftEmail.label,
          ui.quickActions.pipelineAudit.label,
        ],
      };
    }
  }

  if (endpoint === 'chat') {
    const roleMutationGuard = evaluateRoleMutationIntent(prompt, ctx.userRole);
    if (roleMutationGuard.blocked && roleMutationGuard.message) {
      return {
        id: `ai_local_${Date.now()}`,
        sender: 'assistant',
        provider: 'crm-rbac-guard',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: roleMutationGuard.message,
        suggestedActions:
          ctx.userRole === 'Viewer'
            ? [
                ui.quickActions.hotLeads.label,
                ui.quickActions.riskAnalysis.label,
                ui.quickActions.pipelineAudit.label,
                ui.openTasksAction.label,
              ]
            : [
                ui.quickActions.hotLeads.label,
                ui.quickActions.riskAnalysis.label,
                ui.quickActions.draftEmail.label,
                ui.quickActions.pipelineAudit.label,
              ],
      };
    }

    const formIntent = detectFormFillIntent(prompt, activeFormType, activeRoute);
    if (formIntent.isFormFill && formIntent.formType) {
      const schema = CRM_FORM_SCHEMAS[formIntent.formType];
      const rolePerms = ROLE_PERMISSIONS[(ctx.userRole || 'Viewer') as Role] || [];
      if (ctx.userRole === 'Viewer' || !rolePerms.includes(schema.permission)) {
        return {
          id: `ai_local_${Date.now()}`,
          sender: 'assistant',
          provider: 'crm-rbac-guard',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text:
            ctx.userRole === 'Viewer'
              ? `### Action Blocked — Read-Only Role (Viewer)\n\nForm auto-fill and record creation are disabled for **Viewer** accounts.`
              : `### Permission Denied — Role Restricted (${ctx.userRole})\n\nYour role does not have permission to fill the **${schema.label}**.`,
          suggestedActions: getNextStepSuggestions('', targetLang),
        };
      }
      const formFill = extractFormFillFromPrompt(prompt, formIntent.formType, null, formIntent.autoApply);
      return {
        id: `ai_local_${Date.now()}`,
        sender: 'assistant',
        provider: 'crm-form-extractor',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: buildFormFillMarkdown(formFill, targetLang),
        formFill,
        suggestedActions: getNextStepSuggestions(prompt, targetLang),
      };
    }
  }

  const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (endpoint === 'draft-email') {
    const text = buildDraftEmailMarkdown(ctx);
    return {
      id: `ai_local_${Date.now()}`,
      sender: 'assistant',
      provider: 'crm-local-intelligence',
      timestamp,
      text,
      cards: buildContextualEntityCards(ctx, `${prompt}\n${text}`, 'draft-email'),
      suggestedActions: getNextStepSuggestions('email', targetLang),
    };
  }

  if (endpoint === 'pipeline-audit') {
    const text = buildPipelineAuditMarkdown(ctx);
    return {
      id: `ai_local_${Date.now()}`,
      sender: 'assistant',
      provider: 'crm-local-intelligence',
      timestamp,
      text,
      cards: buildContextualEntityCards(ctx, text, 'pipeline-audit'),
      suggestedActions: getNextStepSuggestions('pipeline audit', targetLang),
    };
  }

  if (endpoint === 'risk-analysis') {
    const text = buildRiskAnalysisMarkdown(ctx);
    return {
      id: `ai_local_${Date.now()}`,
      sender: 'assistant',
      provider: 'crm-local-intelligence',
      timestamp,
      text,
      cards: buildContextualEntityCards(ctx, text, 'risk-analysis'),
      suggestedActions: getNextStepSuggestions('risk analysis', targetLang),
    };
  }

  const text = buildSmartCrmFallback(prompt, ctx, history);
  return {
    id: `ai_local_${Date.now()}`,
    sender: 'assistant',
    provider: 'crm-local-intelligence',
    timestamp,
    text,
    cards: buildContextualEntityCards(ctx, `${prompt}\n${text}`, 'chat'),
    suggestedActions: getNextStepSuggestions(`${prompt}\n${text}`, targetLang),
  };
}

async function callAiEndpoint(
  endpoint: 'chat' | 'draft-email' | 'pipeline-audit' | 'risk-analysis',
  body: Record<string, any>
): Promise<ApiResponse<AiChatMessage>> {
  const searchPrompt = String(body.prompt || '').trim();
  const loadedDb = getLoadedMockDb();
  const initialContext = loadedDb ? buildLocalContextSnapshot(loadedDb, searchPrompt) : undefined;

  try {
    const res = await fetch(`${API_BASE_URL}/ai/${endpoint}`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(initialContext ? { ...body, context: initialContext } : body),
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const payload: ApiResponse<AiChatMessage> = await res.json();
      if (payload.success && payload.data) {
        return payload;
      }
    } else if (res.status >= 400 && res.status < 500 && contentType.includes('application/json')) {
      const errData = await res.json();
      throw new Error(errData.message || `AI request error (${res.status})`);
    }
  } catch (err: any) {
    // Re-throw explicit API validation errors; fall back on proxy/network unavailability
    if (err instanceof Error && err.message.startsWith('AI request error')) {
      throw err;
    }
  }

  const resolvedDb = loadedDb || (await loadMockDb());
  const offlineContext = buildLocalContextSnapshot(resolvedDb, searchPrompt);
  return simulateNetworkLatency({
    success: true,
    data: buildOfflineResponse(
      endpoint,
      String(body.prompt || ''),
      offlineContext,
      body.history,
      body.language,
      body.activeRoute,
      body.activeFormType
    ),
  });
}

export type AiProviderId = 'openai/gpt-oss-120b' | 'openai/gpt-oss-20b' | string;

export interface AiProviderInfo {
  id: AiProviderId;
  label: string;
  model: string;
  configured: boolean;
}

const DEFAULT_PROVIDER_LIST: AiProviderInfo[] = [
  {
    id: 'openai/gpt-oss-120b',
    label: 'Groq — openai/gpt-oss-120b',
    model: 'openai/gpt-oss-120b',
    configured: true,
  },
  {
    id: 'openai/gpt-oss-20b',
    label: 'Groq — openai/gpt-oss-20b',
    model: 'openai/gpt-oss-20b',
    configured: true,
  },
];

export const aiService = {
  async getProviders(): Promise<AiProviderInfo[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/ai/providers`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const payload = await res.json();
        if (payload.success && Array.isArray(payload.data)) {
          return payload.data;
        }
      }
    } catch {
      // Fallback list offline
    }
    return DEFAULT_PROVIDER_LIST;
  },

  async sendMessage(
    userMessage: string,
    history?: AiChatMessage[],
    provider?: AiProviderId,
    language?: AiChatLanguage,
    formContext?: { activeRoute?: string; activeFormType?: CrmFormType | null }
  ): Promise<ApiResponse<AiChatMessage>> {
    return callAiEndpoint('chat', {
      prompt: userMessage,
      provider,
      language,
      activeRoute: formContext?.activeRoute,
      activeFormType: formContext?.activeFormType || undefined,
      history: (history || [])
        .filter((m) => !m.isError && typeof m.text === 'string' && m.text.trim())
        .slice(-8)
        .map((m) => ({ sender: m.sender, text: m.text })),
    });
  },

  async draftEmail(params?: {
    prompt?: string;
    recipientName?: string;
    companyName?: string;
    dealName?: string;
    provider?: AiProviderId;
    language?: AiChatLanguage;
    history?: AiChatMessage[];
  }): Promise<ApiResponse<AiChatMessage>> {
    const cleanParams = {
      ...(params || {}),
      history: params?.history
        ? params.history
            .filter((m) => !m.isError && typeof m.text === 'string' && m.text.trim())
            .slice(-6)
            .map((m) => ({ sender: m.sender, text: m.text }))
        : undefined,
    };
    return callAiEndpoint('draft-email', cleanParams);
  },

  async runPipelineAudit(
    provider?: AiProviderId,
    language?: AiChatLanguage
  ): Promise<ApiResponse<AiChatMessage>> {
    return callAiEndpoint('pipeline-audit', { provider, language });
  },

  async runRiskAnalysis(
    provider?: AiProviderId,
    language?: AiChatLanguage
  ): Promise<ApiResponse<AiChatMessage>> {
    return callAiEndpoint('risk-analysis', { provider, language });
  },

  async analyzeDocument(params: {
    prompt?: string;
    fileName: string;
    mimeType: string;
    kind: 'image' | 'document';
    textContent?: string;
    base64Data?: string;
    dataUrl?: string;
    provider?: AiProviderId;
    language?: AiChatLanguage;
  }): Promise<ApiResponse<AiChatMessage>> {
    const docQuery = `${params.prompt || ''} ${params.textContent || ''}`.trim();
    const loadedDb = getLoadedMockDb();
    const initialContext = loadedDb ? buildLocalContextSnapshot(loadedDb, docQuery) : undefined;

    try {
      const res = await fetch(`${API_BASE_URL}/ai/analyze-document`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(initialContext ? { ...params, context: initialContext } : params),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const payload: ApiResponse<AiChatMessage> = await res.json();
        if (payload.success && payload.data) {
          return payload;
        }
      } else if (res.status >= 400 && res.status < 500 && contentType.includes('application/json')) {
        const errData = await res.json();
        throw new Error(errData.message || `AI document error (${res.status})`);
      }
    } catch (err: any) {
      if (err instanceof Error && err.message.startsWith('AI document error')) {
        throw err;
      }
    }

    const resolvedDb = loadedDb || (await loadMockDb());
    const offlineContext = buildLocalContextSnapshot(resolvedDb, docQuery);
    const resolvedLang = resolveAiChatLanguage(params.language, params.prompt);
    const extracted = extractCrmDataFromText(
      params.textContent || '',
      params.fileName,
      params.prompt || '',
      params.kind
    );
    const hasCrmData = hasExtractedCrmData(extracted);
    const text = buildDocumentAnalysisMarkdown(
      extracted,
      params.fileName,
      offlineContext.currency,
      resolvedLang
    );

    return simulateNetworkLatency({
      success: true,
      data: {
        id: `ai_doc_local_${Date.now()}`,
        sender: 'assistant',
        provider: 'crm-document-intelligence',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text,
        cards: hasCrmData
          ? buildContextualEntityCards(
              offlineContext,
              `${params.prompt || ''}\n${params.textContent || ''}\n${text}`,
              'document'
            )
          : [],
        extractedData: hasCrmData ? extracted : undefined,
        suggestedActions: hasCrmData
          ? getNextStepSuggestions(`${params.prompt || ''}\n${text}`, resolvedLang)
          : [],
      },
    });
  },

  async classifyTicket(subject: string, description: string): Promise<
    ApiResponse<{
      category: string;
      priority: 'Low' | 'Medium' | 'High' | 'Urgent';
      slaHours: number;
      suggestedTeam: string;
      confidence: number;
      rationale: string;
    }>
  > {
    const res = await fetch(`${API_BASE_URL}/ai/classify-ticket`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ subject, description }),
    });
    return res.json();
  },

  async analyzeSentiment(text: string): Promise<
    ApiResponse<{
      sentiment: 'Positive' | 'Neutral' | 'Negative';
      score: number;
      indicators: string[];
      summary: string;
      provider: string;
    }>
  > {
    const res = await fetch(`${API_BASE_URL}/ai/sentiment`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ text }),
    });
    return res.json();
  },

  async summarizeConversation(text: string, title?: string): Promise<ApiResponse<AiChatMessage>> {
    const res = await fetch(`${API_BASE_URL}/ai/summarize-conversation`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ text, title }),
    });
    return res.json();
  },

  async predictChurn(): Promise<
    ApiResponse<
      AiChatMessage & {
        accounts?: Array<{
          company: string;
          status: string;
          openTickets: number;
          riskScore: number;
          tier: string;
          action: string;
        }>;
      }
    >
  > {
    const res = await fetch(`${API_BASE_URL}/ai/churn-prediction`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({}),
    });
    return res.json();
  },

  async askKnowledgeBase(question: string): Promise<
    ApiResponse<
      AiChatMessage & {
        sources?: Array<{ id: string; title: string; category: string }>;
      }
    >
  > {
    const res = await fetch(`${API_BASE_URL}/ai/kb-ask`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ question }),
    });
    return res.json();
  },
};
