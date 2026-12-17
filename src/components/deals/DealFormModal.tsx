import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import { Company, Contact, Deal, DealStage, User } from '../../types';
import { STAGE_PROBABILITIES } from '../../services/dealsService';
import { formatLakhs, PIPELINE_STAGES } from './dealUtils';
import { useRegisterOpenForm } from '../../hooks/useChatbotFormListener';

export interface DealFormValues {
  name: string;
  companyId: string;
  companyName: string;
  contactId?: string;
  contactName: string;
  value: number;
  stage: DealStage;
  probability: number;
  expectedCloseDate: string;
  ownerId: string;
  ownerName: string;
  notes?: string;
}

interface DealFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialDeal?: Deal | null;
  companies: Company[];
  contacts: Contact[];
  owners: User[];
  defaultOwner?: User | null;
  chatbotPrefill?: Record<string, string | number | null> | null;
  onClose: () => void;
  onSubmit: (values: DealFormValues) => Promise<void>;
}

const DEFAULT_CLOSE_DATE = () =>
  new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

export const DealFormModal: React.FC<DealFormModalProps> = ({
  isOpen,
  mode,
  initialDeal,
  companies,
  contacts,
  owners,
  defaultOwner,
  chatbotPrefill,
  onClose,
  onSubmit,
}) => {
  useRegisterOpenForm('deal', isOpen && mode === 'create');
  const [name, setName] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [contactId, setContactId] = useState('');
  const [contactName, setContactName] = useState('');
  const [value, setValue] = useState<number>(0);
  const [stage, setStage] = useState<DealStage>('New');
  const [probability, setProbability] = useState<number>(STAGE_PROBABILITIES.New);
  const [expectedCloseDate, setExpectedCloseDate] = useState(DEFAULT_CLOSE_DATE());
  const [ownerId, setOwnerId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSubmitting(false);

    if (mode === 'edit' && initialDeal) {
      setName(initialDeal.name);
      setCompanyId(initialDeal.companyId || '');
      setCompanyName(initialDeal.companyName || '');
      setContactId(initialDeal.contactId || '');
      setContactName(initialDeal.contactName || '');
      setValue(Number(initialDeal.value) || 0);
      setStage(initialDeal.stage);
      setProbability(
        typeof initialDeal.probability === 'number'
          ? initialDeal.probability
          : STAGE_PROBABILITIES[initialDeal.stage]
      );
      setExpectedCloseDate(
        initialDeal.expectedCloseDate ? initialDeal.expectedCloseDate.split('T')[0] : DEFAULT_CLOSE_DATE()
      );
      setOwnerId(initialDeal.ownerId || defaultOwner?.id || owners[0]?.id || 'usr_1');
      setOwnerName(initialDeal.ownerName || defaultOwner?.name || owners[0]?.name || 'Administrator');
      setNotes(initialDeal.notes || '');
      return;
    }

    const fallbackOwner = defaultOwner || owners[0];

    if (chatbotPrefill) {
      const str = (k: string) =>
        chatbotPrefill[k] !== null && chatbotPrefill[k] !== undefined ? String(chatbotPrefill[k]) : '';
      const requestedCo = str('companyName');
      const matchedCo = requestedCo
        ? companies.find((c) => c.name.trim().toLowerCase() === requestedCo.trim().toLowerCase())
        : undefined;
      const requestedContact = str('contactName');
      const matchedContact = requestedContact
        ? contacts.find((c) => c.name.trim().toLowerCase() === requestedContact.trim().toLowerCase())
        : undefined;
      const nextStage = (str('stage') as DealStage) || 'Qualified';
      const rawVal = chatbotPrefill.value;
      setName(str('name'));
      setCompanyId(matchedCo?.id || (requestedCo ? 'comp_custom' : companies[0]?.id || 'comp_1'));
      setCompanyName(matchedCo?.name || requestedCo || companies[0]?.name || '');
      setContactId(matchedContact?.id || '');
      setContactName(matchedContact?.name || requestedContact || '');
      setValue(typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : 0);
      setStage(nextStage);
      setProbability(STAGE_PROBABILITIES[nextStage] ?? 30);
      setExpectedCloseDate(str('expectedCloseDate') || DEFAULT_CLOSE_DATE());
      setOwnerId(fallbackOwner?.id || 'usr_1');
      setOwnerName(fallbackOwner?.name || 'Administrator');
      setNotes(str('notes'));
      return;
    }

    const firstCompany = companies[0];
    const firstCompanyContact = firstCompany
      ? contacts.find((c) => c.companyId === firstCompany.id)
      : contacts[0];

    setName('');
    setCompanyId(firstCompany?.id || 'comp_1');
    setCompanyName(firstCompany?.name || '');
    setContactId(firstCompanyContact?.id || '');
    setContactName(firstCompanyContact?.name || '');
    setValue(0);
    setStage('Qualified');
    setProbability(STAGE_PROBABILITIES.Qualified);
    setExpectedCloseDate(DEFAULT_CLOSE_DATE());
    setOwnerId(fallbackOwner?.id || 'usr_1');
    setOwnerName(fallbackOwner?.name || 'Administrator');
    setNotes('');
  }, [isOpen, mode, initialDeal, companies, contacts, owners, defaultOwner, chatbotPrefill]);

  const filteredContacts = useMemo(() => {
    const companyMatches = contacts.filter(
      (c) => (companyId && c.companyId === companyId) || (companyName && c.companyName === companyName)
    );
    const remaining = contacts.filter((c) => !companyMatches.includes(c));
    return { companyMatches, remaining };
  }, [contacts, companyId, companyName]);

  const handleCompanySelect = (selectedId: string) => {
    setCompanyId(selectedId);
    const found = companies.find((c) => c.id === selectedId);
    if (found) {
      setCompanyName(found.name);
      const matchingContact = contacts.find((ct) => ct.companyId === found.id);
      if (matchingContact) {
        setContactId(matchingContact.id);
        setContactName(matchingContact.name);
      }
    }
  };

  const handleContactSelect = (selectedId: string) => {
    setContactId(selectedId);
    const found = contacts.find((c) => c.id === selectedId);
    if (found) {
      setContactName(found.name);
      if (!companyName && found.companyId) {
        setCompanyId(found.companyId);
        setCompanyName(found.companyName);
      }
    }
  };

  const handleStageSelect = (nextStage: DealStage) => {
    setStage(nextStage);
    setProbability(STAGE_PROBABILITIES[nextStage]);
  };

  const handleOwnerSelect = (selectedOwnerId: string) => {
    setOwnerId(selectedOwnerId);
    const found = owners.find((u) => u.id === selectedOwnerId);
    if (found) {
      setOwnerName(found.name);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !companyName.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        companyId: companyId || `comp_${Date.now()}`,
        companyName: companyName.trim(),
        contactId: contactId || undefined,
        contactName: contactName.trim() || (chatbotPrefill ? '' : 'Executive Contact'),
        value: Math.max(0, Number(value) || 0),
        stage,
        probability: Math.min(100, Math.max(0, Number(probability) || 0)),
        expectedCloseDate,
        ownerId: ownerId || 'usr_1',
        ownerName: ownerName || 'Administrator',
        notes: notes.trim() || undefined,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const weightedPreview = Math.round((Math.max(0, Number(value) || 0) * probability) / 100);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={mode === 'create' ? 'New Sales Opportunity' : 'Edit Sales Opportunity'}
      subtitle={
        mode === 'create'
          ? 'Link an account and primary contact, set deal value, and assign forecast probability.'
          : `Update details, owner, or probability for "${initialDeal?.name || ''}".`
      }
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="deal-form-title" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Deal Title *
          </label>
          <input
            id="deal-form-title"
            type="text"
            required
            placeholder="e.g. Enterprise Cloud Analytics License"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="deal-form-company" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Company Account *
            </label>
            {companies.length > 0 ? (
              <select
                id="deal-form-company"
                value={companies.some((c) => c.id === companyId) ? companyId : '__custom__'}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setCompanyId('comp_custom');
                    setCompanyName('');
                  } else {
                    handleCompanySelect(e.target.value);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                {companies.map((comp) => (
                  <option key={comp.id} value={comp.id}>
                    {comp.name}
                  </option>
                ))}
                <option value="__custom__">+ Enter custom company name...</option>
              </select>
            ) : null}

            {(companies.length === 0 || !companies.some((c) => c.id === companyId)) && (
              <input
                type="text"
                aria-label="Custom company name"
                required
                placeholder="Type company name"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="mt-2 w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            )}
          </div>

          <div>
            <label htmlFor="deal-form-contact" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Primary Contact
            </label>
            {contacts.length > 0 ? (
              <select
                id="deal-form-contact"
                value={contacts.some((c) => c.id === contactId) ? contactId : '__custom__'}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setContactId('');
                    setContactName('');
                  } else {
                    handleContactSelect(e.target.value);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                {filteredContacts.companyMatches.length > 0 && (
                  <optgroup label={`Contacts at ${companyName || 'Account'}`}>
                    {filteredContacts.companyMatches.map((ct) => (
                      <option key={ct.id} value={ct.id}>
                        {ct.name} ({ct.title})
                      </option>
                    ))}
                  </optgroup>
                )}
                {filteredContacts.remaining.length > 0 && (
                  <optgroup label="All Contacts">
                    {filteredContacts.remaining.map((ct) => (
                      <option key={ct.id} value={ct.id}>
                        {ct.name} — {ct.companyName}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="__custom__">+ Enter custom contact name...</option>
              </select>
            ) : null}

            {(contacts.length === 0 || !contacts.some((c) => c.id === contactId)) && (
              <input
                type="text"
                aria-label="Custom primary contact name"
                placeholder="Contact full name"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="mt-2 w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="deal-form-value" className="font-semibold text-slate-700 dark:text-slate-300">
                Deal Value (₹) *
              </label>
              <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                {formatLakhs(value, 2)}
              </span>
            </div>
            <input
              id="deal-form-value"
              type="number"
              min={0}
              step={1000}
              required
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div>
            <label htmlFor="deal-form-stage" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Pipeline Stage
            </label>
            <select
              id="deal-form-stage"
              value={stage}
              onChange={(e) => handleStageSelect(e.target.value as DealStage)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              {PIPELINE_STAGES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label} ({st.defaultProbability}%)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="deal-form-close-date" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Expected Close Date *
            </label>
            <input
              id="deal-form-close-date"
              type="date"
              required
              value={expectedCloseDate}
              onChange={(e) => setExpectedCloseDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="deal-form-probability" className="font-semibold text-slate-700 dark:text-slate-300">
              Win Probability Slider
            </label>
            <div className="flex items-center gap-3 font-mono">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Weighted: <strong className="text-slate-800 dark:text-slate-200">{formatLakhs(weightedPreview, 2)}</strong>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-bold">
                {probability}%
              </span>
            </div>
          </div>
          <input
            id="deal-form-probability"
            type="range"
            min={0}
            max={100}
            step={5}
            value={probability}
            onChange={(e) => setProbability(Number(e.target.value))}
            className="w-full accent-blue-600 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
            <span>0% Lost</span>
            <span>30% Qualified</span>
            <span>60% Proposal</span>
            <span>75% Negotiation</span>
            <span>100% Won</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="deal-form-owner" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Deal Owner
            </label>
            <select
              id="deal-form-owner"
              value={ownerId}
              onChange={(e) => handleOwnerSelect(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              {owners.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="deal-form-notes" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Notes
            </label>
            <input
              id="deal-form-notes"
              type="text"
              placeholder="Next steps, key stakeholder notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel={mode === 'create' ? 'Create Deal' : 'Save Changes'}
          submittingLabel={mode === 'create' ? 'Creating...' : 'Saving...'}
          submitting={submitting}
        />
      </form>
    </Modal>
  );
};
