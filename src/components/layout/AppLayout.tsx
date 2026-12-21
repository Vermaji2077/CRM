import React, { Suspense, lazy, useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopNav } from './TopNav';
import { Modal } from '../common/Modal';
import type { QuickLeadFormValues } from '../leads/QuickLeadModal';
import type { DealFormValues } from '../deals/DealFormModal';
import type { TaskFormValues } from '../tasks/TaskFormModal';
import type { TouchpointFormValues } from '../activities/LogTouchpointModal';

const FloatingAiChatbot = lazy(() =>
  import('../ai/FloatingAiChatbot').then((m) => ({ default: m.FloatingAiChatbot }))
);
const QuickLeadModal = lazy(() =>
  import('../leads/QuickLeadModal').then((m) => ({ default: m.QuickLeadModal }))
);
const DealFormModal = lazy(() =>
  import('../deals/DealFormModal').then((m) => ({ default: m.DealFormModal }))
);
const TaskFormModal = lazy(() =>
  import('../tasks/TaskFormModal').then((m) => ({ default: m.TaskFormModal }))
);
const LogTouchpointModal = lazy(() =>
  import('../activities/LogTouchpointModal').then((m) => ({ default: m.LogTouchpointModal }))
);
import { leadsService } from '../../services/leadsService';
import { dealsService } from '../../services/dealsService';
import { tasksService } from '../../services/tasksService';
import { activitiesService } from '../../services/activitiesService';
import { companiesService } from '../../services/companiesService';
import { contactsService } from '../../services/contactsService';
import { useTeamUsers } from '../../hooks/useTeamUsers';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { resolveAuthenticatedRouteTitle, useDocumentMeta } from '../../hooks/useDocumentMeta';
import { calculatePredictiveLeadScore } from '../../utils/leadScoring';
import { Company, Contact, Deal, Lead } from '../../types';

const QUICK_NAV_SHORTCUTS: Array<{ key: string; label: string; to: string }> = [
  { key: '1', label: 'Dashboard', to: '/dashboard' },
  { key: '2', label: 'Leads', to: '/leads' },
  { key: '3', label: 'Contacts', to: '/contacts' },
  { key: '4', label: 'Companies', to: '/companies' },
  { key: '5', label: 'Deals & Pipeline', to: '/deals' },
  { key: '6', label: 'Tasks', to: '/tasks' },
  { key: '7', label: 'Activities', to: '/activities' },
  { key: '8', label: 'Reports', to: '/reports' },
  { key: '9', label: 'Inbox AI Assistant', to: '/ai-assistant' },
  { key: '0', label: 'Settings', to: '/settings' },
];

export const AppLayout: React.FC = () => {
  const { currentUser, currentOrg, hasPermission } = useAuth();
  const teamUsers = useTeamUsers();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [quickActionType, setQuickActionType] = useState<
    'lead' | 'deal' | 'task' | 'activity' | null
  >(null);

  const [quickRefs, setQuickRefs] = useState<{
    loaded: boolean;
    leads: Lead[];
    contacts: Contact[];
    companies: Company[];
    deals: Deal[];
  }>({ loaded: false, leads: [], contacts: [], companies: [], deals: [] });

  const canManageSettings = hasPermission('settings.manage');
  const canCreateLead = hasPermission('leads.create');
  const visibleShortcuts = QUICK_NAV_SHORTCUTS.filter((s) => {
    if (s.to === '/deals') return hasPermission('deals.read');
    if (s.to === '/leads') return hasPermission('leads.read');
    if (s.to === '/contacts') return hasPermission('contacts.read');
    if (s.to === '/companies') return hasPermission('companies.read');
    if (s.to === '/tasks') return hasPermission('tasks.read');
    if (s.to === '/reports') return hasPermission('reports.read');
    if (s.to === '/settings') return canManageSettings;
    return true;
  });

  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const isFullscreenAiRoute = location.pathname === '/ai-assistant' || location.pathname === '/ai';

  useDocumentMeta({
    title: resolveAuthenticatedRouteTitle(location.pathname),
    robots: 'noindex, nofollow',
  });

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Reset cached entity lookups when active tenant workspace switches
  useEffect(() => {
    setQuickRefs({ loaded: false, leads: [], contacts: [], companies: [], deals: [] });
  }, [currentOrg?.id]);

  // Lazy-load CRM entity references only when a relational quick modal opens
  useEffect(() => {
    if (!quickActionType || quickActionType === 'lead' || quickRefs.loaded) return;
    let active = true;
    Promise.all([
      leadsService.getLeads({ pageSize: 50 }).catch(() => ({ data: [] as Lead[] })),
      contactsService.getContacts({ pageSize: 50 }).catch(() => ({ data: [] as Contact[] })),
      companiesService.getCompanies({ pageSize: 50 }).catch(() => ({ data: [] as Company[] })),
      dealsService.getDeals({}).catch(() => ({ data: [] as Deal[] })),
    ]).then(([l, c, co, d]) => {
      if (!active) return;
      setQuickRefs({
        loaded: true,
        leads: l.data || [],
        contacts: c.data || [],
        companies: co.data || [],
        deals: d.data || [],
      });
    });
    return () => {
      active = false;
    };
  }, [quickActionType, quickRefs.loaded]);

  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const match = visibleShortcuts.find((s) => s.key === e.key);
        if (match) {
          e.preventDefault();
          navigate(match.to);
          return;
        }
        if (e.key.toLowerCase() === 'n' && canCreateLead) {
          e.preventDefault();
          setQuickActionType('lead');
          return;
        }
      }

      if (!isInput && e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [navigate, canManageSettings, canCreateLead]);

  const handleCreateLead = async (values: QuickLeadFormValues) => {
    try {
      const insight = calculatePredictiveLeadScore({
        title: values.title,
        companySize: values.companySize,
        source: values.source,
        status: 'New',
        estimatedValue: values.estimatedValue,
        email: values.email,
        phone: values.phone,
        notes: values.notes,
        lastContactedAt: new Date().toISOString(),
      });

      await leadsService.createLead({
        ...values,
        status: 'New',
        leadScore: insight.score,
        lastContactedAt: new Date().toISOString(),
      });
      showToast(`Lead for ${values.name} created!`);
      setQuickActionType(null);
      navigate('/leads');
    } catch {
      showToast('Failed to create lead', 'error');
    }
  };

  const handleCreateDeal = async (values: DealFormValues) => {
    try {
      await dealsService.createDeal(values);
      showToast(`Deal ${values.name} added to pipeline!`);
      setQuickActionType(null);
      navigate('/deals');
    } catch {
      showToast('Failed to create deal', 'error');
    }
  };

  const handleCreateTask = async (values: TaskFormValues) => {
    try {
      await tasksService.createTask({
        ...values,
        status: 'Pending',
      });
      showToast('New task scheduled!');
      setQuickActionType(null);
      navigate('/tasks');
    } catch {
      showToast('Failed to create task', 'error');
    }
  };

  const handleCreateActivity = async (values: TouchpointFormValues) => {
    try {
      await activitiesService.createActivity({
        title: values.title,
        type: values.type,
        description: values.description || 'Logged via quick actions.',
        performedById: values.performedById,
        performedByName: values.performedByName,
        occurredAt: new Date().toISOString(),
        durationMinutes: values.durationMinutes,
        outcome: values.outcome,
        attendees: values.attendees,
        followUpDate: values.followUpDate,
        relatedEntityId: values.entityId,
        relatedEntityType: values.entityType,
        relatedEntityName: values.entityName,
      });
      showToast('Activity logged successfully!');
      setQuickActionType(null);
      navigate('/activities');
    } catch {
      showToast('Failed to log activity', 'error');
    }
  };

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans safe-bottom">
      {/* Keyboard Skip Navigation Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:bg-blue-600 focus:text-white focus:rounded-lg focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Sidebar (Desktop Fixed + Mobile Slide-over Drawer) */}
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      {/* Top Navigation */}
      <TopNav
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleMobileSidebar={() => setMobileOpen(!mobileOpen)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onQuickAction={(type) => setQuickActionType(type)}
      />

      {/* Main Content Area */}
      <main
        id="main-content"
        tabIndex={-1}
        className={`flex-1 min-w-0 max-w-full overflow-x-hidden transition-[margin] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] pt-16 ml-0 focus:outline-none ${
          collapsed ? 'md:ml-18' : 'md:ml-64'
        }`}
      >
        <div
          className={`p-4 sm:p-5 lg:p-6 xl:px-7 max-w-[2400px] mx-auto w-full min-w-0 ${
            isFullscreenAiRoute ? '' : 'pb-24 sm:pb-24 lg:pb-24'
          }`}
        >
          <div key={currentOrg?.id || 'org_inbox_01'} className="min-w-0 w-full">
            <Outlet />
          </div>
        </div>
      </main>

      <Suspense fallback={null}>
        <FloatingAiChatbot />
      </Suspense>

      {quickActionType === 'lead' && (
        <Suspense fallback={null}>
          <QuickLeadModal
            isOpen={true}
            currentUser={currentUser}
            onClose={() => setQuickActionType(null)}
            onSubmit={handleCreateLead}
          />
        </Suspense>
      )}

      {quickActionType === 'deal' && (
        <Suspense fallback={null}>
          <DealFormModal
            isOpen={true}
            mode="create"
            companies={quickRefs.companies}
            contacts={quickRefs.contacts}
            owners={teamUsers}
            defaultOwner={currentUser}
            onClose={() => setQuickActionType(null)}
            onSubmit={handleCreateDeal}
          />
        </Suspense>
      )}

      {quickActionType === 'task' && (
        <Suspense fallback={null}>
          <TaskFormModal
            isOpen={true}
            mode="create"
            leads={quickRefs.leads}
            contacts={quickRefs.contacts}
            companies={quickRefs.companies}
            deals={quickRefs.deals}
            owners={teamUsers}
            defaultOwner={currentUser}
            onClose={() => setQuickActionType(null)}
            onSubmit={handleCreateTask}
          />
        </Suspense>
      )}

      {quickActionType === 'activity' && (
        <Suspense fallback={null}>
          <LogTouchpointModal
            isOpen={true}
            leads={quickRefs.leads}
            contacts={quickRefs.contacts}
            companies={quickRefs.companies}
            deals={quickRefs.deals}
            currentUser={currentUser}
            onClose={() => setQuickActionType(null)}
            onSubmit={handleCreateActivity}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Cheat-Sheet Modal */}
      <Modal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
        title="Keyboard Quick-Access Shortcuts"
        subtitle="Navigate between CRM modules and create records without leaving your keyboard."
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="font-medium text-slate-700 dark:text-slate-200">Global Cross-CRM Search</span>
              <kbd className="px-2 py-0.5 font-mono text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600">Ctrl/⌘+K or /</kbd>
            </div>
            {canCreateLead && (
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <span className="font-medium text-slate-700 dark:text-slate-200">Quick Add Lead</span>
                <kbd className="px-2 py-0.5 font-mono text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600">Alt+N</kbd>
              </div>
            )}
            {visibleShortcuts.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setIsShortcutsOpen(false);
                  navigate(item.to);
                }}
                className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50 dark:hover:bg-blue-950/30 border border-slate-200 dark:border-slate-700 text-left transition-colors"
              >
                <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
                <kbd className="px-2 py-0.5 font-mono text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600">
                  Alt+{item.key}
                </kbd>
              </button>
            ))}
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setIsShortcutsOpen(false)}
              className="px-4 py-2 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
