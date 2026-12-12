import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import '@testing-library/jest-dom/jest-globals';
import React from 'react';
import { render, screen, waitFor, act, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { LanguageProvider } from '../../src/context/LanguageContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { ToastProvider } from '../../src/context/ToastContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { AiMarkdownRenderer } from '../../src/components/ai/AiMarkdownRenderer';
import { FloatingAiChatbot } from '../../src/components/ai/FloatingAiChatbot';
import { AiAssistant } from '../../src/pages/AiAssistant';
import { LeadFormModal } from '../../src/components/leads/LeadFormModal';
import {
  AiIntentKeyMap,
  AiScoreGauge,
  AiScoreIntentBadge,
} from '../../src/components/leads/AiScoreIntentBadge';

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

describe('Component Suite: Lead Forms, AI Intent Badges, Markdown Tables & AI Copilot Page', () => {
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

  it('renders AiScoreIntentBadge, AiScoreGauge, and AiIntentKeyMap across High/Medium/Low tiers', async () => {
    renderWithProviders(
      <div>
        <AiScoreIntentBadge score={92} />
        <AiScoreIntentBadge score={64} />
        <AiScoreIntentBadge score={28} />
        <AiScoreGauge score={88} />
        <AiIntentKeyMap />
      </div>
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.getByTitle('AI Score 92/100 (High Intent)')).toBeInTheDocument();
    expect(screen.getByTitle('AI Score 64/100 (Medium Intent)')).toBeInTheDocument();
    expect(screen.getByTitle('AI Score 28/100 (Low Intent)')).toBeInTheDocument();
    expect(screen.getByLabelText('Predictive score 88 out of 100')).toBeInTheDocument();
    expect(screen.getByText(/80%–100%/)).toBeInTheDocument();
    expect(screen.getByText(/50%–79%/)).toBeInTheDocument();
    expect(screen.getByText(/0%–49%/)).toBeInTheDocument();
  });

  it('renders complex Markdown tables (escaped pipes, blockquotes, dividers, inline formatting) cleanly', () => {
    const complexMd = [
      '### Account Comparison',
      '> Grounded in live CRM records',
      '',
      '| Account | Contact \\| Role | Pipeline |',
      '| :--- | :---: | ---: |',
      '| **Vertex** | `CTO` | ₹12,00,000 |',
      '| Apollo | VP Sales | ₹5,50,000 |',
      '',
      '---',
      '- Priority follow-up scheduled',
    ].join('\n');

    const { container } = render(<AiMarkdownRenderer text={complexMd} />);
    expect(container.querySelector('table')).toBeInTheDocument();
    expect(container.querySelector('blockquote')).toBeInTheDocument();
    expect(container.querySelector('hr')).toBeInTheDocument();
    expect(screen.getByText('Contact | Role')).toBeInTheDocument();
    expect(screen.getByText('CTO')).toBeInTheDocument();
    expect(screen.getByText('₹12,00,000')).toHaveClass('text-right');
  });

  it('calculates predicted score in LeadFormModal and submits sanitized payload', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn<(...args: any[]) => Promise<void>>(async () => {});
    const onClose = jest.fn();

    renderWithProviders(
      <LeadFormModal isOpen={true} onClose={onClose} onSubmit={onSubmit} />
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    await user.type(screen.getByPlaceholderText('e.g. Vikram Patel'), 'Rohan  Deshmukh');
    await user.type(screen.getByPlaceholderText('e.g. Solaris Cloud Systems'), 'Nimbus Cloud');
    await user.type(screen.getByPlaceholderText('e.g. VP Engineering / Director / Manager'), 'CTO');
    await user.type(screen.getByPlaceholderText('vikram@solaris.io'), 'rohan@nimbus.io');
    await user.type(screen.getByPlaceholderText('+91 98200 12345'), '+91 98200 55443');

    await user.click(screen.getByRole('button', { name: /save lead/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const [submittedValues, predictedScore] = onSubmit.mock.calls[0] as [any, number];
    expect(submittedValues.name).toBe('Rohan Deshmukh');
    expect(submittedValues.email).toBe('rohan@nimbus.io');
    expect(predictedScore).toBeGreaterThanOrEqual(50);
  });

  it('executes InboxAI quick chip in AiAssistant and renders returned table inside chat UI', async () => {
    const user = userEvent.setup();

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/ai/providers')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: [
              { id: 'openai/gpt-oss-120b', label: 'Groq — GPT-OSS 120B', model: 'openai/gpt-oss-120b', configured: true },
            ],
          }),
        };
      }
      if (url.includes('/api/ai/chat')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              id: 'ai_tbl_1',
              sender: 'assistant',
              provider: 'groq:openai/gpt-oss-120b',
              timestamp: '10:00 AM',
              text: [
                '### Top Hot Leads',
                '',
                '| Lead | Company | Score |',
                '| :--- | :--- | ---: |',
                '| **Aarav Mehta** | Vertex Labs | 94/100 |',
              ].join('\n'),
              suggestedActions: ['Pipeline Health Audit'],
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ success: true, data: [] }),
      };
    }) as unknown as typeof fetch;

    const { container } = renderWithProviders(<AiAssistant />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByText('Inbox AI Assistant')).toBeInTheDocument();

    const quickChip = screen.getAllByRole('button', { name: /summarize hot leads/i })[0];
    await user.click(quickChip);

    await waitFor(() => expect(container.querySelector('table')).toBeInTheDocument());
    expect(screen.getByText('Aarav Mehta')).toBeInTheDocument();
    expect(screen.getByText('Vertex Labs')).toBeInTheDocument();
  });

  it('opens FloatingAiChatbot dialog on click and renders AI Markdown responses', async () => {
    const user = userEvent.setup();

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/ai/chat')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              id: 'floating_tbl_1',
              sender: 'assistant',
              provider: 'groq:openai/gpt-oss-120b',
              timestamp: '10:05 AM',
              text: '| Lead | Company | Score |\n| :--- | :--- | ---: |\n| **Priya Nair** | NovaGrid | 92/100 |',
              suggestedActions: ['Pipeline Health Audit'],
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ success: true, data: [] }),
      };
    }) as unknown as typeof fetch;

    const { container } = renderWithProviders(<FloatingAiChatbot />);

    expect(screen.getByText('Need any help?')).toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: /open ai chatbot/i });
    await user.click(trigger);

    expect(await screen.findByRole('dialog', { name: /inboxai chatbot/i })).toBeInTheDocument();
    expect(screen.getByText(/InboxAI Copilot/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /summarize hot leads/i }));

    await waitFor(() => expect(container.querySelector('table')).toBeInTheDocument());
    expect(screen.getByText('Priya Nair')).toBeInTheDocument();
    expect(screen.getByText('NovaGrid')).toBeInTheDocument();
  });

  it('uploads a document in FloatingAiChatbot, extracts CRM data, and executes Create Lead next step', async () => {
    const user = userEvent.setup();
    let leadCreateCalls = 0;

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/ai/analyze-document')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              id: 'doc_res_1',
              sender: 'assistant',
              provider: 'groq:openai/gpt-oss-120b',
              timestamp: '10:15 AM',
              text: '| Recognized Field | Extracted Value |\n| :--- | :--- |\n| **Contact / Lead Name** | Rhea Kapoor |',
              extractedData: {
                documentType: 'Inquiry Email',
                confidence: 'High',
                lead: {
                  name: 'Rhea Kapoor',
                  companyName: 'Cobalt Cloud',
                  email: 'rhea@cobaltcloud.in',
                  phone: '+91 98200 11223',
                  source: 'Email',
                  estimatedValue: 500000,
                },
                deal: {
                  name: 'Cobalt Cloud — Enterprise License',
                  companyName: 'Cobalt Cloud',
                  value: 500000,
                  stage: 'Qualified',
                },
                task: {
                  title: 'Follow up with Rhea Kapoor',
                  priority: 'High',
                },
              },
            },
          }),
        };
      }
      if (url.includes('/api/leads') && init?.method === 'POST') {
        leadCreateCalls += 1;
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              id: 'ld_uploaded_1',
              name: 'Rhea Kapoor',
              companyName: 'Cobalt Cloud',
              email: 'rhea@cobaltcloud.in',
              phone: '+91 98200 11223',
              source: 'Email',
              status: 'Qualified',
              leadScore: 84,
              estimatedValue: 500000,
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ success: true, data: [] }),
      };
    }) as unknown as typeof fetch;

    const { container } = renderWithProviders(<FloatingAiChatbot />);
    await user.click(screen.getByRole('button', { name: /open ai chatbot/i }));

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();

    const docFile = new File(
      ['Name: Rhea Kapoor\nCompany: Cobalt Cloud\nEmail: rhea@cobaltcloud.in\nPhone: +91 98200 11223'],
      'inquiry.txt',
      { type: 'text/plain' }
    );
    await user.upload(fileInput, docFile);

    expect(await screen.findByText('inquiry.txt')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /send/i }));

    expect(await screen.findByText('Rhea Kapoor')).toBeInTheDocument();
    const createLeadBtn = await screen.findByRole('button', { name: /create lead/i });
    await user.click(createLeadBtn);

    await waitFor(() => expect(leadCreateCalls).toBe(1));
    expect((await screen.findAllByText(/Lead Saved/i)).length).toBeGreaterThanOrEqual(1);
  });

  it('executes all CRM steps (Lead, Contact, Deal, Task) cleanly when clicking Execute All Steps', async () => {
    const user = userEvent.setup();
    const createdEndpoints: string[] = [];

    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('/api/ai/analyze-document')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              id: 'doc_res_all_1',
              sender: 'assistant',
              provider: 'groq:openai/gpt-oss-120b',
              timestamp: '10:20 AM',
              text: '| Recognized Field | Extracted Value |\n| :--- | :--- |\n| **Contact / Lead Name** | Kiran Deshpande |',
              extractedData: {
                documentType: 'Business Card',
                confidence: 'High',
                lead: {
                  name: 'Kiran Deshpande',
                  companyName: 'Meridian Cloud',
                  email: 'kiran@meridiancloud.in',
                  phone: '+91 98201 55432',
                  source: 'Event',
                  estimatedValue: 1250000,
                },
                deal: {
                  name: 'Meridian Cloud — Renewal',
                  companyName: 'Meridian Cloud',
                  value: 1250000,
                  stage: 'Proposal',
                },
                task: {
                  title: 'Schedule demo with Kiran Deshpande',
                  priority: 'High',
                },
              },
            },
          }),
        };
      }

      if (method === 'POST' && url.includes('/api/companies')) {
        createdEndpoints.push('company');
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ success: true, data: { id: 'comp_new_1', name: 'Meridian Cloud' } }),
        };
      }
      if (method === 'POST' && url.includes('/api/leads')) {
        createdEndpoints.push('lead');
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ success: true, data: { id: 'ld_new_1', name: 'Kiran Deshpande' } }),
        };
      }
      if (method === 'POST' && url.includes('/api/contacts')) {
        createdEndpoints.push('contact');
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ success: true, data: { id: 'cnt_new_1', name: 'Kiran Deshpande' } }),
        };
      }
      if (method === 'POST' && url.includes('/api/deals')) {
        createdEndpoints.push('deal');
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ success: true, data: { id: 'dl_new_1', name: 'Meridian Cloud — Renewal' } }),
        };
      }
      if (method === 'POST' && url.includes('/api/tasks')) {
        createdEndpoints.push('task');
        return {
          ok: true,
          status: 201,
          headers: { get: () => 'application/json' },
          json: async () => ({ success: true, data: { id: 'tsk_new_1', title: 'Schedule demo with Kiran Deshpande' } }),
        };
      }

      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ success: true, data: [] }),
      };
    }) as unknown as typeof fetch;

    const { container } = renderWithProviders(<FloatingAiChatbot />);
    await user.click(screen.getByRole('button', { name: /open ai chatbot/i }));

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const docFile = new File(['Kiran Deshpande'], 'card.txt', { type: 'text/plain' });
    await user.upload(fileInput, docFile);
    await user.click(screen.getByRole('button', { name: /send/i }));

    const execAllBtn = await screen.findByRole('button', { name: /execute all steps/i });
    await user.click(execAllBtn);

    await waitFor(() => {
      expect(createdEndpoints).toEqual(['lead', 'company', 'contact', 'deal', 'task']);
    });
    expect(
      (await screen.findAllByText(/Saved to CRM: Lead, Contact, Deal, Task/i)).length
    ).toBeGreaterThanOrEqual(1);
  });
});
