import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  Moon,
  Sun,
  Bell,
  ChevronDown,
  Building2,
  UserPlus,
  Briefcase,
  CheckSquare,
  History,
  Menu,
  Keyboard,
  ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCrmNotifications } from '../../context/CrmStoreContext';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSelector } from '../common/LanguageSelector';
import { GlobalSearch } from '../common/GlobalSearch';
import { getNotificationActionLabel, resolveNotificationTarget } from '../../utils/entityLinks';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';

interface TopNavProps {
  onOpenShortcuts?: () => void;
  onQuickAction: (type: 'lead' | 'deal' | 'task' | 'activity') => void;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleMobileSidebar: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  onOpenShortcuts,
  onQuickAction,
  collapsed,
  mobileOpen,
  onToggleMobileSidebar,
}) => {
  const { currentOrg, organizations, role, hasPermission, switchOrganization } = useAuth();
  const {
    notifications,
    unreadCount,
    notificationsRead,
    markNotificationRead,
    markAllNotificationsRead,
  } = useCrmNotifications();
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [showOrgMenu, setShowOrgMenu] = useState(false);
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const canCreateLead = hasPermission('leads.create');
  const canCreateDeal = hasPermission('deals.create');
  const canCreateTask = hasPermission('tasks.create');
  const canLogActivity = role !== 'Viewer';
  const canQuickAdd = canCreateLead || canCreateDeal || canCreateTask || canLogActivity;
  const canSwitchOrg = role === 'Super Admin' && organizations.length > 1;

  const orgRef = useRef<HTMLDivElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const notifButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (orgRef.current && !orgRef.current.contains(e.target as Node)) setShowOrgMenu(false);
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) setShowQuickMenu(false);
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setShowNotifications(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const wasNotifOpen = showNotifications;
        setShowOrgMenu(false);
        setShowQuickMenu(false);
        setShowNotifications(false);
        if (wasNotifOpen) {
          notifButtonRef.current?.focus();
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showNotifications]);

  return (
    <header
      id="app-header"
      className={`h-16 fixed top-0 right-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] px-3 sm:px-5 flex items-center justify-between gap-3 left-0 ${
        collapsed ? 'md:left-18' : 'md:left-64'
      }`}
    >
      {/* Left Mobile Menu Trigger & Global Search */}
      <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex-1 min-w-0 max-w-lg">
          <GlobalSearch />
        </div>
      </div>

      {/* Right Action Cluster */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Quick Create Action */}
        {canQuickAdd && (
          <div ref={quickRef} className="relative">
            <button
              id="btn-quick-add"
              type="button"
              onClick={() => setShowQuickMenu(!showQuickMenu)}
              aria-label={t('header.new_record', 'New Record')}
              aria-expanded={showQuickMenu}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('header.new_record', 'New Record')}</span>
              <ChevronDown
                aria-hidden="true"
                className={`w-3 h-3 opacity-80 transition-transform duration-200 ${
                  showQuickMenu ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {showQuickMenu && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute right-0 mt-2 w-52 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 text-xs origin-top-right"
                >
                  {canCreateLead && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickMenu(false);
                        onQuickAction('lead');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
                    >
                      <UserPlus className="w-4 h-4 text-blue-600" />
                      <span>{t('header.new_lead', 'New Lead')}</span>
                    </button>
                  )}
                  {canCreateDeal && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickMenu(false);
                        onQuickAction('deal');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
                    >
                      <Briefcase className="w-4 h-4 text-emerald-600" />
                      <span>{t('header.new_deal', 'New Opportunity / Deal')}</span>
                    </button>
                  )}
                  {canCreateTask && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickMenu(false);
                        onQuickAction('task');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
                    >
                      <CheckSquare className="w-4 h-4 text-purple-600" />
                      <span>{t('header.new_task', 'New Task')}</span>
                    </button>
                  )}
                  {canLogActivity && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickMenu(false);
                        onQuickAction('activity');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
                    >
                      <History className="w-4 h-4 text-amber-600" />
                      <span>{t('header.log_activity', 'Log Activity')}</span>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Workspace Switcher / Current Tenant Badge */}
        {canSwitchOrg ? (
          <div ref={orgRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setShowOrgMenu(!showOrgMenu)}
              aria-label={t('header.switch_tenant', 'Switch Tenant Workspace')}
              aria-expanded={showOrgMenu}
              aria-haspopup="menu"
              className="flex items-center gap-1.5 h-8 px-2.5 text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              title={t('header.switch_tenant', 'Switch Tenant Workspace')}
            >
              <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <span className="font-medium max-w-[120px] truncate">
                {currentOrg?.name || t('header.tenant', 'Tenant')}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={`w-3 h-3 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
                  showOrgMenu ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {showOrgMenu && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 text-xs origin-top-right"
                >
                  <div className="px-3 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {t('header.select_tenant', 'Select Tenant Workspace')}
                  </div>
                  {organizations.map((org) => (
                    <button
                      key={org.id}
                      type="button"
                      onClick={async () => {
                        setShowOrgMenu(false);
                        if (org.id !== currentOrg?.id) {
                          await switchOrganization(org.id, org);
                          navigate('/dashboard');
                        }
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ${
                        org.id === currentOrg?.id
                          ? 'font-semibold text-blue-600 bg-blue-50/50 dark:bg-blue-950/30 dark:text-blue-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="truncate pr-2">
                        <p className="truncate">{org.name}</p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{org.industry}</p>
                      </div>
                      <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 shrink-0">
                        {org.plan}
                      </span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          currentOrg && (
            <div
              className="hidden xl:flex items-center gap-1.5 h-8 px-2.5 text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 rounded-lg max-w-[155px]"
              title={currentOrg.name}
            >
              <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <span className="truncate font-medium">{currentOrg.name}</span>
            </div>
          )
        )}

        {/* Grouped Utility Controls */}
        <div className="flex items-center gap-1 h-8 px-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60">
          <LanguageSelector />

          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="hidden md:inline-flex p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 rounded-md transition-colors"
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              <Keyboard className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 rounded-md transition-colors"
            aria-label="Toggle color theme"
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Notifications Bell */}
          <div ref={notifRef} className="relative">
            <button
              ref={notifButtonRef}
              type="button"
              onClick={() => setShowNotifications(!showNotifications)}
              className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 rounded-md transition-colors relative cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
              aria-label={unreadCount > 0 ? `View notifications (${unreadCount} unread)` : 'View notifications'}
              aria-expanded={showNotifications}
              aria-haspopup="true"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="min-w-[15px] h-[15px] px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center absolute -top-0.5 -right-0.5">
                  {unreadCount}
                </span>
              )}
            </button>

            <AnimatePresence>
              {showNotifications && (
                <motion.div
                  role="region"
                  aria-label={t('header.notifications', 'Notifications')}
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 p-3 z-50 text-xs origin-top-right"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {t('header.notifications', 'Notifications')}
                    </span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                      {notificationsRead || unreadCount === 0
                        ? 'All caught up'
                        : t('header.mark_all_read', 'Mark all as read')}
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/60 max-h-64 overflow-y-auto">
                    {notifications.length > 0 ? (
                      notifications.map((item) => {
                        const targetUrl = resolveNotificationTarget(item);
                        const actionLabel = getNotificationActionLabel(targetUrl);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              markNotificationRead(item.id);
                              setShowNotifications(false);
                              navigate(targetUrl);
                            }}
                            aria-label={`Open notification: ${item.title}`}
                            className={`w-full text-left py-2.5 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-2 focus-visible:outline-blue-600 transition-colors cursor-pointer group ${
                              item.isRead ? 'opacity-65' : 'bg-blue-50/35 dark:bg-blue-950/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-medium text-slate-900 dark:text-white truncate">{item.title}</p>
                              {!item.isRead && (
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                              )}
                            </div>
                            <p className="text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{item.detail}</p>
                            <div className="flex items-center justify-between gap-2 mt-1">
                              <span
                                className={`text-[10px] font-medium truncate ${
                                  item.severity === 'high'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-blue-600 dark:text-blue-400'
                                }`}
                              >
                                {item.meta}
                              </span>
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0">
                                <span>{actionLabel}</span>
                                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                              </span>
                            </div>
                          </button>
                        );
                      })
                    ) : (
                      <div className="py-6 text-center text-slate-500 dark:text-slate-400">
                        No urgent alerts right now.
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </header>
  );
};
