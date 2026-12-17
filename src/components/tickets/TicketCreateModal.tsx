import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { SupportTicket, TicketPriority, User } from '../../types';
import { ticketsService } from '../../services/ticketsService';
import { aiService } from '../../services/aiService';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';
import { Modal } from '../common/Modal';
import { useRegisterOpenForm } from '../../hooks/useChatbotFormListener';

interface TicketCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffUsers: User[];
  initialCompany?: string;
  initialContact?: string;
  chatbotPrefill?: Record<string, string | number | null> | null;
  onCreated: (ticket: SupportTicket) => void;
}

export const TicketCreateModal: React.FC<TicketCreateModalProps> = React.memo(
  ({
    isOpen,
    onClose,
    staffUsers,
    initialCompany = '',
    initialContact = '',
    chatbotPrefill,
    onCreated,
  }) => {
    useRegisterOpenForm('ticket', isOpen);
    const { showToast } = useToast();
    const [subject, setSubject] = useState('');
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('General Inquiry');
    const [priority, setPriority] = useState<TicketPriority>('Medium');
    const [assignedToId, setAssignedToId] = useState<string>('unassigned');
    const [companyName, setCompanyName] = useState(initialCompany);
    const [contactName, setContactName] = useState(initialContact);
    const [classifying, setClassifying] = useState(false);
    const [creating, setCreating] = useState(false);
    const submitLockRef = useRef(false);
    const classifyLockRef = useRef(false);

    useEffect(() => {
      if (!isOpen) return;
      if (chatbotPrefill) {
        const str = (k: string) =>
          chatbotPrefill[k] !== null && chatbotPrefill[k] !== undefined ? String(chatbotPrefill[k]) : '';
        setSubject(str('subject'));
        setDescription(str('description'));
        setCategory(str('category') || 'General Inquiry');
        setPriority((str('priority') as TicketPriority) || 'Medium');
        setCompanyName(str('relatedCompanyName') || initialCompany);
        setContactName(str('relatedContactName') || initialContact);
        const defaultSupport = staffUsers.find((u) => u.role === 'Support Executive');
        if (defaultSupport && assignedToId === 'unassigned') {
          setAssignedToId(defaultSupport.id);
        }
        return;
      }
      setCompanyName(initialCompany);
      setContactName(initialContact);
      const defaultSupport = staffUsers.find((u) => u.role === 'Support Executive');
      if (defaultSupport && assignedToId === 'unassigned') {
        setAssignedToId(defaultSupport.id);
      }
    }, [isOpen, initialCompany, initialContact, staffUsers, assignedToId, chatbotPrefill]);

    const handleAutoClassify = async () => {
      if (classifyLockRef.current || submitLockRef.current) return;
      if (!subject.trim() && !description.trim()) {
        showToast('Enter a subject or description first', 'info');
        return;
      }
      classifyLockRef.current = true;
      setClassifying(true);
      try {
        const res = await runWithActionProgress(
          'Classifying ticket with AI...',
          () => aiService.classifyTicket(subject, description),
          'ticket-auto-classify'
        );
        if (res?.success && res.data) {
          setCategory(res.data.category);
          setPriority(res.data.priority);
          showToast(res.data.rationale, 'success');
        }
      } catch {
        showToast('AI classification unavailable', 'error');
      } finally {
        classifyLockRef.current = false;
        setClassifying(false);
      }
    };

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (submitLockRef.current || !subject.trim()) return;
      submitLockRef.current = true;
      setCreating(true);
      try {
        const selectedStaff = staffUsers.find((u) => u.id === assignedToId);
        const trimmedSubject = subject.trim();
        const res = await runWithActionProgress(
          'Creating support ticket...',
          () =>
            ticketsService.createTicket({
              subject: trimmedSubject,
              description: description.trim(),
              category,
              priority,
              assignedToId: selectedStaff ? selectedStaff.id : 'unassigned',
              assignedToName: selectedStaff ? selectedStaff.name : 'Unassigned',
              relatedCompanyName: companyName.trim() || undefined,
              relatedContactName: contactName.trim() || undefined,
            }),
          `ticket-create-${trimmedSubject.toLowerCase()}`
        );
        if (res?.success && res.data) {
          showToast(`Created ${res.data.ticketNumber} (${res.data.slaHours}h SLA)`, 'success');
          setSubject('');
          setDescription('');
          setCompanyName('');
          setContactName('');
          onCreated(res.data);
          onClose();
        }
      } catch (err: any) {
        showToast(err?.message || 'Failed to create ticket', 'error');
      } finally {
        submitLockRef.current = false;
        setCreating(false);
      }
    };

    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Create Support Ticket"
        subtitle="Log a customer issue with automated SLA assignment and AI classification."
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
              Subject *
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., SAML SSO login failing with 403 error"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Description
              </label>
              <button
                type="button"
                onClick={handleAutoClassify}
                disabled={classifying || creating}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-600 dark:text-purple-400 hover:underline disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{classifying ? 'Classifying...' : 'AI Auto-Classify'}</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the customer issue, error messages, and impact..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="General Inquiry">General Inquiry</option>
                <option value="Authentication & SSO">Authentication &amp; SSO</option>
                <option value="Billing & Licensing">Billing &amp; Licensing</option>
                <option value="API & Integrations">API &amp; Integrations</option>
                <option value="Technical Bug">Technical Bug</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                Priority (SLA)
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="Low">Low (72h SLA)</option>
                <option value="Medium">Medium (24h SLA)</option>
                <option value="High">High (8h SLA)</option>
                <option value="Urgent">Urgent (2h SLA)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
              Assign To
            </label>
            <select
              aria-label="Assign ticket to"
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="unassigned">Unassigned (Support Queue)</option>
              {staffUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Customer Company (optional)"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Contact Name (optional)"
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={creating}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || classifying}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold"
            >
              {creating ? 'Creating...' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </Modal>
    );
  }
);
