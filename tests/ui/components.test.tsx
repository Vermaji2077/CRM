import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { Users } from 'lucide-react';

// Provide minimal browser globals before importing UI contexts
if (typeof (globalThis as any).localStorage === 'undefined') {
  const s = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => s.get(k) ?? null,
    setItem: (k: string, v: string) => s.set(k, String(v)),
    removeItem: (k: string) => s.delete(k),
    clear: () => s.clear(),
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}

import { LanguageProvider } from '../../src/context/LanguageContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { KpiCard } from '../../src/components/common/KpiCard';
import { StatusBadge } from '../../src/components/common/StatusBadge';
import { PriorityBadge } from '../../src/components/common/PriorityBadge';
import { Pagination } from '../../src/components/common/Pagination';
import { EmptyState } from '../../src/components/common/EmptyState';
import { Avatar } from '../../src/components/common/Avatar';
import { Sidebar } from '../../src/components/layout/Sidebar';
import { FloatingAiChatbot } from '../../src/components/ai/FloatingAiChatbot';
import { ToastProvider } from '../../src/context/ToastContext';
import { AiAssistant } from '../../src/pages/AiAssistant';
import {
  AiScoreIntentBadge,
  AiScoreGauge,
  AiIntentKeyMap,
} from '../../src/components/leads/AiScoreIntentBadge';
import { PageHeader } from '../../src/components/common/PageHeader';
import { FilterToolbar } from '../../src/components/common/FilterToolbar';
import { FormModalFooter } from '../../src/components/common/FormModalFooter';
import { AiMarkdownRenderer } from '../../src/components/ai/AiMarkdownRenderer';

function renderWithProviders(element: React.ReactElement): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>{element}</AuthProvider>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('UI Component, Render & Accessibility Tests', () => {
  it('renders KpiCard with title, value, positive delta, and dark-mode contrast classes', () => {
    const html = renderWithProviders(
      <KpiCard title="Active Pipeline" value="₹42.8L" change={18.4} icon={Users} />
    );
    assert.ok(html.includes('Active Pipeline'));
    assert.ok(html.includes('₹42.8L'));
    assert.ok(html.includes('18.4%'));
    assert.ok(html.includes('dark:bg-slate-900'));
  });

  it('renders StatusBadge & PriorityBadge across workflow states cleanly', () => {
    const wonHtml = renderWithProviders(<StatusBadge status="Won" />);
    const negHtml = renderWithProviders(<StatusBadge status="Negotiation" />);
    const urgentHtml = renderWithProviders(<PriorityBadge priority="Urgent" />);

    assert.ok(wonHtml.includes('Won'));
    assert.ok(negHtml.includes('Negotiation'));
    assert.ok(urgentHtml.includes('Urgent'));
  });

  it('renders Pagination with accessible aria-labels and disables Prev/Next bounds properly', () => {
    const firstPageHtml = renderWithProviders(
      <Pagination
        currentPage={1}
        totalItems={35}
        pageSize={10}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />
    );
    assert.ok(firstPageHtml.includes('aria-label="Rows per page"'));
    assert.ok(firstPageHtml.includes('aria-label="Previous"'));
    assert.ok(firstPageHtml.includes('aria-label="Next"'));
    assert.ok(firstPageHtml.includes('disabled=""'));
    assert.ok(firstPageHtml.includes('Page 1 of 4'));
  });

  it('escapes HTML payloads safely inside EmptyState and computes Avatar initials', () => {
    const xssTitle = '<script>alert(1)</script>';
    const emptyHtml = renderWithProviders(
      <EmptyState title={xssTitle} description="Try adjusting search filters" actionLabel="Reset Filters" onAction={() => {}} />
    );
    assert.equal(emptyHtml.includes('<script>alert(1)</script>'), false);
    assert.ok(emptyHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(emptyHtml.includes('Reset Filters'));

    const avatarHtml = renderWithProviders(<Avatar name="Tejas Chauhan" />);
    assert.ok(avatarHtml.includes('TC'));
  });

  it('renders Sidebar with accessible navigation landmarks and mobile drawer controls', () => {
    const html = renderWithProviders(
      <Sidebar collapsed={false} setCollapsed={() => {}} mobileOpen={false} setMobileOpen={() => {}} />
    );
    assert.ok(html.includes('id="app-sidebar"'));
    assert.ok(html.includes('aria-label="Primary Navigation"'));
    assert.ok(html.includes('aria-label="Close navigation menu"'));
    assert.ok(html.includes('href="/dashboard"'));
    assert.ok(html.includes('href="/leads"'));
    assert.ok(html.includes('href="/deals"'));
    assert.equal(html.includes('href="/ai-assistant"'), false);

    const floatingChatbotHtml = renderWithProviders(<FloatingAiChatbot />);
    assert.ok(floatingChatbotHtml.includes('id="btn-floating-ai-chatbot"'));
    assert.ok(floatingChatbotHtml.includes('Need any help?'));
  });

  it('renders AiAssistant page cleanly without TDZ or runtime initialization errors', () => {
    const html = renderWithProviders(<AiAssistant />);
    assert.ok(html.includes('Inbox AI Assistant'));
    assert.ok(html.includes('Summarize Hot Leads'));
    assert.equal(html.includes('Something went wrong'), false);
  });

  it('renders AiScoreIntentBadge and AiScoreGauge cleanly across intent tiers', () => {
    const highHtml = renderWithProviders(
      <AiScoreIntentBadge score={91} onClick={() => {}} />
    );
    const medHtml = renderWithProviders(<AiScoreIntentBadge score={64} size="sm" />);
    const lowHtml = renderWithProviders(<AiScoreIntentBadge score={25} />);
    const gaugeHtml = renderWithProviders(<AiScoreGauge score={88} />);
    const keyMapHtml = renderWithProviders(<AiIntentKeyMap />);

    assert.ok(highHtml.includes('91%'));
    assert.ok(highHtml.includes('bg-emerald-50'));
    assert.equal(highHtml.includes('>High Intent<'), false);
    assert.ok(highHtml.includes('whitespace-nowrap'));
    assert.ok(highHtml.includes('<button'));
    assert.equal(highHtml.includes('w-7 h-1.5'), false);
    assert.ok(medHtml.includes('64%'));
    assert.ok(medHtml.includes('bg-amber-50'));
    assert.equal(medHtml.includes('>Medium Intent<'), false);
    assert.ok(lowHtml.includes('25%'));
    assert.ok(lowHtml.includes('bg-slate-100'));
    assert.equal(lowHtml.includes('>Low Intent<'), false);
    assert.ok(gaugeHtml.includes('88'));
    assert.ok(gaugeHtml.includes('/100'));
    assert.ok(keyMapHtml.includes('80%–100%'));
    assert.ok(keyMapHtml.includes('50%–79%'));
    assert.ok(keyMapHtml.includes('0%–49%'));
  });

  it('renders shared PageHeader, FilterToolbar, and FormModalFooter primitives cleanly', () => {
    const headerHtml = renderWithProviders(
      <PageHeader
        title="Accounts Directory"
        subtitle="Manage corporate entities"
        count={12}
        countLabel="accounts"
        actions={<button type="button">Add Account</button>}
      />
    );
    assert.ok(headerHtml.includes('Accounts Directory'));
    assert.ok(headerHtml.includes('12 accounts'));
    assert.ok(headerHtml.includes('Add Account'));

    const toolbarHtml = renderWithProviders(
      <FilterToolbar
        search=""
        onSearchChange={() => {}}
        searchScope="lead"
        searchPlaceholder="Search records..."
        onRefresh={() => {}}
        filters={<select aria-label="Status"><option>All</option></select>}
      />
    );
    assert.ok(toolbarHtml.includes('Search records...'));
    assert.ok(toolbarHtml.includes('Refresh list'));

    const footerHtml = renderWithProviders(
      <FormModalFooter
        onCancel={() => {}}
        submitLabel="Save Record"
        submittingLabel="Saving..."
        submitting={false}
        variant="emerald"
      />
    );
    assert.ok(footerHtml.includes('Cancel'));
    assert.ok(footerHtml.includes('Save Record'));
    assert.ok(footerHtml.includes('bg-emerald-600'));
  });

  it('renders GitHub-Flavored Markdown tables cleanly in AiMarkdownRenderer', () => {
    const tableMarkdown = [
      '### Pipeline Summary',
      '',
      '| Deal | Stage | Value |',
      '| :--- | :---: | ---: |',
      '| **Cloud Core** | Negotiation | ₹12,00,000 |',
      '| Apex Suite | Proposal | ₹4,50,000 |',
    ].join('\n');

    const html = renderToStaticMarkup(<AiMarkdownRenderer text={tableMarkdown} />);
    assert.ok(html.includes('<table'));
    assert.ok(html.includes('<thead'));
    assert.ok(html.includes('<tbody'));
    assert.ok(html.includes('<th'));
    assert.ok(html.includes('<td'));
    assert.ok(html.includes('Cloud Core'));
    assert.ok(html.includes('Negotiation'));
    assert.ok(html.includes('₹12,00,000'));
  });
});
