import React from 'react';
import { Search, X } from 'lucide-react';
import { UnifiedSearchMatch, UnifiedSearchResults } from '../../utils/smartSearch';
import { GlobalSearchPreviewCard } from './GlobalSearchPreviewCard';
import { Modal } from './Modal';

type GlobalSearchFilter = 'all' | 'contact' | 'company' | 'lead';

interface GlobalSearchModalProps {
  isOpen: boolean;
  query: string;
  activeFilter: GlobalSearchFilter;
  previewRecord: UnifiedSearchMatch | null;
  results: UnifiedSearchResults;
  modalInputRef: React.RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onQueryChange: (value: string) => void;
  onFilterChange: (filter: GlobalSearchFilter) => void;
  onClearPreview: () => void;
  onNavigateRecord: (match: UnifiedSearchMatch) => void;
}

/**
 * Full-screen Ctrl+K CRM search explorer modal for Contacts, Companies, and Leads.
 */
export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  query,
  activeFilter,
  previewRecord,
  results,
  modalInputRef,
  onClose,
  onQueryChange,
  onFilterChange,
  onClearPreview,
  onNavigateRecord,
}) => {
  const filteredResults =
    activeFilter === 'all'
      ? results.all
      : activeFilter === 'contact'
      ? results.contacts
      : activeFilter === 'company'
      ? results.companies
      : results.leads;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Unified CRM Search & Record Explorer"
      subtitle="Search across all Contacts, Companies, and Leads — similar & partial matches included."
      maxWidth="2xl"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={modalInputRef}
            data-autofocus
            type="text"
            aria-label="Search across all Contacts, Companies, and Leads"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Type name, company, email, phone, job title, industry, city, or notes..."
            className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search query"
              onClick={() => onQueryChange('')}
              className="absolute right-3 top-2.5 p-1 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs">
            {[
              { id: 'all', label: `All Results (${results.all.length})` },
              { id: 'contact', label: `Contacts (${results.contacts.length})` },
              { id: 'company', label: `Companies (${results.companies.length})` },
              { id: 'lead', label: `Leads (${results.leads.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeFilter === tab.id}
                onClick={() => onFilterChange(tab.id as GlobalSearchFilter)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  activeFilter === tab.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {previewRecord && (
            <button
              type="button"
              onClick={onClearPreview}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              ← Show all matching records
            </button>
          )}
        </div>

        {!query.trim() ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            Start typing to search across all <strong>Contacts</strong>, <strong>Companies</strong>, and{' '}
            <strong>Leads</strong>. Supports partial names, similar spelling, phone digits, emails,
            industries, and notes.
          </div>
        ) : previewRecord ? (
          <div className="space-y-3">
            <GlobalSearchPreviewCard match={previewRecord} onNavigate={onNavigateRecord} />
          </div>
        ) : (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            {filteredResults.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                No records found matching &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredResults.slice(0, 25).map((match) => (
                <div key={`full-${match.entityType}-${match.id}`}>
                  <GlobalSearchPreviewCard match={match} onNavigate={onNavigateRecord} />
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
