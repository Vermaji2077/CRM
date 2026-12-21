import React, { useState, useEffect } from 'react';
import { Company } from '../../types';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import { collapseMultipleSpaces, stripWhitespace } from '../../utils/inputSanitizers';
import {
  getRevenuePresets,
  normalizeCompanyAnnualRevenueInput,
} from '../../utils/companyRevenue';
import { useRegisterOpenForm } from '../../hooks/useChatbotFormListener';

export interface CompanyFormValues {
  name: string;
  industry: string;
  website: string;
  location: string;
  employees: string;
  annualRevenue: string;
  phone: string;
  email: string;
  status: Company['status'];
  notes: string;
}

interface CompanyFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  company?: Company | null;
  currencySymbol?: string;
  chatbotPrefill?: Record<string, string | number | null> | null;
  onSubmit: (values: CompanyFormValues) => Promise<void>;
}

const INDUSTRIES = [
  { value: 'Enterprise Software & Cloud', label: 'Enterprise Software & Cloud' },
  { value: 'Financial & Banking Infrastructure', label: 'Financial & Banking' },
  { value: 'Healthcare & Life Sciences', label: 'Healthcare & Life Sciences' },
  { value: 'Manufacturing & Industrial Dynamics', label: 'Manufacturing & Industrial' },
  { value: 'Logistics & Supply Chain Networks', label: 'Logistics & Supply Chain' },
  { value: 'Retail & Consumer Goods', label: 'Retail & Consumer Goods' },
  { value: 'Energy & Utilities', label: 'Energy & Utilities' },
];

const EMPLOYEE_TIERS = ['1-50', '51-250', '251-1000', '1000+'];
const STATUSES: Company['status'][] = ['Prospect', 'Customer', 'Partner', 'Churned'];

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white';

const INITIAL_VALUES: CompanyFormValues = {
  name: '',
  industry: 'Enterprise Software & Cloud',
  website: 'https://',
  location: 'Bengaluru, Karnataka',
  employees: '51-250',
  annualRevenue: '₹25 Cr',
  phone: '+91 80 4000 1234',
  email: 'contact@company.com',
  status: 'Prospect',
  notes: '',
};

export const CompanyFormModal: React.FC<CompanyFormModalProps> = ({
  isOpen,
  onClose,
  company,
  currencySymbol = '₹',
  chatbotPrefill,
  onSubmit,
}) => {
  const isEdit = Boolean(company);
  useRegisterOpenForm('company', isOpen && !isEdit);
  const revenuePresets = getRevenuePresets(currencySymbol);
  const [values, setValues] = useState<CompanyFormValues>({
    ...INITIAL_VALUES,
    annualRevenue: revenuePresets[1] || '₹25 Cr',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSubmitting(false);
    if (company) {
      setValues({
        name: company.name || '',
        industry: company.industry || 'Enterprise Software & Cloud',
        website: company.website || '',
        location: company.location || '',
        employees: company.employees || '51-250',
        annualRevenue: normalizeCompanyAnnualRevenueInput(company.annualRevenue, currencySymbol),
        phone: company.phone || '',
        email: company.email || '',
        status: company.status || 'Prospect',
        notes: company.notes || '',
      });
    } else if (chatbotPrefill) {
      const str = (k: string) =>
        chatbotPrefill[k] !== null && chatbotPrefill[k] !== undefined ? String(chatbotPrefill[k]) : '';
      const rawRevenue = str('annualRevenue');
      setValues({
        name: str('name'),
        industry: str('industry') || 'Enterprise Software & Cloud',
        website: str('website'),
        location: str('location'),
        employees: str('employees'),
        annualRevenue: rawRevenue
          ? normalizeCompanyAnnualRevenueInput(rawRevenue, currencySymbol)
          : '',
        phone: str('phone'),
        email: str('email'),
        status: (str('status') as Company['status']) || 'Prospect',
        notes: str('notes'),
      });
    } else {
      setValues({
        ...INITIAL_VALUES,
        annualRevenue: revenuePresets[1] || '₹25 Cr',
      });
    }
  }, [isOpen, company, currencySymbol, chatbotPrefill]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!values.name.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        ...values,
        name: collapseMultipleSpaces(values.name).trim(),
        website: values.website.trim(),
        location: collapseMultipleSpaces(values.location).trim(),
        annualRevenue: normalizeCompanyAnnualRevenueInput(values.annualRevenue, currencySymbol),
        phone: values.phone.trim(),
        email: stripWhitespace(values.email).toLowerCase(),
        notes: values.notes.trim(),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Edit Company Account' : 'Add Enterprise Account'}
      subtitle={
        isEdit
          ? `Update details for ${company?.name || 'Account'}`
          : 'Register new corporate entity into company records.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="company-form-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Company Name *
          </label>
          <input
            id="company-form-name"
            type="text"
            required
            placeholder="e.g. Apex Industrial Dynamics"
            value={values.name}
            onChange={(e) => setValues({ ...values, name: collapseMultipleSpaces(e.target.value) })}
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="company-form-industry" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Industry Vertical *
            </label>
            <select
              id="company-form-industry"
              value={values.industry}
              onChange={(e) => setValues({ ...values, industry: e.target.value })}
              className={INPUT_CLASS}
            >
              {INDUSTRIES.map((ind) => (
                <option key={ind.value} value={ind.value}>
                  {ind.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="company-form-status" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Relationship Status
            </label>
            <select
              id="company-form-status"
              value={values.status}
              onChange={(e) => setValues({ ...values, status: e.target.value as Company['status'] })}
              className={INPUT_CLASS}
            >
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="company-form-employees" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Headcount Tier
            </label>
            <select
              id="company-form-employees"
              value={values.employees}
              onChange={(e) => setValues({ ...values, employees: e.target.value })}
              className={INPUT_CLASS}
            >
              <option value="">Not specified (null)</option>
              {EMPLOYEE_TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {tier} employees
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="company-form-revenue" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Annual Revenue
            </label>
            <input
              id="company-form-revenue"
              type="text"
              placeholder={currencySymbol === '₹' ? 'e.g. ₹25 Cr or 50000000' : `e.g. ${currencySymbol}25M`}
              value={values.annualRevenue}
              onChange={(e) => setValues({ ...values, annualRevenue: e.target.value })}
              onBlur={() =>
                setValues((prev) => ({
                  ...prev,
                  annualRevenue: normalizeCompanyAnnualRevenueInput(prev.annualRevenue, currencySymbol),
                }))
              }
              className={`${INPUT_CLASS} tabular-nums`}
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {revenuePresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setValues((prev) => ({ ...prev, annualRevenue: preset }))}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                    values.annualRevenue === preset
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-400 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="company-form-website" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Website URL
            </label>
            <input
              id="company-form-website"
              type="text"
              placeholder="https://company.com"
              value={values.website}
              onChange={(e) => setValues({ ...values, website: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="company-form-location" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Headquarters / Location
            </label>
            <input
              id="company-form-location"
              type="text"
              placeholder="e.g. Mumbai, Maharashtra"
              value={values.location}
              onChange={(e) => setValues({ ...values, location: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="company-form-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Official Phone
            </label>
            <input
              id="company-form-phone"
              type="text"
              placeholder="+91 22 6123 4567"
              value={values.phone}
              onChange={(e) => setValues({ ...values, phone: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="company-form-email" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Primary Email
            </label>
            <input
              id="company-form-email"
              type="email"
              placeholder="contact@company.com"
              value={values.email}
              onKeyDown={(e) => {
                if (e.key === ' ') e.preventDefault();
              }}
              onChange={(e) => setValues({ ...values, email: stripWhitespace(e.target.value) })}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div>
          <label htmlFor="company-form-notes" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Account Notes
          </label>
          <textarea
            id="company-form-notes"
            rows={2}
            placeholder="Enterprise background, strategic priorities, key decision-maker context..."
            value={values.notes}
            onChange={(e) => setValues({ ...values, notes: e.target.value })}
            className={INPUT_CLASS}
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel={isEdit ? 'Save Changes' : 'Create Account'}
          submittingLabel={isEdit ? 'Saving...' : 'Creating...'}
          submitting={submitting}
        />
      </form>
    </Modal>
  );
};
