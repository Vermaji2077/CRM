import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import '@testing-library/jest-dom/jest-globals';
import React from 'react';
import { render, screen, waitFor, act, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Users } from 'lucide-react';

import { LanguageProvider } from '../../src/context/LanguageContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { ToastProvider } from '../../src/context/ToastContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { KpiCard } from '../../src/components/common/KpiCard';
import { StatusBadge } from '../../src/components/common/StatusBadge';
import { PriorityBadge } from '../../src/components/common/PriorityBadge';
import { Pagination } from '../../src/components/common/Pagination';
import { EmptyState } from '../../src/components/common/EmptyState';
import { PageHeader } from '../../src/components/common/PageHeader';
import { FilterToolbar } from '../../src/components/common/FilterToolbar';
import { FormModalFooter } from '../../src/components/common/FormModalFooter';
import { Modal } from '../../src/components/common/Modal';
import { RowActionButtons } from '../../src/components/common/RowActionButtons';
import { AiMarkdownRenderer } from '../../src/components/ai/AiMarkdownRenderer';
import { Login } from '../../src/pages/Login';
import { AdminPanel } from '../../src/pages/AdminPanel';

const originalFetch = globalThis.fetch;

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>{ui}</AuthProvider>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Component Suite: UI Primitives, Markdown Tables, Login & Role-Gated Admin Console', () => {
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

  it('renders GitHub-Flavored Markdown tables with proper thead, tbody, alignment, and inline formatting', () => {
    const md = [
      '### Revenue Snapshot',
      '',
      '| Deal | Stage | Value |',
      '| :--- | :---: | ---: |',
      '| **Cloud ERP** | Negotiation | ₹12,00,000 |',
      '| Apex Suite | Proposal | ₹4,50,000 |',
    ].join('\n');

    const { container } = render(<AiMarkdownRenderer text={md} />);
    expect(container.querySelector('table')).toBeInTheDocument();
    expect(container.querySelector('thead')).toBeInTheDocument();
    expect(container.querySelector('tbody')).toBeInTheDocument();
    expect(screen.getByText('Cloud ERP')).toBeInTheDocument();
    expect(screen.getByText('₹12,00,000')).toHaveClass('text-right');
    expect(screen.getByText('Negotiation')).toHaveClass('text-center');
  });

  it('renders design system primitives and triggers interactive callbacks cleanly', async () => {
    const user = userEvent.setup();
    const onPageChange = jest.fn();
    const onRefresh = jest.fn();

    renderWithProviders(
      <div>
        <PageHeader title="Accounts Directory" subtitle="Manage tenants" count={5} countLabel="accounts" />
        <KpiCard title="Active Pipeline" value="₹42.5L" change={12.4} icon={Users} />
        <StatusBadge status="Negotiation" />
        <PriorityBadge priority="Urgent" />
        <FilterToolbar search="" onSearchChange={() => {}} onRefresh={onRefresh} />
        <EmptyState title="No Records" description="Create a new entry" />
        <Pagination currentPage={2} totalItems={30} pageSize={10} onPageChange={onPageChange} />
        <FormModalFooter onCancel={() => {}} submitLabel="Save" submitting={false} />
      </div>
    );

    expect(screen.getByText('Accounts Directory')).toBeInTheDocument();
    expect(screen.getByText('₹42.5L')).toBeInTheDocument();
    expect(screen.getByText('Negotiation')).toBeInTheDocument();
    expect(screen.getByText('Urgent')).toBeInTheDocument();

    await user.click(screen.getByTitle('Refresh list'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('toggles between Admin and Staff login tabs cleanly in Login page', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Login />);

    expect(screen.getByText('Employee Workspace')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /admin/i }));
    expect(screen.getByText('Administrator Portal')).toBeInTheDocument();
  });

  it('restricts Add Organization modal strictly to Super Admin and displays audit logs in AdminPanel', async () => {
    const user = userEvent.setup();

    const jsonRes = (data: unknown, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
      json: async () => data,
    });

    const makeFetchMock = (role: 'Super Admin' | 'Admin') =>
      jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();

        if (url.includes('/api/auth/me')) {
          return jsonRes({
            success: true,
            data: {
              id: 'usr_1',
              organizationId: 'org_inbox_01',
              name: 'Tejas Chauhan',
              email: role === 'Super Admin' ? 'admin@inboxinfotech.com' : 'opsadmin@inboxinfotech.com',
              role,
              status: 'Active',
            },
          });
        }

        if (url.includes('/api/settings/organizations') && method === 'POST') {
          const body = JSON.parse(String(init?.body || '{}'));
          return jsonRes(
            {
              success: true,
              data: {
                id: 'org_new_99',
                name: body.name,
                industry: body.industry,
                currency: body.currency || 'INR',
                currencySymbol: '₹',
                timezone: body.timezone,
                plan: body.plan || 'Enterprise',
                createdAt: new Date().toISOString(),
              },
            },
            201
          );
        }

        if (url.includes('/api/settings/organizations')) {
          return jsonRes({
            success: true,
            data: [
              {
                id: 'org_inbox_01',
                name: 'Inbox Infotech Pvt. Ltd.',
                industry: 'Software',
                currency: 'INR',
                currencySymbol: '₹',
                timezone: 'Asia/Kolkata',
                plan: 'Enterprise',
                createdAt: '2025-01-01T00:00:00Z',
              },
            ],
          });
        }

        if (url.includes('/api/settings/organization')) {
          return jsonRes({
            success: true,
            data: {
              id: 'org_inbox_01',
              orgName: 'Inbox Infotech Pvt. Ltd.',
              currency: 'INR',
              timezone: 'Asia/Kolkata',
              fiscalYearStart: 'April',
              users: [],
              customFields: [],
              scoringRules: [],
              scoringWeights: { seniority: 30, companySize: 25, inboundChannel: 25, engagement: 20 },
            },
          });
        }

        if (url.includes('/api/auth/users/') && method === 'DELETE') {
          const deletedId = url.split('/').pop() || '';
          return jsonRes({
            success: true,
            data: { id: deletedId },
            message: 'Deleted user Pooja Iyer.',
          });
        }

        if (url.includes('/api/auth/users')) {
          return jsonRes({
            success: true,
            data: [
              { id: 'usr_1', name: 'Tejas Chauhan', email: 'admin@inboxinfotech.com', role, status: 'Active' },
              { id: 'usr_5', name: 'Pooja Iyer', email: 'pooja@inboxinfotech.com', role: 'Sales', status: 'Active' },
            ],
          });
        }

        if (url.includes('/api/settings/audit-logs')) {
          return jsonRes({
            success: true,
            data: [
              {
                id: 'audit_1',
                action: 'Authenticated Super Admin Console Session',
                user: 'Tejas Chauhan',
                target: 'Workspace (org_inbox_01)',
                ip: '127.0.0.1',
                timestamp: 'Just now',
                status: 'SUCCESS',
              },
            ],
          });
        }

        return jsonRes({ success: true, data: [] });
      });

    // 1) Regular Admin should NOT see Add Organization button or Delete User button
    localStorage.setItem('inbox_crm_auth_token_v2', 'test.jwt.token');
    globalThis.fetch = makeFetchMock('Admin') as unknown as typeof fetch;
    const adminRender = renderWithProviders(<AdminPanel />);

    await waitFor(() => expect(screen.getByText('Admin & Governance Console')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /add organization/i })).not.toBeInTheDocument();
    expect(await screen.findByText('Pooja Iyer')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete pooja iyer/i })).not.toBeInTheDocument();
    adminRender.unmount();

    // 2) Super Admin CAN open Add Organization modal, delete non-Super Admin users, and inspect Security & Audit Stream
    const superAdminFetch = makeFetchMock('Super Admin');
    globalThis.fetch = superAdminFetch as unknown as typeof fetch;
    renderWithProviders(<AdminPanel />);

    const addOrgBtn = await screen.findByRole('button', { name: /add organization/i });
    await user.click(addOrgBtn);
    expect(screen.getByText('Create an isolated CRM tenant workspace (Super Admin only).')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /cancel/i }));

    const selfDeleteBtn = await screen.findByRole('button', { name: /delete tejas chauhan/i });
    expect(selfDeleteBtn).toBeDisabled();

    const poojaDeleteBtn = screen.getByRole('button', { name: /delete pooja iyer/i });
    expect(poojaDeleteBtn).toBeEnabled();
    await user.click(poojaDeleteBtn);
    expect(await screen.findByText('Delete User Account')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^delete user$/i }));

    await waitFor(() => expect(screen.queryByText('Pooja Iyer')).not.toBeInTheDocument());
    expect(superAdminFetch).toHaveBeenCalledWith(
      '/api/auth/users/usr_5',
      expect.objectContaining({ method: 'DELETE' })
    );

    await user.click(screen.getByRole('button', { name: /security & audit stream/i }));
    expect(await screen.findByText('Authenticated Super Admin Console Session')).toBeInTheDocument();
  });

  it('traps focus in Modal, links aria-labelledby, restores trigger focus on Escape, and exposes ARIA on RowActionButtons', async () => {
    const user = userEvent.setup();

    const ModalHarness: React.FC = () => {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open Dialog Trigger
          </button>
          <RowActionButtons
            onView={() => {}}
            viewTitle="Inspect Record"
            onEdit={() => {}}
            editTitle="Edit Record"
            onDelete={() => {}}
            deleteTitle="Delete Record"
          />
          <Modal isOpen={open} onClose={() => setOpen(false)} title="Accessibility Dialog" subtitle="Subtext">
            <label htmlFor="modal-test-input">Test Field</label>
            <input id="modal-test-input" type="text" data-autofocus />
            <button type="button" onClick={() => setOpen(false)}>
              Save Inside
            </button>
          </Modal>
        </div>
      );
    };

    renderWithProviders(<ModalHarness />);

    expect(screen.getByRole('button', { name: 'Inspect Record' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Record' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Record' })).toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Open Dialog Trigger' });
    trigger.focus();
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const titleId = dialog.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId!)).toHaveTextContent('Accessibility Dialog');

    const input = screen.getByLabelText('Test Field');
    await waitFor(() => expect(document.activeElement).toBe(input));

    // Tab forward past last element wraps back to first focusable (Close dialog button)
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save Inside' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close dialog' }));

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
