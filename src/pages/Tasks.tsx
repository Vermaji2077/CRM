import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import { tasksService } from '../services/tasksService';
import { CRM_DATA_CHANGED_EVENT } from '../services/api';
import { leadsService } from '../services/leadsService';
import { contactsService } from '../services/contactsService';
import { companiesService } from '../services/companiesService';
import { dealsService } from '../services/dealsService';
import {
  Company,
  Contact,
  Deal,
  Lead,
  Task,
  TaskPriority,
  TaskStatus,
} from '../types';
import { useTeamUsers } from '../hooks/useTeamUsers';
import { useDeleteConfirm } from '../hooks/useDeleteConfirm';
import { useChatbotFormListener } from '../hooks/useChatbotFormListener';
import { PageHeader } from '../components/common/PageHeader';
import { Pagination } from '../components/common/Pagination';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { TaskFormModal, TaskFormValues } from '../components/tasks/TaskFormModal';
import {
  TASK_BUCKET_CONFIG,
  TaskBucketKey,
  TaskBucketSection,
} from '../components/tasks/TaskBucketSection';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { runWithStatusBarRefresh } from '../utils/refreshStatus';

function playTaskFeedbackSound(completed: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(completed ? 587.33 : 440, ctx.currentTime);
    if (completed) {
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    }
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
  } catch {
    // Ignore audio context restrictions cleanly
  }
}

function getTaskBucket(task: Task, todayYmd: string): TaskBucketKey {
  if (task.status === 'Completed') return 'Completed';
  const taskYmd = (task.dueDate || '').split('T')[0];
  if (!taskYmd) return 'Upcoming';
  if (taskYmd < todayYmd) return 'Overdue';
  if (taskYmd === todayYmd) return 'Due Today';
  return 'Upcoming';
}

export const Tasks: React.FC = () => {
  const { t, tStatus, tPriority } = useLanguage();
  const { showToast } = useToast();
  const { currentUser, currentOrg, hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestIdRef = useRef(0);
  const lastOrgIdRef = useRef<string | undefined>(currentOrg?.id);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [entitiesLoaded, setEntitiesLoaded] = useState(false);
  const owners = useTeamUsers();
  const [loading, setLoading] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, priorityFilter, assigneeFilter, currentOrg?.id]);

  // Section collapse state
  const [collapsedBuckets, setCollapsedBuckets] = useState<Record<TaskBucketKey, boolean>>({
    Overdue: false,
    'Due Today': false,
    Upcoming: false,
    Completed: false,
  });

  // Modals
  const [formModal, setFormModal] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    task: Task | null;
  }>({ isOpen: false, mode: 'create', task: null });

  const deleteConfirm = useDeleteConfirm<string>(async (id) => {
    try {
      await tasksService.deleteTask(id);
      showToast('Task deleted');
      setTasks((prev) => prev.filter((tk) => tk.id !== id));
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message ? err.message : 'Failed to delete task';
      showToast(msg, 'error');
    }
  });

  const loadEntities = useCallback(async () => {
    if (entitiesLoaded) return;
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
      setEntitiesLoaded(true);
    } catch {
      // Optional dropdown lists
    }
  }, [entitiesLoaded]);

  const handleChatbotTaskOpen = useCallback(() => {
    void loadEntities();
    setFormModal({ isOpen: true, mode: 'create', task: null });
  }, [loadEntities]);
  const { chatbotPrefill: chatbotTaskPrefill, clearChatbotPrefill: clearChatbotTaskPrefill } =
    useChatbotFormListener('task', handleChatbotTaskOpen);

  useEffect(() => {
    if (lastOrgIdRef.current !== currentOrg?.id) {
      lastOrgIdRef.current = currentOrg?.id;
      setTasks([]);
      setLeads([]);
      setContacts([]);
      setCompanies([]);
      setDeals([]);
      setEntitiesLoaded(false);
      setLoading(true);
    }
  }, [currentOrg?.id]);

  const fetchTasks = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const res = await tasksService.getTasks({
        status: statusFilter,
        priority: priorityFilter,
        assignedToId: assigneeFilter,
        pageSize: 200,
      });
      if (reqId !== requestIdRef.current) return;
      setTasks(res.data || []);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error(err);
      showToast('Error loading tasks', 'error');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [statusFilter, priorityFilter, assigneeFilter, currentOrg?.id, showToast]);

  useEffect(() => {
    if (formModal.isOpen && !entitiesLoaded) {
      void loadEntities();
    }
  }, [formModal.isOpen, entitiesLoaded, loadEntities]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    const onDataChanged = () => {
      void fetchTasks();
    };
    window.addEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
    return () => window.removeEventListener(CRM_DATA_CHANGED_EVENT, onDataChanged);
  }, [fetchTasks]);

  useEffect(() => {
    const openId = searchParams.get('open');
    if (!openId || loading) return;
    let active = true;
    const clearOpenParam = () => {
      if (!active) return;
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    };

    const matched = tasks.find((tk) => tk.id === openId);
    if (matched) {
      setFormModal({ isOpen: true, mode: 'edit', task: matched });
      clearOpenParam();
      return;
    }

    void tasksService
      .getTaskById(openId)
      .then((res) => {
        if (active && res.success && res.data) {
          setFormModal({ isOpen: true, mode: 'edit', task: res.data });
        }
      })
      .catch(() => {})
      .finally(clearOpenParam);

    return () => {
      active = false;
    };
  }, [searchParams, setSearchParams, tasks, loading]);

  const todayYmd = useMemo(() => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const totalTaskPages = Math.max(1, Math.ceil(tasks.length / pageSize));
  const effectiveTaskPage = Math.min(currentPage, totalTaskPages);
  const paginatedTasks = useMemo(() => {
    const start = (effectiveTaskPage - 1) * pageSize;
    return tasks.slice(start, start + pageSize);
  }, [tasks, effectiveTaskPage, pageSize]);

  const groupedTasks = useMemo(() => {
    const buckets: Record<TaskBucketKey, Task[]> = {
      Overdue: [],
      'Due Today': [],
      Upcoming: [],
      Completed: [],
    };
    paginatedTasks.forEach((task) => {
      buckets[getTaskBucket(task, todayYmd)].push(task);
    });
    return buckets;
  }, [paginatedTasks, todayYmd]);

  const handleToggleComplete = async (taskId: string) => {
    try {
      const res = await tasksService.toggleTaskComplete(taskId);
      const updated = res.data;
      setTasks((prev) => prev.map((tk) => (tk.id === taskId ? updated : tk)));
      const nowDone = updated.status === 'Completed';
      playTaskFeedbackSound(nowDone);
      showToast(
        nowDone ? `Completed "${updated.title}" & logged activity` : `Reopened "${updated.title}"`
      );
    } catch {
      showToast('Failed to update task status', 'error');
    }
  };

  const handleSaveTask = async (values: TaskFormValues) => {
    try {
      if (formModal.mode === 'create') {
        await tasksService.createTask({
          title: values.title,
          description: values.description,
          dueDate: values.dueDate,
          dueTime: values.dueTime,
          priority: values.priority,
          status: 'Pending',
          assignedToId: values.assignedToId,
          assignedToName: values.assignedToName,
          relatedEntityType: values.relatedEntityType,
          relatedEntityId: values.relatedEntityId,
          relatedEntityName: values.relatedEntityName,
        });
        showToast('Task added to schedule');
      } else if (formModal.task) {
        const res = await tasksService.updateTask(formModal.task.id, values);
        setTasks((prev) => prev.map((tk) => (tk.id === formModal.task!.id ? res.data : tk)));
        showToast('Task updated');
      }
      await fetchTasks();
    } catch {
      showToast(
        formModal.mode === 'create' ? 'Error scheduling task' : 'Error updating task',
        'error'
      );
    }
  };

  const toggleBucketCollapse = (bucket: TaskBucketKey) => {
    setCollapsedBuckets((prev) => ({ ...prev, [bucket]: !prev[bucket] }));
  };

  const bucketOrder: TaskBucketKey[] = ['Overdue', 'Due Today', 'Upcoming', 'Completed'];

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title={t('tasks.title', 'Tasks & Accountability Schedule')}
        count={tasks.length}
        countLabel="scheduled"
        subtitle={t(
          'tasks.subtitle',
          'Track overdue, due today, and upcoming deliverables linked across Leads, Contacts, Companies, and Deals.'
        )}
        actions={
          hasPermission('tasks.create') ? (
            <button
              type="button"
              onClick={() => setFormModal({ isOpen: true, mode: 'create', task: null })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t('tasks.new_task', 'New Task')}</span>
            </button>
          ) : undefined
        }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {bucketOrder.map((bucket) => {
          const cfg = TASK_BUCKET_CONFIG[bucket];
          const Icon = cfg.icon;
          const count = groupedTasks[bucket].length;
          return (
            <div
              key={bucket}
              className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between"
            >
              <div>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {cfg.label}
                </span>
                <p className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                  {count}
                </p>
              </div>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${cfg.badgeClass}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by task priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
          >
            <option value="All">{t('tasks.all_priorities', 'All Priorities')}</option>
            <option value="Urgent">{tPriority('Urgent')}</option>
            <option value="High">{tPriority('High')}</option>
            <option value="Medium">{tPriority('Medium')}</option>
            <option value="Low">{tPriority('Low')}</option>
          </select>

          <select
            aria-label="Filter by task assignee"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
          >
            <option value="All">All Assignees</option>
            {owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by task status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | TaskStatus)}
            className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium"
          >
            <option value="All">{t('tasks.all_statuses', 'All Statuses')}</option>
            <option value="Pending">{tStatus('Pending')}</option>
            <option value="In Progress">{tStatus('In Progress')}</option>
            <option value="Overdue">Overdue</option>
            <option value="Completed">{tStatus('Completed')}</option>
          </select>

          <button
            type="button"
            onClick={() => void runWithStatusBarRefresh(fetchTasks, 'Tasks')}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title={t('common.refresh', 'Refresh list')}
            aria-label={t('common.refresh', 'Refresh list')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Grouped Task Sections */}
      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <LoadingSkeleton count={6} />
        </div>
      ) : tasks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs p-6">
          <EmptyState
            title={t('tasks.no_tasks', 'No tasks found')}
            description={t(
              'tasks.no_tasks_desc',
              'You are caught up! Schedule a follow-up task linked to any Lead, Contact, Company, or Deal.'
            )}
            actionLabel={t('tasks.schedule_task', 'New Task')}
            onAction={() => setFormModal({ isOpen: true, mode: 'create', task: null })}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {bucketOrder.map((bucket) => (
            <TaskBucketSection
              key={bucket}
              bucket={bucket}
              tasks={groupedTasks[bucket]}
              isCollapsed={collapsedBuckets[bucket]}
              canUpdate={hasPermission('tasks.update')}
              canDelete={hasPermission('tasks.delete')}
              onToggleCollapse={() => toggleBucketCollapse(bucket)}
              onToggleComplete={handleToggleComplete}
              onEdit={(task) => setFormModal({ isOpen: true, mode: 'edit', task })}
              onNavigate={(to) => navigate(to)}
              onRequestDelete={deleteConfirm.requestDelete}
            />
          ))}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden [&>div]:border-t-0">
            <Pagination
              currentPage={effectiveTaskPage}
              totalItems={tasks.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>
      )}

      <TaskFormModal
        isOpen={formModal.isOpen}
        mode={formModal.mode}
        initialTask={formModal.task}
        leads={leads}
        contacts={contacts}
        companies={companies}
        deals={deals}
        owners={owners}
        defaultOwner={currentUser}
        chatbotPrefill={chatbotTaskPrefill}
        onClose={() => {
          setFormModal({ isOpen: false, mode: 'create', task: null });
          clearChatbotTaskPrefill();
        }}
        onSubmit={handleSaveTask}
      />

      <ConfirmDialog
        isOpen={deleteConfirm.isOpen}
        onClose={deleteConfirm.close}
        onConfirm={deleteConfirm.confirm}
        title="Delete Task"
        message="Are you sure you want to delete this scheduled task? This action cannot be undone."
        confirmLabel="Delete"
        isDestructive={true}
        isLoading={deleteConfirm.isConfirming}
      />
    </div>
  );
};
