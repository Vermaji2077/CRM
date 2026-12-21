import React from 'react';

const RBAC_ROWS = [
  { role: 'Super Admin', scope: 'All organizations', access: 'Full workspace administration, user lifecycle, organization switching, exports, AI limits, and audit logs.' },
  { role: 'Admin', scope: 'Home organization', access: 'Full CRM management, team role/status governance, AI daily limits and cost controls, exports, and audit stream.' },
  { role: 'Manager', scope: 'Home organization', access: 'Team pipeline oversight, deal stage movement, task assignment, and ticket triage without deleting users or organizations.' },
  { role: 'Sales', scope: 'Assigned records', access: 'Create and update owned leads, contacts, companies, deals, and tasks; read-only reports and knowledge base.' },
  { role: 'Support Executive', scope: 'Support workspace', access: 'Create, classify, escalate, and resolve SLA-tracked tickets and publish knowledge base articles.' },
  { role: 'Marketing Executive', scope: 'Growth workspace', access: 'Manage prospect leads and contacts and inspect campaign-relevant reporting metrics.' },
  { role: 'Viewer', scope: 'Read-only access', access: 'View dashboards, forecasts, and reports with zero create, edit, delete, or AI form-fill privileges.' },
];

const FAQ_ITEMS = [
  {
    q: 'What is Inbox Sales CRM?',
    a: 'Inbox Sales CRM is an enterprise B2B Sales CRM and revenue intelligence platform built by Inbox Infotech Pvt. Ltd. to manage leads, contacts, companies, deals, tasks, support tickets, knowledge bases, and executive analytics in a single multi-tenant workspace.',
  },
  {
    q: 'How do users access Inbox Sales CRM?',
    a: 'Authorized Staff and Administrators sign in at crm.inbox-infotech.com/login using organization-issued credentials governed by 7-tier role-based access control (RBAC). Public self-registration can be disabled in production so only administrators provision workspace accounts.',
  },
  {
    q: 'Which languages does Inbox Sales CRM support?',
    a: 'The Inbox Sales CRM interface supports English (en), German (de), and Dutch (nl), alongside multilingual AI assistant capabilities for international sales and customer support teams.',
  },
  {
    q: 'How are AI chatbot usage and costs controlled?',
    a: 'Administrators configure daily organization limits, default per-user daily limits, custom user overrides, cycle budgets, and USD-to-INR pricing inside System Control. Pre-flight token checks block replies before exceeding remaining quotas so conversations never cut off mid-message.',
  },
  {
    q: 'Can individual sales users modify another representative’s deals?',
    a: 'No. Row-level ownership enforcement restricts individual contributor roles such as Sales to modifying only their assigned records, while Managers and Administrators retain organization-wide oversight.',
  },
];

export const LoginProductOverview: React.FC = () => (
  <section
    aria-label="About Inbox Sales CRM"
    className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-12 text-slate-700 dark:text-slate-300"
  >
    <div className="border-t border-slate-200 dark:border-slate-800 pt-8 space-y-8 text-sm leading-relaxed">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            By <strong className="text-slate-700 dark:text-slate-200">Inbox Infotech Pvt. Ltd. Product &amp; Security Team</strong>
          </span>
          <span>
            Last updated: <time dateTime="2026-12-21">December 21, 2026</time>
          </span>
        </div>

        <nav aria-label="Product overview sections" className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-blue-600 dark:text-blue-400">
          <a href="#about" className="hover:underline">About</a>
          <a href="#modules" className="hover:underline">Modules</a>
          <a href="#onboarding" className="hover:underline">Access Steps</a>
          <a href="#roles" className="hover:underline">RBAC Matrix</a>
          <a href="#security" className="hover:underline">Security</a>
          <a href="#faq" className="hover:underline">FAQ</a>
          <a href="#contact" className="hover:underline">Contact</a>
        </nav>

        <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200">
          Inbox Sales CRM is an enterprise B2B sales management and revenue intelligence platform built by Inbox Infotech Pvt. Ltd. It unifies lead qualification, account hierarchies, pipeline velocity tracking, SLA-governed support tickets, knowledge bases, and role-aware AI assistance inside one multi-tenant workspace designed for revenue, operations, and leadership teams.
        </p>
      </header>

      <article id="about" className="space-y-2.5">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">What is Inbox Sales CRM?</h2>
        <p>
          Inbox Sales CRM is a centralized revenue workspace that replaces fragmented spreadsheets and disconnected inbox threads with a single relational system. Every customer interaction connects directly across leads, contacts, corporate accounts, opportunities, scheduled tasks, and support requests so teams always share current pipeline visibility without duplicating data entry.
        </p>
        <p>
          The platform supports multi-tenant organization separation, allowing leadership to isolate customer records per business unit while preserving standardized reporting, workflow controls, and audit trails. Organizations operating across regions can switch between English, German, and Dutch interfaces while keeping permissions strictly enforced at every API endpoint.
        </p>
      </article>

      <article id="modules" className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Which CRM modules and AI features are included?
        </h2>
        <p>
          Inbox Sales CRM ships with integrated operational modules covering the entire revenue lifecycle from initial prospect capture through post-sale customer support. Automated backend scoring and forecasting layer intelligence directly onto live CRM records so managers and representatives prioritize high-yield opportunities using verified historical signals.
        </p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm list-disc pl-5">
          <li><strong>Leads &amp; AI Scoring:</strong> Capture prospects, filter by score or source, and convert qualified leads into linked companies, contacts, and deals in one step.</li>
          <li><strong>Contacts &amp; Companies:</strong> Maintain B2B corporate account hierarchies, stakeholder profiles, deal rollups, and AI-computed account scores.</li>
          <li><strong>Deals &amp; Pipeline Velocity:</strong> Move opportunities across New, Qualified, Proposal, Negotiation, Won, and Lost stages with probability and close-date tracking.</li>
          <li><strong>Revenue Intelligence:</strong> Forecast weighted vs. AI-adjusted revenue, flag stalled deals, detect churn risk, and surface next-best actions.</li>
          <li><strong>Tasks &amp; Activities Trail:</strong> Schedule prioritized follow-ups, toggle completions, and log calls, emails, meetings, and demos chronologically.</li>
          <li><strong>Support Tickets &amp; Knowledge Base:</strong> Track SLA tiers (Urgent 2h, High 8h, Medium 24h, Low 72h), escalations, and searchable internal documentation.</li>
          <li><strong>InboxAI Copilot:</strong> Run pipeline audits, risk summaries, email drafts, and document extraction strictly scoped to CRM data and user role permissions.</li>
          <li><strong>Executive Reports &amp; Exports:</strong> Review KPI dashboards, quota attainment, and conversion funnels with spreadsheet-safe CSV and JSON exports.</li>
        </ul>
      </article>

      <article id="onboarding" className="space-y-2.5">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          How do teams sign in and start using the workspace?
        </h2>
        <p>
          Teams onboard into Inbox Sales CRM through administrator-controlled workspace provisioning rather than open public access. Separating the Administrator Portal and Staff Workspace login tabs keeps privileged management workflows clearly distinct from daily sales execution while authenticating every session securely with HTTP-only cookies.
        </p>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm">
          <li><strong>Receive workspace credentials:</strong> A Super Admin or Admin creates your account in System Control and assigns your organization and RBAC role.</li>
          <li><strong>Select the correct sign-in tab:</strong> Use the <em>Staff</em> tab for Sales, Manager, Support, Marketing, or Viewer accounts, or the <em>Admin</em> tab for Administrators.</li>
          <li><strong>Authenticate and verify permissions:</strong> Sessions issue revocable HTTP-only cookies scoped strictly to your organization and assigned role.</li>
          <li><strong>Work from your role workspace:</strong> Access dashboards, pipeline views, tickets, reports, and InboxAI Copilot within your daily token allowance.</li>
        </ol>
      </article>

      <article id="roles" className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          How does role-based access control work across the 7 CRM roles?
        </h2>
        <p>
          Inbox Sales CRM enforces 7-tier role-based access control on every backend route rather than relying on hidden frontend buttons. Individual contributor roles are additionally protected by row-level ownership checks so representatives only modify records assigned to them, while Viewer accounts remain strictly read-only across every module.
        </p>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">Role</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Data Scope</th>
                <th className="py-2.5 px-3">Primary Permissions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {RBAC_ROWS.map((row) => (
                <tr key={row.role}>
                  <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">{row.role}</td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">{row.scope}</td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{row.access}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      <article id="security" className="space-y-2.5">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          How does Inbox Sales CRM protect enterprise data and AI workflows?
        </h2>
        <p>
          Security controls operate at the transport, session, authorization, file-parsing, and AI-governance layers. Sessions use HTTP-only cookies with SameSite protections, server-side token revocation on logout or role updates, CSRF origin verification, strict CORS rules, rate limiting, formula-safe CSV exports, and upload signature validation to block spoofed executables and archive bombs.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Security and web-standards references:{' '}
          <a href="https://cheatsheetseries.owasp.org/" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">OWASP Cheat Sheet Series</a>
          {' • '}
          <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">MDN Content Security Policy</a>
          {' • '}
          <a href="https://www.w3.org/TR/WCAG22/" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">W3C WCAG 2.2</a>
          {' • '}
          <a href="https://schema.org/SoftwareApplication" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">Schema.org SoftwareApplication</a>
        </p>
      </article>

      <article id="faq" className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Frequently Asked Questions</h2>
        <dl className="space-y-3">
          {FAQ_ITEMS.map((item) => (
            <div key={item.q} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <dt className="font-semibold text-slate-900 dark:text-white">{item.q}</dt>
              <dd className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">{item.a}</dd>
            </div>
          ))}
        </dl>
      </article>

      <article id="contact" className="space-y-2">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Where can teams get access or technical support?
        </h2>
        <p>
          Access requests, password resets, role adjustments, and AI daily token limit increases are handled directly by your organization’s assigned CRM Administrator inside System Control. Machine-readable product references are published at{' '}
          <a href="/llms.txt" className="text-blue-600 dark:text-blue-400 hover:underline">/llms.txt</a>,{' '}
          <a href="/llms-full.txt" className="text-blue-600 dark:text-blue-400 hover:underline">/llms-full.txt</a>, and{' '}
          <a href="/sitemap.xml" className="text-blue-600 dark:text-blue-400 hover:underline">/sitemap.xml</a>.
        </p>
      </article>
    </div>
  </section>
);
