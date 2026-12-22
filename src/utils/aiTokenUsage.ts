import {
  AiTokenCostSummary,
  AiTokenForecastStatus,
  AiTokenPricing,
  AiTokenQuotaSummary,
  AiTokenUsageMetrics,
} from '../types';

export const DEFAULT_CHATBOT_TOKEN_LIMIT = 100_000;
export const DEFAULT_DAILY_ORG_TOKEN_LIMIT = 50_000;
export const DEFAULT_DAILY_USER_TOKEN_LIMIT = 10_000;
export const DEFAULT_AI_TOKEN_PRICING: AiTokenPricing = {
  inputCostPer1MUsd: 0.15,
  outputCostPer1MUsd: 0.6,
  usdToInrRate: 84,
};
export const CYCLE_DAYS = 30;
export const DEFAULT_ORG_TIMEZONE = 'Asia/Kolkata';

export interface TokenUsageLedgerState {
  tokenLimit: number;
  promptTokensUsed: number;
  completionTokensUsed: number;
  requestCount: number;
  cycleStartedAt: number;
  lastRequestUsage?: AiTokenUsageMetrics;
  dayKey?: string;
  dailyOrgLimit?: number;
  dailyUserLimit?: number;
  dailyPromptTokensUsed?: number;
  dailyCompletionTokensUsed?: number;
  dailyRequestCount?: number;
  pricing?: AiTokenPricing;
}

export function getUtcDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function resolveSafeTimeZone(timeZone?: string | null): string {
  const candidate = String(timeZone || DEFAULT_ORG_TIMEZONE).trim();
  if (!candidate) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function getDayKeyForTimezone(
  nowMs: number = Date.now(),
  timeZone: string = DEFAULT_ORG_TIMEZONE
): string {
  const safeTz = resolveSafeTimeZone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(nowMs));
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fall through to UTC
  }
  return getUtcDayKey(nowMs);
}

export function isValidDayKey(value?: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function shiftDayKey(dayKey: string, deltaDays: number): string {
  if (!isValidDayKey(dayKey)) {
    return getUtcDayKey(Date.now() + deltaDays * 86_400_000);
  }
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function calculateTokenCostUsd(
  promptTokens: number,
  completionTokens: number,
  pricing: AiTokenPricing = DEFAULT_AI_TOKEN_PRICING
): { promptCostUsd: number; completionCostUsd: number; totalCostUsd: number } {
  const safePrompt = Math.max(0, promptTokens);
  const safeCompletion = Math.max(0, completionTokens);
  const promptCostUsd = (safePrompt / 1_000_000) * Math.max(0, pricing.inputCostPer1MUsd);
  const completionCostUsd = (safeCompletion / 1_000_000) * Math.max(0, pricing.outputCostPer1MUsd);
  return {
    promptCostUsd,
    completionCostUsd,
    totalCostUsd: promptCostUsd + completionCostUsd,
  };
}

export function formatUsdCost(amountUsd: number): string {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return '$0.0000';
  if (amountUsd < 0.01) return `$${amountUsd.toFixed(4)}`;
  if (amountUsd < 1) return `$${amountUsd.toFixed(3)}`;
  return `$${amountUsd.toFixed(2)}`;
}

export function formatInrFromUsd(amountUsd: number, usdToInrRate: number = DEFAULT_AI_TOKEN_PRICING.usdToInrRate): string {
  const inr = Math.max(0, amountUsd * Math.max(1, usdToInrRate));
  if (inr <= 0) return '₹0.00';
  if (inr < 1) return `₹${inr.toFixed(2)}`;
  return `₹${inr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Estimates LLM token consumption deterministically (~4 chars per token)
 * when a response is served by local CRM intelligence or offline fallback.
 */
export function estimateTextTokens(text?: string | null): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / 4));
}

export function buildTokenUsageMetrics(
  promptText: string,
  completionText: string,
  providerUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number }
): AiTokenUsageMetrics {
  if (
    providerUsage &&
    typeof providerUsage.totalTokens === 'number' &&
    providerUsage.totalTokens > 0
  ) {
    const promptTokens = Math.max(0, Math.round(providerUsage.promptTokens || 0));
    const completionTokens = Math.max(0, Math.round(providerUsage.completionTokens || 0));
    return {
      promptTokens,
      completionTokens,
      totalTokens: Math.max(promptTokens + completionTokens, Math.round(providerUsage.totalTokens)),
      isEstimated: false,
    };
  }

  const promptTokens = estimateTextTokens(promptText);
  const completionTokens = estimateTextTokens(completionText);
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    isEstimated: true,
  };
}

export function createInitialTokenLedger(tokenLimit: number = DEFAULT_CHATBOT_TOKEN_LIMIT, nowMs = Date.now()): TokenUsageLedgerState {
  return {
    tokenLimit: Math.max(100, Math.round(tokenLimit)),
    promptTokensUsed: 0,
    completionTokensUsed: 0,
    requestCount: 0,
    cycleStartedAt: nowMs,
    dayKey: getUtcDayKey(nowMs),
    dailyOrgLimit: DEFAULT_DAILY_ORG_TOKEN_LIMIT,
    dailyUserLimit: DEFAULT_DAILY_USER_TOKEN_LIMIT,
    dailyPromptTokensUsed: 0,
    dailyCompletionTokensUsed: 0,
    dailyRequestCount: 0,
    pricing: { ...DEFAULT_AI_TOKEN_PRICING },
  };
}

/**
 * Computes token remaining, burn velocity, end-of-cycle projected usage,
 * exhaustion ETA, and risk status from the current ledger state.
 */
export function computeTokenQuotaSummary(
  state: TokenUsageLedgerState,
  nowMs: number = Date.now(),
  timeZone?: string
): AiTokenQuotaSummary {
  const tokenLimit = Math.max(100, Math.round(state.tokenLimit));
  const promptTokensUsed = Math.max(0, Math.round(state.promptTokensUsed));
  const completionTokensUsed = Math.max(0, Math.round(state.completionTokensUsed));
  const tokensUsed = promptTokensUsed + completionTokensUsed;
  const tokensRemaining = Math.max(0, tokenLimit - tokensUsed);
  const usagePercent = Math.min(100, Math.round((tokensUsed / tokenLimit) * 1000) / 10);

  const requestCount = Math.max(0, Math.round(state.requestCount));
  const avgTokensPerRequest =
    requestCount > 0 ? Math.max(1, Math.round(tokensUsed / requestCount)) : 0;
  const estimatedRequestsRemaining =
    tokensRemaining === 0
      ? 0
      : avgTokensPerRequest > 0
      ? Math.floor(tokensRemaining / avgTokensPerRequest)
      : Math.floor(tokensRemaining / 350);

  // Elapsed cycle days (minimum 1 day floor so early queries don't explode 30x unrealistically;
  // blend active request pace with smooth daily baseline)
  const elapsedDaysRaw = Math.max(0, (nowMs - state.cycleStartedAt) / 86_400_000);
  const effectiveElapsedDays = Math.max(1, elapsedDaysRaw);
  const observedDailyRate = tokensUsed / effectiveElapsedDays;
  const projectedPeriodTokens =
    tokensUsed === 0
      ? 0
      : elapsedDaysRaw < 1
      ? Math.max(tokensUsed, Math.round(tokensUsed + avgTokensPerRequest * 10))
      : Math.round(observedDailyRate * CYCLE_DAYS);
  const projectedUsagePercent = Math.round((projectedPeriodTokens / tokenLimit) * 100);

  const projectedDaysUntilExhaustion =
    tokensRemaining === 0
      ? 0
      : observedDailyRate > 0 && elapsedDaysRaw >= 0.25
      ? Math.max(1, Math.round(tokensRemaining / observedDailyRate))
      : null;

  let forecastStatus: AiTokenForecastStatus = 'Healthy';
  if (tokensRemaining === 0) {
    forecastStatus = 'Limit Reached';
  } else if (usagePercent >= 90 || projectedUsagePercent >= 120) {
    forecastStatus = 'Critical';
  } else if (usagePercent >= 70 || projectedUsagePercent >= 90) {
    forecastStatus = 'Approaching Limit';
  }

  let forecastSummary = 'Ready — no tokens consumed yet in current cycle.';
  if (forecastStatus === 'Limit Reached') {
    forecastSummary = `Token limit (${tokenLimit.toLocaleString()}) reached. Admin can raise or reset the limit.`;
  } else if (tokensUsed > 0) {
    const reqNote = `~${estimatedRequestsRemaining.toLocaleString()} msgs left at ${avgTokensPerRequest.toLocaleString()} tok/msg`;
    const projNote = `Projected ${projectedPeriodTokens.toLocaleString()} (${projectedUsagePercent}% of limit)`;
    forecastSummary =
      projectedDaysUntilExhaustion !== null
        ? `${projNote} • ~${projectedDaysUntilExhaustion}d runway • ${reqNote}`
        : `${projNote} • ${reqNote}`;
  }

  const resolvedTimeZone = timeZone ? resolveSafeTimeZone(timeZone) : undefined;
  const currentDayKey = resolvedTimeZone
    ? getDayKeyForTimezone(nowMs, resolvedTimeZone)
    : getUtcDayKey(nowMs);
  const pricing: AiTokenPricing = state.pricing
    ? {
        inputCostPer1MUsd: Math.max(0, Number(state.pricing.inputCostPer1MUsd) || 0),
        outputCostPer1MUsd: Math.max(0, Number(state.pricing.outputCostPer1MUsd) || 0),
        usdToInrRate: Math.max(1, Number(state.pricing.usdToInrRate) || DEFAULT_AI_TOKEN_PRICING.usdToInrRate),
      }
    : { ...DEFAULT_AI_TOKEN_PRICING };

  const isSameDay = !state.dayKey || state.dayKey === currentDayKey;
  const dailyOrgLimit = Math.max(100, Math.round(state.dailyOrgLimit ?? DEFAULT_DAILY_ORG_TOKEN_LIMIT));
  const dailyUserLimit = Math.max(100, Math.round(state.dailyUserLimit ?? DEFAULT_DAILY_USER_TOKEN_LIMIT));
  const dailyOrgPromptTokensUsed = isSameDay ? Math.max(0, Math.round(state.dailyPromptTokensUsed || 0)) : 0;
  const dailyOrgCompletionTokensUsed = isSameDay ? Math.max(0, Math.round(state.dailyCompletionTokensUsed || 0)) : 0;
  const dailyOrgTokensUsed = dailyOrgPromptTokensUsed + dailyOrgCompletionTokensUsed;
  const dailyOrgTokensRemaining = Math.max(0, dailyOrgLimit - dailyOrgTokensUsed);
  const dailyOrgUsagePercent = Math.min(100, Math.round((dailyOrgTokensUsed / dailyOrgLimit) * 1000) / 10);
  const dailyOrgRequests = isSameDay ? Math.max(0, Math.round(state.dailyRequestCount || 0)) : 0;

  const totalCost = calculateTokenCostUsd(promptTokensUsed, completionTokensUsed, pricing);
  const dailyCost = calculateTokenCostUsd(dailyOrgPromptTokensUsed, dailyOrgCompletionTokensUsed, pricing);
  const promptRatio = tokensUsed > 0 ? promptTokensUsed / tokensUsed : 0.45;
  const projectedCost = calculateTokenCostUsd(
    Math.round(projectedPeriodTokens * promptRatio),
    Math.round(projectedPeriodTokens * (1 - promptRatio)),
    pricing
  );
  const costSummary: AiTokenCostSummary = {
    promptCostUsd: totalCost.promptCostUsd,
    completionCostUsd: totalCost.completionCostUsd,
    totalCostUsd: totalCost.totalCostUsd,
    dailyCostUsd: dailyCost.totalCostUsd,
    projectedMonthlyCostUsd: projectedCost.totalCostUsd,
    avgCostPerRequestUsd: requestCount > 0 ? totalCost.totalCostUsd / requestCount : 0,
    pricing,
  };

  return {
    tokenLimit,
    tokensUsed,
    promptTokensUsed,
    completionTokensUsed,
    tokensRemaining,
    usagePercent,
    requestCount,
    avgTokensPerRequest,
    estimatedRequestsRemaining,
    projectedPeriodTokens,
    projectedUsagePercent,
    projectedDaysUntilExhaustion,
    forecastStatus,
    forecastSummary,
    lastRequestUsage: state.lastRequestUsage,
    resetPeriodLabel: `${CYCLE_DAYS}-Day Forecast`,
    updatedAt: new Date(nowMs).toISOString(),
    currentDayKey,
    dailyOrgLimit,
    dailyOrgPromptTokensUsed,
    dailyOrgCompletionTokensUsed,
    dailyOrgTokensUsed,
    dailyOrgTokensRemaining,
    dailyOrgUsagePercent,
    dailyOrgRequests,
    dailyUserLimit,
    costSummary,
    ...(resolvedTimeZone ? { timezone: resolvedTimeZone } : {}),
  };
}
