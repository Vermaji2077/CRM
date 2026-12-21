import { AiChatLanguage, ConcreteAiLanguage } from './aiChatbotLanguages';
import { AiExtractedCrmData, AiFormFillPayload, CrmFormType, Permission } from '../types';

export interface FormFieldDefinition {
  key: string;
  label: string;
  required: boolean;
  type: 'string' | 'number' | 'enum' | 'date';
  options?: string[];
  aliases: string[];
}

export interface CrmFormSchema {
  formType: CrmFormType;
  label: string;
  route: string;
  permission: Permission;
  fields: FormFieldDefinition[];
}

export const CRM_FORM_SCHEMAS: Record<CrmFormType, CrmFormSchema> = {
  lead: {
    formType: 'lead',
    label: 'Inbound Lead Form',
    route: '/leads',
    permission: 'leads.create',
    fields: [
      { key: 'name', label: 'Full Name', required: true, type: 'string', aliases: ['name', 'full name', 'lead name', 'contact', 'person'] },
      { key: 'companyName', label: 'Company', required: true, type: 'string', aliases: ['company', 'company name', 'organization', 'org', 'firm', 'account'] },
      { key: 'email', label: 'Work Email', required: true, type: 'string', aliases: ['email', 'work email', 'mail', 'e-mail'] },
      { key: 'phone', label: 'Phone', required: true, type: 'string', aliases: ['phone', 'mobile', 'tel', 'telephone', 'contact number'] },
      { key: 'title', label: 'Job Title', required: false, type: 'string', aliases: ['title', 'job title', 'role', 'designation', 'position'] },
      { key: 'companySize', label: 'Company Size', required: false, type: 'enum', options: ['500+', '100-499', '10-99', '1-9'], aliases: ['company size', 'size', 'employees', 'headcount'] },
      { key: 'location', label: 'Location', required: false, type: 'string', aliases: ['location', 'city', 'address', 'region'] },
      { key: 'source', label: 'Source', required: false, type: 'enum', options: ['Website', 'Referral', 'LinkedIn', 'Advertisement', 'Cold Call', 'Email', 'Event', 'Other'], aliases: ['source', 'channel', 'lead source'] },
      { key: 'status', label: 'Status', required: false, type: 'enum', options: ['New', 'Contacted', 'Qualified', 'Unqualified', 'Converted'], aliases: ['status', 'lead status'] },
      { key: 'estimatedValue', label: 'Estimated Value', required: false, type: 'number', aliases: ['estimated value', 'value', 'budget', 'deal size', 'amount'] },
      { key: 'notes', label: 'Notes', required: false, type: 'string', aliases: ['notes', 'note', 'remarks', 'details', 'summary', 'description'] },
    ],
  },
  contact: {
    formType: 'contact',
    label: 'Customer Contact Form',
    route: '/contacts',
    permission: 'contacts.create',
    fields: [
      { key: 'name', label: 'Full Name', required: true, type: 'string', aliases: ['name', 'full name', 'contact name', 'person'] },
      { key: 'email', label: 'Email', required: true, type: 'string', aliases: ['email', 'work email', 'mail'] },
      { key: 'companyName', label: 'Company Account', required: true, type: 'string', aliases: ['company', 'company name', 'account', 'organization', 'org'] },
      { key: 'phone', label: 'Phone', required: false, type: 'string', aliases: ['phone', 'mobile', 'tel', 'contact number'] },
      { key: 'jobTitle', label: 'Job Title', required: false, type: 'string', aliases: ['job title', 'title', 'role', 'designation', 'position'] },
      { key: 'location', label: 'Location', required: false, type: 'string', aliases: ['location', 'city', 'region', 'address'] },
      { key: 'linkedin', label: 'LinkedIn', required: false, type: 'string', aliases: ['linkedin', 'linkedin url'] },
      { key: 'twitter', label: 'Twitter / X', required: false, type: 'string', aliases: ['twitter', 'x handle'] },
      { key: 'status', label: 'Status', required: false, type: 'enum', options: ['Active', 'Prospect', 'Inactive'], aliases: ['status'] },
      { key: 'notes', label: 'Notes', required: false, type: 'string', aliases: ['notes', 'note', 'remarks', 'details'] },
    ],
  },
  company: {
    formType: 'company',
    label: 'Enterprise Company Form',
    route: '/companies',
    permission: 'companies.create',
    fields: [
      {
        key: 'name',
        label: 'Company Name',
        required: true,
        type: 'string',
        aliases: ['company name', 'name', 'company', 'organization', 'org', 'account'],
      },
      {
        key: 'industry',
        label: 'Industry',
        required: true,
        type: 'enum',
        options: [
          'Enterprise Software & Cloud',
          'Financial & Banking Infrastructure',
          'Healthcare & Life Sciences',
          'Manufacturing & Industrial Dynamics',
          'Logistics & Supply Chain Networks',
          'Retail & Consumer Goods',
          'Energy & Utilities',
        ],
        aliases: ['industry', 'vertical', 'sector'],
      },
      { key: 'status', label: 'Relationship Status', required: false, type: 'enum', options: ['Prospect', 'Customer', 'Partner', 'Churned'], aliases: ['status', 'relationship'] },
      { key: 'employees', label: 'Headcount Tier', required: false, type: 'enum', options: ['1-50', '51-250', '251-1000', '1000+'], aliases: ['employees', 'headcount', 'size', 'team size'] },
      { key: 'annualRevenue', label: 'Annual Revenue', required: false, type: 'string', aliases: ['annual revenue', 'revenue', 'turnover', 'arr'] },
      { key: 'website', label: 'Website URL', required: false, type: 'string', aliases: ['website', 'url', 'site', 'domain'] },
      { key: 'location', label: 'Location', required: false, type: 'string', aliases: ['location', 'city', 'hq', 'address', 'headquarters'] },
      { key: 'phone', label: 'Phone', required: false, type: 'string', aliases: ['phone', 'tel', 'contact number'] },
      { key: 'email', label: 'Primary Email', required: false, type: 'string', aliases: ['email', 'contact email', 'mail'] },
      { key: 'notes', label: 'Notes', required: false, type: 'string', aliases: ['notes', 'note', 'description', 'remarks'] },
    ],
  },
  deal: {
    formType: 'deal',
    label: 'Sales Deal Form',
    route: '/deals',
    permission: 'deals.create',
    fields: [
      { key: 'name', label: 'Deal Title', required: true, type: 'string', aliases: ['deal title', 'deal name', 'title', 'opportunity', 'deal', 'name'] },
      { key: 'companyName', label: 'Company Account', required: true, type: 'string', aliases: ['company', 'company name', 'account', 'client'] },
      { key: 'value', label: 'Deal Value', required: true, type: 'number', aliases: ['value', 'deal value', 'amount', 'budget', 'price'] },
      { key: 'expectedCloseDate', label: 'Expected Close Date', required: true, type: 'date', aliases: ['expected close date', 'close date', 'closing date', 'target date', 'date'] },
      { key: 'contactName', label: 'Primary Contact', required: false, type: 'string', aliases: ['contact', 'contact name', 'stakeholder'] },
      { key: 'stage', label: 'Pipeline Stage', required: false, type: 'enum', options: ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'], aliases: ['stage', 'pipeline stage'] },
      { key: 'notes', label: 'Notes', required: false, type: 'string', aliases: ['notes', 'note', 'description', 'details'] },
    ],
  },
  task: {
    formType: 'task',
    label: 'Task Form',
    route: '/tasks',
    permission: 'tasks.create',
    fields: [
      { key: 'title', label: 'Task Title', required: true, type: 'string', aliases: ['task title', 'title', 'task', 'subject', 'name', 'action'] },
      { key: 'dueDate', label: 'Due Date', required: true, type: 'date', aliases: ['due date', 'due', 'date', 'deadline'] },
      { key: 'dueTime', label: 'Due Time', required: false, type: 'string', aliases: ['due time', 'time'] },
      { key: 'priority', label: 'Priority', required: false, type: 'enum', options: ['Low', 'Medium', 'High', 'Urgent'], aliases: ['priority', 'urgency'] },
      { key: 'status', label: 'Status', required: false, type: 'enum', options: ['Pending', 'In Progress', 'Completed', 'Overdue'], aliases: ['status'] },
      { key: 'relatedEntityType', label: 'Related Type', required: false, type: 'enum', options: ['Lead', 'Contact', 'Company', 'Deal'], aliases: ['related type', 'entity type'] },
      { key: 'relatedEntityName', label: 'Related Record', required: false, type: 'string', aliases: ['related to', 'related record', 'company', 'lead', 'contact', 'deal', 'for'] },
      { key: 'description', label: 'Description', required: false, type: 'string', aliases: ['description', 'notes', 'details'] },
    ],
  },
  ticket: {
    formType: 'ticket',
    label: 'Support Ticket Form',
    route: '/tickets',
    permission: 'tickets.create',
    fields: [
      { key: 'subject', label: 'Subject', required: true, type: 'string', aliases: ['subject', 'title', 'issue', 'ticket', 'problem'] },
      { key: 'description', label: 'Description', required: false, type: 'string', aliases: ['description', 'details', 'notes', 'body'] },
      { key: 'category', label: 'Category', required: false, type: 'enum', options: ['General Inquiry', 'Technical Bug', 'API & Integrations', 'Billing & Licensing', 'Authentication & SSO'], aliases: ['category', 'type'] },
      { key: 'priority', label: 'Priority', required: false, type: 'enum', options: ['Low', 'Medium', 'High', 'Urgent'], aliases: ['priority', 'severity', 'urgency'] },
      { key: 'relatedCompanyName', label: 'Company', required: false, type: 'string', aliases: ['company', 'company name', 'account'] },
      { key: 'relatedContactName', label: 'Contact', required: false, type: 'string', aliases: ['contact', 'contact name', 'requester'] },
    ],
  },
  knowledge: {
    formType: 'knowledge',
    label: 'Knowledge Base Article Form',
    route: '/knowledge',
    permission: 'kb.manage',
    fields: [
      { key: 'title', label: 'Article Title', required: true, type: 'string', aliases: ['title', 'article title', 'heading', 'topic', 'subject'] },
      { key: 'content', label: 'Article Content', required: true, type: 'string', aliases: ['content', 'body', 'description', 'details', 'text'] },
      { key: 'category', label: 'Category', required: false, type: 'enum', options: ['Support SOP', 'Sales Playbook', 'Product Docs', 'Security & Compliance'], aliases: ['category', 'section'] },
      { key: 'tags', label: 'Tags', required: false, type: 'string', aliases: ['tags', 'tag', 'keywords'] },
    ],
  },
};

export interface FormFillIntent {
  isFormFill: boolean;
  formType?: CrmFormType;
  autoApply: boolean;
}

const ROUTE_TO_FORM_TYPE: Array<[RegExp, CrmFormType]> = [
  [/^\/leads\b/i, 'lead'],
  [/^\/contacts\b/i, 'contact'],
  [/^\/companies\b/i, 'company'],
  [/^\/deals\b/i, 'deal'],
  [/^\/tasks\b/i, 'task'],
  [/^\/tickets\b/i, 'ticket'],
  [/^\/knowledge\b/i, 'knowledge'],
];

const FORM_EXPLICIT_VERBS =
  /\b(?:fill(?:\s+out|\s+in|\s+up)?|autofill|auto-fill|populate|prefill|pre-fill|complete\s+(?:this|the)\s+form|put\s+(?:this\s+)?in(?:to)?\s+(?:the\s+)?form|enter\s+(?:this\s+)?in(?:to)?\s+(?:the\s+)?form)\b/i;

const ENTITY_FORM_KEYWORDS: Array<[RegExp, CrmFormType]> = [
  [/\b(?:lead|leads)\b/i, 'lead'],
  [/\b(?:contact|contacts|stakeholder)\b/i, 'contact'],
  [/\b(?:company|companies|enterprise\s+account)\b/i, 'company'],
  [/\b(?:deal|deals|opportunity|opportunities)\b/i, 'deal'],
  [/\b(?:task|tasks|todo|to-do|reminder)\b/i, 'task'],
  [/\b(?:ticket|tickets|support\s+case)\b/i, 'ticket'],
  [/\b(?:knowledge\s*(?:base)?|article|kb\s*(?:article)?|sop\s*article)\b/i, 'knowledge'],
];

export function inferFormTypeFromRoute(route?: string): CrmFormType | undefined {
  if (!route) return undefined;
  for (const [pattern, formType] of ROUTE_TO_FORM_TYPE) {
    if (pattern.test(route)) return formType;
  }
  return undefined;
}

export function detectFormFillIntent(
  prompt: string,
  activeFormType?: CrmFormType | null,
  activeRoute?: string
): FormFillIntent {
  const clean = (prompt || '').trim();
  if (!clean) return { isFormFill: false, autoApply: false };

  const hasExplicitFormVerb = FORM_EXPLICIT_VERBS.test(clean);
  const mentionsFormWord = /\bform\b/i.test(clean);
  const hasCreateWithDataVerb =
    /\b(?:create|add|new|raise|log|publish|open)\b/i.test(clean) &&
    (/(?:email|phone|company|title|name|value|due|subject|content|industry)\s*[:=-]/i.test(clean) ||
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(clean) ||
      /\bwith\b/i.test(clean));

  const matchedEntity = ENTITY_FORM_KEYWORDS.find(([re]) => re.test(clean))?.[1];
  const resolvedType = matchedEntity || activeFormType || inferFormTypeFromRoute(activeRoute);

  if (hasExplicitFormVerb || (mentionsFormWord && resolvedType) || (hasCreateWithDataVerb && matchedEntity)) {
    if (!resolvedType) {
      return { isFormFill: true, formType: 'lead', autoApply: hasExplicitFormVerb };
    }
    return {
      isFormFill: true,
      formType: resolvedType,
      autoApply: hasExplicitFormVerb || Boolean(activeFormType && activeFormType === resolvedType),
    };
  }

  return { isFormFill: false, autoApply: false };
}

function collapseSpaces(val?: string | null): string {
  return (val || '').replace(/\s+/g, ' ').trim();
}

function normalizeNullishText(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = collapseSpaces(String(val));
  if (!s || /^(?:null|none|n\/a|na|nil|undefined|-|—)$/i.test(s)) return null;
  return s;
}

function parseMoneyNumber(raw: string): number | null {
  const lakh = raw.match(/(?:₹|INR|Rs\.?)?\s*(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|L)\b/i);
  if (lakh) {
    const n = Number.parseFloat(lakh[1]);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100000) : null;
  }
  const crore = raw.match(/(?:₹|INR|Rs\.?)?\s*(\d+(?:\.\d+)?)\s*(?:crores?|cr)\b/i);
  if (crore) {
    const n = Number.parseFloat(crore[1]);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 10000000) : null;
  }
  const currency = raw.match(/(?:₹|INR|Rs\.?|\$|USD|EUR|€|£|GBP)\s*([\d,]+(?:\.\d+)?)\s*([kKmM])?/i);
  if (currency) {
    const base = Number.parseFloat(currency[1].replace(/,/g, ''));
    if (Number.isFinite(base) && base >= 0) {
      const mult = currency[2]?.toLowerCase() === 'k' ? 1000 : currency[2]?.toLowerCase() === 'm' ? 1000000 : 1;
      return Math.round(base * mult);
    }
  }
  const plain = raw.replace(/,/g, '').match(/\b(\d+(?:\.\d+)?)\b/);
  if (plain) {
    const n = Number.parseFloat(plain[1]);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
  }
  return null;
}

function parseDateIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const slashMatch = trimmed.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if (slashMatch) {
    const [, a, b, year] = slashMatch;
    const p1 = Number(a);
    const p2 = Number(b);
    const month = p1 > 12 ? p2 : p1;
    const day = p1 > 12 ? p1 : p2;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes('today')) return new Date().toISOString().split('T')[0];
  if (lower.includes('tomorrow')) return new Date(Date.now() + 86400000).toISOString().split('T')[0];
  if (lower.includes('next week')) return new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().split('T')[0];
  }
  return null;
}

function matchEnumOption(raw: string | null, options?: string[]): string | null {
  if (!raw || !options || options.length === 0) return null;
  const lower = raw.toLowerCase().trim();
  const exact = options.find((opt) => opt.toLowerCase() === lower);
  if (exact) return exact;
  const contains = options.find(
    (opt) => opt.toLowerCase().includes(lower) || lower.includes(opt.toLowerCase())
  );
  return contains || null;
}

function extractLabeledFieldValues(prompt: string, schema: CrmFormSchema): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  const aliasToFieldKey = new Map<string, string>();
  const allAliases: string[] = [];

  for (const field of schema.fields) {
    for (const alias of field.aliases) {
      const lowerAlias = alias.toLowerCase();
      if (!aliasToFieldKey.has(lowerAlias)) {
        aliasToFieldKey.set(lowerAlias, field.key);
        allAliases.push(alias);
      }
    }
  }

  const aliasPattern = allAliases
    .map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length)
    .join('|');

  if (!aliasPattern) return result;

  // Match all `<alias> (: | = | is )` positions left-to-right so longer aliases (e.g. "company name")
  // always win over shorter ones (e.g. "name"), and extract each value up to the next delimiter or label.
  const labelRe = new RegExp(
    `(?:^|[\\s,;•|:]|\\band\\b)(${aliasPattern})\\s*(?:is\\b|=|:)\\s*`,
    'gi'
  );

  const hits: Array<{ key: string; valueStart: number; matchStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = labelRe.exec(prompt)) !== null) {
    const matchedAlias = m[1].toLowerCase();
    const key = aliasToFieldKey.get(matchedAlias);
    if (key) {
      hits.push({
        key,
        valueStart: m.index + m[0].length,
        matchStart: m.index,
      });
    }
  }

  for (let i = 0; i < hits.length; i += 1) {
    const current = hits[i];
    const nextStart = i + 1 < hits.length ? hits[i + 1].matchStart : prompt.length;
    const rawSlice = prompt
      .slice(current.valueStart, nextStart)
      .replace(/[,;\n|•]+\s*$/, '');
    const cleaned = normalizeNullishText(rawSlice.replace(/^["']|["']$/g, ''));
    if (cleaned && !Object.prototype.hasOwnProperty.call(result, current.key)) {
      result[current.key] = cleaned;
    }
  }

  return result;
}

/**
 * Deterministic extractor for CRM form fields from natural chat text.
 * Any field that is NOT required and NOT provided is explicitly set to `null`.
 */
export function extractFormFillFromPrompt(
  prompt: string,
  formType: CrmFormType,
  overrides?: Record<string, unknown> | null,
  autoApply: boolean = true
): AiFormFillPayload {
  const schema = CRM_FORM_SCHEMAS[formType];
  const labeled = extractLabeledFieldValues(prompt, schema);

  const emailMatch = prompt.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = prompt.match(/(?:\+?\d[\d\s().-]{6,}\d)/);
  const urlMatch = prompt.match(/https?:\/\/[^\s,;]+/i);
  const linkedinMatch = prompt.match(/https?:\/\/(?:www\.)?linkedin\.com\/[^\s,;]+/i);
  const dateMatch = prompt.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b|\b(?:today|tomorrow|next week)\b/i);

  // Heuristic natural-language extraction when fields weren't explicitly key:value labeled
  const plainNameMatch = prompt.match(
    /\b(?:full\s+)?name\s+(?:is\s+)?([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*){0,3})(?=\s*(?:,|;|\bemail\b|\bphone\b|\bcompany\b|\btitle\b|\bat\b|\bfrom\b|\bwith\b|$))/
  );
  const fromCompanyMatch = prompt.match(/\b(?:from|at|company)\s+([A-Z][A-Za-z0-9&.,' -]{1,50}?)(?=\s*(?:,|;|\bemail\b|\bphone\b|\bwith\b|\bfor\b|\bvalue\b|\bdue\b|$))/);
  const forCompanyMatch = prompt.match(/\bfor\s+([A-Z][A-Za-z0-9&.,' -]{1,50}?)(?=\s*(?:,|;|\bwith\b|\bvalue\b|\bdue\b|\bcontact\b|\bpriority\b|:|$))/);

  const fields: Record<string, string | number | null> = {};

  for (const def of schema.fields) {
    let rawVal: unknown = overrides && Object.prototype.hasOwnProperty.call(overrides, def.key)
      ? overrides[def.key]
      : labeled[def.key];

    // Fall back to pattern matching for common entities if still unset
    if (rawVal === undefined) {
      if (def.key === 'email' && emailMatch) {
        rawVal = emailMatch[0].toLowerCase();
      } else if (def.key === 'phone' && phoneMatch) {
        rawVal = phoneMatch[0].trim();
      } else if (def.key === 'linkedin' && linkedinMatch) {
        rawVal = linkedinMatch[0].trim();
      } else if (def.key === 'website' && urlMatch && !urlMatch[0].toLowerCase().includes('linkedin.com')) {
        rawVal = urlMatch[0].trim();
      } else if (def.key === 'name' && plainNameMatch?.[1]) {
        rawVal = collapseSpaces(plainNameMatch[1]);
      } else if (def.key === 'companyName' && (fromCompanyMatch?.[1] || forCompanyMatch?.[1])) {
        rawVal = collapseSpaces(fromCompanyMatch?.[1] || forCompanyMatch?.[1]);
      } else if (def.key === 'relatedCompanyName' && (fromCompanyMatch?.[1] || forCompanyMatch?.[1])) {
        rawVal = collapseSpaces(fromCompanyMatch?.[1] || forCompanyMatch?.[1]);
      } else if ((def.key === 'expectedCloseDate' || def.key === 'dueDate') && dateMatch) {
        rawVal = dateMatch[0];
      } else if ((def.key === 'value' || def.key === 'estimatedValue') && /(?:₹|INR|\$|USD|EUR|€|lakhs?|crores?|cr)\s*[\d,.]+/i.test(prompt)) {
        const moneyHit = prompt.match(/(?:₹|INR|Rs\.?|\$|USD|EUR|€|£|GBP)?\s*[\d,]+(?:\.\d+)?\s*(?:lakhs?|lacs?|crores?|cr|k|m)?/i);
        if (moneyHit && /\d/.test(moneyHit[0])) rawVal = moneyHit[0];
      } else if (def.type === 'enum' && def.options) {
        const cleanedForEnum = prompt.replace(/\b[a-z]+\s*(?:is\b|=|:)/gi, ' ');
        const optionHit = def.options.find((opt) => {
          const lowerOpt = opt.toLowerCase();
          if (lowerOpt === 'other' || lowerOpt === 'new') return false;
          if (lowerOpt === 'email') {
            return /\b(?:via|from|by)\s+email\b/i.test(cleanedForEnum);
          }
          return new RegExp(`\\b${opt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(
            cleanedForEnum
          );
        });
        if (optionHit) rawVal = optionHit;
      }
    }

    if (def.type === 'number') {
      if (typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal >= 0) {
        fields[def.key] = rawVal;
      } else if (typeof rawVal === 'string') {
        fields[def.key] = parseMoneyNumber(rawVal);
      } else {
        fields[def.key] = null;
      }
    } else if (def.type === 'date') {
      const normalized = normalizeNullishText(rawVal);
      fields[def.key] = normalized ? parseDateIso(normalized) : null;
    } else if (def.type === 'enum') {
      const normalized = normalizeNullishText(rawVal);
      const matched = matchEnumOption(normalized, def.options);
      // Preserve explicit Industry requirement if user only provided company name? Wait: keep null if omitted unless matched; UI modal selects handle defaults safely or prompts!
      fields[def.key] = matched;
    } else {
      const normalized = normalizeNullishText(rawVal);
      fields[def.key] = def.key === 'email' && normalized ? normalized.toLowerCase() : normalized;
    }
  }

  // Ensure non-required fields that weren't provided are explicitly `null`
  const missingRequiredFields: string[] = [];
  for (const def of schema.fields) {
    const val = fields[def.key];
    const isMissing = val === null || val === undefined || String(val).trim() === '';
    if (!def.required && isMissing) {
      fields[def.key] = null;
    } else if (def.required && isMissing) {
      missingRequiredFields.push(def.label);
    }
  }

  return {
    formType,
    route: schema.route,
    formLabel: schema.label,
    autoApply,
    missingRequiredFields,
    fields,
  };
}

/** Converts document extraction output into an `AiFormFillPayload` with `null` for non-required empty fields. */
export function buildFormFillFromExtractedData(
  extracted: AiExtractedCrmData,
  formType: CrmFormType = 'lead',
  autoApply: boolean = false
): AiFormFillPayload {
  const overrides: Record<string, unknown> = {};
  if (formType === 'lead' && extracted.lead) {
    Object.assign(overrides, {
      name: extracted.lead.name,
      companyName: extracted.lead.companyName,
      email: extracted.lead.email,
      phone: extracted.lead.phone,
      title: extracted.lead.title,
      source: extracted.lead.source,
      estimatedValue: extracted.lead.estimatedValue ?? null,
      notes: extracted.lead.notes ?? null,
    });
  } else if (formType === 'contact' && extracted.contact) {
    Object.assign(overrides, {
      name: extracted.contact.name,
      email: extracted.contact.email,
      companyName: extracted.contact.companyName,
      phone: extracted.contact.phone ?? null,
      jobTitle: extracted.contact.title ?? null,
    });
  } else if (formType === 'company') {
    overrides.name = extracted.lead?.companyName || extracted.contact?.companyName || extracted.deal?.companyName || null;
    overrides.email = extracted.lead?.email || extracted.contact?.email || null;
    overrides.phone = extracted.lead?.phone || extracted.contact?.phone || null;
  } else if (formType === 'deal' && extracted.deal) {
    Object.assign(overrides, {
      name: extracted.deal.name,
      companyName: extracted.deal.companyName,
      value: extracted.deal.value ?? null,
      stage: extracted.deal.stage ?? null,
      expectedCloseDate: extracted.deal.expectedCloseDate ?? null,
      contactName: extracted.deal.contactName ?? null,
      notes: extracted.deal.notes ?? null,
    });
  } else if (formType === 'task' && extracted.task) {
    Object.assign(overrides, {
      title: extracted.task.title,
      priority: extracted.task.priority ?? null,
      dueDate: extracted.task.dueDate ?? null,
      description: extracted.task.description ?? null,
    });
  }
  return extractFormFillFromPrompt('', formType, overrides, autoApply);
}

export function buildFormFillMarkdown(
  payload: AiFormFillPayload,
  language: ConcreteAiLanguage = 'en'
): string {
  const schema = CRM_FORM_SCHEMAS[payload.formType];
  const rows = schema.fields.map((def) => {
    const val = payload.fields[def.key];
    const reqBadge = def.required ? 'Required' : 'Optional';
    const displayVal = val === null || val === undefined || String(val).trim() === '' ? '`null`' : String(val).replace(/\|/g, '\\|');
    return `| **${def.label}** | ${reqBadge} | ${displayVal} |`;
  });

  const missingNote =
    payload.missingRequiredFields.length > 0
      ? `\n\n> **Missing required fields:** ${payload.missingRequiredFields.join(', ')}. Fill these in before saving.`
      : '';

  const intro =
    language === 'hinglish'
      ? `**${payload.formLabel}** ke liye details extract karke taiyaar kar di gayi hain. Jo non-required fields nahi diye gaye unhe \`null\` set kiya gaya hai.`
      : `Prepared **${payload.formLabel}** using your provided data. Unprovided non-required fields are set to \`null\`.`;

  return [
    `### ${payload.formLabel} — Auto-Fill Ready`,
    '',
    intro,
    '',
    '| Field | Requirement | Value |',
    '| :--- | :--- | :--- |',
    ...rows,
    missingNote,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildAiFormExtractionPrompt(
  userPrompt: string,
  formType: CrmFormType,
  language?: AiChatLanguage
): string {
  const schema = CRM_FORM_SCHEMAS[formType];
  const fieldList = schema.fields
    .map((f) => `- ${f.key} (${f.label}, ${f.required ? 'REQUIRED' : 'optional -> null if omitted'}${f.options ? `, options: ${f.options.join(' | ')}` : ''})`)
    .join('\n');
  return `You are InboxAI Form Assistant inside Inbox Sales CRM.
The user wants to fill the "${schema.label}" (${formType}).
Extract ONLY values explicitly provided in the user message. For ANY field NOT provided, return null (strict JSON null). Never invent fake emails, phones, URLs, or dates.

Schema fields:
${fieldList}

Language preference: ${language || 'auto'}.
Return ONLY a single valid JSON object with a top-level "fields" key mapping each field key to the extracted value or null. Example: {"fields":{"name":"Priya Sharma","phone":null}}

User message:
${userPrompt}`;
}
