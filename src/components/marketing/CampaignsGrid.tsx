import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { MarketingCampaign } from '../../types';

interface CampaignsGridProps {
  campaigns: MarketingCampaign[];
  highlightedId?: string | null;
  busyId?: string | null;
  canUpdate: boolean;
  canDelete: boolean;
  onSelectSegment: (segmentId: string) => void;
  onToggleStatus: (campaign: MarketingCampaign) => void;
  onDelete: (id: string) => void;
}

export const CampaignsGrid: React.FC<CampaignsGridProps> = React.memo(({
  campaigns,
  highlightedId,
  busyId,
  canUpdate,
  canDelete,
  onSelectSegment,
  onToggleStatus,
  onDelete,
}) => {
  if (campaigns.length === 0) {
    return (
      <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
        No marketing campaigns launched yet. Click &ldquo;New Campaign&rdquo; to target a segment.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {campaigns.map((c) => {
        const isHighlighted = highlightedId === c.id;
        return (
          <div
            key={c.id}
            className={`p-5 rounded-2xl bg-white dark:bg-slate-900 border space-y-3 transition-colors ${
              isHighlighted
                ? 'border-blue-500 ring-2 ring-blue-500/20'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">{c.name}</h3>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                  <span>{c.channel}</span>
                  <span>•</span>
                  {c.segmentId ? (
                    <button
                      type="button"
                      onClick={() => onSelectSegment(c.segmentId!)}
                      className="inline-flex items-center gap-0.5 text-purple-600 dark:text-purple-400 hover:underline font-medium cursor-pointer"
                    >
                      <span>{c.segmentName || 'View Segment'}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <span>{c.segmentName || 'All Audience'}</span>
                  )}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                  c.status === 'Active'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : c.status === 'Paused'
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                }`}
              >
                {c.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500">Audience</div>
                <div className="font-bold text-slate-900 dark:text-white">{c.audienceCount}</div>
              </div>
              <div>
                <div className="text-slate-500">Responses</div>
                <div className="font-bold text-slate-900 dark:text-white">{c.responseCount}</div>
              </div>
              <div>
                <div className="text-slate-500">Conversions</div>
                <div className="font-bold text-emerald-600">{c.conversionCount}</div>
              </div>
            </div>

            {(canUpdate || canDelete) && (
              <div className="flex justify-end gap-3 pt-1 text-xs">
                {canUpdate && (
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => onToggleStatus(c)}
                    className="text-blue-600 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {c.status === 'Active' ? 'Pause' : 'Activate'}
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => onDelete(c.id)}
                    className="text-rose-600 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});
