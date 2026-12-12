import React, { useState, useEffect } from 'react';
import { CheckSquare } from 'lucide-react';
import { Modal } from './Modal';
import { FormModalFooter } from './FormModalFooter';

export type FollowUpPriority = 'Urgent' | 'High' | 'Medium' | 'Low';

export interface FollowUpTaskPayload {
  title: string;
  dueDate: string;
  priority: FollowUpPriority;
  description: string;
}

interface FollowUpTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetName: string;
  initialTitle: string;
  initialDescription: string;
  descriptionLabel?: string;
  onSubmit: (payload: FollowUpTaskPayload) => Promise<void>;
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white';

export const FollowUpTaskModal: React.FC<FollowUpTaskModalProps> = ({
  isOpen,
  onClose,
  targetName,
  initialTitle,
  initialDescription,
  descriptionLabel = 'Task Context & Instructions',
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<FollowUpPriority>('Medium');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(initialTitle);
    setDescription(initialDescription);
    setPriority('Medium');
    setDueDate(new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10));
    setSubmitting(false);
  }, [isOpen, initialTitle, initialDescription]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({ title: title.trim(), dueDate, priority, description: description.trim() });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Schedule Follow-up Action"
      subtitle={`Create actionable CRM task for ${targetName || 'Account'}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="followup-task-title" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Task Title *
          </label>
          <input
            id="followup-task-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="followup-task-due" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Due Date *
            </label>
            <input
              id="followup-task-due"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="followup-task-priority" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Priority
            </label>
            <select
              id="followup-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as FollowUpPriority)}
              className={INPUT_CLASS}
            >
              <option value="Urgent">Urgent Priority</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="followup-task-desc" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {descriptionLabel}
          </label>
          <textarea
            id="followup-task-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel="Create Task"
          submittingLabel="Creating..."
          submitting={submitting}
          submitIcon={<CheckSquare className="w-3.5 h-3.5" />}
        />
      </form>
    </Modal>
  );
};
