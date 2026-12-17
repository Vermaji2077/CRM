import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';
import {
  Company,
  Contact,
  Deal,
  Lead,
  Task,
  TaskPriority,
  TaskStatus,
  User,
} from '../../types';
import { useRegisterOpenForm } from '../../hooks/useChatbotFormListener';

export type TaskEntityType = 'None' | 'Lead' | 'Contact' | 'Company' | 'Deal';

export interface TaskFormValues {
  title: string;
  description: string;
  dueDate: string;
  dueTime?: string;
  priority: TaskPriority;
  status: TaskStatus;
  assignedToId: string;
  assignedToName: string;
  relatedEntityType?: 'Lead' | 'Deal' | 'Contact' | 'Company';
  relatedEntityId?: string;
  relatedEntityName?: string;
}

interface TaskFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialTask?: Task | null;
  leads: Lead[];
  contacts: Contact[];
  companies: Company[];
  deals: Deal[];
  owners: User[];
  defaultOwner?: User | null;
  chatbotPrefill?: Record<string, string | number | null> | null;
  onClose: () => void;
  onSubmit: (values: TaskFormValues) => Promise<void>;
}

const DEFAULT_DUE_DATE = () =>
  new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

function detectInitialEntity(task?: Task | null): {
  type: TaskEntityType;
  id: string;
  name: string;
} {
  if (!task) return { type: 'None', id: '', name: '' };
  if (task.relatedEntityType && (task.relatedEntityId || task.relatedEntityName)) {
    return {
      type: task.relatedEntityType,
      id: task.relatedEntityId || '',
      name: task.relatedEntityName || '',
    };
  }
  if (task.relatedDealId || task.relatedDealName) {
    return { type: 'Deal', id: task.relatedDealId || '', name: task.relatedDealName || '' };
  }
  if (task.relatedLeadId || task.relatedLeadName) {
    return { type: 'Lead', id: task.relatedLeadId || '', name: task.relatedLeadName || '' };
  }
  if (task.relatedContactId || task.relatedContactName) {
    return {
      type: 'Contact',
      id: task.relatedContactId || '',
      name: task.relatedContactName || '',
    };
  }
  if (task.relatedCompanyId || task.relatedCompanyName) {
    return {
      type: 'Company',
      id: task.relatedCompanyId || '',
      name: task.relatedCompanyName || '',
    };
  }
  return { type: 'None', id: '', name: '' };
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  mode,
  initialTask,
  leads,
  contacts,
  companies,
  deals,
  owners,
  defaultOwner,
  chatbotPrefill,
  onClose,
  onSubmit,
}) => {
  useRegisterOpenForm('task', isOpen && mode === 'create');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(DEFAULT_DUE_DATE());
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('High');
  const [status, setStatus] = useState<TaskStatus>('Pending');
  const [assignedToId, setAssignedToId] = useState('');
  const [assignedToName, setAssignedToName] = useState('');
  const [entityType, setEntityType] = useState<TaskEntityType>('None');
  const [entityId, setEntityId] = useState('');
  const [entityName, setEntityName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSubmitting(false);

    if (mode === 'edit' && initialTask) {
      const detected = detectInitialEntity(initialTask);
      setTitle(initialTask.title);
      setDescription(initialTask.description || '');
      setDueDate(
        initialTask.dueDate ? initialTask.dueDate.split('T')[0] : DEFAULT_DUE_DATE()
      );
      setDueTime(initialTask.dueTime || '');
      setPriority(initialTask.priority);
      setStatus(initialTask.status);
      setAssignedToId(initialTask.assignedToId || defaultOwner?.id || owners[0]?.id || 'usr_1');
      setAssignedToName(
        initialTask.assignedToName || defaultOwner?.name || owners[0]?.name || 'Administrator'
      );
      setEntityType(detected.type);
      setEntityId(detected.id);
      setEntityName(detected.name);
      return;
    }

    const fallbackOwner = defaultOwner || owners[0];
    if (chatbotPrefill) {
      const str = (k: string) =>
        chatbotPrefill[k] !== null && chatbotPrefill[k] !== undefined ? String(chatbotPrefill[k]) : '';
      const rawRelType = (str('relatedEntityType') || 'None') as TaskEntityType;
      const validRelType: TaskEntityType =
        rawRelType === 'Lead' ||
        rawRelType === 'Contact' ||
        rawRelType === 'Company' ||
        rawRelType === 'Deal'
          ? rawRelType
          : 'None';
      const relName = str('relatedEntityName');
      setTitle(str('title'));
      setDescription(str('description'));
      setDueDate(str('dueDate') || DEFAULT_DUE_DATE());
      setDueTime(str('dueTime'));
      setPriority((str('priority') as TaskPriority) || 'Medium');
      setStatus((str('status') as TaskStatus) || 'Pending');
      setAssignedToId(fallbackOwner?.id || 'usr_1');
      setAssignedToName(fallbackOwner?.name || 'Administrator');
      setEntityType(validRelType !== 'None' ? validRelType : relName ? 'Company' : 'None');
      setEntityId('');
      setEntityName(relName);
      return;
    }

    setTitle('');
    setDescription('');
    setDueDate(DEFAULT_DUE_DATE());
    setDueTime('10:30');
    setPriority('High');
    setStatus('Pending');
    setAssignedToId(fallbackOwner?.id || 'usr_1');
    setAssignedToName(fallbackOwner?.name || 'Administrator');
    setEntityType('None');
    setEntityId('');
    setEntityName('');
  }, [isOpen, mode, initialTask, owners, defaultOwner, chatbotPrefill]);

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

  const handleEntityTypeChange = (nextType: TaskEntityType) => {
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

  const handleEntityRecordChange = (selectedId: string) => {
    setEntityId(selectedId);
    const match = entityOptions.find((opt) => opt.id === selectedId);
    if (match) {
      setEntityName(match.name);
    }
  };

  const handleOwnerChange = (selectedOwnerId: string) => {
    setAssignedToId(selectedOwnerId);
    const found = owners.find((u) => u.id === selectedOwnerId);
    if (found) setAssignedToName(found.name);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        dueDate,
        dueTime: dueTime.trim() || undefined,
        priority,
        status,
        assignedToId: assignedToId || 'usr_1',
        assignedToName: assignedToName || 'Administrator',
        relatedEntityType: entityType === 'None' ? undefined : entityType,
        relatedEntityId: entityType === 'None' ? undefined : entityId || undefined,
        relatedEntityName: entityType === 'None' ? undefined : entityName.trim() || undefined,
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
      title={mode === 'create' ? 'Schedule Follow-Up Task' : 'Edit Task'}
      subtitle={
        mode === 'create'
          ? 'Assign operational accountability with deadline, priority, and parent CRM entity.'
          : `Update deliverable details or entity link for "${initialTask?.title || ''}".`
      }
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="task-form-title" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Task Title *
          </label>
          <input
            id="task-form-title"
            type="text"
            required
            minLength={3}
            placeholder="e.g. Send revised MSA & security questionnaire"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="task-form-due-date" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Due Date *
            </label>
            <input
              id="task-form-due-date"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="task-form-due-time" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Due Time <span className="text-slate-500 dark:text-slate-400 font-normal">(Opt.)</span>
            </label>
            <input
              id="task-form-due-time"
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="task-form-priority" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Priority
            </label>
            <select
              id="task-form-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="Urgent">Urgent</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="task-form-assignee" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Assigned Team Member
            </label>
            <select
              id="task-form-assignee"
              value={assignedToId}
              onChange={(e) => handleOwnerChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              {owners.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          {mode === 'edit' && (
            <div>
              <label htmlFor="task-form-status" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Task Status
              </label>
              <select
                id="task-form-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          )}
        </div>

        {/* Entity Binding Selector */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
          <label htmlFor="task-form-entity-type" className="block font-semibold text-slate-700 dark:text-slate-300">
            Link to CRM Entity (Lead, Contact, Company, or Deal)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              id="task-form-entity-type"
              value={entityType}
              onChange={(e) => handleEntityTypeChange(e.target.value as TaskEntityType)}
              className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="None">No Entity Link</option>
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
                    value={entityOptions.some((o) => o.id === entityId) ? entityId : '__custom__'}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setEntityId('');
                        setEntityName('');
                      } else {
                        handleEntityRecordChange(e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    {entityOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                    <option value="__custom__">+ Type custom {entityType} name...</option>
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
          {entityType !== 'None' &&
            entityOptions.length > 0 &&
            !entityOptions.some((o) => o.id === entityId) && (
              <input
                aria-label={`Custom ${entityType} name`}
                type="text"
                placeholder={`Custom ${entityType} name`}
                value={entityName}
                onChange={(e) => setEntityName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            )}
        </div>

        <div>
          <label htmlFor="task-form-description" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Task Notes / Action Items
          </label>
          <textarea
            id="task-form-description"
            rows={3}
            placeholder="Outline agenda, blockers, or acceptance checklist..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel={mode === 'create' ? 'Save Task' : 'Update Task'}
          submittingLabel={mode === 'create' ? 'Scheduling...' : 'Saving...'}
          submitting={submitting}
        />
      </form>
    </Modal>
  );
};
