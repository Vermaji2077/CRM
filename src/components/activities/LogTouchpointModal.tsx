import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Clock, FileText, Mail, Monitor, Phone } from 'lucide-react';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import { ActivityType, Company, Contact, Deal, Lead, User } from '../../types';
import { CrmEntityType } from '../../utils/activityLogger';

export interface TouchpointFormValues {
  type: ActivityType;
  title: string;
  description: string;
  durationMinutes?: number;
  attendees?: string;
  outcome?: string;
  followUpDate?: string;
  createFollowUpTask?: boolean;
  entityType?: CrmEntityType;
  entityId?: string;
  entityName?: string;
  performedById: string;
  performedByName: string;
}

interface LogTouchpointModalProps {
  isOpen: boolean;
  leads: Lead[];
  contacts: Contact[];
  companies: Company[];
  deals: Deal[];
  currentUser?: User | null;
  onClose: () => void;
  onSubmit: (values: TouchpointFormValues) => Promise<void>;
}

const TOUCHPOINT_TYPES: Array<{
  type: ActivityType;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { type: 'Call', label: 'Call', icon: Phone },
  { type: 'Email', label: 'Email', icon: Mail },
  { type: 'Meeting', label: 'Meeting', icon: Calendar },
  { type: 'Demo', label: 'Demo', icon: Monitor },
  { type: 'Note', label: 'Note', icon: FileText },
  { type: 'Follow-up', label: 'Follow-up', icon: Clock },
];

export const LogTouchpointModal: React.FC<LogTouchpointModalProps> = ({
  isOpen,
  leads,
  contacts,
  companies,
  deals,
  currentUser,
  onClose,
  onSubmit,
}) => {
  const [type, setType] = useState<ActivityType>('Call');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<string>('30');
  const [attendees, setAttendees] = useState('');
  const [outcome, setOutcome] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [createFollowUpTask, setCreateFollowUpTask] = useState(true);
  const [entityType, setEntityType] = useState<'None' | CrmEntityType>('None');
  const [entityId, setEntityId] = useState('');
  const [entityName, setEntityName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setType('Call');
    setTitle('');
    setDescription('');
    setDurationMinutes('30');
    setAttendees('');
    setOutcome('');
    setFollowUpDate('');
    setCreateFollowUpTask(true);
    setEntityType('None');
    setEntityId('');
    setEntityName('');
    setSubmitting(false);
  }, [isOpen]);

  const entityOptions = useMemo(() => {
    switch (entityType) {
      case 'Lead':
        return leads.map((l) => ({ id: l.id, label: `${l.name} (${l.companyName})`, name: l.name }));
      case 'Contact':
        return contacts.map((c) => ({
          id: c.id,
          label: `${c.name} (${c.companyName})`,
          name: c.name,
        }));
      case 'Company':
        return companies.map((c) => ({ id: c.id, label: c.name, name: c.name }));
      case 'Deal':
        return deals.map((d) => ({
          id: d.id,
          label: `${d.name} (${d.companyName})`,
          name: d.name,
        }));
      default:
        return [];
    }
  }, [entityType, leads, contacts, companies, deals]);

  const handleEntityTypeChange = (nextType: 'None' | CrmEntityType) => {
    setEntityType(nextType);
    if (nextType === 'None') {
      setEntityId('');
      setEntityName('');
      return;
    }
    const list =
      nextType === 'Lead'
        ? leads
        : nextType === 'Contact'
        ? contacts
        : nextType === 'Company'
        ? companies
        : deals;
    const first = list[0];
    setEntityId(first?.id || '');
    setEntityName(first?.name || '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    setSubmitting(true);
    try {
      const parsedDuration = Number(durationMinutes);
      await onSubmit({
        type,
        title: title.trim(),
        description: description.trim(),
        durationMinutes:
          !isNaN(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
        attendees: attendees.trim() || undefined,
        outcome: outcome.trim() || undefined,
        followUpDate: followUpDate || undefined,
        createFollowUpTask: Boolean(followUpDate && createFollowUpTask),
        entityType: entityType === 'None' ? undefined : entityType,
        entityId: entityType === 'None' ? undefined : entityId || undefined,
        entityName: entityType === 'None' ? undefined : entityName.trim() || undefined,
        performedById: currentUser?.id || 'usr_1',
        performedByName: currentUser?.name || 'Administrator',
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
      title="Log Customer Touchpoint"
      subtitle="Record call recaps, meeting notes, attendees, and schedule follow-up deadlines."
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <span id="touchpoint-type-label" className="block font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Touchpoint Type
          </span>
          <div role="group" aria-labelledby="touchpoint-type-label" className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {TOUCHPOINT_TYPES.map((item) => {
              const Icon = item.icon;
              const active = type === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setType(item.type)}
                  className={`py-2 px-2 rounded-xl border font-semibold flex flex-col items-center gap-1 transition-all ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span className="text-[11px]">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="touchpoint-subject" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Touchpoint Subject / Summary *
          </label>
          <input
            id="touchpoint-subject"
            type="text"
            required
            placeholder="e.g. Executive Pricing Call with CTO"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div>
          <label htmlFor="touchpoint-notes" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Meeting Notes / Call Recap *
          </label>
          <textarea
            id="touchpoint-notes"
            rows={3}
            required
            placeholder="Key discussion points, customer objections, agreed next steps..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="touchpoint-duration" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Duration (mins)
            </label>
            <input
              id="touchpoint-duration"
              type="number"
              min={0}
              max={1440}
              placeholder="30"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="touchpoint-attendees" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Attendees
            </label>
            <input
              id="touchpoint-attendees"
              type="text"
              placeholder="e.g. Ananya Sharma, Vikram Rao, Client VP Eng"
              value={attendees}
              onChange={(e) => setAttendees(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="touchpoint-outcome" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Outcome / Result
            </label>
            <input
              id="touchpoint-outcome"
              type="text"
              placeholder="e.g. Demo Approved, Proposal Requested"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="touchpoint-followup-date" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Follow-Up Deadline
            </label>
            <input
              id="touchpoint-followup-date"
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {followUpDate && (
          <label className="flex items-center gap-2 p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-blue-800 dark:text-blue-200 cursor-pointer">
            <input
              type="checkbox"
              checked={createFollowUpTask}
              onChange={(e) => setCreateFollowUpTask(e.target.checked)}
              className="rounded accent-blue-600"
            />
            <span className="font-medium">
              Auto-schedule a linked Follow-Up Task due on{' '}
              <span className="font-mono font-bold">{followUpDate}</span>
            </span>
          </label>
        )}

        {/* Linked Entity Selector */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
          <label htmlFor="touchpoint-entity-type" className="block font-semibold text-slate-700 dark:text-slate-300">
            Related CRM Record
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              id="touchpoint-entity-type"
              value={entityType}
              onChange={(e) => handleEntityTypeChange(e.target.value as 'None' | CrmEntityType)}
              className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="None">General (Unlinked)</option>
              <option value="Lead">Lead</option>
              <option value="Contact">Contact</option>
              <option value="Company">Company</option>
              <option value="Deal">Deal</option>
            </select>

            {entityType !== 'None' && (
              <div className="sm:col-span-2">
                {entityOptions.length > 0 ? (
                  <select
                    aria-label={`Select ${entityType} record`}
                    value={entityId}
                    onChange={(e) => {
                      const chosen = entityOptions.find((o) => o.id === e.target.value);
                      setEntityId(e.target.value);
                      setEntityName(chosen?.name || '');
                    }}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    {entityOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    aria-label={`Enter ${entityType} name`}
                    type="text"
                    placeholder={`Enter ${entityType} name`}
                    value={entityName}
                    onChange={(e) => setEntityName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                )}
              </div>
            )}
          </div>
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel="Log Touchpoint"
          submittingLabel="Logging..."
          submitting={submitting}
        />
      </form>
    </Modal>
  );
};
