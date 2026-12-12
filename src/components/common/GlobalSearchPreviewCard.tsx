import React from 'react';
import {
  ArrowRight,
  Briefcase,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Phone,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Company, Contact, Lead } from '../../types';
import { UnifiedSearchMatch } from '../../utils/smartSearch';
import { getSearchEntityBadgeMeta } from '../../utils/entityBadgeMeta';
import { StatusBadge } from './StatusBadge';

interface GlobalSearchPreviewCardProps {
  match: UnifiedSearchMatch;
  onNavigate: (match: UnifiedSearchMatch) => void;
}

/**
 * Full-detail preview card rendered inside the GlobalSearch exploration modal for
 * Contacts, Companies, and Leads.
 */
export const GlobalSearchPreviewCard: React.FC<GlobalSearchPreviewCardProps> = ({
  match,
  onNavigate,
}) => {
  const badge = getSearchEntityBadgeMeta(match.entityType);
  const Icon = badge.Icon;

  if (match.entityType === 'contact') {
    const c = match.record as Contact;
    return (
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">{c.name}</h4>
                <StatusBadge status={c.status} size="sm" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {c.jobTitle} at{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">{c.companyName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(match)}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span>Open Full Profile</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate font-mono">{c.email}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span className="font-mono">{c.phone || '—'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span>{c.location || 'India'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Briefcase className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span>Owner: {c.ownerName}</span>
          </div>
        </div>

        {(c.linkedin || c.twitter) && (
          <div className="flex flex-wrap gap-2 text-[11px]">
            {c.linkedin && (
              <a
                href={c.linkedin}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:underline"
              >
                LinkedIn <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            {c.twitter && (
              <a
                href={c.twitter}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:underline"
              >
                Twitter/X <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {c.notes && (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <span className="font-semibold text-slate-800 dark:text-slate-200">Notes: </span>
            {c.notes}
          </div>
        )}
      </div>
    );
  }

  if (match.entityType === 'company') {
    const comp = match.record as Company;
    return (
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">{comp.name}</h4>
                <StatusBadge status={comp.status} size="sm" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {comp.industry} • {comp.employees || '50-250'} employees
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(match)}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span>Open Company Drawer</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              Revenue: {comp.annualRevenue || '—'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span>{comp.location || 'India'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate font-mono">{comp.email || '—'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span className="font-mono">{comp.phone || '—'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{comp.website || '—'}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <Briefcase className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span>Owner: {comp.ownerName}</span>
          </div>
        </div>

        {comp.notes && (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <span className="font-semibold text-slate-800 dark:text-slate-200">Notes: </span>
            {comp.notes}
          </div>
        )}
      </div>
    );
  }

  const lead = match.record as Lead;
  return (
    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">{lead.name}</h4>
              <StatusBadge status={lead.status} size="sm" />
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                AI Score: {lead.leadScore}/100
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lead.title || 'Prospect'} at{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">{lead.companyName}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(match)}
          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <span>Open Lead Drawer</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <span className="truncate font-mono">{lead.email}</span>
        </div>
        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <span className="font-mono">{lead.phone || '—'}</span>
        </div>
        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            Est. Value: ₹{(lead.estimatedValue || 0).toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
          <span>
            Source: {lead.source} • Owner: {lead.ownerName}
          </span>
        </div>
      </div>

      {lead.notes && (
        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <span className="font-semibold text-slate-800 dark:text-slate-200">Notes: </span>
          {lead.notes}
        </div>
      )}
    </div>
  );
};
