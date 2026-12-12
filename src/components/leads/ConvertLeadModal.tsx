import React, { useState, useEffect } from 'react';
import { Lead } from '../../types';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';

interface ConvertLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead: Lead | null;
  currentUserName: string;
  isConverting: boolean;
  onConfirm: (options: {
    createDeal: boolean;
    dealName: string;
    dealValue: number;
  }) => Promise<void>;
}

export const ConvertLeadModal: React.FC<ConvertLeadModalProps> = ({
  isOpen,
  onClose,
  lead,
  currentUserName,
  isConverting,
  onConfirm,
}) => {
  const [createDealOption, setCreateDealOption] = useState(true);
  const [dealName, setDealName] = useState('');
  const [dealValue, setDealValue] = useState(0);

  useEffect(() => {
    if (!isOpen || !lead) return;
    setCreateDealOption(true);
    setDealName(`${lead.companyName} CRM Expansion`);
    setDealValue(lead.estimatedValue || 800000);
  }, [isOpen, lead]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="1-Click Lead Conversion Workflow"
      subtitle={lead ? `Convert ${lead.name} (${lead.companyName})` : ''}
    >
      <div className="space-y-4 text-xs">
        <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl space-y-1.5 border border-slate-200 dark:border-slate-700">
          <p className="font-semibold text-slate-900 dark:text-white">
            Automated Actions on Confirmation:
          </p>
          <p className="text-slate-600 dark:text-slate-300">
            1. Create permanent <strong>Contact</strong> ({lead?.name} — {lead?.email}).
          </p>
          <p className="text-slate-600 dark:text-slate-300">
            2. Link or create <strong>Company Account</strong> ({lead?.companyName}).
          </p>
          <p className="text-slate-600 dark:text-slate-300">
            3. Log automated audit entry (&ldquo;Lead converted to Deal by {currentUserName}&rdquo;).
          </p>
          <p className="text-slate-600 dark:text-slate-300">
            4. Mark Lead status as <strong>Converted</strong> with direct Deal link.
          </p>
        </div>

        <div className="space-y-3 pt-1">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={createDealOption}
              onChange={(e) => setCreateDealOption(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="font-semibold text-slate-900 dark:text-white">
              Create new Opportunity / Deal in &ldquo;Qualified&rdquo; pipeline stage
            </span>
          </label>

          {createDealOption && (
            <div className="pl-6 space-y-3">
              <div>
                <label htmlFor="convert-deal-title" className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Deal Title
                </label>
                <input
                  id="convert-deal-title"
                  type="text"
                  value={dealName}
                  onChange={(e) => setDealName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="convert-deal-value" className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Opportunity Value (₹)
                </label>
                <input
                  id="convert-deal-value"
                  type="number"
                  value={dealValue}
                  onChange={(e) => setDealValue(Number(e.target.value))}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel="Confirm Conversion"
          submittingLabel="Converting..."
          submitting={isConverting}
          variant="emerald"
          submitType="button"
          onSubmitClick={() => onConfirm({ createDeal: createDealOption, dealName, dealValue })}
        />
      </div>
    </Modal>
  );
};
