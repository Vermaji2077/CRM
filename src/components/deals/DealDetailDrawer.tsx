import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  Calendar,
  Clock,
  Edit3,
  Mail,
  Phone,
  Trash2,
  TrendingUp,
  User as UserIcon,
  AlertCircle,
  CheckCircle2,
  History,
} from 'lucide-react';
import { Drawer } from '../common/Drawer';
import { StatusBadge } from '../common/StatusBadge';
import { Avatar } from '../common/Avatar';
import { Deal, DealIntelligenceInsight, DealStage } from '../../types';
import { DealDetail } from '../../services/dealsService';
import {
  formatINR,
  formatLakhs,
  getClosingCountdown,
  getDaysInStage,
  getWeightedValue,
  PIPELINE_STAGES,
} from './dealUtils';

interface DealDetailDrawerProps {
  deal: Deal | null;
  detail: DealDetail | null;
  dealInsight?: DealIntelligenceInsight | null;
  loadingDetail: boolean;
  isOpen: boolean;
  canUpdate: boolean;
  canStageMove?: boolean;
  canDelete: boolean;
  onClose: () => void;
  onStageSelect: (deal: Deal, stage: DealStage) => void;
  onEdit: (deal: Deal) => void;
  onDelete: (dealId: string) => void;
}

export const DealDetailDrawer: React.FC<DealDetailDrawerProps> = ({
  deal,
  detail,
  dealInsight,
  loadingDetail,
  isOpen,
  canUpdate,
  canStageMove,
  canDelete,
  onClose,
  onStageSelect,
  onEdit,
  onDelete,
}) => {
  const navigate = useNavigate();
  const allowStageMove = canStageMove ?? canUpdate;
  const displayDeal = detail && deal && detail.id === deal.id ? detail : deal;
  const activities = detail?.activities || [];

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={displayDeal ? displayDeal.name : 'Deal Details'}
      width="lg"
    >
      {displayDeal && (() => {
        const weightedValue = getWeightedValue(displayDeal);
        const daysInStage = getDaysInStage(displayDeal);
        const countdown = getClosingCountdown(displayDeal);

        return (
          <div className="space-y-5 text-xs">
            {/* Value & Weighted Forecast Banner */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                  Deal Value & Weighted Forecast
                </span>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                    {formatLakhs(displayDeal.value, 2)}
                  </p>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    ({formatINR(displayDeal.value)})
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 flex-wrap">
                  <TrendingUp className="w-3.5 h-3.5 text-blue-500" />
                  <span>
                    Weighted ({displayDeal.probability}%):{' '}
                    <strong className="font-mono text-slate-900 dark:text-white">
                      {formatLakhs(weightedValue, 2)}
                    </strong>
                  </span>
                  {dealInsight && displayDeal.stage !== 'Won' && displayDeal.stage !== 'Lost' && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      • AI prob <strong className="font-mono text-slate-800 dark:text-slate-200">{dealInsight.aiWinProbability}%</strong>
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <StatusBadge status={displayDeal.stage} size="md" />
                {canUpdate && (
                  <button
                    type="button"
                    onClick={() => onEdit(displayDeal)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 font-medium transition-colors"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit Deal</span>
                  </button>
                )}
              </div>
            </div>

            {/* Loss Reason Alert if Lost */}
            {displayDeal.stage === 'Lost' && displayDeal.lostReason && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Closed Lost: {displayDeal.lostReason}</p>
                  {displayDeal.actualCloseDate && (
                    <p className="text-[11px] opacity-85 mt-0.5">
                      Closed on {displayDeal.actualCloseDate.split('T')[0]}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Won Banner if Won */}
            {displayDeal.stage === 'Won' && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2.5 text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <p className="font-semibold">
                  Closed Won for {formatINR(displayDeal.value)}
                  {displayDeal.actualCloseDate
                    ? ` on ${displayDeal.actualCloseDate.split('T')[0]}`
                    : ''}
                </p>
              </div>
            )}

            {/* AI Deal Health & Slippage Summary */}
            {dealInsight && displayDeal.stage !== 'Won' && displayDeal.stage !== 'Lost' && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Deal Health &amp; Forecast
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      dealInsight.riskTier === 'Critical'
                        ? 'text-rose-600 dark:text-rose-400'
                        : dealInsight.riskTier === 'High'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {dealInsight.riskTier} Risk ({dealInsight.slippageRiskScore}/100)
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-0.5">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Deal Age</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {dealInsight.dealAgeDays}d
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">14d Touches</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {dealInsight.recentTouchpoints14d}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">AI Forecast</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {formatLakhs(dealInsight.aiForecastValue, 2)}
                    </span>
                  </div>
                </div>
                {dealInsight.slippageReasons.length > 0 && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                    {dealInsight.slippageReasons.join(' • ')}
                  </p>
                )}
                <p className="text-[11px] text-slate-700 dark:text-slate-200">
                  <span className="text-slate-400">Next action: </span>
                  {dealInsight.recommendedAction}
                </p>
              </div>
            )}

            {/* Pipeline Stage Stepper */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  Pipeline Stage Progression
                </span>
                {!allowStageMove && (
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Read-only
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {PIPELINE_STAGES.map((st) => {
                  const isCurrent = displayDeal.stage === st.id;
                  const baseClass = `py-1.5 px-2 rounded-lg text-[11px] font-semibold text-center border transition-all ${
                    isCurrent
                      ? st.id === 'Won'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : st.id === 'Lost'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`;

                  if (!allowStageMove) {
                    return (
                      <div
                        key={st.id}
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`${baseClass} cursor-default select-none ${
                          isCurrent ? '' : 'opacity-70'
                        }`}
                      >
                        <div>{st.label}</div>
                        <div className="text-[9px] font-mono opacity-80">{st.defaultProbability}%</div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onStageSelect(displayDeal, st.id)}
                      className={`${baseClass} ${
                        isCurrent ? '' : 'hover:bg-slate-50 dark:hover:bg-slate-700'
                      } cursor-pointer`}
                    >
                      <div>{st.label}</div>
                      <div className="text-[9px] font-mono opacity-80">{st.defaultProbability}%</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Key Properties Grid */}
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-slate-400 font-medium flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Days in Current Stage
                </span>
                <p className="font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                  {daysInStage} {daysInStage === 1 ? 'day' : 'days'}
                </p>
              </div>
              <div>
                <span className="text-slate-400 font-medium flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Target Close Date
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-bold text-slate-900 dark:text-white font-mono">
                    {displayDeal.expectedCloseDate}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      countdown.tone === 'overdue'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                        : countdown.tone === 'soon'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {countdown.label}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Deal Owner</span>
                <div className="flex items-center gap-1.5 mt-1">
                  <Avatar name={displayDeal.ownerName} size="xs" />
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {displayDeal.ownerName}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Opportunity ID</span>
                <p className="font-mono text-slate-500 mt-1 truncate">{displayDeal.id}</p>
              </div>
            </div>

            {/* Linked Account & Primary Contact */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (displayDeal.companyId) {
                    navigate(`/companies?open=${encodeURIComponent(displayDeal.companyId)}`);
                  } else if (displayDeal.companyName) {
                    navigate(`/companies?search=${encodeURIComponent(displayDeal.companyName)}`);
                  }
                }}
                className="text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition-colors space-y-1 cursor-pointer group"
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1"><Building2 className="w-3 h-3" /> Linked Company</span>
                  <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-blue-500 transition-opacity" />
                </span>
                <p className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  {detail?.company?.name || displayDeal.companyName}
                </p>
                {detail?.company?.industry && (
                  <p className="text-[11px] text-slate-500">{detail.company.industry}</p>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const contactId = detail?.contact?.id || displayDeal.contactId;
                  const contactName = detail?.contact?.name || displayDeal.contactName;
                  if (!contactId && !contactName) return;
                  onClose();
                  if (contactId) {
                    navigate(`/contacts?open=${encodeURIComponent(contactId)}`);
                  } else if (contactName) {
                    navigate(`/contacts?search=${encodeURIComponent(contactName)}`);
                  }
                }}
                className="text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition-colors space-y-1 cursor-pointer group"
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1"><UserIcon className="w-3 h-3" /> Primary Contact</span>
                  <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 text-blue-500 transition-opacity" />
                </span>
                <p className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  {detail?.contact?.name || displayDeal.contactName || 'Unassigned'}
                </p>
                {detail?.contact?.email && (
                  <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                    <Mail className="w-3 h-3 shrink-0" />
                    {detail.contact.email}
                  </p>
                )}
                {detail?.contact?.phone && (
                  <p className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Phone className="w-3 h-3 shrink-0" />
                    {detail.contact.phone}
                  </p>
                )}
              </button>
            </div>

            {displayDeal.notes && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Deal Notes
                </span>
                <p className="text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                  {displayDeal.notes}
                </p>
              </div>
            )}

            {/* Activity Timeline */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-blue-500" />
                  Deal Activity Log
                </span>
                {loadingDetail && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Syncing...</span>
                )}
              </div>

              {activities.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 py-3 px-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                  Stage moves, wins, and loss logs for this opportunity appear here.
                </p>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {activities.map((act) => (
                    <div
                      key={act.id}
                      className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {act.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          {new Date(act.occurredAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {act.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canDelete && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => onDelete(displayDeal.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Deal</span>
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </Drawer>
  );
};
