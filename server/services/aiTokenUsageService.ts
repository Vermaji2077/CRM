import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AiCurrentUserDailyQuota,
  AiDailyTokenSummary,
  AiDailyUserUsageHistoryRow,
  AiTokenPricing,
  AiTokenQuotaSummary,
  AiTokenUsageHistoryResponse,
  AiTokenUsageMetrics,
  AiUserTokenUsageRow,
} from '../../src/types';
import {
  DEFAULT_AI_TOKEN_PRICING,
  DEFAULT_CHATBOT_TOKEN_LIMIT,
  DEFAULT_DAILY_ORG_TOKEN_LIMIT,
  DEFAULT_DAILY_USER_TOKEN_LIMIT,
  DEFAULT_ORG_TIMEZONE,
  TokenUsageLedgerState,
  buildTokenUsageMetrics,
  calculateTokenCostUsd,
  computeTokenQuotaSummary,
  createInitialTokenLedger,
  getDayKeyForTimezone,
  isValidDayKey,
  resolveSafeTimeZone,
  shiftDayKey,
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
const HISTORY_FALLBACK_FILE = path.join(DATA_DIR, 'ai-token-history.json');

let tableReadyPromise: Promise<boolean> | null = null;
let historyTableReadyPromise: Promise<boolean> | null = null;
const loadedOrgs = new Map<string, number>();
const loadPromises = new Map<string, Promise<void>>();
const orgTimezones = new Map<string, { tz: string; expiresAt: number }>();
const historyRecordsByOrg = new Map<string, Map<string, AiDailyUserUsageHistoryRow>>();
const dirtyHistoryRowsByOrg = new Map<string, Map<string, AiDailyUserUsageHistoryRow>>();
let historyFallbackLoaded = false;
const DB_REFRESH_TTL_MS = 2_000;
const TIMEZONE_CACHE_TTL_MS = 5 * 60_000;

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
  organizationId: string;
  timezone: string;
}

export interface TokenUsageHistoryQueryOptions {
  from?: string;
  to?: string;
  userId?: string;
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

function hydrateStoreFromSerialized(
  raw: SerializedOrgTokenStore,
  orgKey: string
): OrgTokenStore {
  const timezone = resolveOrgTimezoneSync(orgKey);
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
  const store: OrgTokenStore = {
    ledger,
    userRecords,
    userDailyOverrides,
    organizationId: orgKey,
    timezone,
  };
  rolloverDayIfNeeded(store);
  return store;
}

function makeHistoryKey(dayKey: string, userId: string): string {
  return `${dayKey}::${userId}`;
}

function makeHistoryRowId(orgKey: string, dayKey: string, userId: string): string {
  return `aidu_${orgKey}_${dayKey}_${userId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 180);
}

function getOrCreateOrgHistoryMap(orgKey: string): Map<string, AiDailyUserUsageHistoryRow> {
  if (!historyFallbackLoaded) {
    historyFallbackLoaded = true;
    try {
      if (fs.existsSync(HISTORY_FALLBACK_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(HISTORY_FALLBACK_FILE, 'utf-8'));
        if (parsed && typeof parsed === 'object') {
          for (const [k, rows] of Object.entries(parsed)) {
            if (Array.isArray(rows)) {
              const map = new Map<string, AiDailyUserUsageHistoryRow>();
              for (const row of rows) {
                if (row && typeof row === 'object' && row.dayKey && row.userId) {
                  map.set(makeHistoryKey(row.dayKey, row.userId), row as AiDailyUserUsageHistoryRow);
                }
              }
              historyRecordsByOrg.set(k, map);
            }
          }
        }
      }
    } catch {
      // Ignore parse errors
    }
  }
  let map = historyRecordsByOrg.get(orgKey);
  if (!map) {
    map = new Map<string, AiDailyUserUsageHistoryRow>();
    historyRecordsByOrg.set(orgKey, map);
  }
  return map;
}

function persistHistoryFallbackFileAll(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const snapshot: Record<string, AiDailyUserUsageHistoryRow[]> = {};
    for (const [orgKey, map] of historyRecordsByOrg.entries()) {
      snapshot[orgKey] = Array.from(map.values());
    }
    fs.writeFileSync(HISTORY_FALLBACK_FILE, JSON.stringify(snapshot, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

function markHistoryRowDirty(orgKey: string, row: AiDailyUserUsageHistoryRow): void {
  let dirty = dirtyHistoryRowsByOrg.get(orgKey);
  if (!dirty) {
    dirty = new Map<string, AiDailyUserUsageHistoryRow>();
    dirtyHistoryRowsByOrg.set(orgKey, dirty);
  }
  dirty.set(makeHistoryKey(row.dayKey, row.userId), { ...row });
}

/**
 * Ensures any tokens already present in today's active userRecords (e.g., from before
 * the history table was added) are mirrored into ai_daily_user_usage so the History
 * panel's Today total matches the live AI Limits & Cost tab.
 */
function syncTodayUserRecordsToHistory(store: OrgTokenStore): void {
  const orgKey = store.organizationId;
  const todayKey = getDayKeyForTimezone(Date.now(), store.timezone);
  const orgMap = getOrCreateOrgHistoryMap(orgKey);
  const pricing = store.ledger.pricing || DEFAULT_AI_TOKEN_PRICING;
  const { dailyUserLimit = DEFAULT_DAILY_USER_TOKEN_LIMIT, dailyOrgLimit = DEFAULT_DAILY_ORG_TOKEN_LIMIT } = store.ledger;
  const nowIso = new Date().toISOString();

  for (const rec of store.userRecords.values()) {
    if (rec.dayKey !== todayKey) continue;
    const recTotal = (rec.promptTokensToday || 0) + (rec.completionTokensToday || 0);
    if (recTotal <= 0) continue;

    const hKey = makeHistoryKey(todayKey, rec.userId);
    const existing = orgMap.get(hKey);
    if (!existing || recTotal > existing.totalTokens) {
      const { dailyLimit } = getEffectiveUserDailyLimit(store, rec.userId);
      const costUsd = calculateTokenCostUsd(
        rec.promptTokensToday || 0,
        rec.completionTokensToday || 0,
        pricing
      ).totalCostUsd;
      const syncedRow: AiDailyUserUsageHistoryRow = {
        id: existing?.id || makeHistoryRowId(orgKey, todayKey, rec.userId),
        organizationId: orgKey,
        dayKey: todayKey,
        userId: rec.userId,
        userName: rec.userName || existing?.userName || 'User',
        userEmail: rec.userEmail || existing?.userEmail || '',
        userRole: rec.role || existing?.userRole || 'Sales',
        timezone: store.timezone,
        promptTokens: rec.promptTokensToday || 0,
        completionTokens: rec.completionTokensToday || 0,
        totalTokens: recTotal,
        requestCount: rec.requestsToday || 0,
        costUsd: Number(Math.max(existing?.costUsd || 0, costUsd).toFixed(8)),
        dailyUserLimitSnapshot: dailyLimit || dailyUserLimit,
        dailyOrgLimitSnapshot: dailyOrgLimit,
        inputCostPer1MUsd: pricing.inputCostPer1MUsd,
        outputCostPer1MUsd: pricing.outputCostPer1MUsd,
        usdToInrRate: pricing.usdToInrRate,
        lastUsedAt: rec.lastUsedAt || nowIso,
        updatedAt: nowIso,
      };
      orgMap.set(hKey, syncedRow);
      markHistoryRowDirty(orgKey, syncedRow);
    }
  }
}

function recordHistoryRowInMemory(
  store: OrgTokenStore,
  dayKey: string,
  user: { id: string; name: string; email: string; role: string },
  promptDelta: number,
  completionDelta: number,
  requestDelta: number,
  costDeltaUsd: number,
  nowIso: string
): void {
  const orgKey = store.organizationId;
  const orgMap = getOrCreateOrgHistoryMap(orgKey);
  const hKey = makeHistoryKey(dayKey, user.id);
  const pricing = store.ledger.pricing || DEFAULT_AI_TOKEN_PRICING;
  const { dailyLimit } = getEffectiveUserDailyLimit(store, user.id);
  const dailyOrgLimit = clampTokenLimit(
    store.ledger.dailyOrgLimit ?? DEFAULT_DAILY_ORG_TOKEN_LIMIT,
    DEFAULT_DAILY_ORG_TOKEN_LIMIT
  );

  const existing = orgMap.get(hKey);
  const promptTokens = (existing?.promptTokens || 0) + Math.max(0, Math.round(promptDelta));
  const completionTokens =
    (existing?.completionTokens || 0) + Math.max(0, Math.round(completionDelta));
  const updated: AiDailyUserUsageHistoryRow = {
    id: existing?.id || makeHistoryRowId(orgKey, dayKey, user.id),
    organizationId: orgKey,
    dayKey,
    userId: user.id,
    userName: user.name || existing?.userName || 'User',
    userEmail: user.email || existing?.userEmail || '',
    userRole: user.role || existing?.userRole || 'Sales',
    timezone: store.timezone,
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    requestCount: (existing?.requestCount || 0) + Math.max(0, Math.round(requestDelta)),
    costUsd: Number(((existing?.costUsd || 0) + Math.max(0, costDeltaUsd)).toFixed(8)),
    dailyUserLimitSnapshot: dailyLimit,
    dailyOrgLimitSnapshot: dailyOrgLimit,
    inputCostPer1MUsd: pricing.inputCostPer1MUsd,
    outputCostPer1MUsd: pricing.outputCostPer1MUsd,
    usdToInrRate: pricing.usdToInrRate,
    lastUsedAt: nowIso,
    updatedAt: nowIso,
  };
  orgMap.set(hKey, updated);
  markHistoryRowDirty(orgKey, updated);
}

function resolveOrgTimezoneSync(orgId?: string): string {
  const key = normalizeOrgKey(orgId);
  const cached = orgTimezones.get(key);
  if (cached) return resolveSafeTimeZone(cached.tz);
  return DEFAULT_ORG_TIMEZONE;
}

async function resolveOrgTimezone(orgId?: string): Promise<string> {
  const key = normalizeOrgKey(orgId);
  const cached = orgTimezones.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return resolveSafeTimeZone(cached.tz);
  }
  let tz = DEFAULT_ORG_TIMEZONE;
  if (isDbConnected()) {
    try {
      const org = await getDb().organization.findUnique({
        where: { id: key },
        select: { timezone: true },
      });
      if (org?.timezone) {
        tz = resolveSafeTimeZone(org.timezone);
      }
    } catch {
      // Keep default timezone
    }
  }
  orgTimezones.set(key, { tz, expiresAt: Date.now() + TIMEZONE_CACHE_TTL_MS });
  const existingStore = orgTokenStores.get(key);
  if (existingStore) {
    existingStore.timezone = tz;
    rolloverDayIfNeeded(existingStore);
  }
  return tz;
}

async function ensureHistoryTableReady(): Promise<boolean> {
  if (!isDbConnected()) return false;
  if (!historyTableReadyPromise) {
    historyTableReadyPromise = (async () => {
      try {
        await getDb().$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "ai_daily_user_usage" (
            "id" TEXT NOT NULL,
            "organization_id" TEXT NOT NULL,
            "day_key" VARCHAR(10) NOT NULL,
            "user_id" TEXT NOT NULL,
            "user_name" VARCHAR(120) NOT NULL,
            "user_email" VARCHAR(180) NOT NULL DEFAULT '',
            "user_role" VARCHAR(60) NOT NULL DEFAULT 'Sales',
            "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
            "prompt_tokens" INTEGER NOT NULL DEFAULT 0,
            "completion_tokens" INTEGER NOT NULL DEFAULT 0,
            "total_tokens" INTEGER NOT NULL DEFAULT 0,
            "request_count" INTEGER NOT NULL DEFAULT 0,
            "cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0,
            "daily_user_limit_snapshot" INTEGER NOT NULL DEFAULT 10000,
            "daily_org_limit_snapshot" INTEGER NOT NULL DEFAULT 50000,
            "input_cost_per_1m_usd" DOUBLE PRECISION NOT NULL DEFAULT 0.15,
            "output_cost_per_1m_usd" DOUBLE PRECISION NOT NULL DEFAULT 0.6,
            "usd_to_inr_rate" DOUBLE PRECISION NOT NULL DEFAULT 84,
            "last_used_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "ai_daily_user_usage_pkey" PRIMARY KEY ("id"),
            CONSTRAINT "ai_daily_user_usage_org_day_user_key" UNIQUE ("organization_id", "day_key", "user_id")
          )
        `);
        await getDb().$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "ai_daily_user_usage_org_day_idx"
          ON "ai_daily_user_usage" ("organization_id", "day_key")
        `);
        await getDb().$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "ai_daily_user_usage_org_user_day_idx"
          ON "ai_daily_user_usage" ("organization_id", "user_id", "day_key")
        `);
        return true;
      } catch {
        historyTableReadyPromise = null;
        return false;
      }
    })();
  }
  return historyTableReadyPromise;
}

async function flushDirtyHistoryRows(orgKey: string): Promise<void> {
  persistHistoryFallbackFileAll();
  const dirtyMap = dirtyHistoryRowsByOrg.get(orgKey);
  if (!dirtyMap || dirtyMap.size === 0) return;
  if (!isDbConnected() || !(await ensureHistoryTableReady())) return;

  const entries = Array.from(dirtyMap.entries());
  for (const [entryKey, row] of entries) {
    try {
      await getDb().$executeRawUnsafe(
        `INSERT INTO "ai_daily_user_usage" (
          "id", "organization_id", "day_key", "user_id",
          "user_name", "user_email", "user_role", "timezone",
          "prompt_tokens", "completion_tokens", "total_tokens", "request_count",
          "cost_usd", "daily_user_limit_snapshot", "daily_org_limit_snapshot",
          "input_cost_per_1m_usd", "output_cost_per_1m_usd", "usd_to_inr_rate",
          "last_used_at", "updated_at"
        ) VALUES (
          $1, $2, $3, $4,
          $5, $6, $7, $8,
          $9, $10, $11, $12,
          $13, $14, $15,
          $16, $17, $18,
          $19::timestamptz, CURRENT_TIMESTAMP
        )
        ON CONFLICT ("organization_id", "day_key", "user_id")
        DO UPDATE SET
          "user_name" = EXCLUDED."user_name",
          "user_email" = EXCLUDED."user_email",
          "user_role" = EXCLUDED."user_role",
          "timezone" = EXCLUDED."timezone",
          "prompt_tokens" = GREATEST("ai_daily_user_usage"."prompt_tokens", EXCLUDED."prompt_tokens"),
          "completion_tokens" = GREATEST("ai_daily_user_usage"."completion_tokens", EXCLUDED."completion_tokens"),
          "total_tokens" = GREATEST("ai_daily_user_usage"."total_tokens", EXCLUDED."total_tokens"),
          "request_count" = GREATEST("ai_daily_user_usage"."request_count", EXCLUDED."request_count"),
          "cost_usd" = GREATEST("ai_daily_user_usage"."cost_usd", EXCLUDED."cost_usd"),
          "daily_user_limit_snapshot" = EXCLUDED."daily_user_limit_snapshot",
          "daily_org_limit_snapshot" = EXCLUDED."daily_org_limit_snapshot",
          "input_cost_per_1m_usd" = EXCLUDED."input_cost_per_1m_usd",
          "output_cost_per_1m_usd" = EXCLUDED."output_cost_per_1m_usd",
          "usd_to_inr_rate" = EXCLUDED."usd_to_inr_rate",
          "last_used_at" = GREATEST("ai_daily_user_usage"."last_used_at", EXCLUDED."last_used_at"),
          "updated_at" = CURRENT_TIMESTAMP`,
        row.id,
        row.organizationId,
        row.dayKey,
        row.userId,
        row.userName,
        row.userEmail,
        row.userRole,
        row.timezone,
        row.promptTokens,
        row.completionTokens,
        row.totalTokens,
        row.requestCount,
        row.costUsd,
        row.dailyUserLimitSnapshot,
        row.dailyOrgLimitSnapshot,
        row.inputCostPer1MUsd,
        row.outputCostPer1MUsd,
        row.usdToInrRate,
        row.lastUsedAt
      );
      dirtyMap.delete(entryKey);
    } catch {
      // Keep dirty entry so next flush retries
    }
  }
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
    await resolveOrgTimezone(key);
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
          hydrated = hydrateStoreFromSerialized(parsed, key);
        }
      } catch {
        // Fall through to file fallback
      }
    }

    if (!hydrated && lastLoadedAt === 0) {
      const fileData = loadFallbackFileAll();
      if (fileData[key]) {
        hydrated = hydrateStoreFromSerialized(fileData[key], key);
      }
    }

    if (hydrated) {
      orgTokenStores.set(key, hydrated);
      // Backfill today's existing user counters into daily history so UI totals never diverge
      syncTodayUserRecordsToHistory(hydrated);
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
  await flushDirtyHistoryRows(key);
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
    const timezone = resolveOrgTimezoneSync(key);
    const ledger = createInitialTokenLedger(
      getDefaultConfiguredLimit(process.env.AI_CHAT_TOKEN_LIMIT, DEFAULT_CHATBOT_TOKEN_LIMIT)
    );
    ledger.dayKey = getDayKeyForTimezone(Date.now(), timezone);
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
      organizationId: key,
      timezone,
    };
    orgTokenStores.set(key, store);
  }
  rolloverDayIfNeeded(store);
  return store;
}

function rolloverDayIfNeeded(store: OrgTokenStore, nowMs: number = Date.now()): void {
  const today = getDayKeyForTimezone(nowMs, store.timezone);
  const pricing = store.ledger.pricing || DEFAULT_AI_TOKEN_PRICING;
  const orgMap = getOrCreateOrgHistoryMap(store.organizationId);

  for (const record of store.userRecords.values()) {
    if (record.dayKey !== today) {
      const priorPrompt = record.promptTokensToday || 0;
      const priorCompletion = record.completionTokensToday || 0;
      const priorRequests = record.requestsToday || 0;
      // Archive any pre-existing counter snapshot before zeroing if not yet archived
      if (
        (priorPrompt > 0 || priorCompletion > 0 || priorRequests > 0) &&
        record.dayKey &&
        !orgMap.has(makeHistoryKey(record.dayKey, record.userId))
      ) {
        const priorCost = calculateTokenCostUsd(priorPrompt, priorCompletion, pricing).totalCostUsd;
        recordHistoryRowInMemory(
          store,
          record.dayKey,
          {
            id: record.userId,
            name: record.userName,
            email: record.userEmail,
            role: record.role,
          },
          priorPrompt,
          priorCompletion,
          priorRequests,
          priorCost,
          record.lastUsedAt || new Date(nowMs).toISOString()
        );
      }
      record.dayKey = today;
      record.promptTokensToday = 0;
      record.completionTokensToday = 0;
      record.requestsToday = 0;
    }
  }
  if (store.ledger.dayKey !== today) {
    store.ledger.dayKey = today;
    store.ledger.dailyPromptTokensUsed = 0;
    store.ledger.dailyCompletionTokensUsed = 0;
    store.ledger.dailyRequestCount = 0;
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
  const base = computeTokenQuotaSummary(store.ledger, Date.now(), store.timezone);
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

  const todayKey = getDayKeyForTimezone(Date.now(), store.timezone);
  const resolvedActorId = actor?.id || 'system_unattributed';
  const resolvedActorName = actor?.id ? actor.name || 'User' : 'System / Unassigned';
  const resolvedActorEmail = actor?.id ? actor.email || '' : '';
  const resolvedActorRole = actor?.id ? actor.role || 'Sales' : 'System';

  const existing = store.userRecords.get(resolvedActorId) || {
    userId: resolvedActorId,
    userName: resolvedActorName,
    userEmail: resolvedActorEmail,
    role: resolvedActorRole,
    dayKey: todayKey,
    promptTokensToday: 0,
    completionTokensToday: 0,
    requestsToday: 0,
    totalPromptTokens: 0,
    totalCompletionTokens: 0,
    totalRequests: 0,
  };
  existing.userName = resolvedActorName || existing.userName;
  existing.userEmail = resolvedActorEmail || existing.userEmail;
  existing.role = resolvedActorRole || existing.role;
  existing.dayKey = todayKey;
  existing.promptTokensToday += usage.promptTokens;
  existing.completionTokensToday += usage.completionTokens;
  existing.requestsToday += 1;
  existing.totalPromptTokens += usage.promptTokens;
  existing.totalCompletionTokens += usage.completionTokens;
  existing.totalRequests += 1;
  existing.lastUsedAt = nowIso;
  store.userRecords.set(resolvedActorId, existing);

  const requestCostUsd = calculateTokenCostUsd(
    usage.promptTokens,
    usage.completionTokens,
    ledger.pricing || DEFAULT_AI_TOKEN_PRICING
  ).totalCostUsd;
  recordHistoryRowInMemory(
    store,
    todayKey,
    {
      id: existing.userId,
      name: existing.userName,
      email: existing.userEmail,
      role: existing.role,
    },
    usage.promptTokens,
    usage.completionTokens,
    1,
    requestCostUsd,
    nowIso
  );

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
    ledger.dayKey = getDayKeyForTimezone(Date.now(), store.timezone);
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
    ledger.dayKey = getDayKeyForTimezone(Date.now(), store.timezone);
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

function mapDbHistoryRow(raw: Record<string, any>): AiDailyUserUsageHistoryRow {
  return {
    id: String(raw.id),
    organizationId: String(raw.organization_id),
    dayKey: String(raw.day_key),
    userId: String(raw.user_id),
    userName: String(raw.user_name || 'User'),
    userEmail: String(raw.user_email || ''),
    userRole: String(raw.user_role || 'Sales'),
    timezone: String(raw.timezone || DEFAULT_ORG_TIMEZONE),
    promptTokens: Number(raw.prompt_tokens || 0),
    completionTokens: Number(raw.completion_tokens || 0),
    totalTokens: Number(raw.total_tokens || 0),
    requestCount: Number(raw.request_count || 0),
    costUsd: Number(raw.cost_usd || 0),
    dailyUserLimitSnapshot: Number(raw.daily_user_limit_snapshot || DEFAULT_DAILY_USER_TOKEN_LIMIT),
    dailyOrgLimitSnapshot: Number(raw.daily_org_limit_snapshot || DEFAULT_DAILY_ORG_TOKEN_LIMIT),
    inputCostPer1MUsd: Number(raw.input_cost_per_1m_usd ?? DEFAULT_AI_TOKEN_PRICING.inputCostPer1MUsd),
    outputCostPer1MUsd: Number(raw.output_cost_per_1m_usd ?? DEFAULT_AI_TOKEN_PRICING.outputCostPer1MUsd),
    usdToInrRate: Number(raw.usd_to_inr_rate ?? DEFAULT_AI_TOKEN_PRICING.usdToInrRate),
    lastUsedAt: raw.last_used_at ? new Date(raw.last_used_at).toISOString() : new Date().toISOString(),
    updatedAt: raw.updated_at ? new Date(raw.updated_at).toISOString() : new Date().toISOString(),
  };
}

function aggregateDaySummary(
  dayKey: string,
  dayRows: AiDailyUserUsageHistoryRow[],
  fallbackOrgLimit: number,
  fallbackFxRate: number
): AiDailyTokenSummary {
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let requestCount = 0;
  let costUsd = 0;
  let dailyOrgLimitSnapshot = fallbackOrgLimit;
  let usdToInrRate = fallbackFxRate;
  const users = new Set<string>();
  let latestUpdated = '';

  for (const row of dayRows) {
    promptTokens += row.promptTokens;
    completionTokens += row.completionTokens;
    totalTokens += row.totalTokens;
    requestCount += row.requestCount;
    costUsd += row.costUsd;
    users.add(row.userId);
    if (row.updatedAt >= latestUpdated) {
      latestUpdated = row.updatedAt;
      dailyOrgLimitSnapshot = row.dailyOrgLimitSnapshot;
      usdToInrRate = row.usdToInrRate;
    }
  }

  return {
    dayKey,
    promptTokens,
    completionTokens,
    totalTokens,
    requestCount,
    costUsd: Number(costUsd.toFixed(8)),
    activeUsers: users.size,
    dailyOrgLimitSnapshot,
    usdToInrRate,
  };
}

/**
 * Returns historical daily AI token consumption per user and day for an organization.
 * Strictly preserves snapshots across midnight rollovers and manual quota resets.
 */
export async function getOrgTokenUsageHistory(
  orgId: string | undefined,
  options: TokenUsageHistoryQueryOptions = {}
): Promise<AiTokenUsageHistoryResponse> {
  const key = normalizeOrgKey(orgId);
  await ensureOrgTokenStoreLoaded(key);
  const store = getOrCreateStore(key);
  const timezone = await resolveOrgTimezone(key);
  store.timezone = timezone;

  const todayDayKey = getDayKeyForTimezone(Date.now(), timezone);
  const yesterdayDayKey = shiftDayKey(todayDayKey, -1);

  const rawTo = isValidDayKey(options.to) ? options.to : todayDayKey;
  const rawFrom = isValidDayKey(options.from) ? options.from : shiftDayKey(rawTo, -6);
  const from = rawFrom <= rawTo ? rawFrom : rawTo;
  const to = rawFrom <= rawTo ? rawTo : rawFrom;
  const filterUserId = options.userId?.trim() || undefined;

  // Query window covers both requested [from, to] and today/yesterday comparison cards
  const queryFrom = from < yesterdayDayKey ? from : yesterdayDayKey;
  const queryTo = to > todayDayKey ? to : todayDayKey;

  const mergedMap = new Map<string, AiDailyUserUsageHistoryRow>();
  // Sync today's active ledger user counters into history map first so Today stays aligned
  syncTodayUserRecordsToHistory(store);
  const localOrgMap = getOrCreateOrgHistoryMap(key);
  for (const row of localOrgMap.values()) {
    if (row.dayKey >= queryFrom && row.dayKey <= queryTo) {
      mergedMap.set(makeHistoryKey(row.dayKey, row.userId), row);
    }
  }

  if (isDbConnected() && (await ensureHistoryTableReady())) {
    try {
      const dbRows = await getDb().$queryRawUnsafe<Array<Record<string, any>>>(
        `SELECT *
         FROM "ai_daily_user_usage"
         WHERE "organization_id" = $1
           AND "day_key" >= $2
           AND "day_key" <= $3
         ORDER BY "day_key" DESC, "total_tokens" DESC`,
        key,
        queryFrom,
        queryTo
      );
      for (const raw of dbRows) {
        const mapped = mapDbHistoryRow(raw);
        const hKey = makeHistoryKey(mapped.dayKey, mapped.userId);
        const existing = mergedMap.get(hKey);
        if (!existing || mapped.totalTokens >= existing.totalTokens) {
          mergedMap.set(hKey, mapped);
          localOrgMap.set(hKey, mapped);
        }
      }
    } catch {
      // Fall back to in-memory / local JSON history snapshot
    }
  }

  const allWindowRows = Array.from(mergedMap.values()).filter((r) =>
    filterUserId ? r.userId === filterUserId : true
  );

  const fallbackOrgLimit = store.ledger.dailyOrgLimit ?? DEFAULT_DAILY_ORG_TOKEN_LIMIT;
  const fallbackFxRate = store.ledger.pricing?.usdToInrRate ?? DEFAULT_AI_TOKEN_PRICING.usdToInrRate;

  const todayRows = allWindowRows.filter((r) => r.dayKey === todayDayKey);
  const yesterdayRows = allWindowRows.filter((r) => r.dayKey === yesterdayDayKey);
  const todaySummary = aggregateDaySummary(todayDayKey, todayRows, fallbackOrgLimit, fallbackFxRate);
  const yesterdaySummary = aggregateDaySummary(
    yesterdayDayKey,
    yesterdayRows,
    fallbackOrgLimit,
    fallbackFxRate
  );

  const rangeRows = allWindowRows
    .filter((r) => r.dayKey >= from && r.dayKey <= to)
    .sort((a, b) =>
      b.dayKey !== a.dayKey
        ? b.dayKey.localeCompare(a.dayKey)
        : b.totalTokens - a.totalTokens || a.userName.localeCompare(b.userName)
    );

  const rowsByDay = new Map<string, AiDailyUserUsageHistoryRow[]>();
  for (const row of rangeRows) {
    const list = rowsByDay.get(row.dayKey) || [];
    list.push(row);
    rowsByDay.set(row.dayKey, list);
  }

  const days = Array.from(rowsByDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dayKey, dayRows]) =>
      aggregateDaySummary(dayKey, dayRows, fallbackOrgLimit, fallbackFxRate)
    );

  const totals = days.reduce(
    (acc, d) => ({
      promptTokens: acc.promptTokens + d.promptTokens,
      completionTokens: acc.completionTokens + d.completionTokens,
      totalTokens: acc.totalTokens + d.totalTokens,
      requestCount: acc.requestCount + d.requestCount,
      costUsd: Number((acc.costUsd + d.costUsd).toFixed(8)),
    }),
    { promptTokens: 0, completionTokens: 0, totalTokens: 0, requestCount: 0, costUsd: 0 }
  );

  return {
    organizationId: key,
    timezone,
    todayDayKey,
    yesterdayDayKey,
    from,
    to,
    comparison: {
      today: todaySummary,
      yesterday: yesterdaySummary,
      tokenDelta: todaySummary.totalTokens - yesterdaySummary.totalTokens,
      costDeltaUsd: Number((todaySummary.costUsd - yesterdaySummary.costUsd).toFixed(8)),
    },
    days,
    rows: rangeRows,
    totals,
  };
}

/**
 * Helper for tests/admin maintenance: records a historical snapshot directly for a specific dayKey.
 * Useful in unit/API tests verifying rollover and multi-day aggregation without waiting 24 hours.
 */
export async function recordTokenUsageHistorySnapshotForTest(
  orgId: string | undefined,
  dayKey: string,
  actor: TokenActorInfo & { id: string },
  promptTokens: number,
  completionTokens: number,
  requestCount: number = 1
): Promise<void> {
  const key = normalizeOrgKey(orgId);
  await ensureOrgTokenStoreLoaded(key);
  const store = getOrCreateStore(key);
  const pricing = store.ledger.pricing || DEFAULT_AI_TOKEN_PRICING;
  const costUsd = calculateTokenCostUsd(promptTokens, completionTokens, pricing).totalCostUsd;
  const tsIso = `${dayKey}T12:00:00.000Z`;
  recordHistoryRowInMemory(
    store,
    dayKey,
    {
      id: actor.id,
      name: actor.name || 'User',
      email: actor.email || '',
      role: actor.role || 'Sales',
    },
    promptTokens,
    completionTokens,
    requestCount,
    costUsd,
    tsIso
  );
  await flushDirtyHistoryRows(key);
}
