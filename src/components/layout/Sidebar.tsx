import React, { useState, useEffect, useCallback, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Contact,
  Building2,
  Kanban,
  CheckSquare,
  History,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Shield,
  ShieldAlert,
  LogOut,
  X,
  LifeBuoy,
  BookOpen,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { authService } from '../../services/authService';
import { useLanguage } from '../../context/LanguageContext';
import { Avatar } from '../common/Avatar';
import { InboxLogo } from '../common/InboxLogo';
import { reportsService } from '../../services/reportsService';
import { prefetchRoute } from '../../utils/routePrefetch';

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
}) => {
  const {
    currentUser,
    currentOrg,
    organizations,
    role,
    hasPermission,
    switchOrganization,
    logout,
  } = useAuth();
  const { t, tRole } = useLanguage();
  const navigate = useNavigate();

  const isSuperAdmin = role === 'Super Admin';
  const isAdmin = isSuperAdmin || role === 'Admin';
  const canManageSettings = hasPermission('settings.manage');
  const canSwitchOrg = role === 'Super Admin' && organizations.length > 1;
  const showFull = !collapsed || mobileOpen;

  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    const onWheel = (e: WheelEvent) => {
      const nav = navRef.current;
      if (!nav || !nav.contains(e.target as Node)) {
        e.preventDefault();
        return;
      }
      const { scrollTop, scrollHeight, clientHeight } = nav;
      const atTop = scrollTop <= 0 && e.deltaY < 0;
      const atBottom = scrollTop + clientHeight >= scrollHeight - 1 && e.deltaY > 0;
      if (scrollHeight <= clientHeight || atTop || atBottom) {
        e.preventDefault();
      }
    };
    aside.addEventListener('wheel', onWheel, { passive: false });
    return () => aside.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setShowAccountMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAccountMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleLogout = async () => {
    setShowAccountMenu(false);
    setMobileOpen(false);
    await logout();
    navigate('/login');
  };

  const [counts, setCounts] = useState({
    leads: 0,
    contacts: 0,
    companies: 0,
    deals: 0,
    tasks: 0,
    activities: 0,
    tickets: 0,
    marketing: 0,
    knowledge: 0,
    workflows: 0,
  });
  const [pendingRegCount, setPendingRegCount] = useState(0);

  const refreshCounts = useCallback(async () => {
    try {
      const [nextCounts, regCount] = await Promise.all([
        reportsService.getNavCounts(),
        isSuperAdmin ? authService.getPendingRegistrationCount() : Promise.resolve(0),
      ]);
      setCounts(nextCounts);
      setPendingRegCount(regCount);
    } catch {
      // Keep current counts on transient errors
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    refreshCounts();

    const handleDataChange = () => {
      refreshCounts();
    };
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'inbox_crm_active_org_v1' || e.key === 'inbox_crm_sync_tick_v1') {
        refreshCounts();
      }
    };

    window.addEventListener('crm-data-changed', handleDataChange);
    window.addEventListener('inbox:registration-requests-updated', handleDataChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('crm-data-changed', handleDataChange);
      window.removeEventListener('inbox:registration-requests-updated', handleDataChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [currentOrg, refreshCounts]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [mobileOpen, setMobileOpen]);

  const navItems = [
    { to: '/dashboard', label: t('nav.dashboard', 'Dashboard'), icon: LayoutDashboard },
    ...(hasPermission('leads.read')
      ? [{ to: '/leads', label: t('nav.leads', 'Leads'), icon: Users, badge: String(counts.leads) }]
      : []),
    ...(hasPermission('contacts.read')
      ? [{ to: '/contacts', label: t('nav.contacts', 'Contacts'), icon: Contact, badge: String(counts.contacts) }]
      : []),
    ...(hasPermission('companies.read')
      ? [{ to: '/companies', label: t('nav.companies', 'Companies'), icon: Building2, badge: String(counts.companies) }]
      : []),
    ...(hasPermission('deals.read')
      ? [{ to: '/deals', label: t('nav.deals', 'Deals & Pipeline'), icon: Kanban, badge: String(counts.deals) }]
      : []),
    ...(hasPermission('tasks.read')
      ? [{ to: '/tasks', label: t('nav.tasks', 'Tasks'), icon: CheckSquare, badge: String(counts.tasks) }]
      : []),
    { to: '/activities', label: t('nav.activities', 'Activities'), icon: History, badge: String(counts.activities) },
    ...(hasPermission('tickets.read')
      ? [{ to: '/tickets', label: t('nav.tickets', 'Support Tickets'), icon: LifeBuoy, badge: String(counts.tickets) }]
      : []),
    ...(hasPermission('kb.read')
      ? [{ to: '/knowledge', label: t('nav.knowledge', 'Knowledge Base'), icon: BookOpen, badge: String(counts.knowledge) }]
      : []),
    ...(hasPermission('reports.read')
      ? [{ to: '/reports', label: t('nav.reports', 'Reports & Analytics'), icon: BarChart3 }]
      : []),
    ...(isAdmin
      ? [
          {
            to: '/admin',
            label: t('nav.admin', 'System Control'),
            icon: ShieldAlert,
            isAdminOnly: true,
            pendingCount: isSuperAdmin ? pendingRegCount : 0,
          },
        ]
      : []),
    ...(canManageSettings ? [{ to: '/settings', label: t('nav.settings', 'Settings'), icon: Settings }] : []),
  ];

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        ref={asideRef}
        id="app-sidebar"
        aria-label={t('nav.primary', 'Primary Navigation')}
        className={`fixed top-0 bottom-0 left-0 z-50 md:z-40 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] flex flex-col overscroll-contain ${
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
        } ${collapsed ? 'w-64 md:w-18' : 'w-64'}`}
      >
        {/* Brand Header with official Inbox Infotech Logo */}
        <div className="h-16 flex items-center justify-between px-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          {showFull ? (
            <div className="flex items-center overflow-hidden">
              <InboxLogo size="sm" crmBadge={true} />
            </div>
          ) : (
            <div className="mx-auto">
              <InboxLogo size="sm" showText={false} />
            </div>
          )}

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            className={`hidden md:inline-flex p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors ${
              collapsed ? 'mx-auto mt-1' : ''
            }`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav ref={navRef} aria-label="Workspace sections" className="flex-1 overflow-y-auto overscroll-contain py-4 px-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onMouseEnter={() => prefetchRoute(item.to)}
                onFocus={() => prefetchRoute(item.to)}
                onClick={() => setMobileOpen(false)}
                id={`nav-link-${item.label.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 group relative ${
                    isActive
                      ? item.isAdminOnly
                        ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 font-semibold shadow-2xs'
                        : 'bg-slate-100 text-blue-600 dark:bg-slate-800 dark:text-blue-400 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800/60'
                  } ${!showFull ? 'justify-center px-2' : ''}`
                }
                title={!showFull ? item.label : undefined}
              >
                {({ isActive }) => (
                  <>
                    {isActive && showFull && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-0 top-2 bottom-2 w-1 rounded-r-full ${
                          item.isAdminOnly ? 'bg-purple-600' : 'bg-blue-600'
                        }`}
                      />
                    )}
                    <Icon
                      className={`w-5 h-5 shrink-0 ${
                        item.isAdminOnly
                          ? 'text-purple-600 dark:text-purple-400'
                          : ''
                      }`}
                    />

                    {showFull && (
                      <div className="flex-1 flex items-center justify-between truncate gap-1.5">
                        <span className="truncate">{item.label}</span>
                        {item.isAdminOnly && (
                          <span className="flex items-center gap-1 shrink-0">
                            {Boolean((item as { pendingCount?: number }).pendingCount) && (
                              <span
                                title={`${(item as { pendingCount?: number }).pendingCount} pending registration request(s)`}
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500 text-white tabular-nums leading-none"
                              >
                                {(item as { pendingCount?: number }).pendingCount}
                              </span>
                            )}
                            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                              Admin
                            </span>
                          </span>
                        )}
                        {item.badge && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 tabular-nums transition-colors">
                            {item.badge}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* User Profile & Account Actions Footer */}
        <div ref={accountMenuRef} className="relative p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <AnimatePresence>
            {showAccountMenu && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className={`absolute z-[60] w-60 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 p-2 text-xs ${
                  showFull ? 'bottom-full left-3 right-3 mb-2 w-auto' : 'bottom-2 left-full ml-2'
                }`}
              >
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white truncate">
                    {currentUser?.name || 'Team Member'}
                  </p>
                  <p className="text-slate-500 truncate">{currentUser?.email}</p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="inline-block text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {tRole(currentUser?.role || role)}
                    </span>
                  </div>
                </div>

                <div className="pt-1 space-y-0.5">
                  {canSwitchOrg && (
                    <div className="sm:hidden pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800">
                      <p className="px-3 py-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        {t('header.select_tenant', 'Workspace')}
                      </p>
                      {organizations.map((org) => (
                        <button
                          key={org.id}
                          type="button"
                          onClick={async () => {
                            setShowAccountMenu(false);
                            setMobileOpen(false);
                            if (org.id !== currentOrg?.id) {
                              await switchOrganization(org.id, org);
                              navigate('/dashboard');
                            }
                          }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-left transition-colors ${
                            org.id === currentOrg?.id
                              ? 'font-semibold text-blue-600 bg-blue-50/70 dark:bg-blue-950/40 dark:text-blue-400'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{org.name}</span>
                          <span className="text-[10px] opacity-70">{org.currencySymbol}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAccountMenu(false);
                        setMobileOpen(false);
                        navigate('/admin');
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-lg text-left font-semibold transition-colors cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>{t('header.admin_console', 'System Control')}</span>
                    </button>
                  )}
                  {canManageSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAccountMenu(false);
                        setMobileOpen(false);
                        navigate('/settings');
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg text-left transition-colors cursor-pointer"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{t('header.workspace_settings', 'Workspace Settings')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg text-left transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('header.sign_out', 'Sign Out')}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={() => setShowAccountMenu((prev) => !prev)}
            aria-label="Open account menu"
            aria-expanded={showAccountMenu}
            className={`w-full flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 transition-colors cursor-pointer ${
              showFull ? 'justify-between text-left' : 'justify-center'
            }`}
            title={!showFull ? `${currentUser?.name || 'Team Member'} (${tRole(role)})` : undefined}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar name={currentUser?.name || 'User'} size="sm" />
              {showFull && (
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {currentUser?.name || 'Team Member'}
                  </p>
                  <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                    {tRole(role)}
                  </p>
                </div>
              )}
            </div>
            {showFull && (
              <ChevronUp
                aria-hidden="true"
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-150 ${
                  showAccountMenu ? 'rotate-180' : ''
                }`}
              />
            )}
          </button>
        </div>
      </aside>
    </>
  );
});

Sidebar.displayName = 'Sidebar';
