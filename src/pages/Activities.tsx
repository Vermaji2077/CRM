import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Phone,
  Mail,
  Calendar,
  Monitor,
  FileText,
  Clock,
  Building2,
  ExternalLink,
  Timer,
  Users,
  CheckCircle2,
  X,
  Link2,
} from 'lucide-react';
import { activitiesService } from '../services/activitiesService';
import { tasksService } from '../services/tasksService';
import { leadsService } from '../services/leadsService';
import { contactsService } from '../services/contactsService';
import { companiesService } from '../services/companiesService';
import { dealsService } from '../services/dealsService';
import { Activity, ActivityType, Company, Contact, Deal, Lead } from '../types';
import { useTeamUsers } from '../hooks/useTeamUsers';
import { useDebounce } from '../hooks/useDebounce';
import { Avatar } from '../components/common/Avatar';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { CustomDateRangeInputs, DateRangeSelect } from '../components/common/DateRangeFilter';
import { DataTableShell } from '../components/common/DataTableShell';
import {
  LogTouchpointModal,
  TouchpointFormValues,
} from '../components/activities/LogTouchpointModal';
import { logActivity } from '../utils/activityLogger';
import { resolveRelatedEntityTarget } from '../utils/entityLinks';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const TYPE_TABS: Array<{ id: 'All' | ActivityType; label: string }> = [
  { id: 'All', label: 'All' },
  { id: 'Call', label: 'Calls' },
  { id: 'Email', label: 'Emails' },
  { id: 'Meeting', label: 'Meetings' },
  { id: 'Demo', label: 'Demos' },
  { id: 'Note', label: 'Notes' },
  { id: 'Follow-up', label: 'Follow-ups' },
];

function getActivityMeta(type: ActivityType) {
  switch (type) {
    case 'Meeting':
      return {
        icon: Calendar,
        iconBox: 'bg-purple-50 text-purple-600 border-purple-200 dark:bg-purple-950/50 dark:text-purple-400 dark:border-purple-900',
        pill: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
      };
    case 'Call':
      return {
        icon: Phone,
        iconBox: 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-900',
        pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
      };
    case 'Email':
      return {
        icon: Mail,
        iconBox: 'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-900',
        pill: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
      };
    case 'Demo':
      return {
        icon: Monitor,
        iconBox: 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-900',
        pill: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
      };
    case 'Follow-up':
      return {
        icon: Clock,
        iconBox: 'bg-sky-50 text-sky-600 border-sky-200 dark:bg-sky-950/50 dark:text-sky-400 dark:border-sky-900',
        pill: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
      };
    case 'Note':
    default:
      return {
        icon: FileText,
        iconBox: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        pill: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      };
  }
}

export const Activities: React.FC = () => {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const { currentUser, currentOrg, role } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setActivities([]);
      setLeads([]);
      setContacts([]);
      setCompanies([]);
      setDeals([]);
      setRefsLoaded(false);
      setTotal(0);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  const [activities, setActivities] = useState<Activity[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Reference records for Log Touchpoint Modal (lazy-loaded on modal open)
  const [leads, setLeads] = useState<Lead[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [refsLoaded, setRefsLoaded] = useState(false);
  const teamMembers = useTeamUsers();

  // Filters
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [typeFilter, setTypeFilter] = useState<'All' | ActivityType>('All');
  const [dateRange, setDateRange] = useState<string>('All');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [performerFilter, setPerformerFilter] = useState<string>('All');
  const [focusedEntity, setFocusedEntity] = useState<{ id: string; label: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [isTouchpointModalOpen, setIsTouchpointModalOpen] = useState(false);

  const loadReferenceEntities = useCallback(async () => {
    if (refsLoaded) return;
    try {
      const [lRes, ctRes, coRes, dRes] = await Promise.all([
        leadsService.getLeads({ pageSize: 100 }),
        contactsService.getContacts({ pageSize: 100 }),
        companiesService.getCompanies({ pageSize: 100 }),
        dealsService.getDeals({}),
      ]);
      setLeads(lRes.data || []);
      setContacts(ctRes.data || []);
      setCompanies(coRes.data || []);
      setDeals(dRes.data || []);
      setRefsLoaded(true);
    } catch {
      // Optional dropdown enrichment
    }
  }, [refsLoaded]);

  const fetchActivities = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      if (focusedEntity) {
        const res = await activitiesService.getActivitiesByEntity(focusedEntity.id);
        if (reqId !== requestIdRef.current) return;
        let list = res.data || [];
        if (typeFilter !== 'All') {
          list = list.filter((a) => a.type === typeFilter);
        }
        setActivities(list);
        setTotal(list.length);
      } else {
        const res = await activitiesService.getActivities({
          search: debouncedSearch,
          type: typeFilter,
          dateRange,
          startDate: dateRange === 'Custom' ? customStartDate : undefined,
          endDate: dateRange === 'Custom' ? customEndDate : undefined,
          performedById: performerFilter,
          page: currentPage,
          pageSize,
        });
        if (reqId !== requestIdRef.current) return;
        setActivities(res.data || []);
        setTotal(res.meta?.total || 0);
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error(err);
      showToast('Failed to load activity stream', 'error');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [
    focusedEntity,
    debouncedSearch,
    typeFilter,
    dateRange,
    customStartDate,
    customEndDate,
    performerFilter,
    currentPage,
    pageSize,
    currentOrg?.id,
    showToast,
  ]);

  useEffect(() => {
    if (isTouchpointModalOpen && !refsLoaded) {
      void loadReferenceEntities();
    }
  }, [isTouchpointModalOpen, refsLoaded, loadReferenceEntities]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  useEffect(() => {
    const openId = searchParams.get('open');
    if (!openId) return;
    setHighlightedId(openId);
    const next = new URLSearchParams(searchParams);
    next.delete('open');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleCreateTouchpoint = async (values: TouchpointFormValues) => {
    try {
      await logActivity({
        type: values.type,
        title: values.title,
        description: values.description,
        performedById: values.performedById,
        performedByName: values.performedByName,
        occurredAt: new Date().toISOString(),
        entityType: values.entityType,
        entityId: values.entityId,
        entityName: values.entityName,
        durationMinutes: values.durationMinutes,
        outcome: values.outcome,
        attendees: values.attendees,
        followUpDate: values.followUpDate,
      });

      if (values.createFollowUpTask && values.followUpDate) {
        await tasksService.createTask({
          title: `Follow-up: ${values.title}`,
          description: `Follow-up generated from ${values.type} touchpoint.${
            values.outcome ? ` Outcome: ${values.outcome}` : ''
          }`,
          dueDate: values.followUpDate,
          priority: 'High',
          status: 'Pending',
          assignedToId: values.performedById,
          assignedToName: values.performedByName,
          relatedEntityType: values.entityType,
          relatedEntityId: values.entityId,
          relatedEntityName: values.entityName,
        });
      }

      showToast(
        values.createFollowUpTask && values.followUpDate
          ? 'Touchpoint logged & follow-up task scheduled'
          : 'Touchpoint logged to audit stream'
      );
      await fetchActivities();
    } catch {
      showToast('Failed to log touchpoint', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title={t('activities.title', 'Activities Stream & Audit Trail')}
        count={total}
        countLabel="events"
        subtitle={t(
          'activities.subtitle',
          'Chronological multi-entity audit stream across Leads, Contacts, Companies, Deals, and Tasks.'
        )}
        actions={
          role !== 'Viewer' ? (
            <button
              type="button"
              onClick={() => setIsTouchpointModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t('activities.log_touchpoint', 'Log Touchpoint')}</span>
            </button>
          ) : undefined
        }
      />

      {/* Type Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TYPE_TABS.map((tab) => {
          const active = typeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setTypeFilter(tab.id);
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                active
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-blue-400'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Search & Additional Filters */}
      <FilterToolbar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setCurrentPage(1);
        }}
        searchScope="all"
        searchPlaceholder={t('common.search', 'Search notes, attendees, records, reps...')}
        onRefresh={fetchActivities}
        refreshTitle="Refresh activity stream"
        filters={
          <>
            <select
              aria-label="Filter by team member"
              value={performerFilter}
              onChange={(e) => {
                setPerformerFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
            >
              <option value="All">All Team Members</option>
              {teamMembers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>

            <DateRangeSelect
              value={dateRange}
              allLabel="All Time"
              ariaLabel="Filter by time period"
              onChange={(val) => {
                setDateRange(val);
                setCurrentPage(1);
              }}
            />

            {dateRange === 'Custom' && (
              <CustomDateRangeInputs
                startDate={customStartDate}
                endDate={customEndDate}
                onStartChange={setCustomStartDate}
                onEndChange={setCustomEndDate}
                startAriaLabel="Filter activities from date"
                endAriaLabel="Filter activities to date"
              />
            )}
          </>
        }
      />

      {/* Focused Entity Audit Banner */}
      {focusedEntity && (
        <div className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-blue-800 dark:text-blue-200 font-medium">
            <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              Viewing dedicated audit trail for <strong>{focusedEntity.label}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFocusedEntity(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 font-semibold"
          >
            <X className="w-3.5 h-3.5" />
            <span>Show All Activities</span>
          </button>
        </div>
      )}

      {/* Chronological Activity Timeline */}
      <DataTableShell
        loading={loading}
        isEmpty={activities.length === 0}
        skeletonCount={8}
        emptyTitle="No activity records found"
        emptyDescription="No touchpoints match your current filter. Log a call, meeting, email, or demo to build the audit trail."
        emptyActionLabel="Log Touchpoint"
        onEmptyAction={() => setIsTouchpointModalOpen(true)}
        currentPage={currentPage}
        totalItems={total}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        showPagination={!focusedEntity}
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activities.map((act) => {
              const meta = getActivityMeta(act.type);
              const Icon = meta.icon;
              const entityTarget = resolveRelatedEntityTarget(act);
              const isHighlighted = highlightedId === act.id;

              return (
                <div
                  key={act.id}
                  className={`p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors flex items-start gap-3.5 ${
                    isHighlighted ? 'bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-300 dark:ring-blue-800' : ''
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.iconBox}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="flex-1 min-w-0">
                    {entityTarget?.url ? (
                      <button
                        type="button"
                        onClick={() => navigate(entityTarget.url!)}
                        className="w-full text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                        title={`Open ${entityTarget.type}: ${entityTarget.name}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-xs text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                              {act.title}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${meta.pill}`}>
                              {act.type}
                            </span>
                            {act.outcome && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                <CheckCircle2 className="w-3 h-3" />
                                {act.outcome}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            {new Date(act.occurredAt).toLocaleString()}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-2.5">
                          {act.description}
                        </p>
                      </button>
                    ) : (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-xs text-slate-900 dark:text-white">
                              {act.title}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${meta.pill}`}>
                              {act.type}
                            </span>
                            {act.outcome && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                <CheckCircle2 className="w-3 h-3" />
                                {act.outcome}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            {new Date(act.occurredAt).toLocaleString()}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-2.5">
                          {act.description}
                        </p>
                      </>
                    )}

                    <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-wrap">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                        <Avatar name={act.performedByName} size="xs" />
                        <span>{act.performedByName}</span>
                      </div>

                      {typeof act.durationMinutes === 'number' && act.durationMinutes > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          <Timer className="w-3 h-3 text-slate-400" />
                          {act.durationMinutes}m
                        </span>
                      )}

                      {act.attendees && (
                        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                          <Users className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[220px]">{act.attendees}</span>
                        </span>
                      )}

                      {act.followUpDate && (
                        <span className="inline-flex items-center gap-1 font-mono px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                          <Clock className="w-3 h-3" />
                          Follow-up: {act.followUpDate.split('T')[0]}
                        </span>
                      )}

                      {entityTarget && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (entityTarget.url) {
                                navigate(entityTarget.url);
                              } else if (entityTarget.id) {
                                setFocusedEntity({
                                  id: entityTarget.id,
                                  label: `${entityTarget.type}: ${entityTarget.name}`,
                                });
                              }
                            }}
                            disabled={!entityTarget.url && !entityTarget.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors disabled:opacity-80 cursor-pointer"
                            title={
                              entityTarget.url
                                ? `Open ${entityTarget.type}: ${entityTarget.name}`
                                : entityTarget.name
                            }
                          >
                            <Building2 className="w-3 h-3 text-blue-500" />
                            <span className="text-[10px] uppercase font-bold text-slate-400">
                              {entityTarget.type}:
                            </span>
                            <span>{entityTarget.name}</span>
                            {entityTarget.url && <ExternalLink className="w-2.5 h-2.5 opacity-70" />}
                          </button>
                          {entityTarget.id && (
                            <button
                              type="button"
                              onClick={() =>
                                setFocusedEntity({
                                  id: entityTarget.id!,
                                  label: `${entityTarget.type}: ${entityTarget.name}`,
                                })
                              }
                              className="px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              title={`Filter timeline to ${entityTarget.name}`}
                            >
                              Timeline
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      </DataTableShell>

      <LogTouchpointModal
        isOpen={isTouchpointModalOpen}
        leads={leads}
        contacts={contacts}
        companies={companies}
        deals={deals}
        currentUser={currentUser}
        onClose={() => setIsTouchpointModalOpen(false)}
        onSubmit={handleCreateTouchpoint}
      />
    </div>
  );
};
