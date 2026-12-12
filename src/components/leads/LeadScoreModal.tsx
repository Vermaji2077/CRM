import React from 'react';
import { RefreshCw, Sparkles, Check, AlertTriangle } from 'lucide-react';
import { Lead, AiLeadScoreInsight } from '../../types';
import { Modal } from '../common/Modal';
import { AiScoreGauge, AiScoreIntentBadge } from './AiScoreIntentBadge';

interface LeadScoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead: Lead | null;
  insight: AiLeadScoreInsight | null;
  canRecalculate: boolean;
  isRecalculating: boolean;
  onRecalculate: (leadId: string) => void;
}

export const LeadScoreModal: React.FC<LeadScoreModalProps> = ({
  isOpen,
  onClose,
  lead,
  insight,
  canRecalculate,
  isRecalculating,
  onRecalculate,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    title={lead ? `AI Lead Score Breakdown: ${lead.name}` : 'AI Lead Score Breakdown'}
    subtitle={lead ? `${lead.companyName} • Predictive propensity model (0 - 100)` : ''}
    maxWidth="lg"
  >
    {lead && insight && (
      <div className="space-y-5 text-xs">
        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 via-white to-blue-50/40 dark:from-slate-800/80 dark:via-slate-900 dark:to-blue-950/25 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3.5">
              <AiScoreGauge score={lead.leadScore} size={72} />
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                  Predictive Conversion Score
                </span>
                <AiScoreIntentBadge score={lead.leadScore} />
              </div>
            </div>

            {canRecalculate && (
              <button
                type="button"
                onClick={() => onRecalculate(lead.id)}
                disabled={isRecalculating}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRecalculating ? 'animate-spin' : ''}`} />
                <span>{isRecalculating ? 'Recalculating...' : 'Re-run Heuristics'}</span>
              </button>
            )}
          </div>

          {insight.recommendedAction && (
            <div className="px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 leading-relaxed flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
              <span>{insight.recommendedAction}</span>
            </div>
          )}
        </div>

        {insight.breakdown && insight.breakdown.length > 0 && (
          <div className="space-y-3">
            <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
              Scoring Weight Breakdown
            </h4>
            <div className="space-y-2.5">
              {insight.breakdown.map((item) => {
                const pct = Math.min(100, Math.round((item.points / item.maxPoints) * 100));
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {item.category}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 ml-2">
                          ({item.label})
                        </span>
                      </div>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        +{item.points} / {item.maxPoints}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          item.isPositive ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2">
            <h5 className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              <span>Positive Conversion Factors</span>
            </h5>
            {insight.factors && insight.factors.length > 0 ? (
              <ul className="space-y-1.5 text-emerald-900 dark:text-emerald-200">
                {insight.factors.map((f, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 leading-relaxed">
                    <span className="mt-1 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-emerald-700/80 dark:text-emerald-400">
                No strong positive signals yet.
              </p>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-2">
            <h5 className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              <span>Risk Factors &amp; Gaps</span>
            </h5>
            {insight.riskFactors && insight.riskFactors.length > 0 ? (
              <ul className="space-y-1.5 text-amber-900 dark:text-amber-200">
                {insight.riskFactors.map((r, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 leading-relaxed">
                    <span className="mt-1 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-amber-700/80 dark:text-amber-400">
                No critical risk factors detected!
              </p>
            )}
          </div>
        </div>
      </div>
    )}
  </Modal>
);
