import { ROLE_PERMISSIONS } from '../constants/crmDefaults';
import { Permission, Role } from '../types';

export interface CrmStageSummary {
  stage: string;
  count: number;
  value: number;
  weightedValue: number;
}

export interface CrmTaskSummary {
  id: string;
  title: string;
  priority: string;
  status: string;
  dueDate: string;
  assignedToName: string;
  relatedEntityName?: string;
}

export interface CrmDealSummary {
  id: string;
  name: string;
  companyName: string;
  value: number;
  stage: string;
  probability: number;
  expectedCloseDate: string;
  contactName: string;
}

export interface CrmLeadSummary {
  id: string;
  name: string;
  companyName: string;
  leadScore: number;
  status: string;
  source: string;
  estimatedValue: number;
  email?: string;
  phone?: string;
  title?: string;
  ownerName?: string;
}

export interface CrmMatchedContact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  companyId?: string;
  companyName?: string;
  jobTitle?: string;
  status?: string;
  ownerName?: string;
}

export interface CrmMatchedCompany {
  id: string;
  name: string;
  industry?: string;
  status?: string;
  location?: string;
  email?: string;
  phone?: string;
  annualRevenue?: string;
}

export interface CrmMatchedTeamMember {
  id: string;
  name: string;
  role?: string;
  department?: string;
  email?: string;
  status?: string;
}

export interface CrmTouchpointSummary {
  type: string;
  title: string;
  performedByName: string;
  occurredAt: string;
  relatedEntityName: string;
}

export interface CrmAiContextSnapshot {
  userName?: string;
  userRole?: string;
  organizationId?: string;
  organizationName: string;
  currency: string;
  activePipelineValue: number;
  weightedPipelineValue: number;
  wonRevenue: number;
  wonCount: number;
  lostCount: number;
  stalledDeals: CrmDealSummary[];
  hotLeads: CrmLeadSummary[];
  recentTouchpoints: CrmTouchpointSummary[];
  dealsByStage?: CrmStageSummary[];
  openTasks?: CrmTaskSummary[];
  matchedContacts?: CrmMatchedContact[];
  matchedLeads?: CrmLeadSummary[];
  matchedDeals?: CrmDealSummary[];
  matchedCompanies?: CrmMatchedCompany[];
  matchedTasks?: CrmTaskSummary[];
  matchedTeamMembers?: CrmMatchedTeamMember[];
  workspaceUsers?: CrmMatchedTeamMember[];
}

export function summarizeDealsByStage(
  openDeals: Array<{ stage: string; value?: number; probability?: number }>
): CrmStageSummary[] {
  const stageMap = new Map<string, CrmStageSummary>();
  for (const deal of openDeals) {
    const stage = deal.stage || 'Qualified';
    const value = Number(deal.value) || 0;
    const weighted = value * ((Number(deal.probability) || 0) / 100);
    const prev = stageMap.get(stage);
    if (prev) {
      prev.count += 1;
      prev.value += value;
      prev.weightedValue += weighted;
    } else {
      stageMap.set(stage, { stage, count: 1, value, weightedValue: weighted });
    }
  }
  return Array.from(stageMap.values()).map((s) => ({
    ...s,
    weightedValue: Math.round(s.weightedValue),
  }));
}

export function formatAiMoney(amount: number, currency: string): string {
  const norm = currency || '';
  const symbol = norm.includes('USD') || norm.includes('$')
    ? '$'
    : norm.includes('EUR') || norm.includes('€')
      ? '€'
      : norm.includes('GBP') || norm.includes('£')
        ? '£'
        : norm.includes('INR') || norm.includes('₹')
          ? '₹'
          : '$';
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const locale = symbol === '₹' ? 'en-IN' : 'en-US';
  return `${symbol}${Math.round(safeAmount).toLocaleString(locale)}`;
}

export function escapeMarkdownCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null || value === '') return '—';
  return String(value)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

function getWinRate(ctx: CrmAiContextSnapshot): number {
  const closed = ctx.wonCount + ctx.lostCount;
  return closed > 0 ? Math.round((ctx.wonCount / closed) * 100) : 0;
}

function formatShortDate(value?: string): string {
  if (!value) return '—';
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return value;
}

export interface AiEntityCard {
  type: 'deal' | 'lead' | 'company' | 'contact' | 'task' | 'stats';
  title: string;
  subtitle?: string;
  value?: string;
  link?: string;
  meta?: Record<string, string>;
}

const LOOKUP_STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'who', 'what', 'where', 'when', 'which',
  'how', 'why', 'can', 'could', 'would', 'should', 'do', 'does', 'did', 'tell', 'me',
  'about', 'find', 'search', 'lookup', 'look', 'get', 'give', 'show', 'check', 'fetch',
  'pull', 'list', 'please', 'pls', 'for', 'of', 'from', 'in', 'on', 'at', 'to', 'with',
  'by', 'and', 'or', 'my', 'our', 'this', 'that', 'any', 'all', 'someone', 'somebody',
  'person', 'guy', 'man', 'woman', 'people', 'employee', 'staff', 'member', 'team',
  'user', 'contact', 'contacts', 'lead', 'leads', 'deal', 'deals', 'company', 'companies',
  'account', 'accounts', 'client', 'customer', 'prospect', 'task', 'tasks', 'record',
  'records', 'data', 'info', 'information', 'detail', 'details', 'profile', 'status',
  'summary', 'crm', 'database', 'db', 'workspace', 'named', 'called', 'kaun', 'hai',
  'kya', 'ka', 'ke', 'ki', 'ko', 'se', 'mein', 'me', 'batao', 'bataye', 'dhundo',
  'khojo', 'dikhao', 'dekhna', 'jankari', 'bare', 'baare', 'naam', 'wala', 'bhai', 'bro',
  'कौन', 'है', 'हैं', 'क्या', 'का', 'के', 'की', 'को', 'में', 'से', 'बताओ', 'बताइए', 'ढूंढो', 'दिखाओ', 'जानकारी', 'बारे', 'नाम',
]);

/**
 * Extracts meaningful name phrases and tokens from a user prompt for workspace record lookup.
 */
export function extractCrmLookupTerms(prompt: string): string[] {
  const clean = prompt.trim();
  if (!clean) return [];

  const rawTokens = clean
    .toLowerCase()
    .split(/[^a-z0-9@._\u0900-\u097f-]+/u)
    .map((t) => t.replace(/^[-_.]+|[-_.]+$/g, ''))
    .filter((t) => t.length >= 2 && !LOOKUP_STOPWORDS.has(t));

  if (rawTokens.length === 0) return [];

  const terms: string[] = [];
  if (rawTokens.length >= 2 && rawTokens.length <= 4) {
    terms.push(rawTokens.join(' '));
  }
  for (const tok of rawTokens) {
    if (!terms.includes(tok)) {
      terms.push(tok);
    }
  }
  return terms.slice(0, 5);
}

const MATCH_STOPWORDS = new Set([
  'inc', 'ltd', 'llc', 'corp', 'pvt', 'limited', 'company', 'deal', 'lead', 'task',
  'the', 'and', 'for', 'with', 'new', 'qualified', 'proposal', 'negotiation',
  'contacted', 'high', 'medium', 'low', 'urgent', 'pending', 'open',
]);

function scoreEntityTextMatch(textLower: string, fields: Array<string | undefined>): number {
  if (!textLower) return 0;
  let best = 0;
  for (const raw of fields) {
    if (!raw) continue;
    const norm = raw.trim().toLowerCase();
    if (norm.length < 3) continue;
    if (textLower.includes(norm)) {
      best = Math.max(best, 20 + Math.min(norm.length, 30));
      continue;
    }
    const tokens = norm
      .split(/[^a-z0-9\u0900-\u097f]+/)
      .filter((t) => t.length >= 3 && !MATCH_STOPWORDS.has(t));
    let tokenScore = 0;
    for (const token of tokens) {
      if (textLower.includes(token)) tokenScore += 6;
    }
    if (tokenScore > best) best = tokenScore;
  }
  return best;
}

export function buildContextualEntityCards(
  ctx: CrmAiContextSnapshot,
  queryText: string = '',
  mode: 'chat' | 'draft-email' | 'pipeline-audit' | 'risk-analysis' | 'document' = 'chat'
): AiEntityCard[] {
  const textLower = queryText.toLowerCase();

  const dealPool = [
    ...(ctx.matchedDeals || []).map((d) => ({ item: d, isSearchMatch: true })),
    ...(ctx.stalledDeals || []).map((d) => ({ item: d, isSearchMatch: false })),
  ];
  const dealCandidates = dealPool.map(({ item: d, isSearchMatch }) => ({
    score:
      scoreEntityTextMatch(textLower, [d.name, d.companyName, d.contactName]) +
      (isSearchMatch ? 18 : 0),
    kind: 'deal' as const,
    card: {
      type: 'deal' as const,
      title: d.name,
      subtitle: `${d.companyName} • ${d.stage}`,
      value: formatAiMoney(d.value, ctx.currency),
      link: `/deals?open=${encodeURIComponent(d.id)}`,
      meta: { Probability: `${d.probability}%`, 'Close Date': formatShortDate(d.expectedCloseDate) },
    },
  }));

  const leadPool = [
    ...(ctx.matchedLeads || []).map((l) => ({ item: l, isSearchMatch: true })),
    ...(ctx.hotLeads || []).map((l) => ({ item: l, isSearchMatch: false })),
  ];
  const leadCandidates = leadPool.map(({ item: l, isSearchMatch }) => ({
    score:
      scoreEntityTextMatch(textLower, [l.name, l.companyName, l.email]) +
      (isSearchMatch ? 18 : 0),
    kind: 'lead' as const,
    card: {
      type: 'lead' as const,
      title: `${l.name} (${l.leadScore}/100)`,
      subtitle: `${l.companyName} • ${l.status}`,
      value: formatAiMoney(l.estimatedValue, ctx.currency),
      link: `/leads?open=${encodeURIComponent(l.id)}`,
      meta: { Source: l.source },
    },
  }));

  const contactCandidates = (ctx.matchedContacts || []).map((c) => ({
    score: scoreEntityTextMatch(textLower, [c.name, c.companyName, c.email, c.jobTitle]) + 22,
    kind: 'contact' as const,
    card: {
      type: 'contact' as const,
      title: c.name,
      subtitle: [c.jobTitle, c.companyName, c.status].filter(Boolean).join(' • ') || 'Contact',
      link: `/contacts?open=${encodeURIComponent(c.id)}`,
      meta: c.email ? { Email: c.email } : undefined,
    },
  }));

  const companyCandidates = (ctx.matchedCompanies || []).map((co) => ({
    score: scoreEntityTextMatch(textLower, [co.name, co.industry, co.location]) + 20,
    kind: 'company' as const,
    card: {
      type: 'company' as const,
      title: co.name,
      subtitle: [co.industry, co.status].filter(Boolean).join(' • ') || 'Company',
      link: `/companies?open=${encodeURIComponent(co.id)}`,
      meta: co.location ? { Location: co.location } : undefined,
    },
  }));

  const taskPool = [
    ...(ctx.matchedTasks || []).map((t) => ({ item: t, isSearchMatch: true })),
    ...(ctx.openTasks || []).map((t) => ({ item: t, isSearchMatch: false })),
  ];
  const taskCandidates = taskPool.map(({ item: t, isSearchMatch }) => ({
    score:
      scoreEntityTextMatch(textLower, [t.title, t.relatedEntityName, t.assignedToName]) +
      (isSearchMatch ? 16 : 0),
    kind: 'task' as const,
    card: {
      type: 'task' as const,
      title: t.title,
      subtitle: `${t.priority} • Due ${formatShortDate(t.dueDate)}${
        t.relatedEntityName ? ` • ${t.relatedEntityName}` : ''
      }`,
      link: `/tasks?open=${encodeURIComponent(t.id)}`,
      meta: { Priority: t.priority, Status: t.status },
    },
  }));

  const selected: AiEntityCard[] = [];
  const seenLinks = new Set<string>();
  const pushCard = (card: AiEntityCard) => {
    if (selected.length >= 3) return;
    if (card.link && seenLinks.has(card.link)) return;
    if (card.link) seenLinks.add(card.link);
    selected.push(card);
  };

  // 1. Always surface records explicitly referenced in the user's question or matched via DB lookup first.
  const exactMatches = [
    ...contactCandidates,
    ...leadCandidates,
    ...dealCandidates,
    ...companyCandidates,
    ...taskCandidates,
  ]
    .filter((item) => item.score >= 12)
    .sort((a, b) => b.score - a.score);
  for (const item of exactMatches) {
    pushCard(item.card);
  }

  if (mode === 'document') {
    return selected;
  }

  // 2. Fill remaining slots according to conversation focus instead of fixed generic summaries.
  const isTaskFocus =
    mode === 'chat' &&
    (/\b(task|tasks|todo|overdue|follow[- ]?up|followup|reminder|action item)\b/.test(textLower) ||
      /(कार्य|टास्क|रिमाइंडर|फ़ॉलो)/.test(textLower));
  const isLeadFocus =
    mode === 'chat' &&
    (/\b(lead|leads|prospect|prospects|hot|qualified|score|inbound|conversion|grahak)\b/.test(textLower) ||
      /(लीड|ग्राहक|कस्टमर|क्लाइंट|स्कोर)/.test(textLower));
  const isRiskOrDealFocus =
    mode === 'risk-analysis' ||
    /\b(risk|stalled|slippage|blocker|deal|deals|negotiation|proposal|closing|pipeline|forecast|revenue|stage|sauda|bikri)\b/.test(
      textLower
    ) ||
    /(डील|सौद|जोखिम|पाइपलाइन|राजस्व)/.test(textLower);
  const isEmailFocus =
    mode === 'draft-email' ||
    /\b(email|draft|outreach|subject)\b/.test(textLower) ||
    /(ईमेल|मेल)/.test(textLower);

  const orderedPool: AiEntityCard[] = [];
  if (isTaskFocus) {
    orderedPool.push(
      ...taskCandidates.slice(0, 2).map((x) => x.card),
      ...dealCandidates.slice(0, 1).map((x) => x.card),
      ...leadCandidates.slice(0, 1).map((x) => x.card)
    );
  } else if (isLeadFocus) {
    orderedPool.push(
      ...leadCandidates.slice(0, 2).map((x) => x.card),
      ...dealCandidates.slice(0, 1).map((x) => x.card),
      ...taskCandidates.slice(0, 1).map((x) => x.card)
    );
  } else if (isEmailFocus) {
    orderedPool.push(
      ...dealCandidates.slice(0, 1).map((x) => x.card),
      ...leadCandidates.slice(0, 1).map((x) => x.card),
      ...taskCandidates.slice(0, 1).map((x) => x.card)
    );
  } else if (isRiskOrDealFocus) {
    orderedPool.push(
      ...dealCandidates.slice(0, 2).map((x) => x.card),
      ...taskCandidates.slice(0, 1).map((x) => x.card),
      ...leadCandidates.slice(0, 1).map((x) => x.card)
    );
  } else {
    orderedPool.push(
      ...dealCandidates.slice(0, 1).map((x) => x.card),
      ...leadCandidates.slice(0, 1).map((x) => x.card),
      ...taskCandidates.slice(0, 1).map((x) => x.card)
    );
  }

  for (const card of orderedPool) {
    pushCard(card);
  }

  const activeRole = (ctx.userRole || '') as Role;
  if (activeRole && ROLE_PERMISSIONS[activeRole]) {
    const allowedPerms = ROLE_PERMISSIONS[activeRole];
    const permByCardType: Record<AiEntityCard['type'], Permission> = {
      deal: 'deals.read',
      lead: 'leads.read',
      contact: 'contacts.read',
      company: 'companies.read',
      task: 'tasks.read',
      stats: 'reports.read',
    };
    return selected.filter((card) => allowedPerms.includes(permByCardType[card.type]));
  }

  return selected;
}

function buildStageTable(ctx: CrmAiContextSnapshot): string {
  if (!ctx.dealsByStage || ctx.dealsByStage.length === 0) return '';
  const rows = ctx.dealsByStage
    .map(
      (s) =>
        `| ${escapeMarkdownCell(s.stage)} | ${s.count} | ${formatAiMoney(s.value, ctx.currency)} | ${formatAiMoney(
          s.weightedValue,
          ctx.currency
        )} |`
    )
    .join('\n');

  return `| Stage | Deals | Pipeline Value | Weighted Value |
| :--- | :---: | ---: | ---: |
${rows}`;
}

function buildHotLeadsTable(ctx: CrmAiContextSnapshot, limit = 6): string {
  const leads = ctx.hotLeads.slice(0, limit);
  if (leads.length === 0) return '';
  const rows = leads
    .map(
      (l) =>
        `| **${escapeMarkdownCell(l.name)}** | ${escapeMarkdownCell(l.companyName)} | ${l.leadScore}/100 | ${escapeMarkdownCell(
          l.status
        )} | ${escapeMarkdownCell(l.source)} | ${formatAiMoney(l.estimatedValue, ctx.currency)} |`
    )
    .join('\n');

  return `| Lead | Company | Score | Status | Channel | Est. Value |
| :--- | :--- | :---: | :--- | :--- | ---: |
${rows}`;
}

function buildDealsTable(ctx: CrmAiContextSnapshot, limit = 6): string {
  const deals = ctx.stalledDeals.slice(0, limit);
  if (deals.length === 0) return '';
  const rows = deals
    .map(
      (d) =>
        `| **${escapeMarkdownCell(d.name)}** | ${escapeMarkdownCell(d.companyName)} | ${escapeMarkdownCell(
          d.stage
        )} | ${d.probability}% | ${formatAiMoney(d.value, ctx.currency)} | ${formatShortDate(d.expectedCloseDate)} |`
    )
    .join('\n');

  return `| Deal | Account | Stage | Prob. | Value | Close Date |
| :--- | :--- | :--- | :---: | ---: | :---: |
${rows}`;
}

function buildTasksTable(ctx: CrmAiContextSnapshot, limit = 6): string {
  const tasks = (ctx.openTasks || []).slice(0, limit);
  if (tasks.length === 0) return '';
  const todayYmd = new Date().toISOString().split('T')[0];
  const rows = tasks
    .map((t) => {
      const overdueTag = t.dueDate && t.dueDate < todayYmd ? ' *(Overdue)*' : '';
      return `| **${escapeMarkdownCell(t.title)}** | ${escapeMarkdownCell(t.priority)} | ${escapeMarkdownCell(
        t.status
      )} | ${formatShortDate(t.dueDate)}${overdueTag} | ${escapeMarkdownCell(t.assignedToName)} | ${escapeMarkdownCell(
        t.relatedEntityName
      )} |`;
    })
    .join('\n');

  return `| Task | Priority | Status | Due Date | Owner | Related To |
| :--- | :---: | :--- | :---: | :--- | :--- |
${rows}`;
}

function buildTouchpointsTable(ctx: CrmAiContextSnapshot, limit = 6): string {
  const logs = ctx.recentTouchpoints.slice(0, limit);
  if (logs.length === 0) return '';
  const rows = logs
    .map(
      (a) =>
        `| ${escapeMarkdownCell(a.type)} | **${escapeMarkdownCell(a.title)}** | ${escapeMarkdownCell(
          a.relatedEntityName
        )} | ${escapeMarkdownCell(a.performedByName)} | ${formatShortDate(a.occurredAt)} |`
    )
    .join('\n');

  return `| Type | Activity | Account / Record | Owner | Date |
| :--- | :--- | :--- | :--- | :---: |
${rows}`;
}

export function buildDraftEmailMarkdown(
  ctx: CrmAiContextSnapshot,
  opts?: {
    recipientName?: string;
    companyName?: string;
    dealName?: string;
    note?: string;
  }
): string {
  const targetName =
    opts?.recipientName ||
    ctx.matchedContacts?.[0]?.name ||
    ctx.matchedLeads?.[0]?.name ||
    ctx.matchedDeals?.[0]?.contactName ||
    ctx.stalledDeals[0]?.contactName ||
    ctx.hotLeads[0]?.name ||
    'Executive Stakeholder';
  const companyName =
    opts?.companyName ||
    ctx.matchedContacts?.[0]?.companyName ||
    ctx.matchedLeads?.[0]?.companyName ||
    ctx.matchedDeals?.[0]?.companyName ||
    ctx.matchedCompanies?.[0]?.name ||
    ctx.stalledDeals[0]?.companyName ||
    ctx.hotLeads[0]?.companyName ||
    'your team';
  const dealName =
    opts?.dealName ||
    ctx.matchedDeals?.[0]?.name ||
    ctx.stalledDeals[0]?.name ||
    'Enterprise CRM Deployment';
  const closeDate = formatShortDate(
    ctx.matchedDeals?.[0]?.expectedCloseDate || ctx.stalledDeals[0]?.expectedCloseDate
  );

  const noteBanner = opts?.note ? `\n> ${opts.note}\n` : '';

  return `### Executive Follow-Up Strategy (${escapeMarkdownCell(companyName)})${noteBanner}
- **Best Send Window:** Tomorrow 9:30 AM – 10:30 AM local time (${escapeMarkdownCell(ctx.userRole || 'Sales')} escalation tone).
- **Leverage Point:** Anchor the conversation around fast-track onboarding milestones to protect the \`${closeDate}\` target go-live date.

\`\`\`email
Subject: Next Steps & Fast-Track Rollout Plan — ${dealName} (${companyName})

Hi ${targetName},

Thank you for the productive discussions around ${dealName} for ${companyName}.

To keep our implementation timeline on track ahead of your target milestone, I have summarized the three items needed to finalize commercial sign-off this week:
1. Confirm any remaining security or compliance checklist items with IT/Legal.
2. Lock the Phase-1 onboarding sprint kickoff date with our Customer Engineering lead.
3. Review the executive commercial summary attached for final approval.

Would Thursday at 11:00 AM work for a brief 15-minute alignment call to clear any open questions?

Best regards,
${ctx.userName || 'Executive Sales Team'}
${ctx.organizationName}
\`\`\``;
}

export function buildPipelineAuditMarkdown(ctx: CrmAiContextSnapshot): string {
  const winRate = getWinRate(ctx);
  const stageTable = buildStageTable(ctx);
  const topDeal = ctx.stalledDeals[0];
  const qualifiedHotCount = ctx.hotLeads.filter((l) => l.leadScore >= 80).length;

  return `### Pipeline Health Audit — ${escapeMarkdownCell(ctx.organizationName)}

| Metric | Live Value |
| :--- | ---: |
| **Active Pipeline** | ${formatAiMoney(ctx.activePipelineValue, ctx.currency)} |
| **Weighted Forecast** | ${formatAiMoney(ctx.weightedPipelineValue, ctx.currency)} |
| **Closed Won Revenue** | ${formatAiMoney(ctx.wonRevenue, ctx.currency)} (${ctx.wonCount} deals) |
| **Historical Win Rate** | ${winRate}% (${ctx.wonCount}W / ${ctx.lostCount}L) |
| **Open Tasks Queue** | ${(ctx.openTasks || []).length} tasks |

${stageTable ? `#### Stage Breakdown\n${stageTable}\n\n` : ''}#### SWOT Evaluation
- **Strengths:** Strong top-of-funnel momentum with **${ctx.hotLeads.length} high-intent leads** (${qualifiedHotCount} scoring 80+) and **${formatAiMoney(ctx.wonRevenue, ctx.currency)}** closed won.
- **Weaknesses:** Weighted forecast (${formatAiMoney(ctx.weightedPipelineValue, ctx.currency)}) shows mid-funnel deals needing faster stage-to-stage conversion.
- **Opportunities:** Advancing **${escapeMarkdownCell(topDeal?.name || 'late-stage enterprise deals')}** (${escapeMarkdownCell(
    topDeal?.companyName || 'top accounts'
  )}) and converting Qualified leads >= 80 unlocks immediate upside.
- **Threats:** Late-stage deals in Negotiation risk close-date slippage without multi-threaded executive sign-off.

#### 7-Day Action Plan
1. Run deal-desk reviews on the top **${Math.min(3, ctx.stalledDeals.length || 3)}** high-exposure deals.
2. Convert Qualified leads scoring **80+** into Proposal opportunities within 24 hours.
3. Clear overdue follow-up tasks and log executive sponsor touchpoints on all Negotiation deals.`;
}

export function buildRiskAnalysisMarkdown(ctx: CrmAiContextSnapshot): string {
  const todayYmd = new Date().toISOString().split('T')[0];
  const totalExposure = ctx.stalledDeals.reduce((sum, d) => sum + d.value, 0);

  if (ctx.stalledDeals.length === 0) {
    return `### Deal Negotiation & Risk Analysis
No active stalled deals detected for **${escapeMarkdownCell(ctx.organizationName)}**.
- **Recommendation:** Focus on converting top qualified leads into structured discovery deals.`;
  }

  const rows = ctx.stalledDeals
    .slice(0, 6)
    .map((d) => {
      const overdue = Boolean(d.expectedCloseDate && d.expectedCloseDate < todayYmd);
      const level = overdue || d.stage === 'Negotiation' ? '**HIGH**' : 'MEDIUM';
      const mitigation = overdue
        ? 'Escalate to executive sponsor & reset Mutual Action Plan within 24h'
        : d.stage === 'Negotiation'
          ? 'Lock legal/security review & final commercial sign-off date'
          : 'Confirm budget owner & schedule technical validation demo';
      return `| **${escapeMarkdownCell(d.name)}** | ${escapeMarkdownCell(d.companyName)} | ${escapeMarkdownCell(
        d.stage
      )} (${d.probability}%) | ${formatAiMoney(d.value, ctx.currency)} | ${formatShortDate(d.expectedCloseDate)}${
        overdue ? ' *(Overdue)*' : ''
      } | ${level} | ${mitigation} |`;
    })
    .join('\n');

  return `### Deal Negotiation & Risk Analysis
Analyzed **${ctx.stalledDeals.length} active exposure opportunities** totaling **${formatAiMoney(
    totalExposure,
    ctx.currency
  )}** for **${escapeMarkdownCell(ctx.organizationName)}**:

| Deal | Account | Stage | Value | Close Date | Risk | Recommended Countermove |
| :--- | :--- | :--- | ---: | :---: | :---: | :--- |
${rows}

**Playbook Recommendation:** Pair executive sponsor outreach with a dated Mutual Action Plan (MAP) on every **HIGH** risk or overdue opportunity.`;
}

function matchesAnyLookupTerm(fields: Array<string | undefined>, q: string, terms: string[]): boolean {
  for (const raw of fields) {
    if (!raw) continue;
    const norm = raw.trim().toLowerCase();
    if (norm.length < 3) continue;
    if (q.includes(norm)) return true;
    for (const term of terms) {
      if (term.length >= 2 && norm.includes(term)) {
        return true;
      }
    }
  }
  return false;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function buildEntityLookupResponse(prompt: string, ctx: CrmAiContextSnapshot): string | null {
  const q = prompt.toLowerCase();
  const terms = extractCrmLookupTerms(prompt);

  const matchedContacts = dedupeById(ctx.matchedContacts || []);
  const matchedCompanies = dedupeById(ctx.matchedCompanies || []);
  const matchedTeam = dedupeById(ctx.matchedTeamMembers || []);

  const matchedDeals = dedupeById([
    ...(ctx.matchedDeals || []),
    ...ctx.stalledDeals.filter((d) =>
      matchesAnyLookupTerm([d.name, d.companyName, d.contactName], q, terms)
    ),
  ]);

  const matchedLeads = dedupeById([
    ...(ctx.matchedLeads || []),
    ...ctx.hotLeads.filter((l) =>
      matchesAnyLookupTerm([l.name, l.companyName, l.email], q, terms)
    ),
  ]);

  const matchedTasks = dedupeById([
    ...(ctx.matchedTasks || []),
    ...(ctx.openTasks || []).filter((t) =>
      matchesAnyLookupTerm([t.title, t.relatedEntityName, t.assignedToName], q, terms)
    ),
  ]);

  const matchedLogs = ctx.recentTouchpoints.filter((a) =>
    matchesAnyLookupTerm([a.relatedEntityName, a.title, a.performedByName], q, terms)
  );

  const totalMatches =
    matchedContacts.length +
    matchedCompanies.length +
    matchedTeam.length +
    matchedDeals.length +
    matchedLeads.length +
    matchedTasks.length +
    matchedLogs.length;

  if (totalMatches === 0) {
    const looksLikeNamedLookup =
      terms.length > 0 &&
      (/\b(find|search|lookup|look\s+up|who\s+is|details?\s+(of|for|about)|info\s+(of|for|about|on)|tell\s+me\s+about|check\s+(?:person|contact|lead|user|employee|staff))\b/i.test(
        q
      ) ||
        /(कौन\s+है|ढूंढो|के\s+बारे\s+में\s+बताओ|kaun\s+hai|dhundo|ke\s+baare\s+mein)/i.test(q));
    if (looksLikeNamedLookup) {
      return `### Workspace Search — No Matching Record\nNo matching contact, lead, deal, company, task, or team member for **${escapeMarkdownCell(
        terms[0]
      )}** was found in **${escapeMarkdownCell(
        ctx.organizationName
      )}**.\n\n- Check spelling or try searching by company name, email address, or full name.`;
    }
    return null;
  }

  const sections: string[] = ['### Matched CRM Records & Insights'];

  if (matchedContacts.length > 0) {
    const contactRows = matchedContacts
      .map(
        (c) =>
          `| **${escapeMarkdownCell(c.name)}** | ${escapeMarkdownCell(c.jobTitle || 'Contact')} | ${escapeMarkdownCell(
            c.companyName
          )} | ${escapeMarkdownCell(c.email)} | ${escapeMarkdownCell(c.phone)} | ${escapeMarkdownCell(c.status || 'Active')} |`
      )
      .join('\n');
    sections.push(
      `#### Contacts\n| Name | Title | Company | Email | Phone | Status |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n${contactRows}`
    );
  }

  if (matchedLeads.length > 0) {
    const leadRows = matchedLeads
      .map(
        (l) =>
          `| **${escapeMarkdownCell(l.name)}** | ${escapeMarkdownCell(l.companyName)} | ${l.leadScore}/100 | ${escapeMarkdownCell(
            l.status
          )} | ${formatAiMoney(l.estimatedValue, ctx.currency)} | ${escapeMarkdownCell(l.email || l.source)} |`
      )
      .join('\n');
    sections.push(
      `#### Leads\n| Lead | Company | Score | Status | Est. Value | Email / Source |\n| :--- | :--- | :---: | :--- | ---: | :--- |\n${leadRows}`
    );
  }

  if (matchedDeals.length > 0) {
    const dealRows = matchedDeals
      .map(
        (d) =>
          `| **${escapeMarkdownCell(d.name)}** | ${escapeMarkdownCell(d.companyName)} | ${escapeMarkdownCell(
            d.stage
          )} | ${d.probability}% | ${formatAiMoney(d.value, ctx.currency)} | ${formatShortDate(d.expectedCloseDate)} |`
      )
      .join('\n');
    sections.push(`#### Deals\n| Deal | Account | Stage | Prob. | Value | Close Date |\n| :--- | :--- | :--- | :---: | ---: | :---: |\n${dealRows}`);
  }

  if (matchedCompanies.length > 0) {
    const companyRows = matchedCompanies
      .map(
        (co) =>
          `| **${escapeMarkdownCell(co.name)}** | ${escapeMarkdownCell(co.industry)} | ${escapeMarkdownCell(
            co.status || 'Active'
          )} | ${escapeMarkdownCell(co.location)} | ${escapeMarkdownCell(co.email || co.phone)} |`
      )
      .join('\n');
    sections.push(
      `#### Companies\n| Company | Industry | Status | Location | Contact |\n| :--- | :--- | :--- | :--- | :--- |\n${companyRows}`
    );
  }

  if (matchedTeam.length > 0) {
    const teamRows = matchedTeam
      .map(
        (u) =>
          `| **${escapeMarkdownCell(u.name)}** | ${escapeMarkdownCell(u.role || 'Team Member')} | ${escapeMarkdownCell(
            u.department || '—'
          )} | ${escapeMarkdownCell(u.email)} | ${escapeMarkdownCell(u.status || 'Active')} |`
      )
      .join('\n');
    sections.push(
      `#### Team Members\n| Name | Role | Department | Email | Status |\n| :--- | :--- | :--- | :--- | :--- |\n${teamRows}`
    );
  }

  if (matchedTasks.length > 0) {
    const taskRows = matchedTasks
      .map(
        (t) =>
          `| **${escapeMarkdownCell(t.title)}** | ${escapeMarkdownCell(t.priority)} | ${escapeMarkdownCell(
            t.status
          )} | ${formatShortDate(t.dueDate)} | ${escapeMarkdownCell(t.assignedToName)} |`
      )
      .join('\n');
    sections.push(`#### Open Tasks\n| Task | Priority | Status | Due Date | Owner |\n| :--- | :---: | :--- | :---: | :--- |\n${taskRows}`);
  }

  if (matchedLogs.length > 0) {
    const logRows = matchedLogs
      .map(
        (a) =>
          `| ${escapeMarkdownCell(a.type)} | **${escapeMarkdownCell(a.title)}** | ${escapeMarkdownCell(
            a.performedByName
          )} | ${formatShortDate(a.occurredAt)} |`
      )
      .join('\n');
    sections.push(`#### Recent Touchpoints\n| Type | Activity | Owner | Date |\n| :--- | :--- | :--- | :---: |\n${logRows}`);
  }

  sections.push(
    `**Recommended Next Step:** Confirm the next dated milestone with the primary contact (${escapeMarkdownCell(
      matchedContacts[0]?.name || matchedLeads[0]?.name || matchedDeals[0]?.contactName || matchedTeam[0]?.name || ctx.userName
    )}) and log the outcome in CRM activities.`
  );

  return sections.join('\n\n');
}

export function buildSmartCrmFallback(
  prompt: string,
  ctx: CrmAiContextSnapshot,
  history?: Array<{ sender?: string; role?: string; text?: string; content?: string }>
): string {
  const q = prompt.toLowerCase();

  if (
    /\b(user|users|role|roles|permission|permissions|rbac|team\s*members?|staff|access\s+level)\b/.test(q) &&
    !/\b(deal|deals|pipeline|revenue|stalled|lead\s+score|overdue\s+task)\b/.test(q)
  ) {
    const activeRole = (ctx.userRole || 'Viewer') as Role;
    const activePerms = ROLE_PERMISSIONS[activeRole] || [];
    const directory =
      (ctx.workspaceUsers && ctx.workspaceUsers.length > 0
        ? ctx.workspaceUsers
        : ctx.matchedTeamMembers) || [];

    const usersRows = directory
      .slice(0, 12)
      .map(
        (u) =>
          `| **${escapeMarkdownCell(u.name)}** | ${escapeMarkdownCell(u.role || 'Viewer')} | ${escapeMarkdownCell(
            u.department || '—'
          )} | ${escapeMarkdownCell(u.status || 'Active')} |`
      )
      .join('\n');

    const roleMatrixRows = (Object.keys(ROLE_PERMISSIONS) as Role[])
      .map((r) => {
        const perms = ROLE_PERMISSIONS[r];
        const summary =
          r === 'Super Admin'
            ? 'Full system, multi-org switching, RBAC user management & delete'
            : r === 'Admin'
            ? 'Full workspace CRUD, RBAC users, settings, workflows & API keys'
            : r === 'Manager'
            ? 'Team pipeline oversight, workflows, KB, bulk import & reports export'
            : r === 'Sales'
            ? 'Leads, deals (stage moves), contacts, companies, tasks & ticket create'
            : r === 'Support Executive'
            ? 'Tickets (create/update/escalate), Knowledge Base & read-only accounts'
            : r === 'Marketing Executive'
            ? 'Campaigns, segments, leads, contacts, KB & read-only reports'
            : 'Strictly read-only access across permitted dashboards & reports (no edits)';
        return `| **${escapeMarkdownCell(r)}** | ${perms.length} | ${summary} |`;
      })
      .join('\n');

    return `### Workspace Users, Roles & RBAC Permissions (${escapeMarkdownCell(ctx.organizationName)})
You are signed in as **${escapeMarkdownCell(ctx.userName || 'CRM User')}** with role **${escapeMarkdownCell(
      activeRole
    )}** (${activePerms.length} granted permissions).

${
  usersRows
    ? `#### Active Team Directory\n| User | Role | Department | Status |\n| :--- | :--- | :--- | :---: |\n${usersRows}\n\n`
    : ''
}#### Inbox Sales CRM Role Matrix
| Role | Permissions | Access Scope |
| :--- | :---: | :--- |
${roleMatrixRows}

**Access Guardrail:** InboxAI Copilot respects your **${escapeMarkdownCell(
      activeRole
    )}** permissions and never modifies users, roles, or CRM progress via chat.`;
  }

  const isEmailStatusCheck =
    /\b(where\s+is|where'?s|where\s+did|did\s+you\s+send|didn'?t\s+(?:you\s+)?(?:send|draft|give|share)|haven'?t\s+(?:received|gotten|seen)|not\s+(?:sent|received|drafted)|why\s+(?:no|didn'?t|wasn'?t))\b/.test(
      q
    ) && /\b(email|e-mail|mail|draft|it|that)\b/.test(q);

  if (isEmailStatusCheck) {
    if (ctx.userRole === 'Viewer') {
      return `### Outreach Restricted — Read-Only Role (Viewer)\n\nNo email was sent or drafted because your signed-in role (**Viewer**) is strictly read-only.`;
    }
    const priorDrafted = (history || []).some((m) => {
      const sender = m.sender || m.role;
      const body = m.text || m.content || '';
      return sender === 'assistant' && /```email|Subject:/i.test(body);
    });
    const note = priorDrafted
      ? '**Why it was not delivered to an inbox:** InboxAI Copilot prepares copy-ready drafts directly inside this chat and does not send live outbound emails over SMTP. Here is a fresh copyable draft you can send right away.'
      : '**Status:** No outbound email was sent and no draft appeared yet because InboxAI Copilot generates in-chat email drafts rather than dispatching live SMTP emails. Below is the complete ready-to-copy draft.';
    return buildDraftEmailMarkdown(ctx, { note });
  }

  if (
    /\b(email|emails|draft|write\s+(?:an?\s+|the\s+)?(?:email|mail)|send\s+(?:an?\s+|the\s+)?(?:email|mail)|follow-?up\s+message|outreach|e-mail|mail)\b/.test(
      q
    ) ||
    /(ईमेल|फ़ॉलो|फॉलो|मेल\s+लिख)/.test(q)
  ) {
    const askedToSend = /\bsend\b/.test(q);
    if (ctx.userRole === 'Viewer') {
      return `### Outreach Restricted — Read-Only Role (Viewer)\n\nNo email was drafted or sent because your signed-in role (**Viewer**) is strictly read-only.`;
    }
    return buildDraftEmailMarkdown(
      ctx,
      askedToSend
        ? {
            note: '**Draft Ready (Not Auto-Sent):** InboxAI Copilot cannot dispatch live external emails directly, so it has prepared the full copy-ready draft below.',
          }
        : undefined
    );
  }

  if (
    /\b(swot|audit|health check|pipeline health)\b/.test(q) ||
    /(ऑडिट|स्वास्थ्य|हेल्थ)/.test(q)
  ) {
    return buildPipelineAuditMarkdown(ctx);
  }

  if (
    /\b(risk|stalled|slippage|blocker|negotiation|risiko|risico|riesgo|risque)\b/.test(q) ||
    /(जोखिम|रिस्क|अटक|नेगोशिएशन|बातचीत)/.test(q)
  ) {
    return buildRiskAnalysisMarkdown(ctx);
  }

  const entityLookup = buildEntityLookupResponse(prompt, ctx);
  if (entityLookup) {
    return entityLookup;
  }

  if (
    /\b(task|tasks|todo|to-do|overdue|due|action item|action items|pending|aufgabe|aufgaben|taak|taken|tarea|tareas|tâche|tâches|kaam)\b/u.test(q) ||
    /(कार्य|टास्क|काम|लंबित|पेंडिंग)/.test(q)
  ) {
    const table = buildTasksTable(ctx);
    return `### Open Tasks & Follow-Up Queue (${escapeMarkdownCell(ctx.organizationName)})
Tracking **${(ctx.openTasks || []).length} active CRM tasks** across your workspace.

${table || '_No pending tasks found in the current workspace._'}

**Priority Action:** Clear overdue and High-priority items tied to closing-stage opportunities first.`;
  }

  if (
    /\b(activity|activities|touchpoint|touchpoints|log|calls|meetings|recent)\b/.test(q) ||
    /(कॉल|मीटिंग|डेमो|संपर्क|गतिविधि)/.test(q)
  ) {
    const table = buildTouchpointsTable(ctx);
    return `### Recent CRM Touchpoints (${escapeMarkdownCell(ctx.organizationName)})
Showing the latest **${ctx.recentTouchpoints.length} logged customer interactions**.

${table || '_No recent touchpoints recorded yet._'}

**Coaching Tip:** Ensure every active Negotiation deal has a logged touchpoint within the last 7 days.`;
  }

  if (
    /\b(lead|leads|prospect|prospects|hot|qualified|score|inbound|grahak)\b/.test(q) ||
    /(लीड|ग्राहक|कस्टमर|क्लाइंट|स्कोर)/.test(q)
  ) {
    const table = buildHotLeadsTable(ctx);
    const totalLeadValue = ctx.hotLeads.reduce((sum, l) => sum + l.estimatedValue, 0);
    return `### Top Qualified & Priority Leads (${escapeMarkdownCell(ctx.organizationName)})
**${ctx.hotLeads.length} prioritized leads** representing **${formatAiMoney(
      totalLeadValue,
      ctx.currency
    )}** in estimated opportunity value (Active Pipeline: **${formatAiMoney(ctx.activePipelineValue, ctx.currency)}**).

${table || '_No active high-intent leads found._'}

**Recommended Action:** Fast-track conversion for Qualified leads scoring **80+** and book technical discovery within 24 hours.`;
  }

  if (
    /\b(stage|stages|forecast|weighted|pipeline|deal|deals|revenue|win rate|summary|summarize|overview|compare|table|umsatz|pijplijn|omzet|ventas|ventes|bikri|sauda|saude)\b/.test(q) ||
    /(डील|सौद|पाइपलाइन|बिक्री|सेल्स|राजस्व|रेवेन्यू|कमाई|रिपोर्ट|सारांश|पूर्वानुमान|लक्ष्य|टारगेट)/.test(q)
  ) {
    const stageTable = buildStageTable(ctx);
    const dealsTable = buildDealsTable(ctx, 5);
    const leadsTable = buildHotLeadsTable(ctx, 4);
    const winRate = getWinRate(ctx);

    return `### Live CRM Revenue & Pipeline Snapshot — ${escapeMarkdownCell(ctx.organizationName)}
- **Active Pipeline:** ${formatAiMoney(ctx.activePipelineValue, ctx.currency)} • **Weighted Forecast:** ${formatAiMoney(
      ctx.weightedPipelineValue,
      ctx.currency
    )} • **Closed Won:** ${formatAiMoney(ctx.wonRevenue, ctx.currency)} (**${winRate}% Win Rate**)

${stageTable ? `#### Pipeline by Stage\n${stageTable}\n\n` : ''}${dealsTable ? `#### Priority Active Deals\n${dealsTable}\n\n` : ''}${
      leadsTable ? `#### Top Qualified Leads\n${leadsTable}\n\n` : ''
    }**Next Execution Priorities:** Protect Negotiation-stage close dates, push Proposal deals to commitment, and convert high-scoring leads.`;
  }

  const stageTable = buildStageTable(ctx);
  const dealsTable = buildDealsTable(ctx, 4);
  const leadsTable = buildHotLeadsTable(ctx, 4);
  const winRate = getWinRate(ctx);

  return `### Executive CRM Intelligence — ${escapeMarkdownCell(ctx.organizationName)}
- **Active Pipeline:** ${formatAiMoney(ctx.activePipelineValue, ctx.currency)} | **Weighted:** ${formatAiMoney(
    ctx.weightedPipelineValue,
    ctx.currency
  )} | **Won:** ${formatAiMoney(ctx.wonRevenue, ctx.currency)} (**${winRate}% Win Rate**)

${stageTable ? `#### Pipeline Stage Breakdown\n${stageTable}\n\n` : ''}${dealsTable ? `#### Top Opportunities Requiring Attention\n${dealsTable}\n\n` : ''}${
    leadsTable ? `#### High-Intent Leads\n${leadsTable}\n\n` : ''
  }**Suggested Next Move:** Ask me for a *Negotiation Risk Analysis*, *Open Tasks Table*, *Draft Executive Follow-Up*, or any specific company/deal breakdown.`;
}
