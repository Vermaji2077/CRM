import React from 'react';
import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { LanguageProvider } from '../../src/context/LanguageContext';
import { ToastProvider } from '../../src/context/ToastContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { CrmStoreProvider } from '../../src/context/CrmStoreContext';
import { Tickets } from '../../src/pages/Tickets';
import { Marketing } from '../../src/pages/Marketing';
import { KnowledgeBase } from '../../src/pages/KnowledgeBase';
import { AutomationHub } from '../../src/pages/AutomationHub';
import { BulkImportModal } from '../../src/components/common/BulkImportModal';

const originalFetch = globalThis.fetch;

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <CrmStoreProvider>
              <MemoryRouter>{ui}</MemoryRouter>
            </CrmStoreProvider>
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

const jsonRes = (data: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
  json: async () => data,
});

describe('Enterprise Pages Component Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('inbox_crm_auth_token_v2', 'test.jwt');
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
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
      if (url.includes('/api/tickets')) {
        return jsonRes({
          success: true,
          data: [
            {
              id: 'tkt_1',
              organizationId: 'org_inbox_01',
              ticketNumber: 'TKT-1042',
              subject: 'SSO Login Issue',
              description: 'SAML error 403',
              category: 'Authentication & SSO',
              priority: 'Urgent',
              status: 'Open',
              slaHours: 2,
              slaDueAt: new Date(Date.now() + 3600_000).toISOString(),
              slaStatus: 'On Track',
              escalationLevel: 0,
              assignedToId: 'usr_1',
              assignedToName: 'Tejas Chauhan',
              resolutionHistory: [],
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        });
      }
      if (url.includes('/api/marketing/segments')) {
        return jsonRes({
          success: true,
          data: [
            {
              id: 'seg_1',
              organizationId: 'org_inbox_01',
              name: 'Enterprise High Intent',
              description: 'Score >= 75',
              criteria: { entity: 'Lead', minLeadScore: 75 },
              matchedCount: 4,
              createdByName: 'Tejas Chauhan',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        });
      }
      if (url.includes('/api/marketing/campaigns')) {
        return jsonRes({
          success: true,
          data: [
            {
              id: 'cmp_1',
              organizationId: 'org_inbox_01',
              name: 'Q4 AI Launch',
              channel: 'Email',
              status: 'Active',
              budget: 100000,
              audienceCount: 150,
              sentCount: 140,
              responseCount: 35,
              conversionCount: 12,
              startDate: '2026-12-01',
              ownerName: 'Tejas Chauhan',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        });
      }
      if (url.includes('/api/enterprise/knowledge')) {
        return jsonRes({
          success: true,
          data: [
            {
              id: 'kb_1',
              organizationId: 'org_inbox_01',
              title: 'Enterprise SLA Policy',
              category: 'Support SOP',
              content: 'Urgent SLA is 2 hours.',
              tags: ['sla'],
              status: 'Published',
              authorName: 'Tejas Chauhan',
              views: 10,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        });
      }
      if (url.includes('/api/ai/kb-ask')) {
        return jsonRes({
          success: true,
          data: {
            id: 'ai_kb_1',
            sender: 'assistant',
            text: 'Urgent SLA is 2 hours per Enterprise SLA Policy.',
            timestamp: 'Just now',
            sources: [{ id: 'kb_1', title: 'Enterprise SLA Policy', category: 'Support SOP' }],
          },
        });
      }
      if (url.includes('/api/enterprise/workflows')) {
        return jsonRes({
          success: true,
          data: [
            {
              id: 'wf_1',
              organizationId: 'org_inbox_01',
              name: 'Hot Lead Alert',
              description: 'Notify on score >= 80',
              trigger: 'lead.high_score',
              actionType: 'send_notification',
              actionConfig: {},
              enabled: true,
              runCount: 3,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        });
      }
      if (url.includes('/api/enterprise/api-keys') || url.includes('/api/enterprise/webhooks')) {
        return jsonRes({ success: true, data: [] });
      }
      if (url.includes('/api/enterprise/import/bulk')) {
        return jsonRes({
          success: true,
          data: { entity: 'Lead', importedCount: 1, skippedCount: 0, createdIds: ['ld_1'], errors: [] },
        });
      }
      return jsonRes({ success: true, data: [] });
    }) as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('renders Tickets page, exposes Assignee selector (no forced self-assignment), and opens New Ticket modal', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Tickets />);
    expect(await screen.findByText(/TKT-1042 — SSO Login Issue/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /new ticket/i }));
    expect(await screen.findByText('Create Support Ticket')).toBeInTheDocument();
    expect(screen.getByLabelText(/assign ticket to/i)).toBeInTheDocument();
  });

  it('renders Marketing campaigns and switches to Customer Segments tab', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Marketing />);
    expect(await screen.findByText('Q4 AI Launch')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /customer segments/i }));
    expect(await screen.findByText('Enterprise High Intent')).toBeInTheDocument();
  });

  it('renders KnowledgeBase and answers via AI Knowledge Base Assistant', async () => {
    const user = userEvent.setup();
    renderWithProviders(<KnowledgeBase />);
    expect(await screen.findByText('Enterprise SLA Policy')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/ask a question grounded/i), 'What is Urgent SLA?');
    await user.click(screen.getByRole('button', { name: /ask kb ai/i }));
    expect(await screen.findByText(/Urgent SLA is 2 hours per Enterprise SLA Policy/i)).toBeInTheDocument();
  });

  it('renders AutomationHub workflows and API Keys & Webhooks tabs', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AutomationHub />);
    expect(await screen.findByText('Hot Lead Alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /api keys & webhooks/i }));
    expect(await screen.findByText('REST API Keys')).toBeInTheDocument();
    expect(screen.getByText('Outbound Webhooks')).toBeInTheDocument();
  });

  it('parses CSV rows and submits BulkImportModal', async () => {
    const user = userEvent.setup();
    const onImported = jest.fn();
    const onClose = jest.fn();
    const { baseElement } = renderWithProviders(
      <BulkImportModal isOpen={true} onClose={onClose} entity="Lead" onImported={onImported} />
    );
    void baseElement;

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const csvFile = new File(['name,email,companyName\nAsha Rao,asha@acme.com,Acme Corp'], 'leads.csv', {
      type: 'text/csv',
    });
    if (!csvFile.text) {
      (csvFile as any).text = async () => 'name,email,companyName\nAsha Rao,asha@acme.com,Acme Corp';
    }
    await user.upload(fileInput, csvFile);

    expect(await screen.findByText(/Ready to import 1 row/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /import 1 records/i }));
    await waitFor(() => expect(onImported).toHaveBeenCalled());
  });
});
