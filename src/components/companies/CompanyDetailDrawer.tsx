import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  CheckSquare,
  DollarSign,
  Edit,
  ExternalLink,
  LifeBuoy,
  Mail,
  MapPin,
  PhoneCall,
  Plus,
  Trash2,
  Users2,
} from 'lucide-react';
import {
  AccountScoreInsight,
  ChurnExpansionAccountInsight,
  Company,
  Contact,
  Deal,
  Role,
  SupportTicket,
} from '../../types';
import { useAuth } from '../../context/AuthContext';
import { ticketsService } from '../../services/ticketsService';
import { aiService } from '../../services/aiService';
import { Avatar } from '../common/Avatar';
import { Drawer } from '../common/Drawer';
import { LoadingSkeleton } from '../common/LoadingSkeleton';
import { StatusBadge } from '../common/StatusBadge';
import { PRIORITY_BADGE, SLA_BADGE } from '../tickets/TicketBadges';
import { formatCompanyAnnualRevenue } from '../../utils/companyRevenue';

export type CompanyDrawerTab = 'overview' | 'contacts' | 'deals' | 'tickets';

interface CompanyDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  company: Company | null;
  currencySymbol?: string;
  drawerTab: CompanyDrawerTab;
  onTabChange: (tab: CompanyDrawerTab) => void;
  associatedContacts: Contact[];
  associatedDeals: Deal[];
  drawerLoading: boolean;
  role: Role | null | undefined;
  canUpdate: boolean;
  canDelete?: boolean;
  canCreateTask: boolean;
  onEdit: (comp: Company) => void;
  onDelete?: (companyId: string) => void;
  onLogCall: (target: { id: string; name: string; phone?: string }) => void;
  onQuickTask: (comp: Company) => void;
}

export const CompanyDetailDrawer: React.FC<CompanyDetailDrawerProps> = React.memo(({
  isOpen,
  onClose,
  company,
  currencySymbol = '₹',
  drawerTab,
  onTabChange,
  associatedContacts,
  associatedDeals,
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
  const canReadDeals = hasPermission('deals.read');
  const canCreateDeals = hasPermission('deals.create');
  const canUpdateDeals = hasPermission('deals.update');
  const canCreateContacts = hasPermission('contacts.create');
  const canUpdateContacts = hasPermission('contacts.update');
  const canReadTickets = hasPermission('tickets.read');
  const canCreateTicket = hasPermission('tickets.create');
  const [associatedTickets, setAssociatedTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [accountScore, setAccountScore] = useState<AccountScoreInsight | null>(null);
  const [churnInsight, setChurnInsight] = useState<ChurnExpansionAccountInsight | null>(null);

  useEffect(() => {
    if (!isOpen || !company) {
      setAccountScore(null);
      setChurnInsight(null);
      return;
    }
    let cancelled = false;
    aiService
      .getRevenueIntelligence()
      .then((res) => {
        if (cancelled || !res.success || !res.data) return;
        const targetId = company.id;
        const targetName = company.name.trim().toLowerCase();
        setAccountScore(
          res.data.accountScores.find(
            (a) => a.companyId === targetId || a.companyName.trim().toLowerCase() === targetName
          ) || null
        );
        setChurnInsight(
          res.data.churnAndExpansion.find(
            (c) => c.companyId === targetId || c.company.trim().toLowerCase() === targetName
          ) || null
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, company?.id, company?.name]);

  useEffect(() => {
    if (!isOpen || !company?.name || !canReadTickets) {
      setAssociatedTickets([]);
      return;
    }
    let cancelled = false;
    setTicketsLoading(true);
    ticketsService
      .getTickets({ search: company.name })
      .then((res) => {
        if (!cancelled && res.success && Array.isArray(res.data)) {
          const target = company.name.trim().toLowerCase();
          setAssociatedTickets(
            res.data.filter(
              (t) =>
                (t.relatedCompanyName || '').trim().toLowerCase() === target ||
                (t.subject || '').toLowerCase().includes(target)
            )
          );
        }
      })
      .catch(() => {
        if (!cancelled) setAssociatedTickets([]);
      })
      .finally(() => {
        if (!cancelled) setTicketsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, company?.name, canReadTickets]);

  const totalPipelineValue = associatedDeals.reduce((sum, d) => sum + (d.value || 0), 0);

  const tabs: Array<{ id: CompanyDrawerTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <Briefcase className="w-3.5 h-3.5" /> },
    {
      id: 'contacts',
      label: `Contacts (${associatedContacts.length})`,
      icon: <Users2 className="w-3.5 h-3.5" />,
    },
    ...(canReadDeals
      ? [
          {
            id: 'deals' as CompanyDrawerTab,
            label: `Deals (${associatedDeals.length})`,
            icon: <DollarSign className="w-3.5 h-3.5" />,
          },
        ]
      : []),
    ...(canReadTickets
      ? [
          {
            id: 'tickets' as CompanyDrawerTab,
            label: `Tickets (${associatedTickets.length})`,
            icon: <LifeBuoy className="w-3.5 h-3.5" />,
          },
        ]
      : []),
  ];

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={company ? company.name : 'Account Profile'}
      width="lg"
    >
      {company && (
        <div className="space-y-5 text-xs">
          {/* Header Hero Card */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50/90 via-slate-50 to-white dark:from-slate-800 dark:via-slate-900 dark:to-slate-950 border border-slate-200 dark:border-slate-700 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold text-lg shadow-sm">
                  <Building2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {company.name}
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 font-medium">
                    {company.industry}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge status={company.status} size="sm" />
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {company.location}
                    </span>
                  </div>
                </div>
              </div>

              {(canUpdate || canDelete) && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {canUpdate && (
                    <button
                      type="button"
                      onClick={() => onEdit(company)}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDelete && onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(company.id)}
                      aria-label={`Delete ${company.name}`}
                      title="Delete Account"
                      className="p-1.5 text-rose-600 dark:text-rose-400 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Quick Communication Actions Bar */}
            <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 flex flex-wrap gap-2">
              {role !== 'Viewer' && (
                <button
                  type="button"
                  onClick={() =>
                    onLogCall({ id: company.id, name: company.name, phone: company.phone })
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Log Call</span>
                </button>
              )}

              {company.email && (
                <a
                  href={`mailto:${company.email}?subject=Enterprise CRM Partnership - ${encodeURIComponent(company.name)}`}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Send Email</span>
                </a>
              )}

              {canCreateTask && (
                <button
                  type="button"
                  onClick={() => onQuickTask(company)}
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
                    navigate(`/tickets?new=1&company=${encodeURIComponent(company.name)}`);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LifeBuoy className="w-3.5 h-3.5" />
                  <span>+ Raise Ticket</span>
                </button>
              )}
            </div>
          </div>

          {/* Drawer Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`relative py-2 px-3 font-semibold transition-colors flex items-center gap-1.5 ${
                  drawerTab === tab.id
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {drawerTab === tab.id && (
                  <motion.span
                    layoutId="company-drawer-tab"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full"
                  />
                )}
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={drawerTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {drawerTab === 'overview' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Website</span>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                        {company.website ? (
                          <a
                            href={
                              company.website.startsWith('http')
                                ? company.website
                                : `https://${company.website}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 hover:underline flex items-center gap-1"
                          >
                            <span>{company.website}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </p>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Official Phone</span>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5 font-mono">
                        {company.phone ? (
                          <a href={`tel:${company.phone}`} className="hover:text-blue-600">
                            {company.phone}
                          </a>
                        ) : (
                          '—'
                        )}
                      </p>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Primary Email</span>
                      <p className="font-semibold text-slate-900 dark:text-white font-mono mt-0.5 truncate">
                        {company.email || '—'}
                      </p>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Headquarters</span>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {company.location || 'India'}
                      </p>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Headcount Tier</span>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {company.employees || '50-250'} Employees
                      </p>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Annual Revenue</span>
                      <p className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                        {formatCompanyAnnualRevenue(company.annualRevenue, currencySymbol)}
                      </p>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Assigned Account Executive</span>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {company.ownerName || 'Vikramaditya Rao'}
                      </p>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Account ID</span>
                      <p className="font-mono text-slate-500 mt-0.5 select-all">{company.id}</p>
                    </div>
                  </div>

                  {company.notes && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Account Notes &amp; Context:
                      </span>
                      <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {company.notes}
                      </p>
                    </div>
                  )}

                  {(accountScore || churnInsight) && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Account Health &amp; Expansion
                        </span>
                        {churnInsight && (
                          <span
                            className={`text-[11px] font-semibold ${
                              churnInsight.tier === 'High Risk'
                                ? 'text-rose-600 dark:text-rose-400'
                                : churnInsight.tier === 'Medium Risk'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {churnInsight.tier} ({churnInsight.riskScore}%)
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Account Score</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {accountScore ? `${accountScore.score}/100` : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Open Tickets</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {churnInsight?.openTickets ?? 0}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Renewal</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                            {churnInsight?.renewalWindowLabel || '—'}
                          </span>
                        </div>
                      </div>

                      {churnInsight && (
                        <div className="space-y-1 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
                          <p className="text-slate-700 dark:text-slate-200">
                            <span className="text-slate-400">Playbook: </span>
                            {churnInsight.action}
                          </p>
                          {churnInsight.expansionPlay !== 'None' && (
                            <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Expansion: {churnInsight.expansionPlay} (+{currencySymbol}
                              {(churnInsight.estimatedExpansionValue / 100000).toFixed(1)}L)
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'contacts' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Stakeholders at {company.name}
                    </span>
                    {canCreateContacts && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/contacts?new=1&companyId=${encodeURIComponent(company.id)}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>Add Contact</span>
                      </button>
                    )}
                  </div>

                  {drawerLoading ? (
                    <LoadingSkeleton count={3} />
                  ) : associatedContacts.length === 0 ? (
                    <div className="p-6 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                      <Users2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="font-semibold text-slate-700 dark:text-slate-300">
                        No linked contacts yet
                      </p>
                      <p className="text-slate-500 mt-1">
                        Add stakeholders for {company.name} in the Contacts Directory.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {associatedContacts.map((contact) => (
                        <div
                          key={contact.id}
                          onClick={() => {
                            onClose();
                            navigate(`/contacts?open=${encodeURIComponent(contact.id)}`);
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-between gap-3 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={contact.name} size="md" />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center gap-1">
                                <span className="truncate">{contact.name}</span>
                                <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                              </p>
                              <p className="text-slate-500 text-[11px] truncate">{contact.jobTitle}</p>
                              <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400">
                                <span className="font-mono truncate">{contact.email}</span>
                                {contact.phone && <span className="font-mono">{contact.phone}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {role !== 'Viewer' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onLogCall({
                                    id: contact.id,
                                    name: contact.name,
                                    phone: contact.phone,
                                  })
                                }
                                title="Log call with contact"
                                aria-label={`Log call with ${contact.name}`}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg"
                              >
                                <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {contact.email && (
                              <a
                                href={`mailto:${contact.email}`}
                                title="Send Email"
                                aria-label={`Send email to ${contact.name}`}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg"
                              >
                                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            )}
                            {canUpdateContacts && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  navigate(`/contacts?open=${encodeURIComponent(contact.id)}&edit=1`);
                                }}
                                title="Edit Contact"
                                aria-label={`Edit ${contact.name}`}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'deals' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <span className="font-semibold text-blue-900 dark:text-blue-200 block">
                        Total Account Pipeline
                      </span>
                      <span className="font-bold text-sm text-blue-700 dark:text-blue-300 font-mono">
                        ₹{totalPipelineValue.toLocaleString('en-IN')} ({associatedDeals.length}{' '}
                        Opportunities)
                      </span>
                    </div>
                    {canCreateDeals && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/deals?new=1&companyId=${encodeURIComponent(company.id)}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>Add Deal</span>
                      </button>
                    )}
                  </div>

                  {drawerLoading ? (
                    <LoadingSkeleton count={3} />
                  ) : associatedDeals.length === 0 ? (
                    <div className="p-6 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                      <DollarSign className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="font-semibold text-slate-700 dark:text-slate-300">
                        No active deals
                      </p>
                      <p className="text-slate-500 mt-1">
                        There are no open pipeline opportunities linked to this account.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {associatedDeals.map((deal) => (
                        <div
                          key={deal.id}
                          onClick={() => {
                            onClose();
                            navigate(`/deals?open=${encodeURIComponent(deal.id)}`);
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-between gap-3 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer group"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center gap-1">
                              <span>{deal.name}</span>
                              <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                                {deal.stage}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                Close: {new Date(deal.expectedCloseDate).toLocaleDateString()}
                              </span>
                              <span className="text-[11px] text-slate-500 font-medium">
                                ({deal.probability}% win probability)
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right">
                              <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                                ₹{deal.value?.toLocaleString('en-IN') || '0'}
                              </p>
                              <p className="text-[10px] text-slate-400">{deal.ownerName}</p>
                            </div>
                            {canUpdateDeals && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onClose();
                                  navigate(`/deals?open=${encodeURIComponent(deal.id)}&edit=1`);
                                }}
                                title="Edit Deal"
                                aria-label={`Edit ${deal.name}`}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'tickets' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Support cases for {company.name}
                    </span>
                    {canCreateTicket && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/tickets?new=1&company=${encodeURIComponent(company.name)}`);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        + Raise Ticket
                      </button>
                    )}
                  </div>

                  {ticketsLoading ? (
                    <LoadingSkeleton count={3} />
                  ) : associatedTickets.length === 0 ? (
                    <div className="p-6 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                      <LifeBuoy className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="font-semibold text-slate-700 dark:text-slate-300">
                        No support tickets found
                      </p>
                      <p className="text-slate-500 mt-1 text-[11px]">
                        This account currently has zero logged support tickets.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {associatedTickets.map((tkt) => (
                        <button
                          key={tkt.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            navigate(`/tickets?open=${encodeURIComponent(tkt.id)}`);
                          }}
                          className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400 transition-colors cursor-pointer group space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-blue-600">
                                {tkt.ticketNumber}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  PRIORITY_BADGE[tkt.priority] || ''
                                }`}
                              >
                                {tkt.priority}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  SLA_BADGE[tkt.slaStatus] || ''
                                }`}
                              >
                                {tkt.slaStatus}
                              </span>
                            </div>
                            <span className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
                              <span>{tkt.status}</span>
                              <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </span>
                          </div>
                          <p className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                            {tkt.subject}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Assignee: {tkt.assignedToName} • Category: {tkt.category}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </Drawer>
  );
});
