import React from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { IntegrityVerificationReport } from '../../types';
import { AuditLogEntry } from '../../services/settingsService';

interface AdminAuditTabProps {
  auditLogs: AuditLogEntry[];
  onVerifyIntegrity: () => void;
  verifying?: boolean;
  integrityReport?: IntegrityVerificationReport | null;
}

export const AdminAuditTab: React.FC<AdminAuditTabProps> = ({
  auditLogs,
  onVerifyIntegrity,
  verifying = false,
  integrityReport = null,
}) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Security &amp; Audit Event Stream</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Immutable event stream tracking logins, stage advancements, registration reviews, and administrative mutations.
        </p>
      </div>
      <button
        type="button"
        disabled={verifying}
        onClick={onVerifyIntegrity}
        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
        <span>{verifying ? 'Verifying...' : 'Verify Integrity'}</span>
      </button>
    </div>

    {integrityReport && (
      <div
        className={`rounded-2xl border p-4 space-y-3 ${
          integrityReport.overallStatus === 'PASS'
            ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60'
            : 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {integrityReport.overallStatus === 'PASS' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              Integrity Report:{' '}
              {integrityReport.overallStatus === 'PASS' ? 'All Checks Passed' : 'Attention Needed'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {new Date(integrityReport.checkedAt).toLocaleString()} • {integrityReport.durationMs}ms • DB:{' '}
            {integrityReport.databaseConnected ? 'Connected' : 'Offline Fallback'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {integrityReport.checks.map((check) => (
            <div
              key={check.id}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-start justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{check.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{check.summary}</div>
              </div>
              <span
                className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  check.status === 'PASS'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {check.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    )}

    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs divide-y divide-slate-200 dark:divide-slate-800">
      {auditLogs.length > 0 ? (
        auditLogs.map((log) => (
          <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-xl mt-0.5 ${
                  log.status === 'SUCCESS'
                    ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                    : log.status === 'WARN'
                    ? 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400'
                    : 'bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">{log.action}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Actor: <span className="font-medium text-slate-700 dark:text-slate-300">{log.user}</span> • Target:{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">{log.target}</span>
                </div>
              </div>
            </div>

            <div className="text-right text-xs text-slate-400 font-mono">
              <div>IP: {log.ip}</div>
              <div className="text-slate-500 dark:text-slate-400">{log.timestamp}</div>
            </div>
          </div>
        ))
      ) : (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No administrative mutations recorded in this session yet.
        </div>
      )}
    </div>
  </div>
);
