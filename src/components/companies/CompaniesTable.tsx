import React from 'react';
import { Building2, ExternalLink, MapPin, TrendingUp, Users2 } from 'lucide-react';
import { AccountScoreInsight, Company } from '../../types';
import { StatusBadge } from '../common/StatusBadge';
import { RowActionButtons } from '../common/RowActionButtons';
import { useLanguage } from '../../context/LanguageContext';
import { formatCompanyAnnualRevenue } from '../../utils/companyRevenue';
import { sanitizeExternalUrl } from '../../utils/urlSafety';

interface CompaniesTableProps {
  companies: Company[];
  accountScoresMap?: Record<string, AccountScoreInsight>;
  currencySymbol?: string;
  canLogCall: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onViewDrawer: (company: Company) => void;
  onEdit: (company: Company) => void;
  onLogCall: (target: { id: string; name: string; phone?: string }) => void;
  onRequestDelete: (companyId: string) => void;
}

export const CompaniesTable: React.FC<CompaniesTableProps> = ({
  companies,
  accountScoresMap,
  currencySymbol = '₹',
  canLogCall,
  canUpdate,
  canDelete,
  onViewDrawer,
  onEdit,
  onLogCall,
  onRequestDelete,
}) => {
  const { t } = useLanguage();

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold">
            <th className="py-3 px-4 whitespace-nowrap">{t('companies.name_col', 'Company Name')}</th>
            <th className="py-3 px-4 whitespace-nowrap">{t('companies.industry_col', 'Industry Vertical')}</th>
            <th className="py-3 px-4 whitespace-nowrap">{t('companies.employees_col', 'Headcount Tier')}</th>
            <th className="py-3 px-4 whitespace-nowrap">Annual Revenue</th>
            <th className="py-3 px-4 whitespace-nowrap">AI Score</th>
            <th className="py-3 px-4 whitespace-nowrap">{t('contacts.location_col', 'Location')}</th>
            <th className="py-3 px-4 whitespace-nowrap">{t('common.status', 'Status')}</th>
            <th className="py-3 px-4 whitespace-nowrap">{t('companies.owner_col', 'Account Executive')}</th>
            <th className="py-3 px-4 whitespace-nowrap text-right">{t('common.actions', 'Actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {companies.map((comp) => (
            <tr
              key={comp.id}
              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer group"
              onClick={() => onViewDrawer(comp)}
            >
              <td className="py-3 px-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors">
                      {comp.name}
                    </p>
                    {comp.website && sanitizeExternalUrl(comp.website) && (
                      <a
                        href={sanitizeExternalUrl(comp.website)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-slate-400 text-[11px] hover:text-blue-600 hover:underline flex items-center gap-0.5"
                      >
                        <span>{comp.website.replace(/^https?:\/\//, '')}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              </td>

              <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-medium min-w-[10rem]">
                {comp.industry}
              </td>

              <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5">
                  <Users2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{comp.employees || '50-250'} staff</span>
                </span>
              </td>

              <td className="py-3 px-4 whitespace-nowrap">
                {(() => {
                  const formattedRev = formatCompanyAnnualRevenue(comp.annualRevenue, currencySymbol);
                  return formattedRev === '—' ? (
                    <span className="text-slate-400 dark:text-slate-500 font-medium">—</span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-semibold tabular-nums whitespace-nowrap">
                      <TrendingUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{formattedRev}</span>
                    </span>
                  );
                })()}
              </td>

              <td className="py-3 px-4 whitespace-nowrap">
                {(() => {
                  const score =
                    accountScoresMap?.[comp.id] ||
                    accountScoresMap?.[comp.name.trim().toLowerCase()];
                  if (!score) {
                    return <span className="text-slate-400 dark:text-slate-500">—</span>;
                  }
                  const dotClass =
                    score.tier === 'Strategic'
                      ? 'bg-emerald-500'
                      : score.tier === 'High Growth'
                      ? 'bg-blue-500'
                      : score.tier === 'Core'
                      ? 'bg-amber-500'
                      : 'bg-slate-400';
                  return (
                    <div className="inline-flex items-center gap-1.5" title={`${score.tier} • ${score.conversionLikelihood} conversion likelihood`}>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {score.score}
                      </span>
                      <span className="text-[10px] text-slate-400 font-normal">/100</span>
                    </div>
                  );
                })()}
              </td>

              <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                <div className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="max-w-[11rem] truncate">{comp.location || 'India'}</span>
                </div>
              </td>

              <td className="py-3 px-4 whitespace-nowrap">
                <StatusBadge status={comp.status} size="sm" />
              </td>

              <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                {comp.ownerName || 'Vikramaditya Rao'}
              </td>

              <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                <RowActionButtons
                  onLogCall={
                    canLogCall
                      ? () => onLogCall({ id: comp.id, name: comp.name, phone: comp.phone })
                      : undefined
                  }
                  emailHref={
                    comp.email
                      ? `mailto:${comp.email}?subject=Follow-up regarding ${encodeURIComponent(comp.name)} Enterprise CRM`
                      : undefined
                  }
                  emailTitle={comp.email ? `Send Email to ${comp.email}` : undefined}
                  onEdit={canUpdate ? () => onEdit(comp) : undefined}
                  editTitle="Edit Company Account"
                  onView={() => onViewDrawer(comp)}
                  viewTitle="View Account Profile"
                  onDelete={canDelete ? () => onRequestDelete(comp.id) : undefined}
                  deleteTitle="Delete Company"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
