import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
import {
  ArrowUpRight,
  Building2,
  Calendar,
  CheckSquare,
  Clock,
  Edit,
  ExternalLink,
  History,
  LifeBuoy,
  Linkedin,
  Mail,
  PhoneCall,
  Trash2,
  Twitter,
} from 'lucide-react';
import { Activity, Contact, Role, SupportTicket, Task } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { ContactDetail } from '../../services/contactsService';
import { ticketsService } from '../../services/ticketsService';
import { Avatar } from '../common/Avatar';
import { Drawer } from '../common/Drawer';
import { LoadingSkeleton } from '../common/LoadingSkeleton';
import { StatusBadge } from '../common/StatusBadge';
import { PRIORITY_BADGE, SLA_BADGE } from '../tickets/TicketBadges';
import { logActivity } from '../../utils/activityLogger';

interface ContactDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  contact: ContactDetail | null;
  contactActivities: Activity[];
  contactTasks: Task[];
  drawerLoading: boolean;
  role: Role | null | undefined;
  canUpdate: boolean;
  canDelete?: boolean;
  canCreateTask: boolean;
  onEdit: (contact: Contact) => void;
  onDelete?: (contactId: string) => void;
  onLogCall: (contact: Contact) => void;
  onQuickTask: (contact: Contact) => void;
}

export const ContactDetailDrawer: React.FC<ContactDetailDrawerProps> = React.memo(({
  isOpen,
  onClose,
  contact,
  contactActivities,
  contactTasks,
  drawerLoading,
  role,
  canUpdate,
  canDelete = false,
  canCreateTask,
  onEdit,
  onDelete,
  onLogCall,
  onQuickTask,
}) => {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canReadTickets = hasPermission('tickets.read');
  const canCreateTicket = hasPermission('tickets.create');
  const [contactTickets, setContactTickets] = useState<SupportTicket[]>([]);

  useEffect(() => {
    if (!isOpen || !contact?.name || !canReadTickets) {
      setContactTickets([]);
      return;
    }
    let cancelled = false;
    ticketsService
      .getTickets({ search: contact.name })
      .then((res) => {
        if (!cancelled && res.success && Array.isArray(res.data)) {
          const target = contact.name.trim().toLowerCase();
          setContactTickets(
            res.data.filter(
              (t) =>
                (t.relatedContactName || '').trim().toLowerCase() === target ||
                (t.subject || '').toLowerCase().includes(target)
            )
          );
        }
      })
      .catch(() => {
        if (!cancelled) setContactTickets([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, contact?.name, canReadTickets]);

  const handleOpenCompany = () => {
    if (!contact) return;
    onClose();
    if (contact.companyId) {
      navigate(`/companies?open=${encodeURIComponent(contact.companyId)}`);
    } else if (contact.companyName) {
      navigate(`/companies?search=${encodeURIComponent(contact.companyName)}`);
    }
  };

  return (
  <Drawer
    isOpen={isOpen}
    onClose={onClose}
    title={contact ? contact.name : 'Contact Profile'}
    width="lg"
  >
    {contact && (
      <div className="space-y-5 text-xs">
        {/* Header Hero Card */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50/90 via-slate-50 to-white dark:from-slate-800 dark:via-slate-900 dark:to-slate-950 border border-slate-200 dark:border-slate-700 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <Avatar name={contact.name} size="lg" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {contact.name}
                </h3>
                <p className="text-slate-600 dark:text-slate-300 font-medium">{contact.jobTitle}</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={contact.status} size="sm" />
                  {contact.companyName && (
                    <button
                      type="button"
                      onClick={handleOpenCompany}
                      className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-semibold text-[11px] cursor-pointer"
                    >
                      <Building2 className="w-3 h-3" />
                      <span>{contact.companyName}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {(canUpdate || canDelete) && (
              <div className="flex items-center gap-1.5 shrink-0">
                {canUpdate && (
                  <button
                    type="button"
                    onClick={() => onEdit(contact)}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Edit</span>
                  </button>
                )}
                {canDelete && onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(contact.id)}
                    aria-label={`Delete ${contact.name}`}
                    title="Delete Contact"
                    className="p-1.5 text-rose-600 dark:text-rose-400 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Social Profile Badges */}
          <div className="mt-3 flex items-center gap-2">
            {contact.linkedin && sanitizeExternalUrl(contact.linkedin) && (
              <a
                href={sanitizeExternalUrl(contact.linkedin)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0077b5]/10 text-[#0077b5] dark:bg-[#0077b5]/20 font-semibold text-[11px] hover:underline"
              >
                <Linkedin className="w-3.5 h-3.5" />
                <span>LinkedIn Profile</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}

            {contact.twitter && sanitizeExternalUrl(
              contact.twitter.startsWith('http')
                ? contact.twitter
                : `https://x.com/${contact.twitter.replace('@', '')}`
            ) && (
              <a
                href={sanitizeExternalUrl(
                  contact.twitter.startsWith('http')
                    ? contact.twitter
                    : `https://x.com/${contact.twitter.replace('@', '')}`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/10 text-slate-900 dark:bg-white/10 dark:text-white font-semibold text-[11px] hover:underline"
              >
                <Twitter className="w-3.5 h-3.5" />
                <span>
                  {contact.twitter.startsWith('@') ? contact.twitter : `@${contact.twitter}`}
                </span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>

          {/* Quick Communication Actions Bar */}
          <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 flex flex-wrap gap-2">
            {role !== 'Viewer' && (
              <button
                type="button"
                onClick={() => onLogCall(contact)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Log Call</span>
              </button>
            )}

            <a
              href={`mailto:${contact.email}?subject=Follow-up with ${encodeURIComponent(contact.name)} regarding CRM`}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Send Email</span>
            </a>

            {canCreateTask && (
              <button
                type="button"
                onClick={() => onQuickTask(contact)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5 text-indigo-500" />
                <span>+ Add Task</span>
              </button>
            )}

            {canCreateTicket && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  const q = new URLSearchParams({ new: '1', contact: contact.name });
                  if (contact.companyName) q.set('company', contact.companyName);
                  navigate(`/tickets?${q.toString()}`);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                <span>+ Raise Ticket</span>
              </button>
            )}
          </div>
        </div>

        {/* Profile Info Details Grid */}
        <div className="grid grid-cols-2 gap-3.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">Work Email</span>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5 font-mono truncate">
              <a
                href={`mailto:${contact.email}`}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                {contact.email}
              </a>
            </p>
          </div>

          <div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">Direct Phone</span>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5 font-mono">
              {contact.phone ? (
                <a
                  href={`tel:${contact.phone}`}
                  onClick={() => {
                    void logActivity({
                      type: 'Call',
                      title: `Outbound Call: ${contact.name}`,
                      description: `Initiated phone call to ${contact.phone} (${contact.companyName}).`,
                      entityType: 'Contact',
                      entityId: contact.id,
                      entityName: contact.name,
                      relatedCompanyId: contact.companyId,
                      relatedCompanyName: contact.companyName,
                    });
                  }}
                  className="hover:text-emerald-600 dark:hover:text-emerald-400"
                >
                  {contact.phone}
                </a>
              ) : (
                '—'
              )}
            </p>
          </div>

          <div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">Company Account</span>
            {contact.companyName ? (
              <button
                type="button"
                onClick={handleOpenCompany}
                className="block font-semibold text-blue-600 dark:text-blue-400 hover:underline mt-0.5 text-left cursor-pointer"
              >
                {contact.companyName}
              </button>
            ) : (
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">—</p>
            )}
          </div>

          <div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">Location</span>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {contact.location || 'India'}
            </p>
          </div>

          <div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              Assigned Executive
            </span>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {contact.ownerName || 'Vikramaditya Rao'}
            </p>
          </div>

          <div>
            <span className="text-slate-500 dark:text-slate-400 font-medium">Contact ID</span>
            <p className="font-mono text-slate-700 dark:text-slate-300 mt-0.5 select-all">
              {contact.id}
            </p>
          </div>
        </div>

        {contact.notes && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Internal Notes &amp; Context:
            </span>
            <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              {contact.notes}
            </p>
          </div>
        )}

        {/* Scheduled Tasks for this Contact */}
        {contactTasks.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-indigo-500" />
                <span>Scheduled Action Items ({contactTasks.length})</span>
              </span>
            </div>
            <div className="space-y-1.5">
              {contactTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/tasks?open=${encodeURIComponent(task.id)}`);
                  }}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400 flex items-center justify-between text-xs cursor-pointer transition-colors group"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center gap-1">
                      <span>{task.title}</span>
                      <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Due: {new Date(task.dueDate).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      task.status === 'Completed'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {task.status}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Linked Support Tickets */}
        {contactTickets.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <LifeBuoy className="w-4 h-4 text-amber-500" />
                <span>Support Tickets ({contactTickets.length})</span>
              </span>
            </div>
            <div className="space-y-1.5">
              {contactTickets.map((tkt) => (
                <button
                  key={tkt.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/tickets?open=${encodeURIComponent(tkt.id)}`);
                  }}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors group"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-semibold text-blue-600">
                        {tkt.ticketNumber}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${
                          PRIORITY_BADGE[tkt.priority] || ''
                        }`}
                      >
                        {tkt.priority}
                      </span>
                    </div>
                    <p className="font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 mt-0.5">
                      {tkt.subject}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                      SLA_BADGE[tkt.slaStatus] || ''
                    }`}
                  >
                    {tkt.status}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Recent Interaction Timeline */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <History className="w-4 h-4 text-blue-500" />
              <span>Recent Communication Timeline</span>
            </span>
            <span className="text-[11px] text-slate-400">
              {contactActivities.length} touchpoints
            </span>
          </div>

          {drawerLoading ? (
            <LoadingSkeleton count={3} />
          ) : contactActivities.length === 0 ? (
            <div className="p-4 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <Clock className="w-6 h-6 text-slate-400 mx-auto mb-1" />
              <p className="font-semibold text-slate-700 dark:text-slate-300 text-xs">
                No recorded interactions yet
              </p>
              <p className="text-slate-500 text-[11px] mt-0.5">
                Use &ldquo;Log Call&rdquo; or &ldquo;Send Email&rdquo; above to record a touchpoint.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {contactActivities.map((act) => (
                <div
                  key={act.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 text-xs shadow-2xs"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {act.type === 'Call' && <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />}
                      {act.type === 'Email' && <Mail className="w-3.5 h-3.5 text-blue-600" />}
                      {act.type === 'Meeting' && (
                        <Calendar className="w-3.5 h-3.5 text-purple-600" />
                      )}
                      <span>{act.title}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(act.occurredAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed text-[11px] whitespace-pre-line">
                    {act.description}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1.5">
                    Logged by {act.performedByName || 'Sales Rep'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )}
  </Drawer>
  );
});
