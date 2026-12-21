import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AiCurrentUserDailyQuota,
  AiTokenPricing,
  AiTokenQuotaSummary,
  AiTokenUsageMetrics,
  AiUserTokenUsageRow,
} from '../../src/types';
import {
  DEFAULT_AI_TOKEN_PRICING,
  DEFAULT_CHATBOT_TOKEN_LIMIT,
  DEFAULT_DAILY_ORG_TOKEN_LIMIT,
  DEFAULT_DAILY_USER_TOKEN_LIMIT,
  TokenUsageLedgerState,
  buildTokenUsageMetrics,
  calculateTokenCostUsd,
  computeTokenQuotaSummary,
  createInitialTokenLedger,
  getUtcDayKey,
} from '../../src/utils/aiTokenUsage';
import { getDb, isDbConnected } from '../db/connection';
import { normalizeOrgKey } from '../utils/performanceCache';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server/services');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const DATA_DIR =
  process.env.NODE_ENV === 'test' || IS_SERVERLESS
    ? path.join(os.tmpdir(), 'inbox-crm-data')
    : path.resolve(__dirname, '../data');
const FALLBACK_FILE = path.join(DATA_DIR, 'ai-token-usage.json');

let tableReadyPromise: Promise<boolean> | null = null;
const loadedOrgs = new Map<string, number>();
const loadPromises = new Map<string, Promise<void>>();
const DB_REFRESH_TTL_MS = 2_000;

interface UserTokenRecord {
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
  dayKey: string;
  promptTokensToday: number;
  completionTokensToday: number;
  requestsToday: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalRequests: number;
  lastUsedAt?: string;
}

interface OrgTokenStore {
  ledger: TokenUsageLedgerState;
  userRecords: Map<string, UserTokenRecord>;
  userDailyOverrides: Map<string, number>;
}

export interface TokenActorInfo {
  id?: string;
  name?: string;
  email?: string;
  role?: string;
}

export interface UpdateTokenLimitOptions {
  tokenLimit?: number;
  dailyOrgLimit?: number;
  dailyUserLimit?: number;
  targetUserId?: string;
  userDailyLimit?: number | null;
  pricing?: Partial<AiTokenPricing>;
  resetUsage?: boolean;
  resetDailyUsage?: boolean;
}

const orgTokenStores = new Map<string, OrgTokenStore>();

interface SerializedOrgTokenStore {
  ledger: TokenUsageLedgerState;
  userRecords: Record<string, UserTokenRecord>;
  userDailyOverrides: Record<string, number>;
}

function serializeStore(store: OrgTokenStore): SerializedOrgTokenStore {
  const userRecords: Record<string, UserTokenRecord> = {};
  for (const [k, v] of store.userRecords.entries()) {
    userRecords[k] = v;
  }
  const userDailyOverrides: Record<string, number> = {};
  for (const [k, v] of store.userDailyOverrides.entries()) {
    userDailyOverrides[k] = v;
  }
  return {
    ledger: store.ledger,
    userRecords,
    userDailyOverrides,
  };
}

function hydrateStoreFromSerialized(raw: SerializedOrgTokenStore): OrgTokenStore {
  const ledger: TokenUsageLedgerState = {
    ...createInitialTokenLedger(
      raw.ledger?.tokenLimit ??
        getDefaultConfiguredLimit(process.env.AI_CHAT_TOKEN_LIMIT, DEFAULT_CHATBOT_TOKEN_LIMIT)
    ),
    ...(raw.ledger || {}),
    pricing: {
      ...getDefaultPricing(),
      ...(raw.ledger?.pricing || {}),
    },
  };
  const userRecords = new Map<string, UserTokenRecord>();
  if (raw.userRecords && typeof raw.userRecords === 'object') {
    for (const [k, v] of Object.entries(raw.userRecords)) {
      if (v && typeof v === 'object') {
        userRecords.set(k, v as UserTokenRecord);
      }
    }
  }
  const userDailyOverrides = new Map<string, number>();
  if (raw.userDailyOverrides && typeof raw.userDailyOverrides === 'object') {
    for (const [k, v] of Object.entries(raw.userDailyOverrides)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        userDailyOverrides.set(k, v);
      }
    }
  }
  const store: OrgTokenStore = { ledger, userRecords, userDailyOverrides };
  rolloverDayIfNeeded(store);
  return store;
}

function loadFallbackFileAll(): Record<string, SerializedOrgTokenStore> {
  try {
    if (fs.existsSync(FALLBACK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FALLBACK_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return {};
}

function persistFallbackFileAll(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const snapshot: Record<string, SerializedOrgTokenStore> = {};
    for (const [orgKey, store] of orgTokenStores.entries()) {
      snapshot[orgKey] = serializeStore(store);
    }
    fs.writeFileSync(FALLBACK_FILE, JSON.stringify(snapshot, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

async function ensureTokenUsageTableReady(): Promise<boolean> {
  if (!isDbConnected()) return false;
  if (!tableReadyPromise) {
    tableReadyPromise = (async () => {
      try {
        await getDb().$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "ai_token_usage_state" (
            "organization_id" TEXT NOT NULL,
            "state_json" JSONB NOT NULL,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "ai_token_usage_state_pkey" PRIMARY KEY ("organization_id")
          )
        `);
        return true;
      } catch {
        tableReadyPromise = null;
        return false;
      }
    })();
  }
  return tableReadyPromise;
}

export async function saveOrgTokenStoreNow(orgId?: string): Promise<void> {
  const store = getOrCreateStore(orgId);
  await persistOrgStore(orgId, store);
}

export async function ensureOrgTokenStoreLoaded(orgId?: string): Promise<void> {
  const key = normalizeOrgKey(orgId);
  const lastLoadedAt = loadedOrgs.get(key) || 0;
  const dbActive = isDbConnected();
  const isFresh = lastLoadedAt > 0 && (!dbActive || Date.now() - lastLoadedAt < DB_REFRESH_TTL_MS);
  if (isFresh && (!dbActive || orgTokenStores.has(key))) {
    const existing = orgTokenStores.get(key);
    if (existing) rolloverDayIfNeeded(existing);
    return;
  }

  const inflight = loadPromises.get(key);
  if (inflight) {
    await inflight;
    return;
  }

  const promise = (async () => {
    let hydrated: OrgTokenStore | null = null;
    if (isDbConnected() && (await ensureTokenUsageTableReady())) {
      try {
        const rows = await getDb().$queryRawUnsafe<Array<{ state_json: any }>>(
          `SELECT "state_json" FROM "ai_token_usage_state" WHERE "organization_id" = $1 LIMIT 1`,
          key
        );
        if (rows[0]?.state_json) {
          const parsed =
            typeof rows[0].state_json === 'string'
              ? JSON.parse(rows[0].state_json)
              : rows[0].state_json;
          hydrated = hydrateStoreFromSerialized(parsed);
        }
      } catch {
        // Fall through to file fallback
      }
    }

    if (!hydrated && lastLoadedAt === 0) {
      const fileData = loadFallbackFileAll();
      if (fileData[key]) {
        hydrated = hydrateStoreFromSerialized(fileData[key]);
      }
    }

    if (hydrated) {
      orgTokenStores.set(key, hydrated);
    } else if (!orgTokenStores.has(key)) {
      getOrCreateStore(key);
    }
    loadedOrgs.set(key, Date.now());
  })().finally(() => {
    loadPromises.delete(key);
  });

  loadPromises.set(key, promise);
  await promise;
}

async function persistOrgStore(orgId: string | undefined, store: OrgTokenStore): Promise<void> {
  const key = normalizeOrgKey(orgId);
  const serialized = serializeStore(store);
  // Always update local fallback immediately so restarts without DB keep state
  persistFallbackFileAll();

  if (isDbConnected() && (await ensureTokenUsageTableReady())) {
    try {
      await getDb().$executeRawUnsafe(
        `INSERT INTO "ai_token_usage_state" ("organization_id", "state_json", "updated_at")
         VALUES ($1, $2::jsonb, CURRENT_TIMESTAMP)
         ON CONFLICT ("organization_id")
         DO UPDATE SET "state_json" = EXCLUDED."state_json", "updated_at" = CURRENT_TIMESTAMP`,
        key,
        JSON.stringify(serialized)
      );
    } catch {
      // Fallback file already persisted
    }
  }
}

function clampTokenLimit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(100, Math.min(50_000_000, Math.round(value)));
}

function getDefaultConfiguredLimit(envVar: string | undefined, fallback: number): number {
  const envLimit = Number(envVar || fallback);
  return Number.isFinite(envLimit) && envLimit >= 100 ? Math.round(envLimit) : fallback;
}

function getDefaultPricing(): AiTokenPricing {
  const inputRate = Number(process.env.AI_INPUT_COST_PER_1M_USD);
  const outputRate = Number(process.env.AI_OUTPUT_COST_PER_1M_USD);
  const fxRate = Number(process.env.AI_USD_TO_INR_RATE);
  return {
    inputCostPer1MUsd:
      Number.isFinite(inputRate) && inputRate >= 0
        ? inputRate
        : DEFAULT_AI_TOKEN_PRICING.inputCostPer1MUsd,
    outputCostPer1MUsd:
      Number.isFinite(outputRate) && outputRate >= 0
        ? outputRate
        : DEFAULT_AI_TOKEN_PRICING.outputCostPer1MUsd,
    usdToInrRate:
      Number.isFinite(fxRate) && fxRate >= 1 ? fxRate : DEFAULT_AI_TOKEN_PRICING.usdToInrRate,
  };
}

function getOrCreateStore(orgId?: string): OrgTokenStore {
  const key = normalizeOrgKey(orgId);
  let store = orgTokenStores.get(key);
  if (!store) {
    const ledger = createInitialTokenLedger(
      getDefaultConfiguredLimit(process.env.AI_CHAT_TOKEN_LIMIT, DEFAULT_CHATBOT_TOKEN_LIMIT)
    );
    ledger.dailyOrgLimit = getDefaultConfiguredLimit(
      process.env.AI_DAILY_ORG_TOKEN_LIMIT,
      DEFAULT_DAILY_ORG_TOKEN_LIMIT
    );
    ledger.dailyUserLimit = getDefaultConfiguredLimit(
      process.env.AI_DAILY_USER_TOKEN_LIMIT,
      DEFAULT_DAILY_USER_TOKEN_LIMIT
    );
    ledger.pricing = getDefaultPricing();
    store = {
      ledger,
      userRecords: new Map<string, UserTokenRecord>(),
      userDailyOverrides: new Map<string, number>(),
    };
    orgTokenStores.set(key, store);
  }
  rolloverDayIfNeeded(store);
  return store;
}

function rolloverDayIfNeeded(store: OrgTokenStore, nowMs: number = Date.now()): void {
  const today = getUtcDayKey(nowMs);
  if (store.ledger.dayKey !== today) {
    store.ledger.dayKey = today;
    store.ledger.dailyPromptTokensUsed = 0;
    store.ledger.dailyCompletionTokensUsed = 0;
    store.ledger.dailyRequestCount = 0;
  }
  for (const record of store.userRecords.values()) {
    if (record.dayKey !== today) {
      record.dayKey = today;
      record.promptTokensToday = 0;
      record.completionTokensToday = 0;
      record.requestsToday = 0;
    }
  }
}

function getEffectiveUserDailyLimit(store: OrgTokenStore, userId: string): {
  dailyLimit: number;
  hasCustomLimit: boolean;
} {
  const override = store.userDailyOverrides.get(userId);
  if (typeof override === 'number' && Number.isFinite(override)) {
    return { dailyLimit: clampTokenLimit(override, DEFAULT_DAILY_USER_TOKEN_LIMIT), hasCustomLimit: true };
  }
  return {
    dailyLimit: clampTokenLimit(store.ledger.dailyUserLimit ?? DEFAULT_DAILY_USER_TOKEN_LIMIT, DEFAULT_DAILY_USER_TOKEN_LIMIT),
    hasCustomLimit: false,
  };
}

function buildUserDailyRow(
  store: OrgTokenStore,
  user: { id: string; name?: string; email?: string; role?: string }
): AiUserTokenUsageRow {
  const rec = store.userRecords.get(user.id);
  const pricing = store.ledger.pricing || DEFAULT_AI_TOKEN_PRICING;
  const { dailyLimit, hasCustomLimit } = getEffectiveUserDailyLimit(store, user.id);
  const promptToday = rec?.promptTokensToday || 0;
  const completionToday = rec?.completionTokensToday || 0;
  const tokensUsedToday = promptToday + completionToday;
  const tokensRemainingToday = Math.max(0, dailyLimit - tokensUsedToday);
  const usagePercentToday = Math.min(100, Math.round((tokensUsedToday / dailyLimit) * 1000) / 10);
  const totalPrompt = rec?.totalPromptTokens || 0;
  const totalCompletion = rec?.totalCompletionTokens || 0;
  const costToday = calculateTokenCostUsd(promptToday, completionToday, pricing);
  const totalCost = calculateTokenCostUsd(totalPrompt, totalCompletion, pricing);

  return {
    userId: user.id,
    userName: rec?.userName || user.name || 'User',
    userEmail: rec?.userEmail || user.email || '',
    role: rec?.role || user.role || 'Sales',
    dailyLimit,
    hasCustomLimit,
    promptTokensToday: promptToday,
    completionTokensToday: completionToday,
    tokensUsedToday,
    tokensRemainingToday,
    usagePercentToday,
    requestsToday: rec?.requestsToday || 0,
    costTodayUsd: costToday.totalCostUsd,
    totalTokensUsed: totalPrompt + totalCompletion,
    totalRequests: rec?.totalRequests || 0,
    totalCostUsd: totalCost.totalCostUsd,
    lastUsedAt: rec?.lastUsedAt,
  };
}

export function buildCurrentUserDailyQuota(
  store: OrgTokenStore,
  actor?: TokenActorInfo
): AiCurrentUserDailyQuota | undefined {
  if (!actor?.id) return undefined;
  const row = buildUserDailyRow(store, {
    id: actor.id,
    name: actor.name,
    email: actor.email,
    role: actor.role,
  });
  return {
    userId: row.userId,
    userName: row.userName,
    dailyLimit: row.dailyLimit,
    tokensUsedToday: row.tokensUsedToday,
    tokensRemainingToday: row.tokensRemainingToday,
    usagePercent: row.usagePercentToday,
    requestsToday: row.requestsToday,
    costTodayUsd: row.costTodayUsd,
    hasCustomLimit: row.hasCustomLimit,
  };
}

export function getOrgTokenQuotaSummary(
  orgId?: string,
  options?: {
    actor?: TokenActorInfo;
    includeUsers?: boolean;
    orgUsers?: Array<{ id: string; name: string; email: string; role: string }>;
  }
): AiTokenQuotaSummary {
  const store = getOrCreateStore(orgId);
  const base = computeTokenQuotaSummary(store.ledger);
  const currentUserDaily = buildCurrentUserDailyQuota(store, options?.actor);

  let userUsage: AiUserTokenUsageRow[] | undefined;
  if (options?.includeUsers) {
    const mergedUsers = new Map<string, { id: string; name: string; email: string; role: string }>();
    for (const u of options.orgUsers || []) {
      mergedUsers.set(u.id, { id: u.id, name: u.name, email: u.email, role: u.role });
    }
    for (const [id, rec] of store.userRecords.entries()) {
      if (!mergedUsers.has(id)) {
        mergedUsers.set(id, {
          id,
          name: rec.userName,
          email: rec.userEmail,
          role: rec.role,
        });
      }
    }
    userUsage = Array.from(mergedUsers.values())
      .map((u) => buildUserDailyRow(store, u))
      .sort((a, b) => b.tokensUsedToday - a.tokensUsedToday || b.totalTokensUsed - a.totalTokensUsed || a.userName.localeCompare(b.userName));
  }

  return {
    ...base,
    ...(currentUserDaily ? { currentUserDaily } : {}),
    ...(userUsage ? { userUsage } : {}),
  };
}

export function hasRemainingTokenQuota(
  orgId?: string,
  actor?: TokenActorInfo,
  minRequiredTokens: number = 1
): {
  allowed: boolean;
  reason?: 'org_cycle' | 'org_daily' | 'user_daily';
  requiredTokens: number;
  summary: AiTokenQuotaSummary;
} {
  const store = getOrCreateStore(orgId);
  const summary = getOrgTokenQuotaSummary(orgId, { actor });
  const requiredTokens = Math.max(1, Math.round(minRequiredTokens));

  if (summary.tokensRemaining < requiredTokens) {
    return { allowed: false, reason: 'org_cycle', requiredTokens, summary };
  }
  if ((summary.dailyOrgTokensRemaining ?? Infinity) < requiredTokens) {
    return { allowed: false, reason: 'org_daily', requiredTokens, summary };
  }
  if (
    summary.currentUserDaily &&
    summary.currentUserDaily.tokensRemainingToday < requiredTokens
  ) {
    return { allowed: false, reason: 'user_daily', requiredTokens, summary };
  }

  return { allowed: true, requiredTokens, summary };
}

/**
 * Estimates the minimum token reserve needed so the chatbot does not start
 * generating a reply that would expire mid-way through.
 */
export function estimateRequiredMessageTokens(
  promptText: string,
  orgId?: string,
  minCompletionReserve: number = 220,
  actor?: TokenActorInfo
): number {
  const store = getOrCreateStore(orgId);
  const promptEst = buildTokenUsageMetrics(promptText, '').promptTokens;
  const userRec = actor?.id ? store.userRecords.get(actor.id) : undefined;
  const avgTokens =
    userRec && userRec.totalRequests > 0
      ? Math.round((userRec.totalPromptTokens + userRec.totalCompletionTokens) / userRec.totalRequests)
      : store.ledger.requestCount > 0 && !actor?.id
      ? Math.round((store.ledger.promptTokensUsed + store.ledger.completionTokensUsed) / store.ledger.requestCount)
      : 0;
  const completionReserve = Math.max(minCompletionReserve, Math.min(800, avgTokens));
  return Math.max(minCompletionReserve, promptEst + completionReserve);
}

/**
 * Checks whether a completed response fits inside the remaining user/org limits
 * before delivering it — prevents returning replies that exhaust tokens mid-way.
 */
export function canDeliverTokenUsage(
  orgId: string | undefined,
  actor: TokenActorInfo | undefined,
  promptText: string,
  completionText: string,
  providerUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number }
): {
  allowed: boolean;
  reason?: 'org_cycle' | 'org_daily' | 'user_daily';
  requiredTokens: number;
  usage: AiTokenUsageMetrics;
  summary: AiTokenQuotaSummary;
} {
  const usage = buildTokenUsageMetrics(promptText, completionText, providerUsage);
  const check = hasRemainingTokenQuota(orgId, actor, usage.totalTokens);
  return {
    allowed: check.allowed,
    reason: check.reason,
    requiredTokens: usage.totalTokens,
    usage,
    summary: check.summary,
  };
}

export function recordOrgTokenUsage(
  orgId: string | undefined,
  promptText: string,
  completionText: string,
  providerUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number },
  actor?: TokenActorInfo
): { usage: AiTokenUsageMetrics; quota: AiTokenQuotaSummary } {
  const store = getOrCreateStore(orgId);
  const { ledger } = store;
  const usage = buildTokenUsageMetrics(promptText, completionText, providerUsage);
  const nowIso = new Date().toISOString();

  ledger.promptTokensUsed += usage.promptTokens;
  ledger.completionTokensUsed += usage.completionTokens;
  ledger.requestCount += 1;
  ledger.dailyPromptTokensUsed = (ledger.dailyPromptTokensUsed || 0) + usage.promptTokens;
  ledger.dailyCompletionTokensUsed = (ledger.dailyCompletionTokensUsed || 0) + usage.completionTokens;
  ledger.dailyRequestCount = (ledger.dailyRequestCount || 0) + 1;
  ledger.lastRequestUsage = usage;

  if (actor?.id) {
    const existing = store.userRecords.get(actor.id) || {
      userId: actor.id,
      userName: actor.name || 'User',
      userEmail: actor.email || '',
      role: actor.role || 'Sales',
      dayKey: getUtcDayKey(),
      promptTokensToday: 0,
      completionTokensToday: 0,
      requestsToday: 0,
      totalPromptTokens: 0,
      totalCompletionTokens: 0,
      totalRequests: 0,
    };
    existing.userName = actor.name || existing.userName;
    existing.userEmail = actor.email || existing.userEmail;
    existing.role = actor.role || existing.role;
    existing.promptTokensToday += usage.promptTokens;
    existing.completionTokensToday += usage.completionTokens;
    existing.requestsToday += 1;
    existing.totalPromptTokens += usage.promptTokens;
    existing.totalCompletionTokens += usage.completionTokens;
    existing.totalRequests += 1;
    existing.lastUsedAt = nowIso;
    store.userRecords.set(actor.id, existing);
  }

  void persistOrgStore(orgId, store);

  return {
    usage,
    quota: getOrgTokenQuotaSummary(orgId, { actor }),
  };
}

export function updateOrgTokenLimit(
  orgId: string | undefined,
  options: UpdateTokenLimitOptions,
  orgUsers?: Array<{ id: string; name: string; email: string; role: string }>
): AiTokenQuotaSummary {
  const store = getOrCreateStore(orgId);
  const { ledger } = store;

  if (typeof options.tokenLimit === 'number' && Number.isFinite(options.tokenLimit)) {
    ledger.tokenLimit = clampTokenLimit(options.tokenLimit, ledger.tokenLimit);
  }
  if (typeof options.dailyOrgLimit === 'number' && Number.isFinite(options.dailyOrgLimit)) {
    ledger.dailyOrgLimit = clampTokenLimit(options.dailyOrgLimit, DEFAULT_DAILY_ORG_TOKEN_LIMIT);
  }
  if (typeof options.dailyUserLimit === 'number' && Number.isFinite(options.dailyUserLimit)) {
    ledger.dailyUserLimit = clampTokenLimit(options.dailyUserLimit, DEFAULT_DAILY_USER_TOKEN_LIMIT);
  }
  if (options.targetUserId) {
    if (options.userDailyLimit === null) {
      store.userDailyOverrides.delete(options.targetUserId);
    } else if (typeof options.userDailyLimit === 'number' && Number.isFinite(options.userDailyLimit)) {
      store.userDailyOverrides.set(
        options.targetUserId,
        clampTokenLimit(options.userDailyLimit, ledger.dailyUserLimit ?? DEFAULT_DAILY_USER_TOKEN_LIMIT)
      );
    }
  }
  if (options.pricing) {
    const current = ledger.pricing || DEFAULT_AI_TOKEN_PRICING;
    ledger.pricing = {
      inputCostPer1MUsd:
        typeof options.pricing.inputCostPer1MUsd === 'number' &&
        Number.isFinite(options.pricing.inputCostPer1MUsd) &&
        options.pricing.inputCostPer1MUsd >= 0
          ? options.pricing.inputCostPer1MUsd
          : current.inputCostPer1MUsd,
      outputCostPer1MUsd:
        typeof options.pricing.outputCostPer1MUsd === 'number' &&
        Number.isFinite(options.pricing.outputCostPer1MUsd) &&
        options.pricing.outputCostPer1MUsd >= 0
          ? options.pricing.outputCostPer1MUsd
          : current.outputCostPer1MUsd,
      usdToInrRate:
        typeof options.pricing.usdToInrRate === 'number' &&
        Number.isFinite(options.pricing.usdToInrRate) &&
        options.pricing.usdToInrRate >= 1
          ? options.pricing.usdToInrRate
          : current.usdToInrRate,
    };
  }
  if (options.resetDailyUsage) {
    ledger.dayKey = getUtcDayKey();
    ledger.dailyPromptTokensUsed = 0;
    ledger.dailyCompletionTokensUsed = 0;
    ledger.dailyRequestCount = 0;
    for (const record of store.userRecords.values()) {
      record.dayKey = ledger.dayKey;
      record.promptTokensToday = 0;
      record.completionTokensToday = 0;
      record.requestsToday = 0;
    }
  }
  if (options.resetUsage) {
    ledger.promptTokensUsed = 0;
    ledger.completionTokensUsed = 0;
    ledger.requestCount = 0;
    ledger.dailyPromptTokensUsed = 0;
    ledger.dailyCompletionTokensUsed = 0;
    ledger.dailyRequestCount = 0;
    ledger.dayKey = getUtcDayKey();
    ledger.cycleStartedAt = Date.now();
    ledger.lastRequestUsage = undefined;
    for (const record of store.userRecords.values()) {
      record.dayKey = ledger.dayKey;
      record.promptTokensToday = 0;
      record.completionTokensToday = 0;
      record.requestsToday = 0;
      record.totalPromptTokens = 0;
      record.totalCompletionTokens = 0;
      record.totalRequests = 0;
    }
  }

  void persistOrgStore(orgId, store);

  return getOrgTokenQuotaSummary(orgId, { includeUsers: true, orgUsers });
}
