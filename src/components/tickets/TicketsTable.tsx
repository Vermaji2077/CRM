import React from 'react';
import { Trash2 } from 'lucide-react';
import { SupportTicket } from '../../types';
import { PRIORITY_BADGE, SLA_BADGE } from './TicketBadges';

interface TicketsTableProps {
  tickets: SupportTicket[];
  canDelete: boolean;
  onSelectTicket: (ticket: SupportTicket) => void;
  onNavigateCompany: (companyName: string, companyId?: string | null) => void;
  onNavigateContact: (contactName: string, contactId?: string | null) => void;
  onRequestDelete: (ticket: SupportTicket) => void;
}

export const TicketsTable: React.FC<TicketsTableProps> = React.memo(
  ({ tickets, canDelete, onSelectTicket, onNavigateCompany, onNavigateContact, onRequestDelete }) => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-3 px-4">Ticket</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Priority</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">SLA</th>
              <th className="py-3 px-4">Assignee</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {tickets.map((tkt) => (
              <tr key={tkt.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => onSelectTicket(tkt)}
                    className="text-left group cursor-pointer block"
                  >
                    <div className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600">
                      {tkt.ticketNumber} — {tkt.subject}
                    </div>
                  </button>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                    {tkt.relatedCompanyName ? (
                      <button
                        type="button"
                        onClick={() => onNavigateCompany(tkt.relatedCompanyName!, tkt.relatedCompanyId)}
                        className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                      >
                        {tkt.relatedCompanyName}
                      </button>
                    ) : (
                      <span>General Account</span>
                    )}
                    {tkt.relatedContactName && (
                      <>
                        <span>•</span>
                        <button
                          type="button"
                          onClick={() => onNavigateContact(tkt.relatedContactName!, tkt.relatedContactId)}
                          className="text-slate-700 dark:text-slate-300 hover:text-blue-600 hover:underline cursor-pointer"
                        >
                          {tkt.relatedContactName}
                        </button>
                      </>
                    )}
                    {tkt.sentiment && <span>• Sentiment: {tkt.sentiment}</span>}
                  </div>
                </td>
                <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{tkt.category}</td>
                <td className="py-3 px-4">
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${PRIORITY_BADGE[tkt.priority]}`}>
                    {tkt.priority}
                  </span>
                </td>
                <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-200">
                  {tkt.status}
                  {tkt.escalationLevel > 0 && (
                    <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                      L{tkt.escalationLevel}
                    </span>
                  )}
                </td>
                <td className="py-3 px-4">
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${SLA_BADGE[tkt.slaStatus] || ''}`}>
                    {tkt.slaStatus} ({tkt.slaHours}h)
                  </span>
                </td>
                <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{tkt.assignedToName}</td>
                <td className="py-3 px-4 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectTicket(tkt)}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                      Manage
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onRequestDelete(tkt)}
                        aria-label={`Delete ${tkt.ticketNumber}`}
                        className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
);
