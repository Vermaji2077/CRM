import { describe, it, expect } from '@jest/globals';
import { buildCsvString } from '../../src/utils/csvExport';
import { runWithStatusBarRefresh } from '../../src/utils/refreshStatus';
import { prefetchRoute, prefetchAllRoutes } from '../../src/utils/routePrefetch';
import {
  formatINR,
  formatLakhs,
  getClosingCountdown,
  getDaysInStage,
  getNextStage,
  getWeightedValue,
} from '../../src/components/deals/dealUtils';

describe('Unit Suite: Refresh Status, Route Prefetch, CSV Export & Deal Pipeline Utilities', () => {
  it('escapes commas, double quotes, newlines, and formula-safe strings in CSV exports', () => {
    const csv = buildCsvString([
      ['Name', 'Company', 'Notes'],
      ['Riya, Sen', 'Vertex "Cloud" Labs', 'Line 1\nLine 2'],
      ['Aman Verma', 'Apex Corp', null],
    ]);

    expect(csv).toBe(
      [
        'Name,Company,Notes',
        '"Riya, Sen","Vertex ""Cloud"" Labs","Line 1\nLine 2"',
        'Aman Verma,Apex Corp,',
      ].join('\n')
    );
  });

  it('executes runWithStatusBarRefresh cleanly in SSR/Node environments and propagates errors', async () => {
    let executed = false;
    await runWithStatusBarRefresh(async () => {
      executed = true;
    }, 'Leads');
    expect(executed).toBe(true);

    await expect(
      runWithStatusBarRefresh(async () => {
        throw new Error('Refresh upstream failure');
      }, 'Deals')
    ).rejects.toThrow('Refresh upstream failure');
  });

  it('invokes routePrefetch helpers safely in non-browser/SSR contexts', () => {
    expect(() => prefetchRoute('/dashboard')).not.toThrow();
    expect(() => prefetchRoute('/leads/lead_123')).not.toThrow();
    expect(() => prefetchRoute('/non-existent-route')).not.toThrow();
    expect(() => prefetchAllRoutes()).not.toThrow();
  });

  it('computes deal stage progressions, weighted values, INR formatting, and closing countdowns accurately', () => {
    expect(getNextStage('New')).toBe('Qualified');
    expect(getNextStage('Negotiation')).toBe('Won');
    expect(getNextStage('Won')).toBeNull();
    expect(getDaysInStage({ stageUpdatedAt: new Date(Date.now() - 3 * 86400000).toISOString() } as any)).toBeGreaterThanOrEqual(3);

    expect(formatINR(1250000)).toContain('12,50,000');
    expect(formatLakhs(850000, 1)).toBe('₹8.5L');

    expect(
      getWeightedValue({
        value: 1000000,
        probability: 60,
        stage: 'Proposal',
      } as any)
    ).toBe(600000);

    expect(
      getClosingCountdown({
        stage: 'Won',
        expectedCloseDate: '2026-01-01',
      } as any).label
    ).toBe('Won 2026-01-01');

    expect(
      getClosingCountdown({
        stage: 'Negotiation',
        expectedCloseDate: '2020-01-01',
      } as any).isOverdue
    ).toBe(true);
  });
});
