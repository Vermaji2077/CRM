import React, { useRef, useState } from 'react';
import { WorkflowActionType, WorkflowTrigger } from '../../types';
import { enterpriseService } from '../../services/enterpriseService';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';
import { Modal } from '../common/Modal';

interface WorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}

export const WorkflowModal: React.FC<WorkflowModalProps> = React.memo(({ isOpen, onClose, onCreated }) => {
  const { showToast } = useToast();
  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] = useState<WorkflowTrigger>('lead.high_score');
  const [wfAction, setWfAction] = useState<WorkflowActionType>('send_notification');
  const [wfCondVal, setWfCondVal] = useState('80');
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = wfName.trim();
    if (!trimmedName || submitting || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await runWithActionProgress(
        'Creating workflow rule...',
        () =>
          enterpriseService.createWorkflow({
            name: trimmedName,
            description: `When ${wfTrigger}, run ${wfAction}`,
            trigger: wfTrigger,
            conditionField: wfTrigger === 'lead.high_score' ? 'leadScore' : undefined,
            conditionOperator: wfTrigger === 'lead.high_score' ? 'gte' : undefined,
            conditionValue: wfTrigger === 'lead.high_score' ? wfCondVal : undefined,
            actionType: wfAction,
            actionConfig: { title: trimmedName },
          }),
        `wf-create-${trimmedName.toLowerCase()}`
      );
      if (res?.success) {
        showToast('Workflow automation saved', 'success');
        setWfName('');
        onClose();
        await onCreated();
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to save workflow', 'error');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Workflow Automation"
      subtitle="Automate tasks, notifications, or escalations on CRM lifecycle triggers."
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <input
          type="text"
          required
          value={wfName}
          onChange={(e) => setWfName(e.target.value)}
          placeholder="Rule Name"
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <select
          value={wfTrigger}
          onChange={(e) => setWfTrigger(e.target.value as WorkflowTrigger)}
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="lead.high_score">When Lead Score &gt;= Threshold</option>
          <option value="lead.created">When Lead Created</option>
          <option value="deal.stage_changed">When Deal Stage Changed</option>
          <option value="ticket.created">When Ticket Created</option>
          <option value="ticket.sla_breached">When Ticket SLA Breached</option>
          <option value="campaign.launched">When Campaign Launched</option>
        </select>
        {wfTrigger === 'lead.high_score' && (
          <input
            type="number"
            min={1}
            max={100}
            value={wfCondVal}
            onChange={(e) => setWfCondVal(e.target.value)}
            placeholder="Minimum Lead Score"
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        )}
        <select
          value={wfAction}
          onChange={(e) => setWfAction(e.target.value as WorkflowActionType)}
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="send_notification">Send Real-time Notification</option>
          <option value="create_task">Create Follow-up Task</option>
          <option value="escalate_ticket">Escalate Ticket</option>
          <option value="fire_webhook">Dispatch Webhook</option>
        </select>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Saving...' : 'Save Workflow'}
          </button>
        </div>
      </form>
    </Modal>
  );
});
