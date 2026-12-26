import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  TrendingUp,
  DollarSign,
  CheckCircle2,
  Filter,
  SlidersHorizontal,
  UserPlus,
  ArrowRight,
} from 'lucide-react';
import { KpiCard } from '../components/common/KpiCard';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { DashboardChartsSection } from '../components/dashboard/DashboardChartsSection';
import { DashboardActionFeeds } from '../components/dashboard/DashboardActionFeeds';
import { DashboardPulseWidgets } from '../components/dashboard/DashboardPulseWidgets';
import { DashboardCustomizeModal } from '../components/dashboard/DashboardCustomizeModal';
import { reportsService, resolveAnchoredPeriodStart, ReportsData } from '../services/reportsService';
import { aiService } from '../services/aiService';
import { RevenueIntelligenceStrip } from '../components/ai/RevenueIntelligenceStrip';
import { ticketsService } from '../services/ticketsService';
import { dealsService } from '../services/dealsService';
import { tasksService } from '../services/tasksService';
import { activitiesService } from '../services/activitiesService';
import { leadsService } from '../services/leadsService';
import { CRM_DATA_CHANGED_EVENT } from '../services/api';
import { parseDateToLocal } from '../utils/dateFilter';
import { runWithActionProgress } from '../utils/actionProgress';
import { getClosingCountdown, getDaysInStage, formatLakhs } from '../components/deals/dealUtils';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { useCrmActions } from '../context/CrmStoreContext';
import { useLanguage } from '../context/LanguageContext';
import { Activity, DashboardWidgetConfig, Deal, Lead, RevenueIntelligenceReport, Task } from '../types';

const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'kpis', label: 'Executive KPI Ribbon', visible: true },
  { id: 'support_marketing', label: 'Support SLA Health', visible: true },
  { id: 'charts', label: 'Revenue & Pipeline Charts', visible: true },
  { id: 'action_feeds', label: 'Action Feeds, Top Leads & Tasks', visible: true },
];

export const Dashboard: React.FC = () => {
  const [dateRange, setDateRange] = useState('This Month');
  const [reports, setReports] = useState<ReportsData | null>(null);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [totalOpenTasks, setTotalOpenTasks] = useState<number>(0);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [topLeads, setTopLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [supportSummary, setSupportSummary] = useState<{ openTickets: number; slaComplianceRate: number; avgResolutionHours: number } | null>(null);
  const [intelligence, setIntelligence] = useState<RevenueIntelligenceReport | null>(null);

  const navigate = useNavigate();
  const { showToast } = useToast();
  const { currentOrg, currentUser, role, hasPermission } = useAuth();
  const isSuperAdmin = role === 'Super Admin';
  const [pendingRegCount, setPendingRegCount] = useState(0);

  const loadPendingRegCount = useCallback(async () => {
    if (!isSuperAdmin) {
      setPendingRegCount(0);
      return;
    }
    const count = await authService.getPendingRegistrationCount();
    setPendingRegCount(count);
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadPendingRegCount();
    const handler = () => {
      void loadPendingRegCount();
    };
    window.addEventListener('inbox:registration-requests-updated', handler);
    window.addEventListener(CRM_DATA_CHANGED_EVENT, handler);
    return () => {
      window.removeEventListener('inbox:registration-requests-updated', handler);
      window.removeEventListener(CRM_DATA_CHANGED_EVENT, handler);
    };
  }, [loadPendingRegCount, currentOrg?.id]);
  const canViewDeals = hasPermission('deals.read');
  const canViewTickets = hasPermission('tickets.read');
  const canConvertLeads = hasPermission('leads.update');
  const canUpdateTasks = hasPermission('tasks.update');
  const widgetStorageKey = `inbox_crm_dashboard_widgets_${currentUser?.id || 'default'}`;
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(widgetStorageKey) : null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item: DashboardWidgetConfig) =>
            item.id === 'support_marketing'
              ? { ...item, label: 'Support SLA Health' }
              : item
          );
        }
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_WIDGETS;
  });

  const saveWidgets = (next: DashboardWidgetConfig[]) => {
    setWidgets(next);
    try {
      localStorage.setItem(widgetStorageKey, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };
  const { publishNotifications } = useCrmActions();
  const { t, tPeriod } = useLanguage();
  const requestIdRef = useRef(0);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);
  const busyLockRef = useRef<Set<string>>(new Set());
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setReports(null);
      setDeals([]);
      setTasks([]);
      setActivities([]);
      setTopLeads([]);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  const fetchDashboardData = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const [repRes, dealRes, tskRes, actRes, leadRes] = await Promise.all([
        reportsService.getReportsData(dateRange),
        dealsService.getDeals({}),
        tasksService.getTasks({}),
        activitiesService.getActivities({ pageSize: 20 }),
        leadsService.getLeads({ sortBy: 'leadScore', sortOrder: 'desc', pageSize: 20 }),
      ]);

      if (reqId !== requestIdRef.current) return;

      setReports(repRes.data);
      setDeals(dealRes.data || []);
      const openTasks = (tskRes.data || []).filter((tk) => tk.status !== 'Completed');
      setTotalOpenTasks(openTasks.length);
      setTasks(openTasks);
      setActivities(actRes.data || []);
      setTopLeads(leadRes.data || []);
      void aiService
        .getRevenueIntelligence()
        .then((intelRes) => {
          if (reqId !== requestIdRef.current) return;
          if (intelRes.success && intelRes.data) {
            setIntelligence(intelRes.data);
          }
        })
        .catch(() => {});

      if (repRes.data?.supportMetrics) {
        setSupportSummary(repRes.data.supportMetrics);
      } else {
        void ticketsService
          .getSummary()
          .then((tktSum) => {
            if (reqId !== requestIdRef.current) return;
            if (tktSum.success && tktSum.data && !Array.isArray(tktSum.data)) {
              setSupportSummary(tktSum.data);
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [dateRange, currentOrg?.id]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    const onDataChanged = () => {
      void fetchDashboardData();
    };
    window.addEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
    return () => window.removeEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
  }, [fetchDashboardData]);

  const periodCutoffMs = useMemo(() => {
    const timestamps: number[] = [];
    deals.forEach((d) => {
      const ts = parseDateToLocal(d.actualCloseDate || d.updatedAt || d.createdAt)?.getTime();
      if (ts) timestamps.push(ts);
    });
    topLeads.forEach((l) => {
      const ts = parseDateToLocal(l.updatedAt || l.createdAt)?.getTime();
      if (ts) timestamps.push(ts);
    });
    activities.forEach((a) => {
      const ts = parseDateToLocal(a.occurredAt)?.getTime();
      if (ts) timestamps.push(ts);
    });
    const cutoff = resolveAnchoredPeriodStart(dateRange, timestamps);
    return cutoff ? cutoff.getTime() : null;
  }, [dateRange, deals, topLeads, activities]);

  const isTimestampInSelectedPeriod = useCallback(
    (dateInput?: string) => {
      if (!periodCutoffMs || !dateInput) return true;
      const parsed = parseDateToLocal(dateInput);
      return !parsed || parsed.getTime() >= periodCutoffMs;
    },
    [periodCutoffMs]
  );

  // Urgent Deal Alerts scoped to the selected dashboard period (always keeping overdue/urgent fallback populated)
  const urgentDealAlerts = useMemo(() => {
    const buildAlerts = (sourceDeals: Deal[]) =>
      sourceDeals
        .filter((d) => d.stage !== 'Won' && d.stage !== 'Lost')
        .map((deal) => {
          const countdown = getClosingCountdown(deal);
          const daysInStage = getDaysInStage(deal);
          const isStuckNegotiation = deal.stage === 'Negotiation' && daysInStage >= 3;
          const isUrgent = countdown.isOverdue || countdown.tone === 'soon' || isStuckNegotiation;
          const reason = countdown.isOverdue
            ? countdown.label
            : isStuckNegotiation
              ? `Stuck in Negotiation (${daysInStage}d)`
              : countdown.tone === 'soon'
                ? `Closing ${countdown.label}`
                : '';
          return { deal, countdown, daysInStage, isUrgent, reason };
        })
        .filter((item) => item.isUrgent)
        .sort(
          (a, b) => Number(b.countdown.isOverdue) - Number(a.countdown.isOverdue) || b.deal.value - a.deal.value
        );

    const periodScoped = buildAlerts(
      deals.filter(
        (d) =>
          getClosingCountdown(d).isOverdue ||
          isTimestampInSelectedPeriod(d.expectedCloseDate || d.updatedAt || d.createdAt)
      )
    );
    const resolved = periodScoped.length > 0 ? periodScoped : buildAlerts(deals);
    return resolved.slice(0, 5);
  }, [deals, isTimestampInSelectedPeriod]);

  const filteredActivities = useMemo(() => {
    const scoped = activities.filter((a) => isTimestampInSelectedPeriod(a.occurredAt));
    return (scoped.length > 0 ? scoped : activities).slice(0, 6);
  }, [activities, isTimestampInSelectedPeriod]);

  const filteredTopLeads = useMemo(() => {
    const scoped = topLeads.filter((l) => isTimestampInSelectedPeriod(l.updatedAt || l.createdAt));
    return (scoped.length > 0 ? scoped : topLeads).slice(0, 4);
  }, [topLeads, isTimestampInSelectedPeriod]);

  const filteredOpenTasksAll = useMemo(() => {
    const scoped = tasks.filter((tk) => isTimestampInSelectedPeriod(tk.dueDate || tk.createdAt));
    return scoped.length > 0 ? scoped : tasks;
  }, [tasks, isTimestampInSelectedPeriod]);

  const filteredTasks = useMemo(
    () => filteredOpenTasksAll.slice(0, 5),
    [filteredOpenTasksAll]
  );

  useEffect(() => {
    const dealItems = urgentDealAlerts.map(({ deal, reason, countdown }) => ({
      id: `deal_${deal.id}`,
      title: deal.name,
      detail: `${deal.companyName} • ${formatLakhs(deal.value)}`,
      meta: reason,
      to: `/deals?open=${encodeURIComponent(deal.id)}`,
      severity: (countdown.isOverdue ? 'high' : 'medium') as 'high' | 'medium',
    }));
    const taskItems = tasks.slice(0, 3).map((tk) => ({
      id: `task_${tk.id}`,
      title: tk.title,
      detail: `${tk.relatedEntityName || tk.assignedToName} • Due ${tk.dueDate.split('T')[0]}`,
      meta: `${tk.priority} Priority Task`,
      to: `/tasks?open=${encodeURIComponent(tk.id)}`,
      severity: 'info' as const,
    }));
    publishNotifications([...dealItems, ...taskItems].slice(0, 6));
  }, [urgentDealAlerts, tasks, publishNotifications]);

  const handleToggleTask = async (taskId: string) => {
    const key = `dash-task-${taskId}`;
    if (busyLockRef.current.has(key)) return;
    busyLockRef.current.add(key);
    setBusyIds((prev) => ({ ...prev, [taskId]: true }));
    try {
      await runWithActionProgress(
        'Updating task status...',
        async () => {
          await tasksService.toggleTaskComplete(taskId);
          showToast('Task marked as completed!');
          void fetchDashboardData();
        },
        key
      );
    } catch {
      showToast('Failed to update task', 'error');
    } finally {
      busyLockRef.current.delete(key);
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
    }
  };

  const handleConvertLead = async (leadId: string, leadName: string) => {
    const key = `dash-convert-${leadId}`;
    if (busyLockRef.current.has(key)) return;
    busyLockRef.current.add(key);
    setBusyIds((prev) => ({ ...prev, [leadId]: true }));
    try {
      await runWithActionProgress(
        `Converting ${leadName} to Contact & Deal...`,
        async () => {
          await leadsService.convertLead(leadId, { createDeal: true, dealValue: 800000 });
          showToast(`Lead ${leadName} converted to Contact & Deal!`);
          void fetchDashboardData();
        },
        key
      );
    } catch {
      showToast('Error converting lead', 'error');
    } finally {
      busyLockRef.current.delete(key);
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[leadId];
        return next;
      });
    }
  };

  const summary = reports?.summary;
  const maxStageVal = Math.max(
    1,
    ...(reports?.pipelineByStage || []).map((s) => s.value || 0)
  );
  const forecastSharePercent =
    summary && summary.totalPipelineValue > 0
      ? Math.round((summary.weightedPipelineValue / summary.totalPipelineValue) * 100)
      : 0;

  const chartRevenueData = useMemo(
    () =>
      (reports?.revenueData || []).map((r) => ({
        month: r.month,
        Actual: Math.round((r.actual / 100000) * 10) / 10,
        Target: Math.round((r.target / 100000) * 10) / 10,
      })),
    [reports?.revenueData]
  );

  return (
    <div
      style={{ zoom: 0.9 }}
      className="space-y-5 pb-10 w-full min-w-0 overflow-x-hidden"
    >
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('dashboard.title', 'Executive CRM Dashboard')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t('dashboard.subtitle', 'Pipeline velocity, revenue pacing, urgent deal alerts, and team activity.')}
          </p>
        </div>

        {/* Period Filter & Customize */}
        <div className="flex items-center gap-2 flex-wrap max-w-full">
          <button
            type="button"
            onClick={() => setIsCustomizeOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Customize</span>
          </button>
          <div className="flex flex-wrap items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1 text-xs shadow-xs max-w-full">
            <Filter className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1 shrink-0" />
            {(['This Week', 'This Month', 'This Quarter', 'Year to Date'] as const).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setDateRange(period)}
                className={`px-2.5 py-1 rounded-md transition-colors ${dateRange === period
                  ? 'bg-blue-600 text-white font-medium shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
              >
                {tPeriod(period)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Super Admin Pending Registration Requests Alert Banner */}
      {isSuperAdmin && pendingRegCount > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {pendingRegCount === 1
                  ? '1 new registration request awaiting your approval'
                  : `${pendingRegCount} new registration requests awaiting your approval`}
              </div>
              <div className="text-xs text-amber-800 dark:text-amber-300">
                Review applicant details, assign a role, and approve or reject access in System Control.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs cursor-pointer shrink-0"
          >
            <span>Review Requests</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {widgets
        .filter((w) => w.visible)
        .map((w) => {
          if (w.id === 'kpis') {
            return loading && !reports ? (
              <LoadingSkeleton key={w.id} count={4} type="cards" />
            ) : (
              <div key={w.id} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 min-w-0">
                <KpiCard
                  id="kpi-pipeline-value"
                  title={t('dashboard.pipeline_value', 'Total Pipeline Value')}
                  value={`₹${summary?.totalPipelineLakhs ?? 0}L`}
                  change={12.4}
                  icon={TrendingUp}
                  iconBg="bg-indigo-50 dark:bg-indigo-950/50"
                  iconColor="text-indigo-600 dark:text-indigo-400"
                  onClick={canViewDeals ? () => navigate('/deals') : undefined}
                />
                <KpiCard
                  id="kpi-won-revenue"
                  title={t('dashboard.won_revenue', 'Won Revenue')}
                  value={`₹${summary?.wonRevenueLakhs ?? 0}L`}
                  change={summary?.quotaAttainmentPercent ?? 0}
                  icon={DollarSign}
                  iconBg="bg-emerald-50 dark:bg-emerald-950/50"
                  iconColor="text-emerald-600 dark:text-emerald-400"
                  onClick={() => navigate('/reports')}
                />
                <KpiCard
                  id="kpi-active-leads"
                  title={t('dashboard.active_leads', 'Active Leads')}
                  value={(summary?.activeLeadsCount ?? 0).toLocaleString()}
                  change={14.8}
                  icon={Users}
                  iconBg="bg-blue-50 dark:bg-blue-950/50"
                  iconColor="text-blue-600 dark:text-blue-400"
                  onClick={() => navigate('/leads')}
                />
                <KpiCard
                  id="kpi-conversion-rate"
                  title={t('dashboard.conversion_rate', 'Win Conversion Rate')}
                  value={`${summary?.winRatePercent ?? 0}%`}
                  change={3.2}
                  icon={CheckCircle2}
                  iconBg="bg-amber-50 dark:bg-amber-950/50"
                  iconColor="text-amber-600 dark:text-amber-400"
                  onClick={() => navigate('/reports')}
                />
              </div>
            );
          }
          if (w.id === 'support_marketing') {
            return (
              <DashboardPulseWidgets
                key={w.id}
                supportSummary={supportSummary}
                canViewTickets={canViewTickets}
              />
            );
          }
          if (w.id === 'charts') {
            return (
              <DashboardChartsSection
                key={w.id}
                dateRange={dateRange}
                reports={reports}
                chartRevenueData={chartRevenueData}
                maxStageVal={maxStageVal}
                forecastSharePercent={forecastSharePercent}
                onNavigateDeals={canViewDeals ? () => navigate('/deals') : () => navigate('/reports')}
              />
            );
          }
          return (
            <React.Fragment key={w.id}>
              <RevenueIntelligenceStrip
                intelligence={intelligence}
                loading={loading}
                compact={true}
                onNavigate={navigate}
              />
              <DashboardActionFeeds
                dateRange={dateRange}
                reports={reports}
                urgentDealAlerts={urgentDealAlerts}
                activities={filteredActivities}
                topLeads={filteredTopLeads}
                tasks={filteredTasks}
                totalOpenTasks={filteredOpenTasksAll.length || totalOpenTasks}
                busyIds={busyIds}
                canConvertLeads={canConvertLeads}
                canUpdateTasks={canUpdateTasks}
                canViewDeals={canViewDeals}
                onNavigate={navigate}
                onConvertLead={handleConvertLead}
                onToggleTask={handleToggleTask}
              />
            </React.Fragment>
          );
        })}

      <DashboardCustomizeModal
        isOpen={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        widgets={widgets}
        defaultWidgets={DEFAULT_WIDGETS}
        onSaveWidgets={saveWidgets}
      />
    </div>
  );
};
