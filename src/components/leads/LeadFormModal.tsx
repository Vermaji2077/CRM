import React, { useState, useEffect, useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { Lead, LeadSource, LeadStatus } from '../../types';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import { AiScoreIntentBadge } from './AiScoreIntentBadge';
import { calculatePredictiveLeadScore } from '../../utils/leadScoring';
import { collapseMultipleSpaces, stripWhitespace } from '../../utils/inputSanitizers';
import { useLanguage } from '../../context/LanguageContext';
import { useRegisterOpenForm } from '../../hooks/useChatbotFormListener';

export interface LeadFormValues {
  name: string;
  companyName: string;
  email: string;
  phone: string;
  title: string;
  companySize: string;
  location: string;
  source: LeadSource;
  status: LeadStatus;
  estimatedValue: number;
  notes: string;
}

interface LeadFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead?: Lead | null;
  chatbotPrefill?: Record<string, string | number | null> | null;
  onSubmit: (values: LeadFormValues, predictedScore: number) => Promise<void>;
}

const LEAD_STATUSES: LeadStatus[] = ['New', 'Contacted', 'Qualified', 'Unqualified', 'Converted'];
const LEAD_SOURCES: LeadSource[] = [
  'Website',
  'Referral',
  'LinkedIn',
  'Advertisement',
  'Cold Call',
  'Email',
  'Event',
  'Other',
];
const COMPANY_SIZE_OPTIONS = ['500+', '100-499', '10-99', '1-9'];

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white';

const INITIAL_VALUES: LeadFormValues = {
  name: '',
  companyName: '',
  email: '',
  phone: '',
  title: '',
  companySize: '100-499',
  location: 'Bengaluru, Karnataka',
  source: 'Website',
  status: 'New',
  estimatedValue: 0,
  notes: '',
};

export const LeadFormModal: React.FC<LeadFormModalProps> = ({
  isOpen,
  onClose,
  lead,
  chatbotPrefill,
  onSubmit,
}) => {
  const { t, tStatus, tSource } = useLanguage();
  const isEdit = Boolean(lead);
  useRegisterOpenForm('lead', isOpen && !isEdit);

  const [values, setValues] = useState<LeadFormValues>(INITIAL_VALUES);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFormErrors({});
    setSubmitting(false);
    if (lead) {
      setValues({
        name: lead.name || '',
        companyName: lead.companyName || '',
        email: lead.email || '',
        phone: lead.phone || '',
        title: lead.title || '',
        companySize: lead.companySize || '100-499',
        location: lead.location || '',
        source: lead.source || 'Website',
        status: lead.status || 'New',
        estimatedValue: lead.estimatedValue || 0,
        notes: lead.notes || '',
      });
    } else if (chatbotPrefill) {
      const str = (k: string) =>
        chatbotPrefill[k] !== null && chatbotPrefill[k] !== undefined ? String(chatbotPrefill[k]) : '';
      const rawNum = chatbotPrefill.estimatedValue;
      setValues({
        name: str('name'),
        companyName: str('companyName'),
        email: str('email'),
        phone: str('phone'),
        title: str('title'),
        companySize: str('companySize'),
        location: str('location'),
        source: (str('source') as LeadSource) || 'Website',
        status: (str('status') as LeadStatus) || 'New',
        estimatedValue: typeof rawNum === 'number' && Number.isFinite(rawNum) ? rawNum : 0,
        notes: str('notes'),
      });
    } else {
      setValues(INITIAL_VALUES);
    }
  }, [isOpen, lead, chatbotPrefill]);

  const previewInsight = useMemo(
    () =>
      calculatePredictiveLeadScore({
        title: values.title,
        companySize: values.companySize,
        source: values.source,
        status: values.status,
        estimatedValue: values.estimatedValue,
        phone: values.phone,
        email: values.email,
        notes: values.notes,
        lastContactedAt: lead?.lastContactedAt || new Date().toISOString(),
        engagementCount: lead?.engagementCount || 0,
      }),
    [values, lead]
  );

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (values.name.trim().length < 2) errors.name = 'Full name must be at least 2 characters.';
    if (values.companyName.trim().length < 2) {
      errors.companyName = 'Company name must be at least 2 characters.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      errors.email = 'Please enter a valid work email address.';
    }
    if (values.phone.trim().length < 7) {
      errors.phone = 'Phone number must be at least 7 digits.';
    }
    if (Number(values.estimatedValue) < 0) {
      errors.estimatedValue = 'Estimated value cannot be negative.';
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      await onSubmit(
        {
          ...values,
          name: values.name.trim(),
          companyName: values.companyName.trim(),
          email: values.email.trim().toLowerCase(),
          phone: values.phone.trim(),
          title: values.title.trim(),
          location: values.location.trim(),
          estimatedValue: Number(values.estimatedValue) || 0,
          notes: values.notes.trim(),
        },
        previewInsight.score
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Edit Lead & Qualification Status' : 'Add Inbound Lead'}
      subtitle={
        isEdit && lead
          ? `Updating ${lead.name} automatically re-evaluates AI score.`
          : 'Record prospect details — AI Lead Score calculates automatically.'
      }
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {isEdit ? 'Live Re-evaluated AI Score:' : 'Predicted AI Lead Score:'}
            </span>
          </div>
          <AiScoreIntentBadge score={previewInsight.score} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="lead-form-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Full Name *
            </label>
            <input
              id="lead-form-name"
              type="text"
              required
              placeholder="e.g. Vikram Patel"
              value={values.name}
              onChange={(e) => setValues({ ...values, name: collapseMultipleSpaces(e.target.value) })}
              className={INPUT_CLASS}
            />
            {formErrors.name && <p className="text-rose-500 mt-1">{formErrors.name}</p>}
          </div>

          <div>
            <label htmlFor="lead-form-company" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Company / Organization *
            </label>
            <input
              id="lead-form-company"
              type="text"
              required
              placeholder="e.g. Solaris Cloud Systems"
              value={values.companyName}
              onChange={(e) =>
                setValues({ ...values, companyName: collapseMultipleSpaces(e.target.value) })
              }
              className={INPUT_CLASS}
            />
            {formErrors.companyName && (
              <p className="text-rose-500 mt-1">{formErrors.companyName}</p>
            )}
          </div>
        </div>

        {isEdit && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="lead-form-status" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                id="lead-form-status"
                value={values.status}
                onChange={(e) => setValues({ ...values, status: e.target.value as LeadStatus })}
                className={INPUT_CLASS}
              >
                {LEAD_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {tStatus(st)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lead-form-location" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Location
              </label>
              <input
                id="lead-form-location"
                type="text"
                placeholder="e.g. Bengaluru, Karnataka"
                value={values.location}
                onChange={(e) => setValues({ ...values, location: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="lead-form-title" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Job Title (Weights Seniority)
            </label>
            <input
              id="lead-form-title"
              type="text"
              placeholder="e.g. VP Engineering / Director / Manager"
              value={values.title}
              onChange={(e) => setValues({ ...values, title: collapseMultipleSpaces(e.target.value) })}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="lead-form-company-size" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Company Size Tier
            </label>
            <select
              id="lead-form-company-size"
              value={values.companySize}
              onChange={(e) => setValues({ ...values, companySize: e.target.value })}
              className={INPUT_CLASS}
            >
              <option value="">Not specified (null)</option>
              {COMPANY_SIZE_OPTIONS.map((tier) => (
                <option key={tier} value={tier}>
                  {tier} employees
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="lead-form-email" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Work Email *
            </label>
            <input
              id="lead-form-email"
              type="email"
              required
              placeholder="vikram@solaris.io"
              value={values.email}
              onKeyDown={(e) => {
                if (e.key === ' ') e.preventDefault();
              }}
              onChange={(e) => setValues({ ...values, email: stripWhitespace(e.target.value) })}
              className={INPUT_CLASS}
            />
            {formErrors.email && <p className="text-rose-500 mt-1">{formErrors.email}</p>}
          </div>

          <div>
            <label htmlFor="lead-form-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Phone *
            </label>
            <input
              id="lead-form-phone"
              type="text"
              required
              placeholder="+91 98200 12345"
              value={values.phone}
              onChange={(e) => setValues({ ...values, phone: e.target.value })}
              className={INPUT_CLASS}
            />
            {formErrors.phone && <p className="text-rose-500 mt-1">{formErrors.phone}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="lead-form-source" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('modal.acq_source', 'Acquisition Source')}
            </label>
            <select
              id="lead-form-source"
              value={values.source}
              onChange={(e) => setValues({ ...values, source: e.target.value as LeadSource })}
              className={INPUT_CLASS}
            >
              {LEAD_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {tSource(src)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lead-form-value" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Estimated Value (₹)
            </label>
            <input
              id="lead-form-value"
              type="number"
              min={0}
              value={values.estimatedValue}
              onChange={(e) => setValues({ ...values, estimatedValue: Number(e.target.value) })}
              className={INPUT_CLASS}
            />
            {formErrors.estimatedValue && (
              <p className="text-rose-500 mt-1">{formErrors.estimatedValue}</p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="lead-form-notes" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Qualification Notes
          </label>
          <textarea
            id="lead-form-notes"
            rows={2}
            placeholder="Discovery pain points, timeline, or requirements..."
            value={values.notes}
            onChange={(e) => setValues({ ...values, notes: e.target.value })}
            className={INPUT_CLASS}
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          cancelLabel={t('common.cancel', 'Cancel')}
          submitLabel={isEdit ? 'Save & Re-score' : t('modal.save_lead', 'Create Lead')}
          submittingLabel={isEdit ? 'Saving...' : 'Creating...'}
          submitting={submitting}
        />
      </form>
    </Modal>
  );
};
