import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { subscribeNetworkLoading } from '../../services/api';
import { subscribeRefreshStatus, RefreshStatusState } from '../../utils/refreshStatus';
import { subscribeActionProgress, ActionProgressState } from '../../utils/actionProgress';
import { useAuth } from '../../context/AuthContext';
import { InboxLogo } from './InboxLogo';

const ROUTE_LABELS: Record<string, string> = {
  '/login': 'Sign In',
  '/dashboard': 'Dashboard',
  '/leads': 'Leads',
  '/contacts': 'Contacts',
  '/companies': 'Companies',
  '/deals': 'Deals & Pipeline',
  '/tasks': 'Tasks',
  '/activities': 'Activities',
  '/tickets': 'Support Tickets',
  '/marketing': 'Marketing & Segments',
  '/knowledge': 'Knowledge Base',
  '/automation': 'Workflows & API',
  '/reports': 'Reports & Analytics',
  '/ai-assistant': 'Inbox AI Assistant',
  '/admin': 'System Control',
  '/settings': 'Settings',
};

const isJsdom = typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('jsdom');
const visitedInCurrentContext = new Set<string>();
let hasCompletedInitialBoot = false;

let activeSuspenseCount = 0;
const suspenseListeners = new Set<(count: number) => void>();

function notifySuspenseLoading(delta: number): void {
  activeSuspenseCount = Math.max(0, activeSuspenseCount + delta);
  for (const listener of suspenseListeners) {
    listener(activeSuspenseCount);
  }
}

function subscribeSuspenseLoading(listener: (count: number) => void): () => void {
  suspenseListeners.add(listener);
  listener(activeSuspenseCount);
  return () => {
    suspenseListeners.delete(listener);
  };
}

/**
 * Displays the branded loading screen & bar:
 * - On initial website load (waits until session verification + lazy chunk + network settle)
 * - Whenever the user, role, or organization switches (resetting visited pages so every page
 *   shows the loading screen on its first visit in the new user/organization session)
 * - On the first visit to each page within the current user & organization session
 * Revisiting already-visited pages within the same user/org switches instantaneously.
 */
export const RouteProgressBar: React.FC = () => {
  const location = useLocation();
  const { currentUser, currentOrg, isAuthenticated, isLoading: authLoading } = useAuth();

  const userKey = currentUser?.id || 'guest';
  const orgKey = currentOrg?.id || currentUser?.organizationId || 'org_inbox_01';
  const roleKey = currentUser?.role || 'guest';
  const scopeKey = `${userKey}:${orgKey}:${roleKey}`;

  const [phase, setPhase] = useState<'initial' | 'route' | 'context' | null>(() => {
    if (isJsdom) return null;
    if (!hasCompletedInitialBoot) return 'initial';
    return null;
  });
  const [progress, setProgress] = useState(25);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [suspenseBusy, setSuspenseBusy] = useState(activeSuspenseCount > 0);
  const [refreshStatus, setRefreshStatus] = useState<RefreshStatusState>({
    active: false,
    progress: 0,
    done: false,
  });
  const [actionProgress, setActionProgress] = useState<ActionProgressState>({
    active: false,
    label: '',
  });

  const lastHandledEntryRef = useRef<string | null>(null);
  const lastScopeKeyRef = useRef<string>(scopeKey);
  const wasAuthedRef = useRef<boolean>(isAuthenticated);
  const [navLocked, setNavLocked] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  const networkBusyRef = useRef(networkBusy);
  const suspenseBusyRef = useRef(suspenseBusy);
  const authLoadingRef = useRef(authLoading);
  networkBusyRef.current = networkBusy;
  suspenseBusyRef.current = suspenseBusy;
  authLoadingRef.current = authLoading;

  const clearTimers = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  useEffect(() => {
    return subscribeNetworkLoading((count) => {
      setNetworkBusy(count > 0);
    });
  }, []);

  useEffect(() => {
    return subscribeSuspenseLoading((count) => {
      setSuspenseBusy(count > 0);
    });
  }, []);

  useEffect(() => {
    if (isJsdom) return;
    return subscribeRefreshStatus((next) => {
      setRefreshStatus(next);
    });
  }, []);

  useEffect(() => {
    if (isJsdom) return;
    return subscribeActionProgress((next) => {
      setActionProgress(next);
    });
  }, []);

  // Reset visited pages on logout so logging into another account starts fresh
  useEffect(() => {
    if (wasAuthedRef.current && !isAuthenticated) {
      visitedInCurrentContext.clear();
      lastHandledEntryRef.current = null;
    }
    wasAuthedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  // Clear visited routes synchronously when an explicit organization switch begins
  useEffect(() => {
    if (isJsdom || typeof window === 'undefined') return;
    const handleOrgSwitch = () => {
      visitedInCurrentContext.clear();
    };
    window.addEventListener('inbox:org-switched', handleOrgSwitch);
    return () => window.removeEventListener('inbox:org-switched', handleOrgSwitch);
  }, []);

  useEffect(() => {
    if (isJsdom) return;

    const currentPath =
      location.pathname.length > 1
        ? location.pathname.replace(/\/+$/, '')
        : location.pathname;

    // Ignore /login render tick right as an authenticated session redirects away to /dashboard
    if (currentPath === '/login' && isAuthenticated) {
      visitedInCurrentContext.clear();
      lastScopeKeyRef.current = scopeKey;
      lastHandledEntryRef.current = null;
      return;
    }

    const scopedPath = `${scopeKey}:${currentPath}`;
    const isStrictModeReplay = lastHandledEntryRef.current === scopedPath;
    const isInitial = !hasCompletedInitialBoot;

    const contextChanged =
      !isStrictModeReplay &&
      lastHandledEntryRef.current !== null &&
      lastScopeKeyRef.current !== scopeKey;

    if (contextChanged) {
      visitedInCurrentContext.clear();
    }
    lastScopeKeyRef.current = scopeKey;

    const isFirstVisitInContext = !visitedInCurrentContext.has(currentPath);

    // Already visited this page in the current user + org session: switch instantaneously
    if (!isInitial && !isStrictModeReplay && !contextChanged && !isFirstVisitInContext) {
      lastHandledEntryRef.current = scopedPath;
      clearTimers();
      setNavLocked(false);
      setPhase(null);
      setProgress(0);
      return;
    }

    lastHandledEntryRef.current = scopedPath;
    visitedInCurrentContext.add(currentPath);
    clearTimers();
    setNavLocked(true);

    const nextPhase: 'initial' | 'route' | 'context' = isInitial
      ? 'initial'
      : contextChanged && currentPath !== '/login'
      ? 'context'
      : 'route';

    setPhase(nextPhase);
    setProgress((prev) => (isStrictModeReplay ? Math.max(prev, 32) : 28));

    const step1 = window.setTimeout(() => {
      setProgress((prev) => Math.max(prev, 76));
    }, 45);
    const step2 = window.setTimeout(() => {
      setNavLocked(false);
      const stillLoading =
        authLoadingRef.current || suspenseBusyRef.current || networkBusyRef.current;
      setProgress((prev) => (stillLoading ? Math.max(prev, 88) : 100));
    }, isInitial ? 180 : 120);

    return () => {
      window.clearTimeout(step1);
      window.clearTimeout(step2);
    };
  }, [location.pathname, scopeKey, isAuthenticated]);

  useEffect(() => {
    if (isJsdom || !phase) return;

    const stillLoading = authLoading || suspenseBusy || networkBusy;

    if (stillLoading) {
      clearTimers();
      setProgress((prev) => (prev > 45 ? Math.min(88, Math.max(prev, 64)) : 45));
      return;
    }

    if (!navLocked) {
      setProgress(100);
      clearTimers();
      hideTimerRef.current = window.setTimeout(() => {
        hasCompletedInitialBoot = true;
        setPhase(null);
        setProgress(0);
      }, 140);
    }
  }, [authLoading, suspenseBusy, networkBusy, phase, navLocked]);

  // Watchdog failsafe so an unexpected hung request never traps the loading overlay
  useEffect(() => {
    if (isJsdom || !phase) return;
    const watchdog = window.setTimeout(() => {
      hasCompletedInitialBoot = true;
      setNavLocked(false);
      setPhase(null);
      setProgress(0);
    }, 10_000);
    return () => window.clearTimeout(watchdog);
  }, [phase]);

  useEffect(() => clearTimers, []);

  const normalizedRoutePath =
    location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname;
  const routeName = ROUTE_LABELS[normalizedRoutePath] || 'Workspace';

  if (!phase && !refreshStatus.active && !actionProgress.active) return null;

  if (actionProgress.active && !phase) {
    return (
      <div
        role="status"
        aria-live="assertive"
        className="fixed inset-0 z-[270] flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px] cursor-wait"
      >
        <div className="flex flex-col items-center gap-3 px-6 py-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl min-w-[260px] max-w-xs text-center animate-in zoom-in-95">
          <InboxLogo size="sm" crmBadge={true} />
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
            <span>{actionProgress.label || 'Performing task...'}</span>
          </div>
          <div className="w-48 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full w-2/3 bg-gradient-to-r from-blue-600 via-sky-500 to-indigo-600 animate-pulse rounded-full" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Please wait — action in progress
          </p>
        </div>
      </div>
    );
  }

  if (!phase && refreshStatus.active) {
    const refreshTarget = refreshStatus.label || routeName;
    return (
      <>
        <div
          role="progressbar"
          aria-label={`Refreshing ${refreshTarget}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={refreshStatus.progress}
          className="fixed top-0 left-0 right-0 z-[260] h-1 pointer-events-none bg-blue-600/20 dark:bg-blue-400/20"
        >
          <div
            className={`h-full w-full origin-left transition-transform duration-150 ease-out ${
              refreshStatus.done
                ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500'
                : 'bg-gradient-to-r from-blue-600 via-sky-400 to-indigo-600'
            }`}
            style={{ transform: `scaleX(${refreshStatus.progress / 100})` }}
          />
        </div>

        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[260] pointer-events-none"
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-lg backdrop-blur-md text-xs font-semibold text-slate-700 dark:text-slate-200 animate-in fade-in">
            {refreshStatus.done ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>{refreshTarget} refreshed</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                <span>Refreshing {refreshTarget}...</span>
              </>
            )}
          </div>
        </div>
      </>
    );
  }

  const loadingMessage =
    phase === 'initial'
      ? 'Loading Inbox Sales CRM...'
      : phase === 'context' && currentOrg?.name
      ? `Loading ${currentOrg.name}...`
      : `Loading ${routeName}...`;

  return (
    <>
      {/* Top horizontal progress bar */}
      <div
        role="progressbar"
        aria-label="Loading page"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        className="fixed top-0 left-0 right-0 z-[260] h-1 pointer-events-none bg-blue-600/20 dark:bg-blue-400/20"
      >
        <div
          className="h-full w-full origin-left bg-gradient-to-r from-blue-600 via-sky-400 to-indigo-600 transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      </div>

      {/* Centered loading screen overlay */}
      <div
        aria-live="polite"
        className={`fixed inset-0 z-[250] flex flex-col items-center justify-center transition-opacity duration-150 pointer-events-none ${
          phase === 'initial'
            ? 'bg-slate-50 dark:bg-slate-950'
            : 'bg-slate-50/70 dark:bg-slate-950/70'
        }`}
      >
        <div className="flex flex-col items-center gap-4 px-6 py-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl">
          <InboxLogo size={phase === 'initial' ? 'md' : 'sm'} crmBadge={true} />
          <div className="w-56 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full w-full origin-left rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-indigo-600 transition-transform duration-150 ease-out"
              style={{ transform: `scaleX(${progress / 100})` }}
            />
          </div>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 tracking-wide">
            {loadingMessage}
          </p>
        </div>
      </div>
    </>
  );
};

export const RouteLoadingFallback: React.FC = () => {
  useEffect(() => {
    notifySuspenseLoading(1);
    return () => notifySuspenseLoading(-1);
  }, []);

  return (
    <div
      role="progressbar"
      aria-label="Loading page content"
      className="fixed inset-0 z-[240] flex flex-col items-center justify-center bg-slate-50/85 dark:bg-slate-950/85"
    >
      <div className="flex flex-col items-center gap-4 px-6 py-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl">
        <InboxLogo size="md" crmBadge={true} />
        <div className="w-56 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div className="h-full w-2/3 bg-gradient-to-r from-blue-600 via-sky-500 to-indigo-600 animate-pulse rounded-full" />
        </div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Loading page...</p>
      </div>
    </div>
  );
};
