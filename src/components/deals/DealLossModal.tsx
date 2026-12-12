import React, { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import { Deal } from '../../types';
import { LOSS_REASONS, LossReason } from '../../services/dealsService';
import { formatLakhs } from './dealUtils';

interface DealLossModalProps {
  deal: Deal | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirmLost: (dealId: string, reason: LossReason, notes?: string) => Promise<void>;
}

export const DealLossModal: React.FC<DealLossModalProps> = ({
  deal,
  isOpen,
  onClose,
  onConfirmLost,
}) => {
  const [selectedReason, setSelectedReason] = useState<LossReason>('Price Too High');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedReason('Price Too High');
      setNotes(deal?.notes || '');
      setSubmitting(false);
    }
  }, [isOpen, deal]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deal) return;
    setSubmitting(true);
    try {
      await onConfirmLost(deal.id, selectedReason, notes.trim() || undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Mark Deal as Closed Lost"
      subtitle={
        deal
          ? `Archive "${deal.name}" (${formatLakhs(deal.value)}) and record why this opportunity was lost.`
          : 'Record loss justification before archiving this deal.'
      }
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Win probability will be set to <span className="font-mono font-bold">0%</span>, actual close date recorded, and an automated activity entry added.
          </p>
        </div>

        <div>
          <span id="deal-loss-reason-label" className="block font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Primary Loss Reason *
          </span>
          <div role="group" aria-labelledby="deal-loss-reason-label" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {LOSS_REASONS.map((reason) => {
              const active = selectedReason === reason;
              return (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setSelectedReason(reason)}
                  className={`px-3 py-2.5 rounded-xl border text-left font-medium transition-all flex items-center justify-between ${
                    active
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-400 dark:hover:border-rose-500'
                  }`}
                >
                  <span>{reason}</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      active ? 'bg-white' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="deal-loss-notes" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Post-Mortem Notes <span className="text-slate-500 dark:text-slate-400 font-normal">(Optional)</span>
          </label>
          <textarea
            id="deal-loss-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Share competitor pricing, missing requirements, or budget revisit timeline..."
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/40"
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel="Confirm Closed Lost"
          submittingLabel="Archiving..."
          submitting={submitting}
          variant="rose"
        />
      </form>
    </Modal>
  );
};
