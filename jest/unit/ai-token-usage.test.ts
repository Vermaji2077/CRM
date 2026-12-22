import { describe, it, expect } from '@jest/globals';
import {
  buildTokenUsageMetrics,
  computeTokenQuotaSummary,
  createInitialTokenLedger,
  estimateTextTokens,
  getDayKeyForTimezone,
  isValidDayKey,
  shiftDayKey,
} from '../../src/utils/aiTokenUsage';

describe('Unit Suite: Chatbot Token Usage, Remaining & Forecasting', () => {
  it('computes exact provider token usage and deterministic estimates when offline', () => {
    expect(estimateTextTokens('Hello CRM')).toBe(3);

    const exact = buildTokenUsageMetrics('hi', 'hello', {
      promptTokens: 120,
      completionTokens: 280,
      totalTokens: 400,
    });
    expect(exact.isEstimated).toBe(false);
    expect(exact.totalTokens).toBe(400);

    const estimated = buildTokenUsageMetrics('Show top hot leads', 'Here are 5 qualified leads...');
    expect(estimated.isEstimated).toBe(true);
    expect(estimated.totalTokens).toBe(estimated.promptTokens + estimated.completionTokens);
  });

  it('forecasts cycle burn rate, remaining requests, exhaustion runway, and limit statuses', () => {
    const startMs = Date.UTC(2026, 11, 1, 0, 0, 0);
    const fiveDaysLaterMs = startMs + 5 * 86_400_000;

    const ledger = createInitialTokenLedger(10_000, startMs);
    ledger.promptTokensUsed = 2_000;
    ledger.completionTokensUsed = 5_500;
    ledger.requestCount = 15; // 500 avg/req, 7,500 used in 5 days -> 1,500/day

    const summary = computeTokenQuotaSummary(ledger, fiveDaysLaterMs);
    expect(summary.tokensUsed).toBe(7_500);
    expect(summary.tokensRemaining).toBe(2_500);
    expect(summary.usagePercent).toBe(75);
    expect(summary.avgTokensPerRequest).toBe(500);
    expect(summary.estimatedRequestsRemaining).toBe(5);
    expect(summary.projectedPeriodTokens).toBe(45_000);
    expect(summary.projectedDaysUntilExhaustion).toBe(2);
    expect(summary.forecastStatus).toBe('Critical');

    // Hit hard limit
    ledger.completionTokensUsed = 8_500; // 10,500 total >= 10,000 limit
    const exhausted = computeTokenQuotaSummary(ledger, fiveDaysLaterMs);
    expect(exhausted.tokensRemaining).toBe(0);
    expect(exhausted.forecastStatus).toBe('Limit Reached');
    expect(exhausted.estimatedRequestsRemaining).toBe(0);
  });

  it('computes org-timezone day keys, shifts days cleanly, and validates YYYY-MM-DD', () => {
    // 2026-12-21T20:00:00Z is still 2026-12-21 in UTC, but 2026-12-22 01:30 AM in Asia/Kolkata (+05:30)
    const lateUtcMs = Date.UTC(2026, 11, 21, 20, 0, 0);
    expect(getDayKeyForTimezone(lateUtcMs, 'UTC')).toBe('2026-12-21');
    expect(getDayKeyForTimezone(lateUtcMs, 'Asia/Kolkata')).toBe('2026-12-22');
    // Invalid timezone safely falls back to UTC
    expect(getDayKeyForTimezone(lateUtcMs, 'Invalid/Zone')).toBe('2026-12-21');

    expect(shiftDayKey('2026-12-22', -1)).toBe('2026-12-21');
    expect(shiftDayKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(isValidDayKey('2026-12-22')).toBe(true);
    expect(isValidDayKey('2026-02-30')).toBe(false);
    expect(isValidDayKey('12-22-2026')).toBe(false);
  });
});
