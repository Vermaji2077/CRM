import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, LifeBuoy, Megaphone } from 'lucide-react';

interface DashboardPulseWidgetsProps {
  supportSummary: {
    openTickets: number;
    slaComplianceRate: number;
    avgResolutionHours: number;
  } | null;
  marketingSummary: {
    activeCampaigns: number;
    totalSegmentedAudience: number;
    totalCampaignConversions: number;
  } | null;
  canViewTickets?: boolean;
  canViewMarketing?: boolean;
}

export const DashboardPulseWidgets: React.FC<DashboardPulseWidgetsProps> = React.memo(({
  supportSummary,
  marketingSummary,
  canViewTickets = true,
  canViewMarketing = true,
}) => {
  const navigate = useNavigate();

  if (!canViewTickets && !canViewMarketing) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {canViewTickets && (
        <div
          onClick={() => navigate('/tickets')}
          className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition-colors flex items-center justify-between gap-3 cursor-pointer group"
        >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 shrink-0">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-500 uppercase flex items-center gap-1">
              <span>Support SLA Health</span>
              <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-blue-600" />
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2 mt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate('/tickets?status=Open');
                }}
                className="hover:text-blue-600 hover:underline cursor-pointer"
              >
                {supportSummary?.openTickets ?? 0} Open
              </button>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <span>{supportSummary?.slaComplianceRate ?? 100}% SLA Met</span>
            </div>
          </div>
        </div>
        <span className="text-xs font-mono text-slate-500 shrink-0">
          Avg {supportSummary?.avgResolutionHours ?? 0}h
        </span>
      </div>
      )}

      {canViewMarketing && (
      <div
        onClick={() => navigate('/marketing')}
        className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-purple-400 transition-colors flex items-center justify-between gap-3 cursor-pointer group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 flex items-center justify-center text-purple-600 shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-500 uppercase flex items-center gap-1">
              <span>Marketing &amp; Segments</span>
              <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-purple-600" />
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2 mt-0.5">
              <span>{marketingSummary?.activeCampaigns ?? 0} Active Campaigns</span>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate('/marketing?tab=segments');
                }}
                className="hover:text-purple-600 hover:underline cursor-pointer"
              >
                {marketingSummary?.totalSegmentedAudience ?? 0} Segmented
              </button>
            </div>
          </div>
        </div>
        <span className="text-xs font-mono text-emerald-600 font-bold shrink-0">
          {marketingSummary?.totalCampaignConversions ?? 0} Conv.
        </span>
      </div>
      )}
    </div>
  );
});
