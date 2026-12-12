import React from 'react';
import { ArrowRight, Edit, ExternalLink, Eye, Mail, Phone } from 'lucide-react';
import { Lead } from '../../types';
import { Avatar } from '../common/Avatar';
import { StatusBadge } from '../common/StatusBadge';
import { AiScoreIntentBadge } from './AiScoreIntentBadge';
import { useLanguage } from '../../context/LanguageContext';

interface LeadsCardsGridProps {
  leads: Lead[];
  canUpdate: boolean;
  onInspect: (lead: Lead) => void;
  onEdit: (lead: Lead) => void;
  onConvert: (lead: Lead) => void;
  onOpenScoreBreakdown: (lead: Lead) => void;
  onNavigateDeals: () => void;
}

export const LeadsCardsGrid: React.FC<LeadsCardsGridProps> = ({
  leads,
  canUpdate,
  onInspect,
  onEdit,
  onConvert,
  onOpenScoreBreakdown,
  onNavigateDeals,
}) => {
  const { tSource } = useLanguage();

  return (
    <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 min-[1920px]:grid-cols-5 gap-4">
      {leads.map((lead) => (
        <div
          key={lead.id}
          onClick={() => onInspect(lead)}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar name={lead.name} size="md" />
                <div className="min-w-0">
                  <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {lead.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {lead.title || 'Decision Maker'} •{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {lead.companyName}
                    </span>
                  </p>
                </div>
              </div>
              <StatusBadge status={lead.status} size="sm" />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <AiScoreIntentBadge
                score={lead.leadScore}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenScoreBreakdown(lead);
                }}
              />
              <span className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                ₹{(lead.estimatedValue / 100000).toFixed(1)}L
              </span>
            </div>

            <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-1 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
              <div className="flex items-center gap-1.5 truncate">
                <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                <span className="font-mono truncate">{lead.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-mono">
                  <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                  {lead.phone}
                </span>
                <span className="text-slate-500">{tSource(lead.source)}</span>
              </div>
            </div>
          </div>

          <div
            className="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {canUpdate && lead.status === 'Qualified' ? (
              <button
                type="button"
                onClick={() => onConvert(lead)}
                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md flex items-center gap-1 cursor-pointer"
              >
                <ArrowRight className="w-3 h-3" />
                <span>Convert Lead</span>
              </button>
            ) : lead.status === 'Converted' && lead.convertedDealId ? (
              <button
                type="button"
                onClick={onNavigateDeals}
                className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View Deal</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">Owner: {lead.ownerName}</span>
            )}

            <div className="flex items-center gap-1">
              {canUpdate && (
                <button
                  type="button"
                  onClick={() => onEdit(lead)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-amber-600 rounded hover:bg-amber-50 dark:hover:bg-amber-950/40"
                  title="Edit Lead"
                  aria-label={`Edit ${lead.name}`}
                >
                  <Edit className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onInspect(lead)}
                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40"
                title="Inspect Lead"
                aria-label={`Inspect ${lead.name}`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
