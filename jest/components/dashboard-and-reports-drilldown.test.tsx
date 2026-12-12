import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import '@testing-library/jest-dom/jest-globals';
import React from 'react';
import { render, screen, waitFor, act, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { LanguageProvider } from '../../src/context/LanguageContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { ToastProvider } from '../../src/context/ToastContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { CrmStoreProvider } from '../../src/context/CrmStoreContext';
import { Dashboard } from '../../src/pages/Dashboard';
import { Reports } from '../../src/pages/Reports';
import { Tasks } from '../../src/pages/Tasks';
import { FilterToolbar } from '../../src/components/common/FilterToolbar';
import { PageHeader } from '../../src/components/common/PageHeader';
import { FormModalFooter } from '../../src/components/common/FormModalFooter';
import { RowActionButtons } from '../../src/components/common/RowActionButtons';
import { invalidateClientApiCache } from '../../src/services/api';
import { subscribeRefreshStatus, RefreshStatusState } from '../../src/utils/refreshStatus';

const originalFetch = globalThis.fetch;

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="location-probe">{`${loc.pathname}${loc.search}`}</div>;
};

function renderWithFullRouter(ui: React.ReactElement, initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>
              <CrmStoreProvider>
                <LocationProbe />
                <Routes>
                  <Route
                    path="/dashboard"
                    element={initialEntry.startsWith('/dashboard') ? ui : <div>Navigated Target</div>}
                  />
                  <Route
                    path="/reports"
                    element={initialEntry.startsWith('/reports') ? ui : <div>Navigated Target</div>}
                  />
                  <Route
                    path="/tasks"
                    element={initialEntry.startsWith('/tasks') ? ui : <div>Tasks Page</div>}
                  />
                  <Route path="*" element={ui} />
                </Routes>
              </CrmStoreProvider>
            </AuthProvider>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

const pipelineStages = [
  { stage: 'Qualified', count: 2, value: 900000, valueLakhs: 9, weightedValue: 270000, color: '#6366f1' },
  { stage: 'Negotiation', count: 1, value: 1500000, valueLakhs: 15, weightedValue: 1125000, color: '#f59e0b' },
];

const sampleReportsOverviewPayload = {
  summary: {
    period: 'This Month',
    totalPipelineValue: 2400000,
    totalPipelineLakhs: 24,
    weightedPipelineValue: 1440000,
    weightedPipelineLakhs: 14.4,
    wonRevenue: 1500000,
    wonRevenueLakhs: 15,
    quotaTargetValue: 2000000,
    quotaTargetLakhs: 20,
    quotaAttainmentPercent: 75,
    averageDealSizeLakhs: 8,
    averageSalesCycleDays: 18,
    winRatePercent: 60,
    totalDealsCount: 4,
    activeDealsCount: 3,
    wonDealsCount: 2,
    lostDealsCount: 1,
    totalLeadsCount: 12,
    activeLeadsCount: 9,
    convertedLeadsCount: 3,
    leadConversionRatePercent: 25,
    openTasksCount: 2,
    overdueTasksCount: 1,
    pipelineByStage: pipelineStages,
  },
  revenueData: [
    { month: 'Jan', actual: 500000, target: 600000, pipeline: 900000 },
    { month: 'Feb', actual: 1000000, target: 900000, pipeline: 1500000 },
  ],
  leadSources: [
    {
      name: 'Website',
      source: 'Website',
      value: 7,
      count: 7,
      convertedCount: 2,
      revenue: 800000,
      revenueLakhs: 8,
      conversionRate: 28,
      percent: 58,
      color: '#3b82f6',
    },
    {
      name: 'Referral',
      source: 'Referral',
      value: 5,
      count: 5,
      convertedCount: 1,
      revenue: 700000,
      revenueLakhs: 7,
      conversionRate: 20,
      percent: 42,
      color: '#10b981',
    },
  ],
  repPerformance: [
    {
      ownerId: 'usr_3',
      name: 'Vikramaditya Rao',
      dealsWon: 2,
      dealsLost: 0,
      totalDeals: 4,
      wonRevenue: 1500000,
      revenueLakhs: 15,
      activePipelineLakhs: 24,
      winRate: 100,
      quotaAttainment: 112,
    },
    {
      name: 'Ananya Sharma',
      dealsWon: 1,
      dealsLost: 1,
      totalDeals: 3,
      wonRevenue: 600000,
      revenueLakhs: 6,
      activePipelineLakhs: 9,
      winRate: 50,
      quotaAttainment: 64,
    },
  ],
  salesFunnel: [
    { stage: 'Total Inbound Leads', count: 12, conversion: '100%', dropoff: '-' },
    { stage: 'Negotiation Stage', count: 3, conversion: '25%', dropoff: '40%' },
  ],
  leadGrowth: [
    { period: 'Week 1', leads: 5, qualified: 2 },
    { period: 'Week 2', leads: 7, qualified: 4 },
  ],
};

function makeApiMock(onConvert?: () => void, onToggleTask?: () => void) {
  const jsonRes = (data: unknown, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => data,
  });

  return jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();

    if (url.includes('/api/auth/me')) {
      return jsonRes({
        success: true,
        data: {
          id: 'usr_1',
          organizationId: 'org_inbox_01',
          name: 'Tejas Chauhan',
          email: 'admin@inboxinfotech.com',
          role: 'Super Admin',
          status: 'Active',
        },
      });
    }
    if (url.includes('/api/settings/organizations') || url.includes('/api/auth/organizations')) {
      return jsonRes({
        success: true,
        data: [{ id: 'org_inbox_01', name: 'Inbox Infotech Pvt. Ltd.', plan: 'Enterprise' }],
      });
    }
    if (url.includes('/api/auth/users')) {
      return jsonRes({
        success: true,
        data: [
          {
            id: 'usr_3',
            name: 'Vikramaditya Rao',
            email: 'sales@inboxinfotech.com',
            role: 'Sales',
            status: 'Active',
          },
        ],
      });
    }
    if (url.includes('/api/reports')) {
      return jsonRes({ success: true, data: sampleReportsOverviewPayload });
    }
    if (url.includes('/api/leads/lead_hi_1/convert') && method === 'POST') {
      onConvert?.();
      return jsonRes({
        success: true,
        data: {
          contact: { id: 'cnt_new_1', name: 'Aarav Mehta' },
          company: { id: 'cmp_new_1', name: 'Mehta Robotics' },
          deal: { id: 'dl_new_1', name: 'Aarav Enterprise' },
        },
      });
    }
    if (url.includes('/api/leads')) {
      return jsonRes({
        success: true,
        data: [
          {
            id: 'lead_hi_1',
            organizationId: 'org_inbox_01',
            name: 'Aarav Mehta',
            companyName: 'Mehta Robotics',
            email: 'aarav@mehtarobotics.in',
            phone: '+91 98111 22334',
            source: 'Referral',
            status: 'Qualified',
            leadScore: 94,
            estimatedValue: 950000,
            ownerId: 'usr_3',
            ownerName: 'Vikramaditya Rao',
          },
        ],
      });
    }
    if (url.includes('/api/tasks/tsk_due_1/toggle')) {
      onToggleTask?.();
      return jsonRes({
        success: true,
        data: {
          id: 'tsk_due_1',
          title: 'Call CFO before proposal lock',
          dueDate: '2026-12-12',
          priority: 'Urgent',
          status: 'Completed',
          assignedToId: 'usr_3',
          assignedToName: 'Vikramaditya Rao',
        },
      });
    }
    if (url.includes('/api/tasks')) {
      return jsonRes({
        success: true,
        data: [
          {
            id: 'tsk_due_1',
            organizationId: 'org_inbox_01',
            title: 'Call CFO before proposal lock',
            description: 'Review final discount band',
            dueDate: '2026-12-12',
            dueTime: '15:00',
            priority: 'Urgent',
            status: 'Pending',
            assignedToId: 'usr_3',
            assignedToName: 'Vikramaditya Rao',
            relatedEntityName: 'Cloud Migration Suite',
          },
        ],
      });
    }
    if (url.includes('/api/deals')) {
      return jsonRes({
        success: true,
        data: [
          {
            id: 'dl_neg_1',
            organizationId: 'org_inbox_01',
            name: 'Cloud Migration Suite',
            companyName: 'Vertex Labs',
            value: 1500000,
            stage: 'Negotiation',
            probability: 75,
            expectedCloseDate: '2026-12-15',
            ownerId: 'usr_3',
            ownerName: 'Vikramaditya Rao',
          },
        ],
      });
    }
    if (url.includes('/api/activities')) {
      return jsonRes({
        success: true,
        data: [
          {
            id: 'act_1',
            type: 'Call',
            title: 'Pricing alignment call',
            performedByName: 'Vikramaditya Rao',
            occurredAt: '2026-12-04T10:00:00Z',
          },
        ],
      });
    }
    return jsonRes({ success: true, data: [] });
  });
}

describe('Component Suite: Dashboard Accessibility, Reports Drill-Downs, Tasks Deep-Link & Refresh Status Bar', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    invalidateClientApiCache();
    localStorage.setItem('inbox_crm_auth_token_v2', 'test.jwt.token');
    globalThis.fetch = originalFetch;
  });

  afterEach(async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    cleanup();
    globalThis.fetch = originalFetch;
    invalidateClientApiCache();
  });

  it('makes Dashboard High-Intent AI Leads, Upcoming Action Tasks, and Top Sales Performers clickable and preserves inline actions', async () => {
    const user = userEvent.setup();
    const convertSpy = jest.fn();
    const toggleTaskSpy = jest.fn();
    globalThis.fetch = makeApiMock(convertSpy, toggleTaskSpy) as unknown as typeof fetch;

    const firstMount = renderWithFullRouter(<Dashboard />, '/dashboard');

    const leadLink = await screen.findByRole('button', { name: /inspect lead aarav mehta/i });
    await user.click(leadLink);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/leads?open=lead_hi_1');
    firstMount.unmount();

    const secondMount = renderWithFullRouter(<Dashboard />, '/dashboard');
    const convertBtn = await screen.findByRole('button', { name: /convert/i });
    await user.click(convertBtn);
    await waitFor(() => expect(convertSpy).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/dashboard');

    const toggleBtn = screen.getByRole('button', { name: /complete task call cfo before proposal lock/i });
    await user.click(toggleBtn);
    await waitFor(() => expect(toggleTaskSpy).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/dashboard');

    const taskLink = screen.getByRole('button', { name: /open task call cfo before proposal lock/i });
    await user.click(taskLink);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/tasks?open=tsk_due_1');
    secondMount.unmount();

    const thirdMount = renderWithFullRouter(<Dashboard />, '/dashboard');
    const repWithId = await screen.findByRole('button', { name: /view deals assigned to vikramaditya rao/i });
    await user.click(repWithId);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/deals?ownerId=usr_3');
    thirdMount.unmount();

    const fourthMount = renderWithFullRouter(<Dashboard />, '/dashboard');
    const repSearchFallback = await screen.findByRole('button', { name: /view deals assigned to ananya sharma/i });
    await user.click(repSearchFallback);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/deals?search=Ananya%20Sharma');
    fourthMount.unmount();
  });

  it('supports Reports chart, stage, channel attribution, funnel, and leaderboard drill-downs', async () => {
    const user = userEvent.setup();
    globalThis.fetch = makeApiMock() as unknown as typeof fetch;

    const r1 = renderWithFullRouter(<Reports />, '/reports');
    const negCard = await screen.findByRole('button', { name: /view negotiation stage deals \(1\)/i });
    await user.click(negCard);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/deals?stage=Negotiation&view=table');
    r1.unmount();

    const r2 = renderWithFullRouter(<Reports />, '/reports');
    const referralBtn = await screen.findByRole('button', { name: /view referral leads \(5\)/i });
    await user.click(referralBtn);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/leads?source=Referral');
    r2.unmount();

    const r3 = renderWithFullRouter(<Reports />, '/reports');
    const repRow = await screen.findByRole('link', { name: /view deals assigned to vikramaditya rao/i });
    await user.click(repRow);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/deals?ownerId=usr_3');
    r3.unmount();

    const r4 = renderWithFullRouter(<Reports />, '/reports');
    const funnelNegotiation = await screen.findByRole('button', { name: /open negotiation stage \(3\)/i });
    await user.click(funnelNegotiation);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/deals?stage=Negotiation&view=table');
    r4.unmount();
  });

  it('opens matching TaskFormModal automatically when /tasks loads with ?open=<taskId>', async () => {
    globalThis.fetch = makeApiMock() as unknown as typeof fetch;

    renderWithFullRouter(<Tasks />, '/tasks?open=tsk_due_1');

    expect(await screen.findByDisplayValue('Call CFO before proposal lock')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location-probe')).toHaveTextContent('/tasks');
    });
  });

  it('renders PageHeader, FormModalFooter, RowActionButtons, and emits live refreshStatus progress states on FilterToolbar refresh', async () => {
    const user = userEvent.setup();
    const observedStates: RefreshStatusState[] = [];
    const unsubscribe = subscribeRefreshStatus((state) => {
      observedStates.push(state);
    });

    const onRefresh = jest.fn(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    const onDelete = jest.fn();
    const onEdit = jest.fn();

    renderWithFullRouter(
      <div>
        <PageHeader title="Pipeline Overview" count={8} countLabel="deals" />
        <FilterToolbar onRefresh={onRefresh} refreshTitle="Refresh pipeline" />
        <RowActionButtons onEdit={onEdit} onDelete={onDelete} emailHref="mailto:team@inbox.in" />
        <FormModalFooter onCancel={() => {}} submitLabel="Save Deal" variant="emerald" />
      </div>,
      '/deals'
    );

    expect(screen.getByText('Pipeline Overview')).toBeInTheDocument();
    expect(screen.getByText('8 deals')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save deal/i })).toHaveClass('bg-emerald-600');

    await user.click(screen.getByTitle('Edit'));
    expect(onEdit).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTitle('Delete'));
    expect(onDelete).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTitle('Refresh pipeline'));
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));

    await waitFor(() => {
      expect(observedStates.some((s) => s.active && s.progress === 100 && s.done)).toBe(true);
    });
    expect(observedStates.some((s) => s.active && s.progress === 32 && !s.done)).toBe(true);

    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    unsubscribe();
  });
});
