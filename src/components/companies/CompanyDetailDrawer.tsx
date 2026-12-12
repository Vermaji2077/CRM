import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Briefcase,
  Building2,
  CheckSquare,
  DollarSign,
  Edit,
  ExternalLink,
  Mail,
  MapPin,
  PhoneCall,
  Users2,
} from 'lucide-react';
import { Company, Contact, Deal, Role } from '../../types';
import { Avatar } from '../common/Avatar';
import { Drawer } from '../common/Drawer';
import { LoadingSkeleton } from '../common/LoadingSkeleton';
import { StatusBadge } from '../common/StatusBadge';
import { formatCompanyAnnualRevenue } from '../../utils/companyRevenue';

export type CompanyDrawerTab = 'overview' | 'contacts' | 'deals';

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
  canCreateTask: boolean;
  onEdit: (comp: Company) => void;
  onLogCall: (target: { id: string; name: string; phone?: string }) => void;
  onQuickTask: (comp: Company) => void;
}

export const CompanyDetailDrawer: React.FC<CompanyDetailDrawerProps> = ({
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
  canCreateTask,
  onEdit,
  onLogCall,
  onQuickTask,
}) => {
  const totalPipelineValue = associatedDeals.reduce((sum, d) => sum + (d.value || 0), 0);

  const tabs: Array<{ id: CompanyDrawerTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <Briefcase className="w-3.5 h-3.5" /> },
    {
      id: 'contacts',
      label: `Associated Contacts (${associatedContacts.length})`,
      icon: <Users2 className="w-3.5 h-3.5" />,
    },
    {
      id: 'deals',
      label: `Associated Deals (${associatedDeals.length})`,
      icon: <DollarSign className="w-3.5 h-3.5" />,
    },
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

              {canUpdate && (
                <button
                  type="button"
                  onClick={() => onEdit(company)}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors"
                >
                  <Edit className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Edit</span>
                </button>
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
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-indigo-500" />
                  <span>+ Add Task</span>
                </button>
              )}
            </div>
          </div>

          {/* Drawer Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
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
                </div>
              )}

              {drawerTab === 'contacts' && (
                <div className="space-y-3">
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
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-between gap-3 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <Avatar name={contact.name} size="md" />
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white">
                                {contact.name}
                              </p>
                              <p className="text-slate-500 text-[11px]">{contact.jobTitle}</p>
                              <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400">
                                <span className="font-mono">{contact.email}</span>
                                {contact.phone && <span className="font-mono">{contact.phone}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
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
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'deals' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between">
                    <span className="font-semibold text-blue-900 dark:text-blue-200">
                      Total Account Pipeline:
                    </span>
                    <span className="font-bold text-sm text-blue-700 dark:text-blue-300 font-mono">
                      ₹{totalPipelineValue.toLocaleString('en-IN')} ({associatedDeals.length}{' '}
                      Opportunities)
                    </span>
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
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-between gap-3 hover:border-blue-300 transition-colors"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white">{deal.name}</p>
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

                          <div className="text-right">
                            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                              ₹{deal.value?.toLocaleString('en-IN') || '0'}
                            </p>
                            <p className="text-[10px] text-slate-400">{deal.ownerName}</p>
                          </div>
                        </div>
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
};
