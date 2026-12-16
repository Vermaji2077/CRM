import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, ChevronUp, Megaphone, Trash2, Users } from 'lucide-react';
import { CustomerSegment } from '../../types';
import { marketingService } from '../../services/marketingService';

interface PreviewRecord {
  id: string;
  name: string;
  email: string;
  companyName: string;
  status: string;
  leadScore?: number;
}

interface SegmentsGridProps {
  segments: CustomerSegment[];
  expandedSegmentId: string | null;
  busyId?: string | null;
  onToggleExpand: (segmentId: string) => void;
  canCreateCampaign: boolean;
  canDeleteSegment: boolean;
  onLaunchCampaignForSegment: (segmentId: string) => void;
  onDeleteSegment: (id: string) => void;
}

export const SegmentsGrid: React.FC<SegmentsGridProps> = React.memo(({
  segments,
  expandedSegmentId,
  busyId,
  onToggleExpand,
  canCreateCampaign,
  canDeleteSegment,
  onLaunchCampaignForSegment,
  onDeleteSegment,
}) => {
  const navigate = useNavigate();
  const [samplesBySegment, setSamplesBySegment] = useState<Record<string, PreviewRecord[]>>({});
  const [loadingSegId, setLoadingSegId] = useState<string | null>(null);

  useEffect(() => {
    if (!expandedSegmentId || samplesBySegment[expandedSegmentId]) return;
    const seg = segments.find((s) => s.id === expandedSegmentId);
    if (!seg) return;

    let cancelled = false;
    setLoadingSegId(expandedSegmentId);
    marketingService
      .previewSegment(seg.criteria)
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setSamplesBySegment((prev) => ({ ...prev, [expandedSegmentId]: res.data!.sample || [] }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSamplesBySegment((prev) => ({ ...prev, [expandedSegmentId]: [] }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSegId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [expandedSegmentId, segments, samplesBySegment]);

  const navigateToRecord = (entity: CustomerSegment['criteria']['entity'], record: PreviewRecord) => {
    if (entity === 'Lead') {
      navigate(`/leads?open=${encodeURIComponent(record.id)}`);
    } else if (entity === 'Company') {
      navigate(`/companies?open=${encodeURIComponent(record.id)}`);
    } else {
      navigate(`/contacts?open=${encodeURIComponent(record.id)}`);
    }
  };

  if (segments.length === 0) {
    return (
      <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
        No customer segments created yet. Click &ldquo;New Segment&rdquo; to define dynamic audience criteria.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {segments.map((seg) => {
        const isExpanded = expandedSegmentId === seg.id;
        const sample = samplesBySegment[seg.id] || [];
        const isLoading = loadingSegId === seg.id;

        return (
          <div
            key={seg.id}
            className={`p-5 rounded-2xl bg-white dark:bg-slate-900 border space-y-3 transition-colors ${
              isExpanded
                ? 'border-purple-400 ring-2 ring-purple-500/15'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">{seg.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{seg.description || 'Dynamic criteria segment'}</p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 shrink-0">
                {seg.matchedCount} records
              </span>
            </div>

            <div className="text-[11px] font-mono text-slate-500 pt-1">
              Entity: {seg.criteria.entity}
              {seg.criteria.minLeadScore ? ` • Min Score >= ${seg.criteria.minLeadScore}` : ''}
              {seg.criteria.status ? ` • Status = ${seg.criteria.status}` : ''}
              {seg.criteria.industry ? ` • Industry ~ ${seg.criteria.industry}` : ''}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => onToggleExpand(seg.id)}
                className="text-blue-600 dark:text-blue-400 hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>{isExpanded ? 'Hide Records' : 'View Matching Records'}</span>
                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              <div className="flex items-center gap-3">
                {canCreateCampaign && (
                  <button
                    type="button"
                    onClick={() => onLaunchCampaignForSegment(seg.id)}
                    className="text-purple-600 dark:text-purple-400 hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    <span>Launch Campaign</span>
                  </button>
                )}
                {canDeleteSegment && (
                  <button
                    type="button"
                    disabled={busyId === seg.id}
                    onClick={() => onDeleteSegment(seg.id)}
                    className="text-rose-600 hover:underline inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>

            {isExpanded && (
              <div className="pt-2 space-y-1.5">
                {isLoading ? (
                  <div className="text-[11px] text-slate-500 py-2">Loading matching {seg.criteria.entity}s...</div>
                ) : sample.length === 0 ? (
                  <div className="text-[11px] text-slate-500 py-2">No matching records returned in preview.</div>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {sample.map((rec) => (
                      <div
                        key={rec.id}
                        onClick={() => navigateToRecord(seg.criteria.entity, rec)}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-blue-400 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors group"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center gap-1 truncate">
                            <span className="truncate">{rec.name}</span>
                            <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 shrink-0" />
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 truncate">
                            {rec.companyName && seg.criteria.entity !== 'Company' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/companies?search=${encodeURIComponent(rec.companyName)}`);
                                }}
                                className="hover:text-blue-600 hover:underline truncate cursor-pointer"
                              >
                                {rec.companyName}
                              </button>
                            )}
                            {rec.email && <span className="font-mono truncate">{rec.email}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {rec.leadScore !== undefined && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                              {rec.leadScore}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                            {rec.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});
