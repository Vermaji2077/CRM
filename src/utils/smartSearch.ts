import { Contact, Company, Lead } from '../types';
import { getLoadedMockDb } from './mockLoader';

export type SearchEntityType = 'contact' | 'company' | 'lead';

export interface UnifiedSearchMatch {
  id: string;
  entityType: SearchEntityType;
  score: number;
  matchType: 'exact' | 'partial' | 'similar';
  matchedFields: string[];
  title: string;
  subtitle: string;
  record: Contact | Company | Lead;
}

export interface UnifiedSearchResults {
  contacts: UnifiedSearchMatch[];
  companies: UnifiedSearchMatch[];
  leads: UnifiedSearchMatch[];
  all: UnifiedSearchMatch[];
}

/**
 * Computes bounded Damerau/Levenshtein similarity ratio (0..1) between two short words
 */
function wordSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 3 || b.length < 2) return 0;
  if (b.includes(a) || a.includes(b)) {
    return Math.min(a.length, b.length) / Math.max(a.length, b.length);
  }
  if (Math.abs(a.length - b.length) > Math.max(3, Math.floor(Math.max(a.length, b.length) * 0.45))) {
    return 0;
  }

  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }

  const maxLen = Math.max(m, n);
  return 1 - dp[n] / maxLen;
}

/**
 * Evaluates how closely a query matches a dictionary of named text fields.
 * Supports exact matches, multi-word partial matches, and typo/fuzzy similarity.
 */
export function evaluateFieldMatch(
  query: string,
  fields: Array<{ label: string; value?: string | number | null }>
): { score: number; matchType: 'exact' | 'partial' | 'similar'; matchedFields: string[] } {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 0, matchType: 'exact', matchedFields: [] };

  const tokens = q.split(/\s+/).filter(Boolean);
  let bestScore = 0;
  let matchType: 'exact' | 'partial' | 'similar' = 'similar';
  const matchedFields = new Set<string>();

  const cleanPhoneQuery = q.replace(/[\s\-()+]/g, '');

  const normalizedFields = fields
    .map((f) => ({
      label: f.label,
      text: f.value !== undefined && f.value !== null ? String(f.value).trim() : '',
    }))
    .filter((f) => f.text.length > 0);

  for (const field of normalizedFields) {
    const val = field.text.toLowerCase();

    if (val === q) {
      bestScore = Math.max(bestScore, 100);
      matchType = 'exact';
      matchedFields.add(field.label);
      continue;
    }

    if (val.startsWith(q)) {
      bestScore = Math.max(bestScore, 92);
      if (matchType !== 'exact') matchType = 'partial';
      matchedFields.add(field.label);
      continue;
    }

    if (val.includes(q)) {
      bestScore = Math.max(bestScore, 82);
      if (matchType !== 'exact') matchType = 'partial';
      matchedFields.add(field.label);
      continue;
    }

    // Check stripped phone digits
    if (cleanPhoneQuery.length >= 4 && field.label.toLowerCase().includes('phone')) {
      const cleanVal = val.replace(/[\s\-()+]/g, '');
      if (cleanVal.includes(cleanPhoneQuery)) {
        bestScore = Math.max(bestScore, 80);
        if (matchType !== 'exact') matchType = 'partial';
        matchedFields.add(field.label);
        continue;
      }
    }
  }

  // Multi-token & fuzzy word matching across all fields
  if (tokens.length > 0) {
    let tokenMatches = 0;
    let fuzzyScoreSum = 0;
    let isFuzzy = false;

    const allWordsByField = normalizedFields.map((f) => ({
      label: f.label,
      val: f.text.toLowerCase(),
      words: f.text.toLowerCase().split(/[\s,./@\-_]+/).filter(Boolean),
    }));

    for (const token of tokens) {
      let bestTokenScore = 0;
      let tokenFieldLabel = '';

      for (const f of allWordsByField) {
        if (f.val.includes(token)) {
          const s = f.words.some((w) => w.startsWith(token)) ? 75 : 68;
          if (s > bestTokenScore) {
            bestTokenScore = s;
            tokenFieldLabel = f.label;
          }
          continue;
        }

        if (token.length >= 3) {
          for (const word of f.words) {
            const sim = wordSimilarity(token, word);
            if (sim >= 0.62) {
              const s = Math.round(sim * 62);
              if (s > bestTokenScore) {
                bestTokenScore = s;
                tokenFieldLabel = f.label;
                isFuzzy = true;
              }
            }
          }
        }
      }

      if (bestTokenScore > 0) {
        tokenMatches++;
        fuzzyScoreSum += bestTokenScore;
        if (tokenFieldLabel) matchedFields.add(tokenFieldLabel);
      }
    }

    if (tokenMatches === tokens.length) {
      const avg = Math.round(fuzzyScoreSum / tokens.length);
      if (avg > bestScore) {
        bestScore = avg;
        if (isFuzzy && matchType !== 'exact' && bestScore < 65) {
          matchType = 'similar';
        } else if (matchType !== 'exact') {
          matchType = isFuzzy ? 'similar' : 'partial';
        }
      }
    } else if (tokens.length > 1 && tokenMatches > 0) {
      // Partial token overlap gives "similar" suggestions
      const overlapScore = Math.round((fuzzyScoreSum / tokens.length) * 0.8);
      if (overlapScore >= 32 && overlapScore > bestScore) {
        bestScore = overlapScore;
        matchType = 'similar';
      }
    }
  }

  return {
    score: bestScore,
    matchType,
    matchedFields: Array.from(matchedFields),
  };
}

export function contactSearchFields(c: Contact) {
  return [
    { label: 'Name', value: c.name },
    { label: 'Company', value: c.companyName },
    { label: 'Title', value: c.jobTitle },
    { label: 'Email', value: c.email },
    { label: 'Phone', value: c.phone },
    { label: 'Location', value: c.location },
    { label: 'Status', value: c.status },
    { label: 'Owner', value: c.ownerName },
    { label: 'LinkedIn', value: c.linkedin },
    { label: 'Notes', value: c.notes },
  ];
}

export function companySearchFields(c: Company) {
  return [
    { label: 'Company', value: c.name },
    { label: 'Industry', value: c.industry },
    { label: 'Location', value: c.location },
    { label: 'Email', value: c.email },
    { label: 'Phone', value: c.phone },
    { label: 'Website', value: c.website },
    { label: 'Revenue', value: c.annualRevenue },
    { label: 'Headcount', value: c.employees },
    { label: 'Status', value: c.status },
    { label: 'Owner', value: c.ownerName },
    { label: 'Notes', value: c.notes },
  ];
}

export function leadSearchFields(l: Lead) {
  return [
    { label: 'Name', value: l.name },
    { label: 'Company', value: l.companyName },
    { label: 'Title', value: l.title },
    { label: 'Email', value: l.email },
    { label: 'Phone', value: l.phone },
    { label: 'Location', value: l.location },
    { label: 'Source', value: l.source },
    { label: 'Status', value: l.status },
    { label: 'Owner', value: l.ownerName },
    { label: 'Notes', value: l.notes },
  ];
}

export function filterAndSortBySmartSearch<T>(
  items: T[],
  query: string,
  getFields: (item: T) => Array<{ label: string; value?: string | number | null }>
): T[] {
  if (!query || !query.trim()) return items;

  const scored = items
    .map((item) => {
      const res = evaluateFieldMatch(query, getFields(item));
      return { item, score: res.score };
    })
    .filter((entry) => entry.score >= 34);

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}

/**
 * Unified instant cross-module search across Contacts, Companies, and Leads
 */
export function searchAllCrmEntities(
  query: string,
  extra?: {
    contacts?: Contact[];
    companies?: Company[];
    leads?: Lead[];
  }
): UnifiedSearchResults {
  const trimmed = query.trim();
  if (!trimmed) {
    return { contacts: [], companies: [], leads: [], all: [] };
  }

  // Merge mockDb (live local + newly added) with any extra backend records
  const mergeById = <T extends { id: string }>(local: T[], remote?: T[]): T[] => {
    const map = new Map<string, T>();
    local.forEach((item) => map.set(item.id, item));
    (remote || []).forEach((item) => {
      if (!map.has(item.id)) map.set(item.id, item);
    });
    return Array.from(map.values());
  };

  const loadedDb = getLoadedMockDb();
  const contactsPool = mergeById(loadedDb ? loadedDb.getContacts() : [], extra?.contacts);
  const companiesPool = mergeById(loadedDb ? loadedDb.getCompanies() : [], extra?.companies);
  const leadsPool = mergeById(loadedDb ? loadedDb.getLeads() : [], extra?.leads);

  const contacts: UnifiedSearchMatch[] = contactsPool
    .map((c) => {
      const m = evaluateFieldMatch(trimmed, contactSearchFields(c));
      return {
        id: c.id,
        entityType: 'contact' as const,
        score: m.score,
        matchType: m.matchType,
        matchedFields: m.matchedFields,
        title: c.name,
        subtitle: `${c.jobTitle || 'Stakeholder'} • ${c.companyName}`,
        record: c,
      };
    })
    .filter((x) => x.score >= 34)
    .sort((a, b) => b.score - a.score);

  const companies: UnifiedSearchMatch[] = companiesPool
    .map((c) => {
      const m = evaluateFieldMatch(trimmed, companySearchFields(c));
      return {
        id: c.id,
        entityType: 'company' as const,
        score: m.score,
        matchType: m.matchType,
        matchedFields: m.matchedFields,
        title: c.name,
        subtitle: `${c.industry} • ${c.location || 'India'}`,
        record: c,
      };
    })
    .filter((x) => x.score >= 34)
    .sort((a, b) => b.score - a.score);

  const leads: UnifiedSearchMatch[] = leadsPool
    .map((l) => {
      const m = evaluateFieldMatch(trimmed, leadSearchFields(l));
      return {
        id: l.id,
        entityType: 'lead' as const,
        score: m.score,
        matchType: m.matchType,
        matchedFields: m.matchedFields,
        title: l.name,
        subtitle: `${l.companyName} • Score ${l.leadScore}/100`,
        record: l,
      };
    })
    .filter((x) => x.score >= 34)
    .sort((a, b) => b.score - a.score);

  const all = [...contacts, ...companies, ...leads].sort((a, b) => b.score - a.score);

  return { contacts, companies, leads, all };
}
