import React from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Task } from '../../types';
import { Avatar } from '../common/Avatar';
import { PriorityBadge } from '../common/PriorityBadge';
import { RowActionButtons } from '../common/RowActionButtons';
import { resolveRelatedEntityTarget } from '../../utils/entityLinks';

export type TaskBucketKey = 'Overdue' | 'Due Today' | 'Upcoming' | 'Completed';

export const TASK_BUCKET_CONFIG: Record<
  TaskBucketKey,
  {
    label: string;
    headerClass: string;
    badgeClass: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  Overdue: {
    label: 'Overdue',
    headerClass: 'text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30',
    badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    icon: AlertTriangle,
  },
  'Due Today': {
    label: 'Due Today',
    headerClass: 'text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30',
    badgeClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    icon: Clock,
  },
  Upcoming: {
    label: 'Upcoming',
    headerClass: 'text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30',
    badgeClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    icon: Calendar,
  },
  Completed: {
    label: 'Completed',
    headerClass: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    icon: CheckCircle2,
  },
};

interface TaskBucketSectionProps {
  bucket: TaskBucketKey;
  tasks: Task[];
  isCollapsed: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onToggleCollapse: () => void;
  onToggleComplete: (taskId: string) => void;
  onEdit: (task: Task) => void;
  onNavigate?: (to: string) => void;
  onRequestDelete: (taskId: string) => void;
}

export const TaskBucketSection: React.FC<TaskBucketSectionProps> = ({
  bucket,
  tasks,
  isCollapsed,
  canUpdate,
  canDelete,
  onToggleCollapse,
  onToggleComplete,
  onEdit,
  onNavigate,
  onRequestDelete,
}) => {
  if (tasks.length === 0) return null;
  const cfg = TASK_BUCKET_CONFIG[bucket];
  const Icon = cfg.icon;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={onToggleCollapse}
        className={`w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold border-b border-slate-200/70 dark:border-slate-800 transition-colors cursor-pointer ${cfg.headerClass}`}
      >
        <div className="flex items-center gap-2">
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          <Icon className="w-4 h-4" />
          <span>{cfg.label}</span>
          <span className={`px-2 py-0.2 rounded-full text-[11px] font-mono ${cfg.badgeClass}`}>
            {tasks.length}
          </span>
        </div>
        <span className="text-[11px] font-normal opacity-80">
          {isCollapsed ? 'Show tasks' : 'Collapse'}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {!isCollapsed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="divide-y divide-slate-100 dark:divide-slate-800"
          >
            {tasks.map((task) => {
              const isCompleted = task.status === 'Completed';
              const isOverdue = bucket === 'Overdue';
              const entityTarget = resolveRelatedEntityTarget(task);

              return (
                <div
                  key={task.id}
                  className={`p-3.5 flex items-start sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                    isCompleted ? 'opacity-70 bg-slate-50/40 dark:bg-slate-950/30' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    {canUpdate ? (
                      <button
                        type="button"
                        aria-label={isCompleted ? 'Mark task pending' : 'Mark task complete'}
                        onClick={() => onToggleComplete(task.id)}
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                          isCompleted
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                            : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30'
                        }`}
                      >
                        {isCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </button>
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          isCompleted
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {isCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </span>
                    )}

                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onEdit(task)}
                        className="w-full text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                        title="Open task card"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-semibold text-xs group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors ${
                              isCompleted
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {task.title}
                          </span>
                          <PriorityBadge priority={task.priority} />
                          {task.status === 'In Progress' && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                              In Progress
                            </span>
                          )}
                        </div>

                        {task.description && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                            {task.description}
                          </p>
                        )}
                      </button>

                      <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1.5 flex-wrap">
                        <div
                          className={`flex items-center gap-1 font-mono ${
                            isOverdue ? 'text-rose-600 dark:text-rose-400 font-bold' : ''
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          <span>
                            {task.dueDate.split('T')[0]}
                            {task.dueTime ? ` at ${task.dueTime}` : ''}
                          </span>
                        </div>

                        {entityTarget && (
                          entityTarget.url && onNavigate ? (
                            <button
                              type="button"
                              onClick={() => onNavigate(entityTarget.url!)}
                              title={`Open ${entityTarget.type}: ${entityTarget.name}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors cursor-pointer"
                            >
                              <Link2 className="w-3 h-3 text-blue-500 shrink-0" />
                              <span className="text-[10px] uppercase font-bold text-slate-400">
                                {entityTarget.type}:
                              </span>
                              <span className="truncate max-w-[160px]">{entityTarget.name}</span>
                              <ExternalLink className="w-2.5 h-2.5 opacity-70 shrink-0" />
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                              <Link2 className="w-3 h-3 text-blue-500 shrink-0" />
                              <span className="text-[10px] uppercase font-bold text-slate-400">
                                {entityTarget.type}:
                              </span>
                              <span className="truncate max-w-[160px]">{entityTarget.name}</span>
                            </span>
                          )
                        )}

                        {isCompleted && task.completedAt && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckSquare className="w-3 h-3" />
                            Done {new Date(task.completedAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 mr-1">
                      <Avatar name={task.assignedToName} size="xs" />
                      <span className="truncate max-w-[115px]">{task.assignedToName}</span>
                    </div>

                    <RowActionButtons
                      onEdit={canUpdate ? () => onEdit(task) : undefined}
                      editTitle="Edit task"
                      onDelete={canDelete ? () => onRequestDelete(task.id) : undefined}
                      deleteTitle="Delete task"
                    />
                  </div>
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
