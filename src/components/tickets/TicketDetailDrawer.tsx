import React, { useEffect, useRef, useState } from 'react';
import { Building2, ExternalLink, MessageSquare, Sparkles, User as UserIcon } from 'lucide-react';
import { SupportTicket, TicketStatus, User } from '../../types';
import { ticketsService } from '../../services/ticketsService';
import { aiService } from '../../services/aiService';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';
import { Drawer } from '../common/Drawer';
import { AiMarkdownRenderer } from '../ai/AiMarkdownRenderer';
import { PRIORITY_BADGE, SLA_BADGE } from './TicketBadges';

interface TicketDetailDrawerProps {
  ticket: SupportTicket | null;
  onClose: () => void;
  staffUsers: User[];
  canUpdate: boolean;
  canEscalate: boolean;
  onUpdated: (ticket: SupportTicket) => void;
  onNavigateCompany: (companyName: string, companyId?: string | null) => void;
  onNavigateContact: (contactName: string, contactId?: string | null) => void;
}

export const TicketDetailDrawer: React.FC<TicketDetailDrawerProps> = React.memo(
  ({
    ticket,
    onClose,
    staffUsers,
    canUpdate,
    canEscalate,
    onUpdated,
    onNavigateCompany,
    onNavigateContact,
  }) => {
    const { showToast } = useToast();
    const [escalationReason, setEscalationReason] = useState('');
    const [resolutionNotes, setResolutionNotes] = useState('');
    const [aiSummaryText, setAiSummaryText] = useState<string | null>(null);
    const [sentimentResult, setSentimentResult] = useState<{
      sentiment: string;
      score: number;
      summary: string;
    } | null>(null);
    const [aiBusy, setAiBusy] = useState(false);
    const [actionBusy, setActionBusy] = useState<string | null>(null);
    const busyRef = useRef(false);

    useEffect(() => {
      setAiSummaryText(null);
      setSentimentResult(null);
      setEscalationReason('');
      setResolutionNotes('');
    }, [ticket?.id]);

    const handleEscalate = async () => {
      if (!ticket || busyRef.current) return;
      busyRef.current = true;
      setActionBusy('escalate');
      try {
        const res = await runWithActionProgress(
          `Escalating ${ticket.ticketNumber}...`,
          () =>
            ticketsService.escalateTicket(
              ticket.id,
              escalationReason.trim() || 'SLA escalation requested'
            ),
          `ticket-escalate-${ticket.id}`
        );
        if (res?.success && res.data) {
          setEscalationReason('');
          onUpdated(res.data);
          showToast(`Escalated ${res.data.ticketNumber} to Level ${res.data.escalationLevel}`, 'info');
        }
      } catch (err: any) {
        showToast(err?.message || 'Failed to escalate ticket', 'error');
      } finally {
        busyRef.current = false;
        setActionBusy(null);
      }
    };

    const handleResolve = async () => {
      if (!ticket || busyRef.current) return;
      busyRef.current = true;
      setActionBusy('resolve');
      try {
        const res = await runWithActionProgress(
          `Resolving ${ticket.ticketNumber}...`,
          () =>
            ticketsService.resolveTicket(
              ticket.id,
              resolutionNotes.trim() || 'Resolved and verified with customer.'
            ),
          `ticket-resolve-${ticket.id}`
        );
        if (res?.success && res.data) {
          setResolutionNotes('');
          onUpdated(res.data);
          showToast(`Resolved ${res.data.ticketNumber}`, 'success');
        }
      } catch (err: any) {
        showToast(err?.message || 'Failed to resolve ticket', 'error');
      } finally {
        busyRef.current = false;
        setActionBusy(null);
      }
    };

    const handleStatusChange = async (nextStatus: TicketStatus) => {
      if (!ticket || busyRef.current) return;
      busyRef.current = true;
      setActionBusy('status');
      try {
        const res = await runWithActionProgress(
          `Updating ${ticket.ticketNumber} status...`,
          () => ticketsService.updateTicket(ticket.id, { status: nextStatus }),
          `ticket-status-${ticket.id}-${nextStatus}`
        );
        if (res?.success && res.data) {
          onUpdated(res.data);
          showToast(`Status updated to ${nextStatus}`, 'success');
        }
      } catch (err: any) {
        showToast(err?.message || 'Failed to update status', 'error');
      } finally {
        busyRef.current = false;
        setActionBusy(null);
      }
    };

    return (
      <Drawer
        isOpen={!!ticket}
        onClose={onClose}
        title={ticket ? `${ticket.ticketNumber}: ${ticket.subject}` : ''}
        subtitle={
          ticket ? `${ticket.category} • SLA: ${ticket.slaStatus} (${ticket.slaHours}h)` : undefined
        }
      >
        {ticket && (
          <div className="space-y-5 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full font-semibold ${PRIORITY_BADGE[ticket.priority]}`}>
                  {ticket.priority}
                </span>
                <span className={`px-2 py-0.5 rounded-full font-semibold ${SLA_BADGE[ticket.slaStatus] || ''}`}>
                  SLA: {ticket.slaStatus}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-700 font-semibold">
                  Status: {ticket.status}
                </span>
              </div>

              {(ticket.relatedCompanyName || ticket.relatedContactName) && (
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                  {ticket.relatedCompanyName && (
                    <button
                      type="button"
                      onClick={() => onNavigateCompany(ticket.relatedCompanyName!, ticket.relatedCompanyId)}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{ticket.relatedCompanyName}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  {ticket.relatedContactName && (
                    <button
                      type="button"
                      onClick={() => onNavigateContact(ticket.relatedContactName!, ticket.relatedContactId)}
                      className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-blue-600 hover:underline font-semibold cursor-pointer"
                    >
                      <UserIcon className="w-3.5 h-3.5" />
                      <span>{ticket.relatedContactName}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed pt-1">
                {ticket.description || 'No description provided.'}
              </p>

              <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1">
                <span>SLA Due: {new Date(ticket.slaDueAt).toLocaleString()}</span>
                {canUpdate ? (
                  <label className="inline-flex items-center gap-1.5">
                    <span>Assignee:</span>
                    <select
                      aria-label="Reassign ticket"
                      disabled={Boolean(actionBusy)}
                      value={ticket.assignedToId}
                      onChange={async (e) => {
                        if (busyRef.current) return;
                        busyRef.current = true;
                        setActionBusy('reassign');
                        try {
                          const targetId = e.target.value;
                          const staff = staffUsers.find((u) => u.id === targetId);
                          const res = await runWithActionProgress(
                            `Reassigning ${ticket.ticketNumber}...`,
                            () =>
                              ticketsService.updateTicket(ticket.id, {
                                assignedToId: staff ? staff.id : 'unassigned',
                                assignedToName: staff ? staff.name : 'Unassigned',
                              }),
                            `ticket-reassign-${ticket.id}`
                          );
                          if (res?.success && res.data) {
                            onUpdated(res.data);
                            showToast(`Assigned to ${res.data.assignedToName}`, 'success');
                          }
                        } finally {
                          busyRef.current = false;
                          setActionBusy(null);
                        }
                      }}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-[11px]"
                    >
                      <option value="unassigned">Unassigned</option>
                      {!staffUsers.some((u) => u.id === ticket.assignedToId) &&
                        ticket.assignedToId !== 'unassigned' && (
                          <option value={ticket.assignedToId}>{ticket.assignedToName}</option>
                        )}
                      {staffUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <span>Assigned to {ticket.assignedToName}</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={aiBusy || Boolean(actionBusy)}
                onClick={async () => {
                  if (busyRef.current) return;
                  busyRef.current = true;
                  setAiBusy(true);
                  try {
                    const res = await runWithActionProgress(
                      'Analyzing customer sentiment...',
                      () => aiService.analyzeSentiment(`${ticket.subject}\n${ticket.description}`),
                      `ticket-sentiment-${ticket.id}`
                    );
                    if (res?.success && res.data) setSentimentResult(res.data);
                  } finally {
                    busyRef.current = false;
                    setAiBusy(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Sentiment Check</span>
              </button>
              <button
                type="button"
                disabled={aiBusy || Boolean(actionBusy)}
                onClick={async () => {
                  if (busyRef.current) return;
                  busyRef.current = true;
                  setAiBusy(true);
                  try {
                    const historyLines = ticket.resolutionHistory
                      .map((h) => `${h.action} by ${h.actorName}: ${h.notes || ''}`)
                      .join('\n');
                    const res = await runWithActionProgress(
                      'Summarizing ticket thread...',
                      () =>
                        aiService.summarizeConversation(
                          `${ticket.description}\n\nHistory:\n${historyLines}`,
                          `${ticket.ticketNumber}: ${ticket.subject}`
                        ),
                      `ticket-summarize-${ticket.id}`
                    );
                    if (res?.success && res.data) setAiSummaryText(res.data.text);
                  } finally {
                    busyRef.current = false;
                    setAiBusy(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>AI Summarize Thread</span>
              </button>
              {canUpdate && ticket.status === 'Open' && (
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => handleStatusChange('In Progress')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {actionBusy === 'status' ? 'Updating...' : 'Mark In Progress'}
                </button>
              )}
            </div>

            {sentimentResult && (
              <div className="p-3 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20 space-y-1">
                <div className="font-bold text-purple-900 dark:text-purple-200">
                  Sentiment: {sentimentResult.sentiment} ({sentimentResult.score}/100)
                </div>
                <AiMarkdownRenderer text={sentimentResult.summary} />
              </div>
            )}

            {aiSummaryText && (
              <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20">
                <AiMarkdownRenderer text={aiSummaryText} />
              </div>
            )}

            {canEscalate && ticket.status !== 'Resolved' && ticket.status !== 'Closed' && (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 space-y-2">
                <h4 className="font-bold text-amber-900 dark:text-amber-300">Escalation Management</h4>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={escalationReason}
                    onChange={(e) => setEscalationReason(e.target.value)}
                    placeholder="Reason for L1/L2 escalation..."
                    className="flex-1 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={handleEscalate}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                  >
                    {actionBusy === 'escalate' ? 'Escalating...' : 'Escalate'}
                  </button>
                </div>
              </div>
            )}

            {canUpdate && ticket.status !== 'Resolved' && ticket.status !== 'Closed' && (
              <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                <h4 className="font-bold text-emerald-900 dark:text-emerald-300">Resolve Ticket</h4>
                <textarea
                  rows={2}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Document root cause and resolution steps..."
                  className="w-full px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={handleResolve}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {actionBusy === 'resolve' ? 'Resolving...' : 'Mark Resolved'}
                </button>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                Resolution &amp; Escalation History
              </h4>
              <div className="space-y-2">
                {ticket.resolutionHistory.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                      <span>{entry.action}</span>
                      <span className="text-[11px] font-normal text-slate-500">
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      By {entry.actorName}
                      {entry.notes ? ` — ${entry.notes}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    );
  }
);
