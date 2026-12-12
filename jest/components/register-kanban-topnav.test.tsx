import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import '@testing-library/jest-dom/jest-globals';
import React, { useEffect } from 'react';
import { render, screen, waitFor, fireEvent, act, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { LanguageProvider } from '../../src/context/LanguageContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { ToastProvider } from '../../src/context/ToastContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { CrmStoreProvider, useCrmStore } from '../../src/context/CrmStoreContext';
import { Login } from '../../src/pages/Login';
import { DealsKanbanBoard } from '../../src/components/deals/DealsKanbanBoard';
import { TopNav } from '../../src/components/layout/TopNav';
import { Deal } from '../../src/types';

const originalFetch = globalThis.fetch;

function renderWithAppProviders(ui: React.ReactElement, initialRoute = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>
              <CrmStoreProvider>{ui}</CrmStoreProvider>
            </AuthProvider>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

const sampleDeals: Deal[] = [
  {
    id: 'dl_1',
    organizationId: 'org_inbox_01',
    name: 'Cloud Migration Suite',
    companyId: 'cmp_1',
    companyName: 'Vertex Labs',
    contactId: 'cnt_1',
    contactName: 'Riya Sen',
    value: 540000,
    probability: 30,
    stage: 'Qualified',
    expectedCloseDate: '2026-08-20',
    ownerId: 'usr_3',
    ownerName: 'Rahul Sharma',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
];

describe('Component Suite: Register Form Controls, Sales-Only Kanban Drag-Drop & Refined TopNav', () => {
  beforeEach(() => {
    localStorage.clear();
    globalThis.fetch = originalFetch;
  });

  afterEach(async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it('renders Department & Organization dropdowns, a single password toggle, and frontend password validation on Register', async () => {
    const user = userEvent.setup();
    let capturedRegisterBody: Record<string, unknown> | null = null;

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/auth/organizations')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: [
              { id: 'org_inbox_01', name: 'Inbox Infotech Pvt. Ltd.', industry: 'Software' },
              { id: 'org_apex_02', name: 'Apex Industrial Dynamics', industry: 'Manufacturing' },
            ],
          }),
        } as unknown as Response;
      }
      if (url.includes('/api/auth/register')) {
        capturedRegisterBody = JSON.parse(String(init?.body || '{}'));
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              user: {
                id: 'usr_99',
                organizationId: capturedRegisterBody?.organizationId || 'org_apex_02',
                name: 'Shalini Nair',
                email: 'shalini@apex.io',
                role: 'Sales',
                department: capturedRegisterBody?.department || 'Business Development',
                status: 'Active',
              },
              token: 'jwt_reg_test',
            },
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ success: true, data: [] }),
      } as unknown as Response;
    }) as typeof fetch;

    const { container } = renderWithAppProviders(<Login />);

    await user.click(screen.getByRole('button', { name: /^register$/i }));

    // Confirm dropdown controls exist instead of free-text inputs
    const orgSelect = screen.getByLabelText(/organization/i) as HTMLSelectElement;
    const deptSelect = screen.getByLabelText(/department/i) as HTMLSelectElement;
    expect(orgSelect.tagName).toBe('SELECT');
    expect(deptSelect.tagName).toBe('SELECT');
    expect(deptSelect.value).toBe('Sales');

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Apex Industrial Dynamics' })).toBeInTheDocument();
    });

    // Exactly 1 custom show-password toggle button
    const toggles = screen.getAllByRole('button', { name: /show password|hide password/i });
    expect(toggles).toHaveLength(1);

    await user.type(screen.getByPlaceholderText(/shalini nair/i), 'Shalini Nair');
    await user.type(screen.getByPlaceholderText(/shalini@inboxinfotech/i), 'shalini@apex.io');
    await user.selectOptions(orgSelect, 'org_apex_02');
    await user.selectOptions(deptSelect, 'Business Development');

    // Submit weak password -> blocked strictly on frontend before API POST
    const pwInput = container.querySelector('#register-password-input') as HTMLInputElement;
    await user.type(pwInput, 'weakpass');
    await user.click(container.querySelector('#register-submit-btn') as HTMLButtonElement);

    expect(capturedRegisterBody).toBeNull();
    expect(pwInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByText(/Password requirement not met/i).length).toBeGreaterThanOrEqual(1);

    // Enter strong password -> submits cleanly with selected organization & department
    await user.clear(pwInput);
    await user.type(pwInput, 'Welcome@2026!');
    await user.click(container.querySelector('#register-submit-btn') as HTMLButtonElement);

    await waitFor(() => {
      expect(capturedRegisterBody).not.toBeNull();
    });
    expect(capturedRegisterBody?.organizationId).toBe('org_apex_02');
    expect(capturedRegisterBody?.department).toBe('Business Development');
  });

  it('enables Kanban drag-and-drop strictly when canDrag is true (Sales only) and renders clean non-icon cards', async () => {
    const onDropOnColumn = jest.fn();
    const onSetDraggedDealId = jest.fn();
    const onSetDragOverStage = jest.fn();

    // Case 1: Non-Sales (canDrag = false)
    const { rerender, container } = renderWithAppProviders(
      <DealsKanbanBoard
        deals={sampleDeals}
        canUpdate={true}
        canDrag={false}
        draggedDealId={null}
        dragOverStage={null}
        onSetDraggedDealId={onSetDraggedDealId}
        onSetDragOverStage={onSetDragOverStage}
        onDropOnColumn={onDropOnColumn}
        onOpenDealDetail={() => {}}
        onEditDeal={() => {}}
        onStageTransition={() => {}}
      />
    );

    const card = container.querySelector('[data-deal-card="dl_1"]') as HTMLElement;
    expect(card).toHaveAttribute('draggable', 'false');
    // Zero decorative SVG icons inside the board
    expect(container.querySelectorAll('[data-testid="deals-kanban-board"] svg')).toHaveLength(0);

    const proposalCol = container.querySelector('[data-stage-column="Proposal"]') as HTMLElement;
    fireEvent.dragOver(proposalCol);
    fireEvent.drop(proposalCol);
    expect(onDropOnColumn).not.toHaveBeenCalled();

    // Case 2: Sales (canDrag = true)
    rerender(
      <MemoryRouter>
        <ThemeProvider>
          <LanguageProvider>
            <ToastProvider>
              <AuthProvider>
                <CrmStoreProvider>
                  <DealsKanbanBoard
                    deals={sampleDeals}
                    canUpdate={true}
                    canDrag={true}
                    draggedDealId="dl_1"
                    dragOverStage={null}
                    onSetDraggedDealId={onSetDraggedDealId}
                    onSetDragOverStage={onSetDragOverStage}
                    onDropOnColumn={onDropOnColumn}
                    onOpenDealDetail={() => {}}
                    onEditDeal={() => {}}
                    onStageTransition={() => {}}
                  />
                </CrmStoreProvider>
              </AuthProvider>
            </ToastProvider>
          </LanguageProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    const salesCard = container.querySelector('[data-deal-card="dl_1"]') as HTMLElement;
    expect(salesCard).toHaveAttribute('draggable', 'true');

    const store: Record<string, string> = {};
    const mockDataTransfer = {
      setData: (k: string, v: string) => {
        store[k] = v;
      },
      getData: (k: string) => store[k] || '',
      effectAllowed: 'none',
      dropEffect: 'none',
    };

    fireEvent.dragStart(salesCard, { dataTransfer: mockDataTransfer });
    await waitFor(() => expect(onSetDraggedDealId).toHaveBeenCalledWith('dl_1'));

    fireEvent.dragOver(proposalCol, { dataTransfer: mockDataTransfer });
    fireEvent.drop(proposalCol, { dataTransfer: mockDataTransfer });
    expect(onDropOnColumn).toHaveBeenCalledWith('Proposal', 'dl_1');
  });

  it('connects TopNav notifications badge and cache flush controls to CrmStoreProvider', async () => {
    const user = userEvent.setup();

    const NotificationPublisher: React.FC = () => {
      const { publishNotifications } = useCrmStore();
      useEffect(() => {
        publishNotifications([
          {
            id: 'notif_1',
            title: 'Overdue Deal: Cloud Suite',
            detail: 'Vertex Labs • ₹5.4L',
            meta: '2d overdue',
            to: '/deals',
            severity: 'high',
          },
        ]);
      }, [publishNotifications]);
      return null;
    };

    renderWithAppProviders(
      <>
        <NotificationPublisher />
        <TopNav
          collapsed={false}
          mobileOpen={false}
          onToggleMobileSidebar={() => {}}
          onQuickAction={() => {}}
        />
      </>,
      '/deals'
    );

    expect(screen.getByPlaceholderText(/search leads, deals, contacts/i)).toBeInTheDocument();
    const bellButton = screen.getByRole('button', { name: /view notifications/i });
    expect(bellButton).toHaveTextContent('1');

    await user.click(bellButton);
    expect(screen.getByText('Overdue Deal: Cloud Suite')).toBeInTheDocument();
  });

  it('provides full keyboard and screen-reader stage transitions on DealsKanbanBoard without drag-and-drop', async () => {
    const user = userEvent.setup();
    const onStageTransition = jest.fn();
    const onOpenDealDetail = jest.fn();

    const { container } = renderWithAppProviders(
      <DealsKanbanBoard
        deals={sampleDeals}
        canUpdate={true}
        canDrag={true}
        draggedDealId={null}
        dragOverStage={null}
        onSetDraggedDealId={() => {}}
        onSetDragOverStage={() => {}}
        onDropOnColumn={() => {}}
        onOpenDealDetail={onOpenDealDetail}
        onEditDeal={() => {}}
        onStageTransition={onStageTransition}
      />
    );

    const card = container.querySelector('[data-deal-card="dl_1"]') as HTMLElement;
    expect(card).toHaveAttribute('tabindex', '0');

    card.focus();
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onOpenDealDetail).toHaveBeenCalledWith(sampleDeals[0]);

    fireEvent.keyDown(card, { key: 'ArrowRight' });
    expect(onStageTransition).toHaveBeenCalledWith(sampleDeals[0], 'Proposal');

    const stageSelect = screen.getByLabelText(/move cloud migration suite to stage/i) as HTMLSelectElement;
    await user.selectOptions(stageSelect, 'Negotiation');
    expect(onStageTransition).toHaveBeenCalledWith(sampleDeals[0], 'Negotiation');
  });
});
