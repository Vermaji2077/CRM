import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Edit,
  ExternalLink,
  Sparkles,
  Trash2,
  TrendingUp,
  Wand2,
} from 'lucide-react';
import { AiLeadScoreInsight, Lead } from '../../types';
import { Avatar } from '../common/Avatar';
import { Drawer } from '../common/Drawer';
import { StatusBadge } from '../common/StatusBadge';
import { AiScoreGauge, AiScoreIntentBadge } from './AiScoreIntentBadge';
import { useLanguage } from '../../context/LanguageContext';

interface LeadDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  lead: Lead | null;
  insight: AiLeadScoreInsight | null;
  canUpdateLead: boolean;
  canDeleteLead?: boolean;
  isRecalculating: boolean;
  onEdit: (lead: Lead) => void;
  onDelete?: (leadId: string) => void;
  onOpenScoreBreakdown: (lead: Lead) => void;
  onRecalculateScore: (leadId: string) => void;
  onConvert: (lead: Lead) => void;
  onNavigateContacts: (contactId: string) => void;
  onNavigateDeals: () => void;
}

export const LeadDetailDrawer: React.FC<LeadDetailDrawerProps> = ({
  isOpen,
  onClose,
  lead,
  insight,
  canUpdateLead,
  canDeleteLead = false,
  isRecalculating,
  onEdit,
  onDelete,
  onOpenScoreBreakdown,
  onRecalculateScore,
  onConvert,
  onNavigateContacts,
  onNavigateDeals,
}) => {
  const { t } = useLanguage();
  const navigate = useNavigate();

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={lead ? `${lead.name} (${lead.companyName})` : 'Lead Details'}
      width="lg"
    >
      {lead && insight && (
        <div className="space-y-6 text-xs">
          {/* Lead Header Profile */}
          <div className="p-4 bg-gradient-to-br from-blue-50/90 via-slate-50 to-white dark:from-slate-800 dark:via-slate-900 dark:to-slate-950 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Avatar name={lead.name} size="lg" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{lead.name}</h3>
                <p className="text-slate-600 dark:text-slate-300 font-medium">
                  {lead.title || 'Executive Lead'} •{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(`/companies?search=${encodeURIComponent(lead.companyName)}`);
                    }}
                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {lead.companyName}
                  </button>
                </p>
                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                  <StatusBadge status={lead.status} size="sm" />
                  <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                    {lead.location || 'India'}
                  </span>
                </div>
              </div>
            </div>
            {(canUpdateLead || canDeleteLead) && (
              <div className="flex items-center gap-1.5 shrink-0">
                {canUpdateLead && (
                  <button
                    type="button"
                    onClick={() => onEdit(lead)}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
                {canDeleteLead && onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(lead.id)}
                    aria-label={`Delete ${lead.name}`}
                    title="Delete Lead"
                    className="p-1.5 text-rose-600 dark:text-rose-400 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* AI Scoring Analysis Panel */}
          <div className="p-4 rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-gradient-to-br from-blue-50/70 via-white to-slate-50/70 dark:from-blue-950/35 dark:via-slate-900 dark:to-slate-900 space-y-3.5 shadow-2xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AiScoreGauge score={lead.leadScore} size={56} />
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="font-bold text-slate-900 dark:text-white truncate">
                      Predictive AI Conversion Score
                    </span>
                  </div>
                  <AiScoreIntentBadge
                    score={lead.leadScore}
                    size="sm"
                    onClick={() => onOpenScoreBreakdown(lead)}
                  />
                </div>
              </div>
            </div>

            <p className="text-slate-600 dark:text-slate-300 leading-relaxed bg-white/80 dark:bg-slate-800/60 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-700/60">
              {insight.recommendedAction}
            </p>

            <div className="flex items-center flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenScoreBreakdown(lead)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Expand Score Breakdown</span>
              </button>
              {canUpdateLead && (
                <button
                  type="button"
                  onClick={() => onRecalculateScore(lead.id)}
                  disabled={isRecalculating}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                >
                  <Wand2 className={`w-3.5 h-3.5 ${isRecalculating ? 'animate-spin' : ''}`} />
                  <span>{isRecalculating ? 'Recalculating...' : 'Recalculate Score'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Key Information Fields */}
          <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">Email Address</span>
              <p className="font-semibold text-slate-900 dark:text-white font-mono mt-0.5 truncate">
                {lead.email}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">Phone</span>
              <p className="font-semibold text-slate-900 dark:text-white font-mono mt-0.5">
                {lead.phone}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Estimated Pipeline Value
              </span>
              <p className="font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                ₹{(lead.estimatedValue / 100000).toFixed(2)} Lakhs
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Acquisition Channel
              </span>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{lead.source}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Company Size Tier
              </span>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {lead.companySize || '100-499'} staff
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 font-medium">Lead Owner</span>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {lead.ownerName}
              </p>
            </div>
          </div>

          {lead.notes && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Notes:</span>
              <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                {lead.notes}
              </p>
            </div>
          )}

          {/* Convert Actions */}
          {lead.status !== 'Converted' ? (
            canUpdateLead ? (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onConvert(lead)}
                  className="w-full py-2.5 px-4 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>{t('modal.confirm_convert', '1-Click Convert Lead to Contact & Deal')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : null
          ) : (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl space-y-2">
              <div className="text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  {t('leads.already_converted', 'Lead converted into permanent CRM records')}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {lead.convertedContactId && (
                  <button
                    type="button"
                    onClick={() => onNavigateContacts(lead.convertedContactId!)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <span>Open Contact</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
                {lead.convertedDealId && (
                  <button
                    type="button"
                    onClick={onNavigateDeals}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold text-[11px] flex items-center gap-1 hover:bg-emerald-700 cursor-pointer"
                  >
                    <Briefcase className="w-3 h-3" />
                    <span>View Created Deal</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
};
