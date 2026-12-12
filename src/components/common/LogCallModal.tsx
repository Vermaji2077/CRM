import React, { useState, useEffect } from 'react';
import { PhoneCall } from 'lucide-react';
import { Modal } from './Modal';
import { FormModalFooter } from './FormModalFooter';

export type CallOutcome = 'Connected' | 'Left Voicemail' | 'Busy' | 'Wrong Number';

export interface LogCallPayload {
  outcome: CallOutcome;
  duration: string;
  notes: string;
}

interface LogCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetName: string;
  targetSummary: string;
  targetLabel?: string;
  notesLabel?: string;
  notesPlaceholder?: string;
  onSubmit: (payload: LogCallPayload) => Promise<void>;
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white';

export const LogCallModal: React.FC<LogCallModalProps> = ({
  isOpen,
  onClose,
  targetName,
  targetSummary,
  targetLabel = 'Stakeholder',
  notesLabel = 'Call Summary & Notes *',
  notesPlaceholder = 'Discussed requirements, stakeholder requested proposal revision and next step call...',
  onSubmit,
}) => {
  const [outcome, setOutcome] = useState<CallOutcome>('Connected');
  const [duration, setDuration] = useState('5');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setOutcome('Connected');
    setDuration('5');
    setNotes('');
    setSubmitting(false);
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({ outcome, duration, notes });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Log Communication Touchpoint: Outbound Call"
      subtitle={`Record interaction touchpoint for ${targetName || 'Contact'}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="logcall-target" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {targetLabel}
          </label>
          <input
            id="logcall-target"
            type="text"
            readOnly
            value={targetSummary}
            className="w-full px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-400 font-medium"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="logcall-outcome" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Call Outcome *
            </label>
            <select
              id="logcall-outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as CallOutcome)}
              className={INPUT_CLASS}
            >
              <option value="Connected">Connected (Discussion Held)</option>
              <option value="Left Voicemail">Left Voicemail / Message</option>
              <option value="Busy">Line Busy</option>
              <option value="Wrong Number">Wrong Number / Invalid</option>
            </select>
          </div>

          <div>
            <label htmlFor="logcall-duration" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Call Duration (Minutes)
            </label>
            <input
              id="logcall-duration"
              type="number"
              min="1"
              max="180"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div>
          <label htmlFor="logcall-notes" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            {notesLabel}
          </label>
          <textarea
            id="logcall-notes"
            required
            rows={3}
            placeholder={notesPlaceholder}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel="Save Call Touchpoint"
          submittingLabel="Recording..."
          submitting={submitting}
          variant="emerald"
          submitIcon={<PhoneCall className="w-3.5 h-3.5" />}
        />
      </form>
    </Modal>
  );
};
