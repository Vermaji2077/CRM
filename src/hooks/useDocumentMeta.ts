import { useEffect } from 'react';

interface PageMetaOptions {
  title: string;
  description?: string;
  robots?: string;
  canonical?: string;
}

function upsertMetaTag(name: string, content: string): void {
  let tag = document.head.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.name = name;
    document.head.appendChild(tag);
  }
  tag.content = content;
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = href;
}

export function useDocumentMeta({ title, description, robots, canonical }: PageMetaOptions): void {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = title;
    if (description) upsertMetaTag('description', description);
    if (robots) upsertMetaTag('robots', robots);
    if (canonical) upsertCanonical(canonical);
  }, [title, description, robots, canonical]);
}

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard | Inbox Sales CRM',
  '/leads': 'Leads | Inbox Sales CRM',
  '/contacts': 'Contacts | Inbox Sales CRM',
  '/companies': 'Companies | Inbox Sales CRM',
  '/deals': 'Deals & Pipeline | Inbox Sales CRM',
  '/tasks': 'Tasks | Inbox Sales CRM',
  '/activities': 'Activities & Audit Trail | Inbox Sales CRM',
  '/reports': 'Reports & Analytics | Inbox Sales CRM',
  '/tickets': 'Support Tickets | Inbox Sales CRM',
  '/knowledge': 'Knowledge Base | Inbox Sales CRM',
  '/ai-assistant': 'InboxAI Copilot | Inbox Sales CRM',
  '/ai': 'InboxAI Copilot | Inbox Sales CRM',
  '/admin': 'System Control | Inbox Sales CRM',
  '/settings': 'Settings | Inbox Sales CRM',
};

export function resolveAuthenticatedRouteTitle(pathname: string): string {
  return ROUTE_TITLES[pathname] || 'Workspace | Inbox Sales CRM';
}
