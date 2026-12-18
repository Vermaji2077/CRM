import { AiExtractedCrmData, AiExtractedLeadRecord } from '../types';
import { ConcreteAiLanguage } from './aiChatbotLanguages';
import { formatAiMoney } from './crmAiResponseFormatter';

const VALID_STAGES = new Set(['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']);
const VALID_PRIORITIES = new Set(['Low', 'Medium', 'High', 'Urgent']);

function collapseSpaces(val?: string): string {
  return (val || '').replace(/\s+/g, ' ').trim();
}

function escapeCell(val?: string | number | null): string {
  const s = String(val ?? '-').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
  return s || '-';
}

function defaultFutureDate(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 86400000);
  return d.toISOString().split('T')[0];
}

function parseMoneyAmount(text: string): number | undefined {
  // Match INR Lakhs/Cr or currency values like ₹12.5 Lakhs, INR 8,50,000, $45,000, USD 25k
  const lakhMatch = text.match(/(?:₹|INR|Rs\.?)?\s*(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|L)\b/i);
  if (lakhMatch) {
    const n = Number.parseFloat(lakhMatch[1]);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100000);
  }

  const croreMatch = text.match(/(?:₹|INR|Rs\.?)?\s*(\d+(?:\.\d+)?)\s*(?:crores?|cr)\b/i);
  if (croreMatch) {
    const n = Number.parseFloat(croreMatch[1]);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 10000000);
  }

  const currencyMatch = text.match(/(?:₹|INR|Rs\.?|\$|USD|EUR|€|£|GBP)\s*([\d,]+(?:\.\d+)?)\s*([kKmM])?/i);
  if (currencyMatch) {
    const rawNum = Number.parseFloat(currencyMatch[1].replace(/,/g, ''));
    if (Number.isFinite(rawNum) && rawNum > 0) {
      const mult = currencyMatch[2]?.toLowerCase() === 'k' ? 1000 : currencyMatch[2]?.toLowerCase() === 'm' ? 1000000 : 1;
      return Math.round(rawNum * mult);
    }
  }

  const labeledMatch = text.match(/(?:budget|amount|value|total|deal\s*size|quote|estimate)\s*[:=-]\s*([\d,]+(?:\.\d+)?)/i);
  if (labeledMatch) {
    const n = Number.parseFloat(labeledMatch[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }

  return undefined;
}

function companyFromEmail(email?: string): string | undefined {
  if (!email) return undefined;
  const domain = email.split('@')[1]?.toLowerCase() || '';
  const base = domain.split('.')[0] || '';
  if (!base || ['gmail', 'yahoo', 'outlook', 'hotmail', 'icloud', 'proton'].includes(base)) {
    return undefined;
  }
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function inferLeadSource(text: string, fileName: string): string {
  const lower = `${text}\n${fileName}`.toLowerCase();
  if (lower.includes('linkedin')) return 'LinkedIn';
  if (lower.includes('referral') || lower.includes('referred')) return 'Referral';
  if (lower.includes('event') || lower.includes('expo') || lower.includes('conference') || lower.includes('card')) {
    return 'Event';
  }
  if (lower.includes('email') || fileName.toLowerCase().endsWith('.eml')) return 'Email';
  if (lower.includes('call')) return 'Cold Call';
  if (lower.includes('website') || lower.includes('form')) return 'Website';
  return 'Other';
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(collapseSpaces(current));
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(collapseSpaces(current));
  return cells;
}

function tryParseStructuredRows(text: string, fileName: string): AiExtractedLeadRecord[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // JSON array or object
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.leads) ? parsed.leads : [parsed];
      const normalized = list
        .filter((item: any) => item && typeof item === 'object' && (item.name || item.fullName || item.email))
        .slice(0, 25)
        .map((item: any): AiExtractedLeadRecord => ({
          name: collapseSpaces(String(item.name || item.fullName || item.contact || 'Prospect')),
          email: item.email ? collapseSpaces(String(item.email)).toLowerCase() : undefined,
          phone: item.phone || item.mobile ? collapseSpaces(String(item.phone || item.mobile)) : undefined,
          companyName: collapseSpaces(String(item.companyName || item.company || item.organization || '')) || undefined,
          title: collapseSpaces(String(item.title || item.jobTitle || item.role || '')) || undefined,
          source: collapseSpaces(String(item.source || '')) || inferLeadSource(trimmed, fileName),
          estimatedValue: Number(item.estimatedValue || item.value || item.budget || 0) || undefined,
        }));
      if (normalized.length > 0) return normalized;
    } catch {
      // Not valid JSON
    }
  }

  // CSV / TSV table
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const isTabular = fileName.toLowerCase().endsWith('.csv') || fileName.toLowerCase().endsWith('.tsv') || lines.length >= 2;
  if (isTabular && lines.length >= 2) {
    const delimiter = lines[0].includes('\t') ? '\t' : ',';
    const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());
    const hasLeadColumns = headers.some((h) =>
      ['name', 'full name', 'contact', 'email', 'company', 'organization', 'phone'].some((k) => h.includes(k))
    );
    if (hasLeadColumns && headers.length >= 2) {
      const idxOf = (keys: string[]) => headers.findIndex((h) => keys.some((k) => h.includes(k)));
      const iName = idxOf(['name', 'contact', 'lead']);
      const iEmail = idxOf(['email', 'mail']);
      const iPhone = idxOf(['phone', 'mobile', 'tel']);
      const iCompany = idxOf(['company', 'org', 'account']);
      const iTitle = idxOf(['title', 'role', 'designation', 'position']);
      const iValue = idxOf(['value', 'amount', 'budget', 'revenue']);
      const iSource = idxOf(['source', 'channel']);

      const rows: AiExtractedLeadRecord[] = [];
      for (const line of lines.slice(1, 26)) {
        const cols = splitCsvLine(line, delimiter);
        const email = iEmail >= 0 ? cols[iEmail]?.toLowerCase() : undefined;
        const name = (iName >= 0 ? cols[iName] : '') || (email ? email.split('@')[0] : '');
        const companyName = (iCompany >= 0 ? cols[iCompany] : '') || companyFromEmail(email);
        if (!name && !email) continue;
        const rawVal = iValue >= 0 ? cols[iValue] : '';
        const numVal = rawVal ? parseMoneyAmount(rawVal) ?? (Number(rawVal.replace(/[^\d.]/g, '')) || undefined) : undefined;
        rows.push({
          name: collapseSpaces(name) || 'Prospect',
          email: email || undefined,
          phone: iPhone >= 0 && cols[iPhone] ? cols[iPhone] : undefined,
          companyName: companyName ? collapseSpaces(companyName) : undefined,
          title: iTitle >= 0 && cols[iTitle] ? cols[iTitle] : undefined,
          source: iSource >= 0 && cols[iSource] ? cols[iSource] : inferLeadSource(trimmed, fileName),
          estimatedValue: numVal,
        });
      }
      if (rows.length > 0) return rows;
    }
  }

  return [];
}

function detectDocumentType(text: string, fileName: string, kind: 'image' | 'document', batchCount: number): string {
  const lower = `${text}\n${fileName}`.toLowerCase();
  if (batchCount > 1) return `Lead List (${batchCount} records)`;
  if (lower.endsWith('.vcf') || (lower.includes('begin:vcard'))) return 'Contact Card (vCard)';
  if (lower.includes('invoice') || lower.includes('quotation') || lower.includes('quote') || lower.includes('proposal')) {
    return 'Quote / Proposal Document';
  }
  if (lower.includes('subject:') || lower.includes('from:') || lower.endsWith('.eml')) return 'Inquiry Email';
  if (lower.includes('meeting') || lower.includes('minutes') || lower.includes('action item')) return 'Meeting Notes';
  if (kind === 'image') return 'Business Card / Visual Capture';
  return 'CRM Document';
}

function cleanOptionalText(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = collapseSpaces(String(val));
  if (!s || /^(?:null|none|n\/a|na|nil|undefined|-|—)$/i.test(s)) return null;
  return s;
}

/** Returns true only when genuine CRM fields/entities were extracted (not empty or fabricated placeholders). */
export function hasExtractedCrmData(extracted?: AiExtractedCrmData | null): boolean {
  if (!extracted || extracted.noCrmData) return false;
  if (Array.isArray(extracted.leadsBatch) && extracted.leadsBatch.length > 0) return true;

  const hasLeadSignal = Boolean(
    cleanOptionalText(extracted.lead?.name) ||
      cleanOptionalText(extracted.lead?.email) ||
      cleanOptionalText(extracted.lead?.phone) ||
      cleanOptionalText(extracted.lead?.companyName) ||
      (typeof extracted.lead?.estimatedValue === 'number' && extracted.lead.estimatedValue > 0)
  );
  const hasContactSignal = Boolean(
    cleanOptionalText(extracted.contact?.name) ||
      cleanOptionalText(extracted.contact?.email) ||
      cleanOptionalText(extracted.contact?.phone) ||
      cleanOptionalText(extracted.contact?.companyName)
  );
  const hasDealSignal = Boolean(
    cleanOptionalText(extracted.deal?.name) ||
      cleanOptionalText(extracted.deal?.companyName) ||
      (typeof extracted.deal?.value === 'number' && extracted.deal.value > 0)
  );
  const hasTaskSignal = Boolean(cleanOptionalText(extracted.task?.title));

  return hasLeadSignal || hasContactSignal || hasDealSignal || hasTaskSignal;
}

/**
 * Deterministic CRM entity recognizer for uploaded text, CSV/JSON/vCard files,
 * and OCR text. Never invents dummy CRM values when fields are missing or unrelated.
 */
export function extractCrmDataFromText(
  rawText: string,
  fileName: string = 'upload.txt',
  _promptHint: string = '',
  kind: 'image' | 'document' = 'document'
): AiExtractedCrmData {
  // Parse strictly the actual document/OCR text so user prompts (e.g. "extract from cat.jpg")
  // are never mistaken for contact or deal data inside the file.
  const combined = (rawText || '').trim();
  const lines = combined
    .split(/\r?\n/)
    .map((l) => collapseSpaces(l))
    .filter(Boolean);

  // 1. Check structured tabular / JSON batch first
  const batch = tryParseStructuredRows(rawText, fileName);
  if (batch.length > 0) {
    const primary = batch[0];
    const company = cleanOptionalText(primary.companyName);
    const primaryName = cleanOptionalText(primary.name);
    const docType = detectDocumentType(combined, fileName, kind, batch.length);
    const hasDealSignal = typeof primary.estimatedValue === 'number' && primary.estimatedValue > 0;
    return {
      documentType: docType,
      summary:
        batch.length > 1
          ? `Detected ${batch.length} structured prospect records in ${fileName}.`
          : `Extracted CRM details for ${primaryName || primary.email || fileName}${company ? ` (${company})` : ''}.`,
      confidence: 'High',
      lead: {
        name: primaryName,
        email: cleanOptionalText(primary.email),
        phone: cleanOptionalText(primary.phone),
        companyName: company,
        title: cleanOptionalText(primary.title),
        source: cleanOptionalText(primary.source),
        estimatedValue: typeof primary.estimatedValue === 'number' ? primary.estimatedValue : null,
        notes: null,
      },
      contact: primaryName || primary.email
        ? {
            name: primaryName,
            email: cleanOptionalText(primary.email),
            phone: cleanOptionalText(primary.phone),
            companyName: company,
            title: cleanOptionalText(primary.title),
          }
        : null,
      deal: hasDealSignal
        ? {
            name: company ? `${company} — Opportunity` : primaryName ? `${primaryName} — Opportunity` : null,
            companyName: company,
            value: primary.estimatedValue ?? null,
            stage: null,
            expectedCloseDate: null,
            contactName: primaryName,
            notes: null,
          }
        : null,
      task: null,
      leadsBatch: batch.length > 1 ? batch : undefined,
    };
  }

  // 2. Parse vCard / labeled fields / freeform CRM text
  const emailMatch = combined.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const email = emailMatch ? emailMatch[0].toLowerCase() : null;

  const phoneMatch = combined.match(/(?:tel|phone|mobile|ph|cell|mob)?\s*[:=-]?\s*(\+?\d[\d\s\-()]{7,16}\d)/i);
  const phone = phoneMatch ? cleanOptionalText(phoneMatch[1]) : null;

  const extractLabeled = (labels: string[]): string | null => {
    for (const line of lines) {
      for (const lbl of labels) {
        const re = new RegExp(`^(?:[-*•▪▫]\\s*|\\d+[.)]\\s*)?${lbl}\\s*[:=-]\\s*(.+)$`, 'i');
        const m = line.match(re);
        if (m && m[1]) {
          const cleaned = cleanOptionalText(m[1]);
          if (cleaned) return cleaned;
        }
      }
    }
    return null;
  };

  let name: string | null = extractLabeled(['fn', 'name', 'full name', 'contact', 'sender', 'prospect']);
  if (!name) {
    const fromMatch = combined.match(/From:\s*([^<\n@]+?)(?:\s*<[^>]+>)?$/im);
    if (fromMatch?.[1]) name = cleanOptionalText(fromMatch[1]);
  }

  let companyName: string | null = extractLabeled(['org', 'company', 'organization', 'account', 'firm', 'client']);
  if (!companyName) {
    const suffixMatch = lines.find((l) =>
      /\b(pvt\.?\s*ltd\.?|ltd\.?|inc\.?|llc|technologies|systems|solutions|infotech|corp|enterprises?)\b/i.test(l)
    );
    if (suffixMatch) companyName = cleanOptionalText(suffixMatch);
  }

  let title: string | null = extractLabeled(['title', 'job title', 'role', 'designation', 'position']);
  if (!title) {
    const roleMatch = combined.match(/\b(CEO|CTO|CFO|COO|CMO|VP|Vice President|Director|Head of [A-Za-z]+|Manager|Founder|Co-Founder|Lead Engineer)\b/i);
    if (roleMatch) title = cleanOptionalText(roleMatch[0]);
  }

  const estimatedValue = parseMoneyAmount(combined) ?? null;
  const subjectHint = extractLabeled(['subject', 'deal', 'opportunity', 'project', 're']);

  // Only accept an unlabeled Proper Case line as a name when another CRM signal exists alongside it
  if (!name && (email || phone || companyName || title || estimatedValue || subjectHint)) {
    const nameLine = lines.find(
      (l) =>
        !/[@\d]/.test(l) &&
        !/^(subject|date|to|cc|company|org|budget|amount|invoice|quote|deal|task)/i.test(l) &&
        /^[A-Z][a-z]+(?:\s+[A-Z]\.?)?(?:\s+[A-Z][a-z]+){1,2}$/.test(l)
    );
    if (nameLine) name = cleanOptionalText(nameLine);
  }

  const hasDealKeyword = /\b(deal|opportunity|proposal|quotation|quote|rfp|rfq|contract|budget)\b/i.test(combined);
  let stage: NonNullable<AiExtractedCrmData['deal']>['stage'] = null;
  if (/\bnegotiation\b/i.test(combined)) stage = 'Negotiation';
  else if (/\b(proposal|quotation|quote|rfp|rfq)\b/i.test(combined)) stage = 'Proposal';

  const dateMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const expectedCloseDate = dateMatch?.[1] || null;

  const actionLine = lines.find((l) =>
    /\b(follow[\s-]?up|schedule\s+(?:a\s+)?(?:call|demo|meeting)|action\s*item|todo|reminder)\b/i.test(l)
  );

  // Require real important CRM signals; ignore random/unrelated text or blank/non-CRM images
  const hasImportantCrmData = Boolean(
    name ||
      email ||
      phone ||
      companyName ||
      estimatedValue !== null ||
      (subjectHint && hasDealKeyword) ||
      actionLine
  );

  const docType = detectDocumentType(combined, fileName, kind, 0);

  if (!hasImportantCrmData) {
    return {
      noCrmData: true,
      documentType: kind === 'image' ? 'Image Capture' : 'Uploaded Document',
      summary: `No CRM-related data could be fetched or extracted from ${fileName}.`,
      confidence: 'Low',
      lead: null,
      contact: null,
      deal: null,
      task: null,
    };
  }

  const shouldCreateDeal = Boolean(subjectHint || estimatedValue !== null || hasDealKeyword);
  const dealTitle = subjectHint || (companyName ? `${companyName} — Opportunity` : name ? `${name} — Opportunity` : null);

  return {
    noCrmData: false,
    documentType: docType,
    summary: `Recognized CRM details from ${fileName}${companyName ? ` for ${companyName}` : ''}.`,
    confidence: email && (phone || companyName) ? 'High' : 'Medium',
    lead:
      name || email || phone || companyName
        ? {
            name,
            email,
            phone,
            companyName,
            title,
            source: null,
            estimatedValue,
            notes: null,
          }
        : null,
    contact:
      name || email || phone || companyName
        ? {
            name,
            email,
            phone,
            companyName,
            title,
          }
        : null,
    deal: shouldCreateDeal
      ? {
          name: dealTitle ? cleanOptionalText(dealTitle.slice(0, 140)) : null,
          companyName,
          value: estimatedValue,
          stage,
          expectedCloseDate,
          contactName: name,
          notes: null,
        }
      : null,
    task: actionLine
      ? {
          title: cleanOptionalText(actionLine.replace(/^[-*•\d.)\s]+/, '').slice(0, 120)),
          priority: estimatedValue && estimatedValue >= 500000 ? 'Urgent' : null,
          dueDate: dateMatch?.[1] || null,
          description: null,
        }
      : null,
  };
}

export function mergeExtractedCrmData(
  aiData: AiExtractedCrmData | undefined,
  fallback: AiExtractedCrmData
): AiExtractedCrmData {
  if (!aiData) return fallback;

  // If LLM explicitly reported no CRM data and baseline also found none, return clean noCrmData
  if (aiData.noCrmData && !hasExtractedCrmData(fallback)) {
    return {
      noCrmData: true,
      documentType: aiData.documentType || fallback.documentType || 'Uploaded File',
      summary: aiData.summary || fallback.summary,
      confidence: 'Low',
      lead: null,
      contact: null,
      deal: null,
      task: null,
    };
  }

  const leadName = cleanOptionalText(aiData.lead?.name) || cleanOptionalText(fallback.lead?.name);
  const leadEmail = cleanOptionalText(aiData.lead?.email) || cleanOptionalText(fallback.lead?.email);
  const leadPhone = cleanOptionalText(aiData.lead?.phone) || cleanOptionalText(fallback.lead?.phone);
  const leadCompany =
    cleanOptionalText(aiData.lead?.companyName) || cleanOptionalText(fallback.lead?.companyName);
  const leadTitle = cleanOptionalText(aiData.lead?.title) || cleanOptionalText(fallback.lead?.title);
  const leadSource = cleanOptionalText(aiData.lead?.source) || cleanOptionalText(fallback.lead?.source);
  const leadEstValue =
    typeof aiData.lead?.estimatedValue === 'number'
      ? aiData.lead.estimatedValue
      : typeof fallback.lead?.estimatedValue === 'number'
      ? fallback.lead.estimatedValue
      : null;

  const hasLeadFields = Boolean(leadName || leadEmail || leadPhone || leadCompany || (leadEstValue && leadEstValue > 0));
  const mergedLead: AiExtractedLeadRecord | null = hasLeadFields
    ? {
        name: leadName,
        email: leadEmail,
        phone: leadPhone,
        companyName: leadCompany,
        title: leadTitle,
        source: leadSource,
        estimatedValue: leadEstValue,
        notes: cleanOptionalText(aiData.lead?.notes) || cleanOptionalText(fallback.lead?.notes),
      }
    : null;

  const rawStage = aiData.deal?.stage || fallback.deal?.stage || null;
  const stage = (
    rawStage && VALID_STAGES.has(rawStage) ? rawStage : null
  ) as NonNullable<AiExtractedCrmData['deal']>['stage'];

  const preferredCompany =
    cleanOptionalText(aiData.deal?.companyName) ||
    cleanOptionalText(aiData.lead?.companyName) ||
    cleanOptionalText(aiData.contact?.companyName) ||
    cleanOptionalText(fallback.deal?.companyName) ||
    leadCompany;

  const preferredDealValue =
    typeof aiData.deal?.value === 'number'
      ? aiData.deal.value
      : typeof aiData.lead?.estimatedValue === 'number'
      ? aiData.lead.estimatedValue
      : typeof fallback.deal?.value === 'number'
      ? fallback.deal.value
      : leadEstValue;

  const aiDealName = cleanOptionalText(aiData.deal?.name);
  const fbDealName = cleanOptionalText(fallback.deal?.name);
  const hasRealDeal = Boolean(
    aiDealName ||
      fbDealName ||
      (typeof preferredDealValue === 'number' && preferredDealValue > 0) ||
      cleanOptionalText(aiData.deal?.companyName) ||
      cleanOptionalText(fallback.deal?.companyName)
  );

  const mergedDeal = hasRealDeal
    ? {
        name:
          aiDealName ||
          fbDealName ||
          (preferredCompany ? `${preferredCompany} — Opportunity` : leadName ? `${leadName} — Opportunity` : null),
        companyName: preferredCompany,
        value: preferredDealValue ?? null,
        stage,
        expectedCloseDate:
          cleanOptionalText(aiData.deal?.expectedCloseDate) ||
          cleanOptionalText(fallback.deal?.expectedCloseDate),
        contactName:
          cleanOptionalText(aiData.deal?.contactName) ||
          leadName ||
          cleanOptionalText(fallback.deal?.contactName),
        notes: cleanOptionalText(aiData.deal?.notes) || cleanOptionalText(fallback.deal?.notes),
      }
    : null;

  const rawPriority = aiData.task?.priority || fallback.task?.priority || null;
  const priority = (
    rawPriority && VALID_PRIORITIES.has(rawPriority) ? rawPriority : null
  ) as NonNullable<AiExtractedCrmData['task']>['priority'];

  const taskTitle = cleanOptionalText(aiData.task?.title) || cleanOptionalText(fallback.task?.title);
  const mergedTask = taskTitle
    ? {
        title: taskTitle,
        priority,
        dueDate: cleanOptionalText(aiData.task?.dueDate) || cleanOptionalText(fallback.task?.dueDate),
        description:
          cleanOptionalText(aiData.task?.description) || cleanOptionalText(fallback.task?.description),
      }
    : null;

  const contactName =
    cleanOptionalText(aiData.contact?.name) || cleanOptionalText(fallback.contact?.name) || leadName;
  const contactEmail =
    cleanOptionalText(aiData.contact?.email) || cleanOptionalText(fallback.contact?.email) || leadEmail;
  const contactPhone =
    cleanOptionalText(aiData.contact?.phone) || cleanOptionalText(fallback.contact?.phone) || leadPhone;
  const contactCompany =
    cleanOptionalText(aiData.contact?.companyName) ||
    cleanOptionalText(fallback.contact?.companyName) ||
    leadCompany;
  const contactTitle =
    cleanOptionalText(aiData.contact?.title) || cleanOptionalText(fallback.contact?.title) || leadTitle;

  const mergedContact =
    contactName || contactEmail || contactPhone || contactCompany
      ? {
          name: contactName,
          email: contactEmail,
          phone: contactPhone,
          companyName: contactCompany,
          title: contactTitle,
        }
      : null;

  const merged: AiExtractedCrmData = {
    documentType: cleanOptionalText(aiData.documentType) || cleanOptionalText(fallback.documentType) || 'CRM Document',
    summary: cleanOptionalText(aiData.summary) || cleanOptionalText(fallback.summary),
    confidence: aiData.confidence || fallback.confidence || 'High',
    lead: mergedLead,
    contact: mergedContact,
    deal: mergedDeal,
    task: mergedTask,
    leadsBatch: aiData.leadsBatch && aiData.leadsBatch.length > 0 ? aiData.leadsBatch : fallback.leadsBatch,
  };

  if (!hasExtractedCrmData(merged)) {
    return {
      noCrmData: true,
      documentType: merged.documentType,
      summary: merged.summary,
      confidence: 'Low',
      lead: null,
      contact: null,
      deal: null,
      task: null,
    };
  }
  return merged;
}

function tryParseLooseJson(rawJson: string): AiExtractedCrmData | undefined {
  const sanitized = rawJson
    .replace(/,\s*([}\]])/g, '$1')
    .trim();
  if (!sanitized) return undefined;

  const candidates = [sanitized];
  // Recover truncated JSON blocks by balancing braces/brackets cleanly
  let openBraces = 0;
  let openBrackets = 0;
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < sanitized.length; i += 1) {
    const ch = sanitized[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (!inStr) {
      if (ch === '{') openBraces += 1;
      else if (ch === '}') openBraces = Math.max(0, openBraces - 1);
      else if (ch === '[') openBrackets += 1;
      else if (ch === ']') openBrackets = Math.max(0, openBrackets - 1);
    }
  }
  if (openBraces > 0 || openBrackets > 0) {
    candidates.push(
      `${sanitized.replace(/,\s*$/, '')}${']'.repeat(openBrackets)}${'}'.repeat(openBraces)}`
    );
  }

  for (const candidate of candidates) {
    try {
      const obj = JSON.parse(candidate);
      if (obj && typeof obj === 'object') {
        return obj as AiExtractedCrmData;
      }
    } catch {
      // Try next recovery candidate
    }
  }
  return undefined;
}

function stripAndParseBalancedJsonObject(text: string): {
  strippedText: string;
  parsed?: AiExtractedCrmData;
} {
  const keyHint = /"(?:documentType|leadsBatch|estimatedValue|expectedCloseDate|lead|deal|task|contact)"/;
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            const slice = text.slice(start, i + 1);
            if (keyHint.test(slice)) {
              const parsed = tryParseLooseJson(slice);
              const before = text.slice(0, start).trimEnd();
              const after = text.slice(i + 1).trimStart();
              return {
                strippedText: [before, after].filter(Boolean).join('\n\n').trim(),
                parsed,
              };
            }
            break;
          }
        }
      }
    }
  }
  return { strippedText: text };
}

/**
 * Strips any embedded ```json or bare extraction JSON objects from LLM output
 * and merges parsed fields safely with deterministic baseline extraction.
 */
export function parseAiDocumentResponse(
  rawText: string,
  baseline: AiExtractedCrmData
): { cleanMarkdown: string; extractedData: AiExtractedCrmData } {
  let cleaned = (rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  let parsedAi: AiExtractedCrmData | undefined;

  // 1. Match closed or unclosed ```json / ~~~json fences, or plain ``` blocks containing JSON
  const fenceRegex = /(?:```|~~~)\s*(?:json)?\s*(\{[\s\S]*?)(?:```|~~~|$)/gi;
  const fenceMatches = Array.from(cleaned.matchAll(fenceRegex));
  for (const m of fenceMatches) {
    const body = m[1] || '';
    if (/"(?:documentType|leadsBatch|lead|deal|task|contact|summary)"/i.test(body)) {
      const candidate = tryParseLooseJson(body);
      if (candidate && !parsedAi) parsedAi = candidate;
      cleaned = cleaned.replace(m[0], '').trim();
    }
  }

  // 2. Also strip any unfenced JSON object block referencing CRM extraction keys
  const balanced = stripAndParseBalancedJsonObject(cleaned);
  cleaned = balanced.strippedText;
  if (!parsedAi && balanced.parsed) {
    parsedAi = balanced.parsed;
  }

  // Remove any leftover dangling heading/fence markers left right before the stripped JSON
  cleaned = cleaned
    .replace(/\n{0,2}(?:#{1,4}\s*(?:json|extracted\s*json|structured\s*json)\s*:?\s*)$/i, '')
    .replace(/```json\s*$/i, '')
    .trim();

  if (/^[{[]/.test(cleaned)) {
    cleaned = '';
  }

  return {
    cleanMarkdown: cleaned,
    extractedData: mergeExtractedCrmData(parsedAi, baseline),
  };
}

export function buildDocumentAnalysisMarkdown(
  extracted: AiExtractedCrmData,
  fileName: string,
  currency: string = 'INR ₹',
  language: ConcreteAiLanguage = 'en'
): string {
  if (!hasExtractedCrmData(extracted)) {
    const noDataByLang: Partial<Record<ConcreteAiLanguage, string>> = {
      hi: `**${fileName}** से CRM से संबंधित कोई डेटा प्राप्त या एक्सट्रैक्ट नहीं किया जा सका। कोई भी काल्पनिक फ़ील्ड नहीं जोड़ा गया है।`,
      hinglish: `**${fileName}** se CRM se juda koi data fetch ya extract nahi ho saka. Koi dummy data add nahi kiya gaya hai.`,
      de: `Aus **${fileName}** konnten keine CRM-relevanten Daten abgerufen oder extrahiert werden. Es wurden keine Platzhalterdaten hinzugefügt.`,
      nl: `Er konden geen CRM-gerelateerde gegevens uit **${fileName}** worden opgehaald of geëxtraheerd. Er zijn geen gegevens verzonnen.`,
      es: `No se pudieron obtener ni extraer datos relacionados con CRM de **${fileName}**. No se agregaron valores ficticios.`,
      fr: `Aucune donnée liée au CRM n'a pu être récupérée ou extraite de **${fileName}**. Aucune valeur fictive n'a été ajoutée.`,
    };
    return (
      noDataByLang[language] ||
      `No CRM-related data could be fetched or extracted from **${fileName}**. Missing fields were not invented or added.`
    );
  }

  const fmtOrNull = (val?: string | number | null) =>
    val === null || val === undefined || String(val).trim() === '' ? '`null`' : String(val);

  const rows: Array<[string, string]> = [];
  if (extracted.documentType) rows.push(['Document Type', extracted.documentType]);
  if (extracted.lead) {
    rows.push(['Contact / Lead Name', fmtOrNull(extracted.lead.name)]);
    rows.push(['Role / Title', fmtOrNull(extracted.lead.title)]);
    rows.push(['Company', fmtOrNull(extracted.lead.companyName)]);
    rows.push(['Email', fmtOrNull(extracted.lead.email)]);
    rows.push(['Phone', fmtOrNull(extracted.lead.phone)]);
  }
  if (extracted.deal) {
    rows.push(['Suggested Deal', fmtOrNull(extracted.deal.name)]);
    rows.push([
      'Estimated Value',
      extracted.deal.value !== null && extracted.deal.value !== undefined
        ? `${formatAiMoney(extracted.deal.value, currency)}${extracted.deal.stage ? ` (${extracted.deal.stage})` : ''}`
        : '`null`',
    ]);
  }
  if (extracted.task) {
    rows.push([
      'Follow-up Task',
      `${fmtOrNull(extracted.task.title)}${extracted.task.dueDate ? ` (Due ${extracted.task.dueDate})` : ''}`,
    ]);
  }

  const introByLang: Partial<Record<ConcreteAiLanguage, string>> = {
    hi: `**${fileName}** से प्राप्त CRM विवरण नीचे दिए गए हैं। अनुपलब्ध वैकल्पिक फ़ील्ड \`null\` रखे गए हैं।`,
    hinglish: `**${fileName}** se CRM details extract ki gayi hain. Jo fields file mein nahi the unhe \`null\` rakha gaya hai.`,
    de: `Aus **${fileName}** extrahierte CRM-Daten. Nicht vorhandene Felder bleiben \`null\`.`,
    nl: `CRM-gegevens geëxtraheerd uit **${fileName}**. Ontbrekende velden zijn \`null\`.`,
    es: `Datos de CRM extraídos de **${fileName}**. Los campos ausentes se dejan en \`null\`.`,
    fr: `Données CRM extraites de **${fileName}**. Les champs absents restent \`null\`.`,
  };

  const intro =
    introByLang[language] ||
    `Extracted CRM details from **${fileName}**. Fields not present in the file are set to \`null\`.`;

  const parts: string[] = [intro];

  if (rows.length > 0) {
    parts.push(
      ['| Recognized Field | Extracted Value |', '| :--- | :--- |', ...rows.map(([k, v]) => `| **${escapeCell(k)}** | ${escapeCell(v)} |`)].join('\n')
    );
  }

  if (extracted.leadsBatch && extracted.leadsBatch.length > 1) {
    const preview = extracted.leadsBatch.slice(0, 6);
    parts.push(
      [
        `### Detected Batch Records (${extracted.leadsBatch.length})`,
        '| Name | Company | Email | Phone | Value |',
        '| :--- | :--- | :--- | :--- | ---: |',
        ...preview.map(
          (l) =>
            `| **${escapeCell(l.name)}** | ${escapeCell(l.companyName)} | ${escapeCell(l.email)} | ${escapeCell(l.phone)} | ${l.estimatedValue ? escapeCell(formatAiMoney(l.estimatedValue, currency)) : '-'} |`
        ),
      ].join('\n')
    );
  }

  return parts.join('\n\n');
}

export type CrmStepAction = 'lead' | 'contact' | 'deal' | 'task' | 'all';

export function detectRequestedAutoActions(prompt: string): CrmStepAction[] {
  const lower = (prompt || '').trim().toLowerCase();
  if (!lower) return [];

  const hasVerb = /\b(create|add|save|import|make|log|schedule|execute|do|bana|banao|karo|daal|save\s*kar)\b|बना|सेव|जोड़/i.test(
    lower
  );
  if (!hasVerb) return [];

  if (/\b(all|everything|full\s*workflow|sab|sabhi)\b|सभी/i.test(lower)) {
    return ['all'];
  }
  const actions: CrmStepAction[] = [];
  if (/\b(leads?|prospects?|लीड)\b/i.test(lower)) actions.push('lead');
  if (/\b(contacts?|संपर्क)\b/i.test(lower)) actions.push('contact');
  if (/\b(deals?|opportunity|opportunities|डील)\b/i.test(lower)) actions.push('deal');
  if (/\b(tasks?|follow[\s-]?up|reminder|कार्य)\b/i.test(lower)) actions.push('task');
  return actions;
}
