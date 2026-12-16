import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Play } from 'lucide-react';
import { WorkflowRule } from '../../types';

interface WorkflowsPanelProps {
  workflows: WorkflowRule[];
  highlightedId?: string | null;
  busyId?: string | null;
  onToggle: (wf: WorkflowRule) => void;
  onExecute: (wf: WorkflowRule) => void;
  onDelete: (id: string) => void;
}

const getTriggerTargetRoute = (trigger: string): { label: string; route: string } | null => {
  if (trigger.startsWith('ticket.')) return { label: 'Open Tickets', route: '/tickets' };
  if (trigger.startsWith('lead.')) return { label: 'Open Leads', route: '/leads' };
  if (trigger.startsWith('deal.')) return { label: 'Open Deals', route: '/deals' };
  if (trigger.startsWith('campaign.')) return { label: 'Open Campaigns', route: '/marketing' };
  return null;
};

export const WorkflowsPanel: React.FC<WorkflowsPanelProps> = React.memo(({
  workflows,
  highlightedId,
  busyId,
  onToggle,
  onExecute,
  onDelete,
}) => {
  const navigate = useNavigate();

  if (workflows.length === 0) {
    return (
      <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
        No workflow automations configured yet. Click &ldquo;New Workflow Rule&rdquo; to automate CRM triggers.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {workflows.map((wf) => {
        const target = getTriggerTargetRoute(wf.trigger);
        const isHighlighted = highlightedId === wf.id;

        return (
          <div
            key={wf.id}
            className={`p-5 rounded-2xl bg-white dark:bg-slate-900 border space-y-3 text-xs transition-colors ${
              isHighlighted
                ? 'border-blue-500 ring-2 ring-blue-500/20'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">{wf.name}</h3>
                <p className="text-slate-500 mt-0.5">{wf.description}</p>
              </div>
              <button
                type="button"
                disabled={busyId === wf.id}
                onClick={() => onToggle(wf)}
                className={`px-2.5 py-0.5 rounded-full font-semibold disabled:opacity-50 cursor-pointer shrink-0 ${
                  wf.enabled
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                }`}
              >
                {wf.enabled ? 'Enabled' : 'Paused'}
              </button>
            </div>

            <div className="font-mono text-[11px] bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl flex items-center justify-between gap-2">
              <div>
                IF <strong>{wf.trigger}</strong>
                {wf.conditionField
                  ? ` (${wf.conditionField} ${wf.conditionOperator} ${wf.conditionValue})`
                  : ''}{' '}
                THEN <strong>{wf.actionType}</strong>
              </div>
              {target && (
                <button
                  type="button"
                  onClick={() => navigate(target.route)}
                  className="font-sans text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                >
                  <span>{target.label}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-slate-500">Executions: {wf.runCount}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={busyId === wf.id}
                  onClick={() => onExecute(wf)}
                  className="text-blue-600 hover:underline inline-flex items-center gap-1 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Test Run</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === wf.id}
                  onClick={() => onDelete(wf.id)}
                  className="text-rose-600 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
});
