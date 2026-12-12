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

/**
 * Deterministic CRM entity recognizer for uploaded text, CSV/JSON/vCard files,
 * and image captions/notes. Used offline and merged with LLM extraction online.
 */
export function extractCrmDataFromText(
  rawText: string,
  fileName: string = 'upload.txt',
  promptHint: string = '',
  kind: 'image' | 'document' = 'document'
): AiExtractedCrmData {
  const combined = [rawText, promptHint].filter(Boolean).join('\n').trim();
  const lines = combined
    .split(/\r?\n/)
    .map((l) => collapseSpaces(l))
    .filter(Boolean);

  // 1. Check structured tabular / JSON batch first
  const batch = tryParseStructuredRows(rawText, fileName);
  if (batch.length > 0) {
    const primary = batch[0];
    const company = primary.companyName || 'Prospect Account';
    const docType = detectDocumentType(combined, fileName, kind, batch.length);
    return {
      documentType: docType,
      summary:
        batch.length > 1
          ? `Detected ${batch.length} structured prospect records in ${fileName}. Ready to import leads or create deals.`
          : `Extracted CRM details for ${primary.name} (${company}) from ${fileName}.`,
      confidence: 'High',
      lead: primary,
      contact: {
        name: primary.name,
        email: primary.email,
        phone: primary.phone,
        companyName: company,
        title: primary.title,
      },
      deal: {
        name: `${company} — ${primary.title ? 'Enterprise Opportunity' : 'New Deal'}`,
        companyName: company,
        value: primary.estimatedValue || 250000,
        stage: 'Qualified',
        expectedCloseDate: defaultFutureDate(30),
        contactName: primary.name,
      },
      task: {
        title: `Follow up with ${primary.name} (${company})`,
        priority: 'High',
        dueDate: defaultFutureDate(2),
        description: `Review imported details from ${fileName} and schedule discovery call.`,
      },
      leadsBatch: batch.length > 1 ? batch : undefined,
    };
  }

  // 2. Parse vCard / labeled fields / freeform text
  const emailMatch = combined.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const email = emailMatch ? emailMatch[0].toLowerCase() : undefined;

  const phoneMatch = combined.match(/(?:tel|phone|mobile|ph|cell|mob)?\s*[:=-]?\s*(\+?\d[\d\s\-()]{7,16}\d)/i);
  const phone = phoneMatch ? collapseSpaces(phoneMatch[1]) : undefined;

  const extractLabeled = (labels: string[]): string | undefined => {
    for (const line of lines) {
      for (const lbl of labels) {
        const re = new RegExp(`^(?:[-*•▪▫]\\s*|\\d+[.)]\\s*)?${lbl}\\s*[:=-]\\s*(.+)$`, 'i');
        const m = line.match(re);
        if (m && m[1]) return collapseSpaces(m[1]);
      }
    }
    return undefined;
  };

  let name = extractLabeled(['fn', 'name', 'full name', 'contact', 'sender', 'prospect']);
  if (!name) {
    const fromMatch = combined.match(/From:\s*([^<\n@]+?)(?:\s*<[^>]+>)?$/im);
    if (fromMatch?.[1]) name = collapseSpaces(fromMatch[1]);
  }
  if (!name) {
    const nameLine = lines.find(
      (l) =>
        !/[@\d]/.test(l) &&
        !/^(subject|date|to|cc|company|org|budget|amount|invoice|quote|deal|task)/i.test(l) &&
        l.split(' ').length >= 2 &&
        l.split(' ').length <= 4
    );
    if (nameLine) name = nameLine;
  }
  if (!name && email) {
    name = email
      .split('@')[0]
      .split(/[._-]+/)
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');
  }

  let companyName = extractLabeled(['org', 'company', 'organization', 'account', 'firm', 'client']);
  if (!companyName) {
    const suffixMatch = lines.find((l) =>
      /\b(pvt\.?\s*ltd\.?|ltd\.?|inc\.?|llc|technologies|systems|solutions|infotech|corp|enterprise)\b/i.test(l)
    );
    if (suffixMatch) companyName = suffixMatch;
  }
  if (!companyName && email) {
    companyName = companyFromEmail(email);
  }

  let title = extractLabeled(['title', 'job title', 'role', 'designation', 'position']);
  if (!title) {
    const roleMatch = combined.match(/\b(CEO|CTO|CFO|COO|CMO|VP|Vice President|Director|Head of [A-Za-z]+|Manager|Founder|Co-Founder|Lead Engineer)\b/i);
    if (roleMatch) title = collapseSpaces(roleMatch[0]);
  }

  const estimatedValue = parseMoneyAmount(combined);
  const subjectHint = extractLabeled(['subject', 'deal', 'opportunity', 'project', 're']);

  let stage: NonNullable<AiExtractedCrmData['deal']>['stage'] = 'Qualified';
  if (/\bnegotiation\b/i.test(combined)) stage = 'Negotiation';
  else if (/\b(proposal|quotation|quote|rfp|rfq)\b/i.test(combined)) stage = 'Proposal';
  else if (/\bwon|signed|paid|invoice\b/i.test(combined)) stage = 'Proposal';

  const dateMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const expectedCloseDate = dateMatch?.[1] || defaultFutureDate(21);

  const actionLine = lines.find((l) =>
    /\b(follow[\s-]?up|call|demo|schedule|send|review|approve|action\s*item)\b/i.test(l)
  );

  const hasUsefulSignal = Boolean(name || email || phone || companyName || estimatedValue || subjectHint);
  const cleanName = collapseSpaces(name) || (companyName ? `${companyName} Contact` : undefined);
  const cleanCompany = collapseSpaces(companyName) || (cleanName ? `${cleanName} Organization` : undefined);
  const docType = detectDocumentType(combined, fileName, kind, 0);

  if (!hasUsefulSignal) {
    return {
      documentType: docType,
      summary: `Uploaded ${fileName}, but minimal machine-readable text was found.`,
      confidence: 'Low',
    };
  }

  const dealTitle =
    subjectHint ||
    `${cleanCompany || cleanName} — ${docType.includes('Quote') ? 'Proposal Opportunity' : 'CRM Opportunity'}`;

  return {
    documentType: docType,
    summary: `Recognized CRM details from ${fileName}${cleanCompany ? ` for ${cleanCompany}` : ''}.`,
    confidence: email && (phone || companyName) ? 'High' : 'Medium',
    lead: cleanName
      ? {
          name: cleanName,
          email,
          phone,
          companyName: cleanCompany,
          title,
          source: inferLeadSource(combined, fileName),
          estimatedValue: estimatedValue || 0,
          notes: combined.slice(0, 400),
        }
      : undefined,
    contact: cleanName
      ? {
          name: cleanName,
          email,
          phone,
          companyName: cleanCompany,
          title,
        }
      : undefined,
    deal: cleanCompany
      ? {
          name: collapseSpaces(dealTitle).slice(0, 140),
          companyName: cleanCompany,
          value: estimatedValue || 250000,
          stage,
          expectedCloseDate,
          contactName: cleanName,
          notes: `Extracted from ${fileName}.`,
        }
      : undefined,
    task: {
      title: collapseSpaces(
        actionLine
          ? actionLine.replace(/^[-*•\d.)\s]+/, '').slice(0, 120)
          : `Follow up on ${cleanName || cleanCompany || fileName}`
      ),
      priority: estimatedValue && estimatedValue >= 500000 ? 'Urgent' : 'High',
      dueDate: defaultFutureDate(2),
      description: `Follow-up triggered from uploaded ${docType.toLowerCase()} (${fileName}).`,
    },
  };
}

export function mergeExtractedCrmData(
  aiData: AiExtractedCrmData | undefined,
  fallback: AiExtractedCrmData
): AiExtractedCrmData {
  if (!aiData) return fallback;

  const mergedLead: AiExtractedLeadRecord | undefined =
    aiData.lead || fallback.lead
      ? {
          name: collapseSpaces(aiData.lead?.name || fallback.lead?.name || 'Prospect'),
          email: aiData.lead?.email || fallback.lead?.email,
          phone: aiData.lead?.phone || fallback.lead?.phone,
          companyName: collapseSpaces(aiData.lead?.companyName || fallback.lead?.companyName || '') || undefined,
          title: collapseSpaces(aiData.lead?.title || fallback.lead?.title || '') || undefined,
          source: aiData.lead?.source || fallback.lead?.source || 'Other',
          estimatedValue: aiData.lead?.estimatedValue ?? fallback.lead?.estimatedValue ?? 0,
          notes: aiData.lead?.notes || fallback.lead?.notes,
        }
      : undefined;

  const rawStage = aiData.deal?.stage || fallback.deal?.stage || 'Qualified';
  const stage = (VALID_STAGES.has(rawStage) ? rawStage : 'Qualified') as NonNullable<
    AiExtractedCrmData['deal']
  >['stage'];

  const preferredCompany = collapseSpaces(
    aiData.deal?.companyName || aiData.lead?.companyName || aiData.contact?.companyName || fallback.deal?.companyName || mergedLead?.companyName || ''
  );
  const preferredDealValue =
    aiData.deal?.value ?? aiData.lead?.estimatedValue ?? fallback.deal?.value ?? mergedLead?.estimatedValue ?? 250000;

  const mergedDeal =
    aiData.deal ||
    fallback.deal ||
    preferredCompany ||
    (aiData.lead?.estimatedValue && aiData.lead.estimatedValue > 0)
      ? {
          name: collapseSpaces(
            aiData.deal?.name ||
              (aiData.lead?.companyName
                ? `${aiData.lead.companyName} — CRM Opportunity`
                : fallback.deal?.name ||
                  `${preferredCompany || mergedLead?.name || 'Prospect'} — Opportunity`)
          ),
          companyName: preferredCompany || undefined,
          value: preferredDealValue,
          stage,
          expectedCloseDate: aiData.deal?.expectedCloseDate || fallback.deal?.expectedCloseDate || defaultFutureDate(21),
          contactName: aiData.deal?.contactName || aiData.lead?.name || fallback.deal?.contactName || mergedLead?.name,
          notes: aiData.deal?.notes || fallback.deal?.notes,
        }
      : undefined;

  const rawPriority = aiData.task?.priority || fallback.task?.priority || 'High';
  const priority = (VALID_PRIORITIES.has(rawPriority) ? rawPriority : 'High') as NonNullable<
    AiExtractedCrmData['task']
  >['priority'];

  const mergedTask =
    aiData.task || fallback.task
      ? {
          title: collapseSpaces(aiData.task?.title || fallback.task?.title || 'Follow up on uploaded record'),
          priority,
          dueDate: aiData.task?.dueDate || fallback.task?.dueDate || defaultFutureDate(2),
          description: aiData.task?.description || fallback.task?.description,
        }
      : undefined;

  return {
    documentType: aiData.documentType || fallback.documentType || 'CRM Document',
    summary: aiData.summary || fallback.summary,
    confidence: aiData.confidence || fallback.confidence || 'High',
    lead: mergedLead,
    contact:
      aiData.contact || fallback.contact || (mergedLead ? {
        name: mergedLead.name,
        email: mergedLead.email,
        phone: mergedLead.phone,
        companyName: mergedLead.companyName,
        title: mergedLead.title,
      } : undefined),
    deal: mergedDeal,
    task: mergedTask,
    leadsBatch: aiData.leadsBatch && aiData.leadsBatch.length > 0 ? aiData.leadsBatch : fallback.leadsBatch,
  };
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
  const rows: Array<[string, string]> = [];
  if (extracted.documentType) rows.push(['Document Type', extracted.documentType]);
  if (extracted.lead?.name) rows.push(['Contact / Lead Name', extracted.lead.name]);
  if (extracted.lead?.title) rows.push(['Role / Title', extracted.lead.title]);
  if (extracted.lead?.companyName) rows.push(['Company', extracted.lead.companyName]);
  if (extracted.lead?.email) rows.push(['Email', extracted.lead.email]);
  if (extracted.lead?.phone) rows.push(['Phone', extracted.lead.phone]);
  if (extracted.deal?.name) rows.push(['Suggested Deal', extracted.deal.name]);
  if (extracted.deal?.value) {
    rows.push(['Estimated Value', `${formatAiMoney(extracted.deal.value, currency)} (${extracted.deal.stage || 'Qualified'})`]);
  }
  if (extracted.task?.title) {
    rows.push(['Follow-up Task', `${extracted.task.title} (Due ${extracted.task.dueDate || 'soon'})`]);
  }

  const introByLang: Partial<Record<ConcreteAiLanguage, string>> = {
    hi: `**${fileName}** से महत्वपूर्ण CRM जानकारी निकाल ली गई है। नीचे दिए गए विवरण जांचें और अगले कदम (Lead, Contact, Deal, या Task) के लिए बटन चुनें।`,
    hinglish: `**${fileName}** se useful CRM data extract kar liya gaya hai! Details verify karke neeche ke buttons se **Create Lead**, **Create Deal**, ya **Create Task** ek click mein execute karein.`,
    de: `Wichtige CRM-Daten wurden aus **${fileName}** erkannt. Prüfen Sie die Tabelle und wählen Sie unten den nächsten Schritt.`,
    nl: `Belangrijke CRM-gegevens zijn uit **${fileName}** gehaald. Controleer de tabel en kies hieronder uw vervolgstap.`,
    es: `Se extrajeron datos clave del CRM de **${fileName}**. Revise la tabla y ejecute el siguiente paso con los botones de abajo.`,
    fr: `Les données CRM clés ont été extraites de **${fileName}**. Vérifiez le tableau puis lancez l'action souhaitée ci-dessous.`,
  };

  const intro =
    introByLang[language] ||
    (rows.length > 1
      ? `Analyzed **${fileName}** and recognized structured CRM details ready for your next workflow step.`
      : `Uploaded **${fileName}**, but could not extract detailed contact text automatically — you can fill in or tweak fields below before saving to CRM.`);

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
