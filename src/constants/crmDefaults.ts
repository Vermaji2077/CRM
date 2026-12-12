import { Organization, Permission, Role } from '../types';

export const DEFAULT_ORGANIZATIONS: Organization[] = [
  {
    id: 'org_inbox_01',
    name: 'Inbox Infotech Pvt. Ltd.',
    industry: 'Enterprise Software & IT Solutions',
    currency: 'INR',
    currencySymbol: '₹',
    timezone: 'Asia/Kolkata (IST +5:30)',
    plan: 'Enterprise',
    createdAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'org_apex_02',
    name: 'Apex Industrial Dynamics',
    industry: 'Manufacturing & Distribution',
    currency: 'USD',
    currencySymbol: '$',
    timezone: 'America/New_York (EST -5:00)',
    plan: 'Professional',
    createdAt: '2025-02-15T00:00:00Z',
  },
  {
    id: 'org_starlight_03',
    name: 'Starlight Ventures Ltd',
    industry: 'Financial & Capital Management',
    currency: 'EUR',
    currencySymbol: '€',
    timezone: 'Europe/London (GMT +0:00)',
    plan: 'Enterprise',
    createdAt: '2025-03-01T00:00:00Z',
  },
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  'Super Admin': [
    'leads.read', 'leads.create', 'leads.update', 'leads.delete',
    'deals.read', 'deals.create', 'deals.update', 'deals.delete',
    'contacts.read', 'contacts.create', 'contacts.update', 'contacts.delete',
    'companies.read', 'companies.create', 'companies.update', 'companies.delete',
    'tasks.read', 'tasks.create', 'tasks.update', 'tasks.delete',
    'reports.read', 'reports.export', 'users.manage', 'settings.manage',
  ],
  Admin: [
    'leads.read', 'leads.create', 'leads.update', 'leads.delete',
    'deals.read', 'deals.create', 'deals.update', 'deals.delete',
    'contacts.read', 'contacts.create', 'contacts.update', 'contacts.delete',
    'companies.read', 'companies.create', 'companies.update', 'companies.delete',
    'tasks.read', 'tasks.create', 'tasks.update', 'tasks.delete',
    'reports.read', 'reports.export', 'users.manage', 'settings.manage',
  ],
  Manager: [
    'leads.read', 'leads.create',
    'deals.read', 'deals.create',
    'contacts.read', 'contacts.create',
    'companies.read', 'companies.create',
    'tasks.read', 'tasks.create', 'tasks.update', 'tasks.delete',
    'reports.read', 'reports.export',
  ],
  Sales: [
    'leads.read', 'leads.create',
    'deals.read', 'deals.create',
    'contacts.read', 'contacts.create',
    'companies.read', 'companies.create',
    'tasks.read', 'tasks.create', 'tasks.update',
    'reports.read',
  ],
  Viewer: [
    'leads.read',
    'deals.read',
    'contacts.read',
    'companies.read',
    'tasks.read',
    'reports.read',
  ],
};
