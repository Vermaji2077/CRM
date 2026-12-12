import React, { useState } from 'react';
import { Organization } from '../../types';
import { settingsService } from '../../services/settingsService';
import { useToast } from '../../context/ToastContext';
import { collapseMultipleSpaces, hasMultipleSpaces } from '../../utils/inputSanitizers';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';

interface AddOrganizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (org: Organization, switchToNew: boolean) => Promise<void> | void;
}

export const AddOrganizationModal: React.FC<AddOrganizationModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('Enterprise Software & IT Solutions');
  const [currency, setCurrency] = useState('INR');
  const [timezone, setTimezone] = useState('Asia/Kolkata (IST +5:30)');
  const [fiscalYearStart, setFiscalYearStart] = useState<'April' | 'January'>('April');
  const [plan, setPlan] = useState<'Starter' | 'Professional' | 'Enterprise'>('Enterprise');
  const [switchAfterCreate, setSwitchAfterCreate] = useState(true);
  const [isCreating, setIsCreating] = useState(false);

  const resetForm = () => {
    setName('');
    setIndustry('Enterprise Software & IT Solutions');
    setCurrency('INR');
    setTimezone('Asia/Kolkata (IST +5:30)');
    setFiscalYearStart('April');
    setPlan('Enterprise');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = collapseMultipleSpaces(name).trim();
    const cleanIndustry = collapseMultipleSpaces(industry).trim();
    if (cleanName.length < 2) {
      showToast('Organization name must be at least 2 characters.', 'error');
      return;
    }
    if (hasMultipleSpaces(name)) {
      showToast('Organization name cannot contain multiple consecutive spaces.', 'error');
      return;
    }

    setIsCreating(true);
    try {
      const res = await settingsService.createOrganization({
        name: cleanName,
        industry: cleanIndustry || 'Enterprise Software & IT Solutions',
        currency,
        timezone,
        fiscalYearStart,
        plan,
      });

      if (res.success && res.data) {
        await onCreated(res.data, switchAfterCreate);
        resetForm();
        onClose();
      } else {
        showToast(res.message || 'Failed to create organization.', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to create organization.', 'error');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="lg"
      title="Add New Organization"
      subtitle="Create an isolated CRM tenant workspace (Super Admin only)."
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="add-org-name" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
            Organization Name *
          </label>
          <input
            id="add-org-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(collapseMultipleSpaces(e.target.value))}
            placeholder="e.g. Horizon FinTech Solutions"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label htmlFor="add-org-industry" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
            Industry *
          </label>
          <input
            id="add-org-industry"
            type="text"
            required
            value={industry}
            onChange={(e) => setIndustry(collapseMultipleSpaces(e.target.value))}
            placeholder="e.g. Enterprise Software & Cloud"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="add-org-currency" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
              Base Currency
            </label>
            <select
              id="add-org-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            >
              <option value="INR">INR ₹ (Indian Rupee)</option>
              <option value="USD">USD $ (US Dollar)</option>
              <option value="EUR">EUR € (Euro)</option>
              <option value="GBP">GBP £ (British Pound)</option>
            </select>
          </div>

          <div>
            <label htmlFor="add-org-plan" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
              Subscription Plan
            </label>
            <select
              id="add-org-plan"
              value={plan}
              onChange={(e) => setPlan(e.target.value as 'Starter' | 'Professional' | 'Enterprise')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            >
              <option value="Enterprise">Enterprise</option>
              <option value="Professional">Professional</option>
              <option value="Starter">Starter</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="add-org-timezone" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
              Timezone
            </label>
            <select
              id="add-org-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            >
              <option value="Asia/Kolkata (IST +5:30)">Asia/Kolkata (IST +5:30)</option>
              <option value="America/New_York (EST -5:00)">America/New_York (EST -5:00)</option>
              <option value="Europe/London (GMT +0:00)">Europe/London (GMT +0:00)</option>
              <option value="Asia/Singapore (SGT +8:00)">Asia/Singapore (SGT +8:00)</option>
            </select>
          </div>

          <div>
            <label htmlFor="add-org-fiscal" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
              Fiscal Year Start
            </label>
            <select
              id="add-org-fiscal"
              value={fiscalYearStart}
              onChange={(e) => setFiscalYearStart(e.target.value as 'April' | 'January')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            >
              <option value="April">April – March</option>
              <option value="January">January – December</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={switchAfterCreate}
            onChange={(e) => setSwitchAfterCreate(e.target.checked)}
            className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
          />
          <span>Switch to this organization workspace immediately after creating</span>
        </label>

        <FormModalFooter
          onCancel={onClose}
          submitLabel="Create Organization"
          submittingLabel="Provisioning Organization..."
          submitting={isCreating}
        />
      </form>
    </Modal>
  );
};
