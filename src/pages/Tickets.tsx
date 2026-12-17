import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, LifeBuoy, Plus } from 'lucide-react';
import { SupportTicket, User } from '../types';
import { ticketsService } from '../services/ticketsService';
import { authService } from '../services/authService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { runWithActionProgress } from '../utils/actionProgress';
import { PageHeader } from '../components/common/PageHeader';
import { KpiCard } from '../components/common/KpiCard';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { TicketsTable } from '../components/tickets/TicketsTable';
import { TicketCreateModal } from '../components/tickets/TicketCreateModal';
import { TicketDetailDrawer } from '../components/tickets/TicketDetailDrawer';
import { useChatbotFormListener } from '../hooks/useChatbotFormListener';

export const Tickets: React.FC = () => {
  const { hasPermission, role, currentUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [staffUsers, setStaffUsers] = useState<User[]>([]);
  const deleteLockRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>(() => searchParams.get('status') || 'All');
  const [priorityFilter, setPriorityFilter] = useState<string>('All');
  const [search, setSearch] = useState(() => searchParams.get('search') || '');

  const [isCreateOpen, setIsCreateOpen] = useState(() => searchParams.get('new') === '1');
  const handleChatbotTicketOpen = useCallback(() => {
    setIsCreateOpen(true);
  }, []);
  const { chatbotPrefill: chatbotTicketPrefill, clearChatbotPrefill: clearChatbotTicketPrefill } =
    useChatbotFormListener('ticket', handleChatbotTicketOpen);
  const [prefillCompany, setPrefillCompany] = useState(() => searchParams.get('company') || '');
  const [prefillContact, setPrefillContact] = useState(() => searchParams.get('contact') || '');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [ticketToDelete, setTicketToDelete] = useState<SupportTicket | null>(null);

  const canCreate = hasPermission('tickets.create');
  const canUpdate = hasPermission('tickets.update');
  const canEscalate = hasPermission('tickets.escalate');
  const canDelete = hasPermission('tickets.delete');

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ticketsService.getTickets({
        status: statusFilter,
        priority: priorityFilter,
        search,
      });
      if (res.success && Array.isArray(res.data)) {
        setTickets(res.data);
      }
    } catch {
      showToast('Failed to load support tickets', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, search, showToast]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    let active = true;
    const canListUsers = role === 'Super Admin' || role === 'Admin' || role === 'Manager';
    if (!canListUsers) {
      setStaffUsers(currentUser ? [currentUser] : []);
      return () => {
        active = false;
      };
    }
    void authService.getUsers().then((res) => {
      if (!active || !res.success || !Array.isArray(res.data)) return;
      setStaffUsers(res.data.filter((u) => u.status === 'Active'));
    });
    return () => {
      active = false;
    };
  }, [role, currentUser]);

  // Deep-link handling for ?open=<id>, ?status=, ?search=, ?new=1
  useEffect(() => {
    const openId = searchParams.get('open');
    const newFlag = searchParams.get('new');
    const urlStatus = searchParams.get('status');
    const urlSearch = searchParams.get('search');

    if (urlStatus && urlStatus !== statusFilter) setStatusFilter(urlStatus);
    if (urlSearch !== null && urlSearch !== search) setSearch(urlSearch);

    if (newFlag === '1' && canCreate) {
      setPrefillCompany(searchParams.get('company') || '');
      setPrefillContact(searchParams.get('contact') || '');
      setIsCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('company');
      next.delete('contact');
      setSearchParams(next, { replace: true });
    }

    if (openId && tickets.length > 0) {
      const match = tickets.find((t) => t.id === openId || t.ticketNumber === openId);
      if (match) {
        setSelectedTicket(match);
        const next = new URLSearchParams(searchParams);
        next.delete('open');
        setSearchParams(next, { replace: true });
      }
    }
  }, [searchParams, tickets, canCreate, statusFilter, search, setSearchParams]);

  const navigateCompany = useCallback(
    (companyName: string, companyId?: string | null) => {
      if (companyId) {
        navigate(`/companies?open=${encodeURIComponent(companyId)}`);
      } else {
        navigate(`/companies?search=${encodeURIComponent(companyName)}`);
      }
    },
    [navigate]
  );

  const navigateContact = useCallback(
    (contactName: string, contactId?: string | null) => {
      if (contactId) {
        navigate(`/contacts?open=${encodeURIComponent(contactId)}`);
      } else {
        navigate(`/contacts?search=${encodeURIComponent(contactName)}`);
      }
    },
    [navigate]
  );

  const openCount = tickets.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed').length;
  const escalatedCount = tickets.filter((t) => t.status === 'Escalated').length;
  const breachedCount = tickets.filter((t) => t.slaStatus === 'Breached').length;
  const resolvedCount = tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length;

  return (
    <div className="space-y-6 w-full min-w-0">
      <PageHeader
        title="Support & Ticket Management"
        subtitle="Manage customer support tickets, SLA timers, escalations, AI classification, and resolution history."
        badge="Support Desk"
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Ticket</span>
            </button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Open Tickets"
          value={String(openCount)}
          icon={LifeBuoy}
          iconBg="bg-blue-50 dark:bg-blue-950/50"
          iconColor="text-blue-600 dark:text-blue-400"
          onClick={() => setStatusFilter('Open')}
        />
        <KpiCard
          title="Escalated"
          value={String(escalatedCount)}
          icon={AlertTriangle}
          iconBg="bg-amber-50 dark:bg-amber-950/50"
          iconColor="text-amber-600 dark:text-amber-400"
          onClick={() => setStatusFilter('Escalated')}
        />
        <KpiCard
          title="SLA Breached"
          value={String(breachedCount)}
          icon={Clock}
          iconBg="bg-rose-50 dark:bg-rose-950/50"
          iconColor="text-rose-600 dark:text-rose-400"
          onClick={() => setStatusFilter('All')}
        />
        <KpiCard
          title="Resolved"
          value={String(resolvedCount)}
          icon={CheckCircle2}
          iconBg="bg-emerald-50 dark:bg-emerald-950/50"
          iconColor="text-emerald-600 dark:text-emerald-400"
          onClick={() => setStatusFilter('Resolved')}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ticket #, subject, company, or assignee..."
          className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <select
          aria-label="Filter by ticket status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="All">All Statuses</option>
          <option value="Open">Open</option>
          <option value="In Progress">In Progress</option>
          <option value="Escalated">Escalated</option>
          <option value="Resolved">Resolved</option>
          <option value="Closed">Closed</option>
        </select>
        <select
          aria-label="Filter by ticket priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="All">All Priorities</option>
          <option value="Urgent">Urgent</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton count={5} />
      ) : tickets.length === 0 ? (
        <EmptyState
          title="No support tickets found"
          description="Create a new support ticket or adjust your active filters."
          icon={LifeBuoy}
        />
      ) : (
        <TicketsTable
          tickets={tickets}
          canDelete={canDelete}
          onSelectTicket={setSelectedTicket}
          onNavigateCompany={navigateCompany}
          onNavigateContact={navigateContact}
          onRequestDelete={setTicketToDelete}
        />
      )}

      <TicketCreateModal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          clearChatbotTicketPrefill();
        }}
        staffUsers={staffUsers}
        initialCompany={prefillCompany}
        initialContact={prefillContact}
        chatbotPrefill={chatbotTicketPrefill}
        onCreated={() => {
          void loadTickets();
        }}
      />

      <TicketDetailDrawer
        ticket={selectedTicket}
        onClose={() => setSelectedTicket(null)}
        staffUsers={staffUsers}
        canUpdate={canUpdate}
        canEscalate={canEscalate}
        onUpdated={(updated) => {
          setSelectedTicket(updated);
          void loadTickets();
        }}
        onNavigateCompany={navigateCompany}
        onNavigateContact={navigateContact}
      />

      <ConfirmDialog
        isOpen={!!ticketToDelete}
        onClose={() => {
          if (!deleteLockRef.current) setTicketToDelete(null);
        }}
        onConfirm={async () => {
          if (!ticketToDelete || deleteLockRef.current) return;
          deleteLockRef.current = true;
          const target = ticketToDelete;
          try {
            await runWithActionProgress(
              `Deleting ${target.ticketNumber}...`,
              async () => {
                await ticketsService.deleteTicket(target.id);
                showToast(`Deleted ${target.ticketNumber}`, 'info');
                setTicketToDelete(null);
                await loadTickets();
              },
              `ticket-delete-${target.id}`
            );
          } finally {
            deleteLockRef.current = false;
          }
        }}
        title="Delete Support Ticket"
        message={`Delete ${ticketToDelete?.ticketNumber}? Resolution history will be permanently removed.`}
        confirmLabel="Delete Ticket"
      />
    </div>
  );
};
