import React, { useMemo, useRef, useState } from 'react';
import { Deal, DealStage } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import {
  PIPELINE_STAGES,
  formatLakhs,
  getClosingCountdown,
  getDaysInStage,
  getNextStage,
  getWeightedValue,
} from './dealUtils';

interface DealsKanbanBoardProps {
  deals: Deal[];
  canUpdate: boolean;
  canDrag: boolean;
  canStageMove?: boolean;
  draggedDealId: string | null;
  dragOverStage: DealStage | null;
  onSetDraggedDealId: (id: string | null) => void;
  onSetDragOverStage: (stage: DealStage | null) => void;
  onDropOnColumn: (stage: DealStage, transferredDealId?: string) => void;
  onOpenDealDetail: (deal: Deal) => void;
  onEditDeal: (deal: Deal) => void;
  onStageTransition: (deal: Deal, stage: DealStage) => void;
}

export const DealsKanbanBoard: React.FC<DealsKanbanBoardProps> = React.memo(({
  deals,
  canUpdate,
  canDrag,
  canStageMove,
  draggedDealId,
  dragOverStage,
  onSetDraggedDealId,
  onSetDragOverStage,
  onDropOnColumn,
  onOpenDealDetail,
  onEditDeal,
  onStageTransition,
}) => {
  const { tStage } = useLanguage();
  const allowStageButtons = canStageMove ?? canUpdate;
  const draggedIdRef = useRef<string | null>(null);
  const dragOverRef = useRef<DealStage | null>(null);
  const [columnLimits, setColumnLimits] = useState<Partial<Record<DealStage, number>>>({});
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const INITIAL_COLUMN_LIMIT = 25;

  const moveDealWithAnnouncement = (deal: Deal, targetStage: DealStage) => {
    if (deal.stage === targetStage) return;
    setLiveAnnouncement(`Moved ${deal.name} from ${tStage(deal.stage)} to ${tStage(targetStage)}.`);
    onStageTransition(deal, targetStage);
  };

  const groupedByStage = useMemo(() => {
    const map = new Map<DealStage, { items: Deal[]; totalValue: number }>();
    PIPELINE_STAGES.forEach((col) => {
      map.set(col.id, { items: [], totalValue: 0 });
    });
    deals.forEach((deal) => {
      const bucket = map.get(deal.stage);
      if (bucket) {
        bucket.items.push(deal);
        bucket.totalValue += deal.value || 0;
      }
    });
    return map;
  }, [deals]);

  return (
    <div className="w-full overflow-x-auto pb-3" data-testid="deals-kanban-board">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
      {!canDrag && (
        <div className="mb-2.5 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 px-1">
          <span>Pipeline Board — Stage transitions are enabled for Admin and Sales users.</span>
        </div>
      )}

      <div className="flex gap-2 min-w-max xl:min-w-0 xl:w-full xl:gap-3">
        {PIPELINE_STAGES.map((col) => {
          const group = groupedByStage.get(col.id);
          const stageDeals = group?.items ?? [];
          const visibleLimit = columnLimits[col.id] ?? INITIAL_COLUMN_LIMIT;
          const visibleStageDeals =
            stageDeals.length > visibleLimit ? stageDeals.slice(0, visibleLimit) : stageDeals;
          const hiddenCount = stageDeals.length - visibleStageDeals.length;
          const totalVal = group?.totalValue ?? 0;
          const totalValLakhs = (totalVal / 100000).toFixed(1);
          const isDropTarget = canDrag && dragOverStage === col.id;

          return (
            <div
              key={col.id}
              role="region"
              aria-label={`${tStage(col.id)} column, ${stageDeals.length} deals`}
              data-stage-column={col.id}
              onDragEnter={
                canDrag
                  ? (e) => {
                      e.preventDefault();
                      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                      if (dragOverRef.current !== col.id) {
                        dragOverRef.current = col.id;
                        onSetDragOverStage(col.id);
                      }
                    }
                  : undefined
              }
              onDragOver={
                canDrag
                  ? (e) => {
                      e.preventDefault();
                      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                      if (dragOverRef.current !== col.id) {
                        dragOverRef.current = col.id;
                        onSetDragOverStage(col.id);
                      }
                    }
                  : undefined
              }
              onDragLeave={
                canDrag
                  ? (e) => {
                      if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) {
                        return;
                      }
                      if (dragOverRef.current === col.id) {
                        dragOverRef.current = null;
                        onSetDragOverStage(null);
                      }
                    }
                  : undefined
              }
              onDrop={
                canDrag
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const transferred =
                        e.dataTransfer?.getData('text/plain') ||
                        draggedIdRef.current ||
                        draggedDealId ||
                        undefined;
                      draggedIdRef.current = null;
                      dragOverRef.current = null;
                      onSetDragOverStage(null);
                      onSetDraggedDealId(null);
                      onDropOnColumn(col.id, transferred);
                    }
                  : undefined
              }
              className={`w-[252px] shrink-0 xl:w-auto xl:flex-1 xl:min-w-[220px] rounded-lg p-3 border border-t-2 transition-colors flex flex-col ${
                col.accentBorderClass
              } ${
                isDropTarget
                  ? col.dropBorderClass
                  : 'bg-slate-100/75 dark:bg-slate-900/75 border-slate-200 dark:border-slate-800'
              }`}
            >
              {/* Clean Editorial Column Header (Zero icon clutter) */}
              <div className="pb-2.5 mb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {tStage(col.id)}
                    </h3>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      ({stageDeals.length})
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {col.defaultProbability}%
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Stage Sum</span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    ₹{totalValLakhs}L
                  </span>
                </div>
              </div>

              {/* Column Cards */}
              <div className="flex-1 space-y-2">
                {stageDeals.length === 0 ? (
                  <div className="text-center py-8 px-2 text-[11px] text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-md">
                    {canDrag ? 'Drop deals here or use stage controls' : 'No deals'}
                  </div>
                ) : (
                  <>
                    {visibleStageDeals.map((deal) => {
                    const currentStageIdx = PIPELINE_STAGES.findIndex((s) => s.id === deal.stage);
                    const nextStage = getNextStage(deal.stage);
                    const daysInStage = getDaysInStage(deal);
                    const countdown = getClosingCountdown(deal);
                    const isDragging = canDrag && draggedDealId === deal.id;

                    return (
                      <div
                        key={deal.id}
                        data-deal-card={deal.id}
                        tabIndex={0}
                        role="article"
                        aria-label={`${deal.name}, ${deal.companyName}, ${formatLakhs(deal.value, 1)}, ${tStage(deal.stage)}. ${
                          allowStageButtons
                            ? 'Press Enter to open details, or Left and Right arrow keys to change stage.'
                            : 'Press Enter to open details.'
                        }`}
                        draggable={canDrag}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenDealDetail(deal);
                          } else if (allowStageButtons && e.key === 'ArrowRight' && currentStageIdx >= 0 && currentStageIdx < PIPELINE_STAGES.length - 1) {
                            e.preventDefault();
                            moveDealWithAnnouncement(deal, PIPELINE_STAGES[currentStageIdx + 1].id);
                          } else if (allowStageButtons && e.key === 'ArrowLeft' && currentStageIdx > 0) {
                            e.preventDefault();
                            moveDealWithAnnouncement(deal, PIPELINE_STAGES[currentStageIdx - 1].id);
                          }
                        }}
                        onDragStart={
                          canDrag
                            ? (e) => {
                                draggedIdRef.current = deal.id;
                                if (e.dataTransfer) {
                                  e.dataTransfer.setData('text/plain', deal.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }
                                // Defer visual drag highlight so Chromium does not cancel native dragstart
                                requestAnimationFrame(() => {
                                  onSetDraggedDealId(deal.id);
                                });
                              }
                            : undefined
                        }
                        onDragEnd={
                          canDrag
                            ? () => {
                                draggedIdRef.current = null;
                                dragOverRef.current = null;
                                onSetDraggedDealId(null);
                                onSetDragOverStage(null);
                              }
                            : undefined
                        }
                        onClick={() => onOpenDealDetail(deal)}
                        className={`group p-3.5 bg-white dark:bg-slate-950 rounded-md border overflow-hidden ${
                          canDrag ? 'cursor-grab active:cursor-grabbing select-none' : 'cursor-pointer'
                        } transition-colors space-y-2.5 text-xs ${
                          isDragging
                            ? 'opacity-45 border-slate-500 dark:border-slate-400'
                            : countdown.isOverdue
                            ? 'border-rose-300 dark:border-rose-900/70 hover:border-rose-500 dark:hover:border-rose-700'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0 flex-1">
                            <h4 className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug break-words">
                              {deal.name}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {deal.companyName}
                            </p>
                          </div>
                          {canUpdate && (
                            <button
                              type="button"
                              aria-label={`Edit ${deal.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditDeal(deal);
                              }}
                              className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 px-1.5 py-0.5 rounded text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-opacity shrink-0"
                            >
                              Edit
                            </button>
                          )}
                        </div>

                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 tabular-nums leading-tight">
                              {formatLakhs(deal.value, 1)}
                            </p>
                            <p className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
                              Wtd {formatLakhs(getWeightedValue(deal), 1)}
                            </p>
                          </div>
                          <span className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                            {deal.probability}%
                          </span>
                        </div>

                        {deal.stage === 'Lost' && deal.lostReason && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400 truncate">
                            {deal.lostReason}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px] min-w-0">
                          <span
                            className={`truncate min-w-0 ${
                              countdown.isOverdue
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : countdown.tone === 'soon'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {countdown.label}
                          </span>
                          <span className="tabular-nums text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                            {daysInStage}d · {deal.ownerName?.split(' ')[0] || 'Unassigned'}
                          </span>
                        </div>

                        {allowStageButtons && (
                          <div
                            className="space-y-1.5 pt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {deal.stage !== 'Won' && deal.stage !== 'Lost' && (
                              <div className="flex items-center justify-between gap-2">
                                {nextStage && (
                                  <button
                                    type="button"
                                    onClick={() => moveDealWithAnnouncement(deal, nextStage)}
                                    className="flex-1 min-w-0 truncate py-1.5 px-2.5 rounded-md text-[11px] font-semibold bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white dark:bg-blue-950/60 dark:hover:bg-blue-600 dark:text-blue-300 dark:hover:text-white transition-colors text-center shadow-2xs cursor-pointer"
                                  >
                                    {nextStage === 'Won' ? 'Mark Won' : `Move → ${nextStage}`}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={`Mark ${deal.name} as Lost`}
                                  onClick={() => moveDealWithAnnouncement(deal, 'Lost')}
                                  className="py-1.5 px-2.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-rose-700 dark:text-slate-300 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                                >
                                  Lost
                                </button>
                              </div>
                            )}

                            <select
                              aria-label={`Move ${deal.name} to stage`}
                              value={deal.stage}
                              onChange={(e) => {
                                moveDealWithAnnouncement(deal, e.target.value as DealStage);
                              }}
                              className="w-full py-1 px-2 rounded-md text-[11px] font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              {PIPELINE_STAGES.map((st) => (
                                <option key={st.id} value={st.id}>
                                  Stage: {tStage(st.id)}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setColumnLimits((prev) => ({
                            ...prev,
                            [col.id]: visibleLimit + INITIAL_COLUMN_LIMIT,
                          }))
                        }
                        className="w-full py-1.5 px-2 rounded-md text-[11px] font-medium text-blue-600 dark:text-blue-400 bg-white/80 dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                      >
                        Show {Math.min(hiddenCount, INITIAL_COLUMN_LIMIT)} more ({hiddenCount} remaining)
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

DealsKanbanBoard.displayName = 'DealsKanbanBoard';
