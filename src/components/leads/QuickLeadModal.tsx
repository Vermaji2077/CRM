import React, { useState, useEffect } from 'react';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import { LeadSource, User } from '../../types';
import { calculatePredictiveLeadScore } from '../../utils/leadScoring';
import { AiScoreIntentBadge } from './AiScoreIntentBadge';

export interface QuickLeadFormValues {
  name: string;
  companyName: string;
  email: string;
  phone: string;
  title: string;
  companySize: string;
  source: LeadSource;
  estimatedValue: number;
  notes?: string;
  ownerId: string;
  ownerName: string;
}

interface QuickLeadModalProps {
  isOpen: boolean;
  currentUser?: User | null;
  onClose: () => void;
  onSubmit: (values: QuickLeadFormValues) => Promise<void>;
}

const SOURCES: LeadSource[] = ['Website', 'Referral', 'LinkedIn', 'Cold Call', 'Event', 'Other'];

export const QuickLeadModal: React.FC<QuickLeadModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [title, setTitle] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [source, setSource] = useState<LeadSource>('Website');
  const [estimatedValue, setEstimatedValue] = useState(0);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setCompanyName('');
    setEmail('');
    setPhone('');
    setTitle('');
    setCompanySize('');
    setSource('Website');
    setEstimatedValue(0);
    setNotes('');
    setSubmitting(false);
  }, [isOpen]);

  const previewScore = calculatePredictiveLeadScore({
    title,
    companySize,
    source,
    status: 'New',
    estimatedValue,
    email,
    phone,
    notes,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !companyName.trim() || !email.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        companyName: companyName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        title: title.trim() || 'Decision Maker',
        companySize,
        source,
        estimatedValue: Math.max(0, Number(estimatedValue) || 0),
        notes: notes.trim() || undefined,
        ownerId: currentUser?.id || 'usr_1',
        ownerName: currentUser?.name || 'Administrator',
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Quick Capture Lead"
      subtitle={`Live AI Lead Score Preview: ${previewScore.score}/100 (${previewScore.intentLevel} Intent)`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-700 dark:text-slate-300">Live AI Score &amp; Intent</span>
          <AiScoreIntentBadge score={previewScore.score} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="quick-lead-name" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Lead Name *
            </label>
            <input
              id="quick-lead-name"
              type="text"
              required
              placeholder="e.g. Rohan Kapoor"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="quick-lead-company" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Company *
            </label>
            <input
              id="quick-lead-company"
              type="text"
              required
              placeholder="e.g. FinScale Technologies"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="quick-lead-email" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Work Email *
            </label>
            <input
              id="quick-lead-email"
              type="email"
              required
              placeholder="rohan@finscale.io"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="quick-lead-phone" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Phone
            </label>
            <input
              id="quick-lead-phone"
              type="text"
              placeholder="+91 98200 11223"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="quick-lead-source" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Source
            </label>
            <select
              id="quick-lead-source"
              value={source}
              onChange={(e) => setSource(e.target.value as LeadSource)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="quick-lead-value" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Est. Value (₹)
            </label>
            <input
              id="quick-lead-value"
              type="number"
              min={0}
              step={10000}
              value={estimatedValue}
              onChange={(e) => setEstimatedValue(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
            />
          </div>
          <div>
            <label htmlFor="quick-lead-company-size" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Company Size
            </label>
            <select
              id="quick-lead-company-size"
              value={companySize}
              onChange={(e) => setCompanySize(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="">Select company size</option>
              <option value="500+">500+</option>
              <option value="100-499">100-499</option>
              <option value="10-99">10-99</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="quick-lead-title" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Job Title
          </label>
          <input
            id="quick-lead-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel="Create Lead"
          submittingLabel="Saving..."
          submitting={submitting}
        />
      </form>
    </Modal>
  );
};
