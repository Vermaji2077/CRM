import React from 'react';
import { CheckCircle2, Database, RefreshCw } from 'lucide-react';
import { CacheStats } from '../../utils/cacheManager';

interface SettingsToolsTabProps {
  exportingDb: boolean;
  cacheStats: CacheStats;
  onExportCsv: () => void;
  onClearCache: () => void;
}

export const SettingsToolsTab: React.FC<SettingsToolsTabProps> = ({
  exportingDb,
  cacheStats,
  onExportCsv,
  onClearCache,
}) => {
  const cacheCards = [
    { label: 'Cached Entries', value: cacheStats.activeEntries, highlight: false },
    { label: 'Cache Hit Rate', value: `${cacheStats.hitRate}%`, highlight: true },
    { label: 'Hits / Misses', value: `${cacheStats.hits} / ${cacheStats.misses}`, highlight: false },
    { label: 'Invalidations', value: cacheStats.invalidations, highlight: false },
  ];

  return (
    <div className="space-y-6 max-w-3xl text-xs">
      <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl space-y-2">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span className="font-bold text-emerald-900 dark:text-emerald-300">
            Groq AI Server Proxy &amp; Governance Active
          </span>
        </div>
        <p className="text-emerald-800 dark:text-emerald-400 leading-relaxed">
          InboxAI requests are securely routed through <code>/api/ai/*</code> using your server-side{' '}
          <code>GROQ_API_KEY</code>. Credentials are never exposed to browser clients.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Database Snapshot Export
        </h2>
        <p className="text-slate-500">
          Export a full organization snapshot as CSV for offline backup, spreadsheet review, or audit compliance.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            disabled={exportingDb}
            onClick={onExportCsv}
            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-semibold flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <Database className="w-4 h-4" />
            <span>{exportingDb ? 'Exporting CSV...' : 'Export Full Database (CSV)'}</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Client Cache &amp; State Management
            </h2>
            <p className="text-slate-500 mt-0.5">
              In-memory TTL response cache, GET request deduplication, and cross-tab sync state.
            </p>
          </div>
          <button
            type="button"
            onClick={onClearCache}
            className="px-3.5 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 rounded-lg font-semibold inline-flex items-center gap-2 text-xs transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Clear Cache &amp; Resync</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {cacheCards.map((card) => (
            <div
              key={card.label}
              className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70"
            >
              <p className="text-[11px] text-slate-500">{card.label}</p>
              <p
                className={`text-base font-bold font-mono mt-0.5 ${
                  card.highlight
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {card.value}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
