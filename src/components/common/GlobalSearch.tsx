import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Command, ArrowRight, Eye } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLanguage } from '../../context/LanguageContext';
import { searchAllCrmEntities, UnifiedSearchMatch } from '../../utils/smartSearch';
import { getSearchEntityBadgeMeta } from '../../utils/entityBadgeMeta';
import { Contact, Company, Lead } from '../../types';
import { companiesService } from '../../services/companiesService';
import { contactsService } from '../../services/contactsService';
import { leadsService } from '../../services/leadsService';
import { GlobalSearchModal } from './GlobalSearchModal';

export const GlobalSearch: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isFullModalOpen, setIsFullModalOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'contact' | 'company' | 'lead'>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [previewRecord, setPreviewRecord] = useState<UnifiedSearchMatch | null>(null);

  const [remoteCache, setRemoteCache] = useState<{
    contacts: Contact[];
    companies: Company[];
    leads: Lead[];
  }>({ contacts: [], companies: [], leads: [] });

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const modalInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsDropdownOpen(false);
        setIsFullModalOpen(true);
      } else if (e.key === '/' && !isInputFocused) {
        e.preventDefault();
        if (inputRef.current && window.innerWidth >= 640) {
          inputRef.current.focus();
          setIsDropdownOpen(true);
        } else {
          setIsFullModalOpen(true);
        }
      } else if (e.key === 'Escape') {
        setIsDropdownOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (isFullModalOpen) {
      setTimeout(() => modalInputRef.current?.focus(), 60);
    }
  }, [isFullModalOpen]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;

    const timer = setTimeout(async () => {
      try {
        const [cRes, coRes, lRes] = await Promise.allSettled([
          contactsService.getContacts({ search: q, pageSize: 15 }),
          companiesService.getCompanies({ search: q, pageSize: 15 }),
          leadsService.getLeads({ search: q, pageSize: 15 }),
        ]);

        setRemoteCache({
          contacts: cRes.status === 'fulfilled' ? cRes.value.data || [] : [],
          companies: coRes.status === 'fulfilled' ? coRes.value.data || [] : [],
          leads: lRes.status === 'fulfilled' ? lRes.value.data || [] : [],
        });
      } catch {
        // Silent fallback to instant mockDb search
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query]);

  const results = useMemo(() => searchAllCrmEntities(query, remoteCache), [query, remoteCache]);

  const visibleDropdownItems = useMemo(() => {
    if (activeFilter === 'contact') return results.contacts.slice(0, 10);
    if (activeFilter === 'company') return results.companies.slice(0, 10);
    if (activeFilter === 'lead') return results.leads.slice(0, 10);
    return results.all.slice(0, 12);
  }, [results, activeFilter]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, activeFilter]);

  const navigateToRecord = (match: UnifiedSearchMatch) => {
    setIsDropdownOpen(false);
    setIsFullModalOpen(false);
    setPreviewRecord(null);

    const routeBase =
      match.entityType === 'contact'
        ? '/contacts'
        : match.entityType === 'company'
        ? '/companies'
        : '/leads';

    navigate(`${routeBase}?search=${encodeURIComponent(match.title)}&open=${encodeURIComponent(match.id)}`);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen && query.trim()) {
      setIsDropdownOpen(true);
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        visibleDropdownItems.length > 0 ? (prev + 1) % visibleDropdownItems.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        visibleDropdownItems.length > 0
          ? (prev - 1 + visibleDropdownItems.length) % visibleDropdownItems.length
          : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (visibleDropdownItems[selectedIndex]) {
        setPreviewRecord(visibleDropdownItems[selectedIndex]);
        setIsDropdownOpen(false);
        setIsFullModalOpen(true);
      } else if (query.trim()) {
        setIsDropdownOpen(false);
        setIsFullModalOpen(true);
      }
    }
  };

  return (
    <>
      <div ref={containerRef} className="flex-1 max-w-lg relative flex items-center">
        <button
          type="button"
          onClick={() => setIsFullModalOpen(true)}
          className="sm:hidden p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-lg"
          aria-label="Open global search"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="hidden sm:block w-full relative">
          <Search
            className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-2.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            id="global-search-input"
            type="text"
            aria-label={t('header.search_placeholder', 'Search contacts, companies, leads... (Ctrl+K or /)')}
            value={query}
            onFocus={() => setIsDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsDropdownOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={t('header.search_placeholder', 'Search contacts, companies, leads... (Ctrl+K or /)')}
            className="w-full pl-9 pr-20 py-2 text-xs bg-slate-100 dark:bg-slate-800/80 border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 dark:placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
          />

          <div className="absolute right-2 top-1.5 flex items-center gap-1">
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPreviewRecord(null);
                  inputRef.current?.focus();
                }}
                className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
                aria-label="Clear global search"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsDropdownOpen(false);
                setIsFullModalOpen(true);
              }}
              title="Open Full Cross-CRM Search (Ctrl+K)"
              aria-label="Open Full Cross-CRM Search modal"
              className="flex items-center gap-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <Command className="w-3 h-3" aria-hidden="true" />
              <span>K</span>
            </button>
          </div>

          <AnimatePresence>
            {isDropdownOpen && query.trim().length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="absolute left-0 right-0 mt-2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50"
              >
                <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 text-[11px]">
                    {[
                      { id: 'all', label: `All (${results.all.length})` },
                      { id: 'contact', label: `Contacts (${results.contacts.length})` },
                      { id: 'company', label: `Companies (${results.companies.length})` },
                      { id: 'lead', label: `Leads (${results.leads.length})` },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveFilter(tab.id as 'all' | 'contact' | 'company' | 'lead')}
                        className={`px-2 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                          activeFilter === tab.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  {results.all.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDropdownOpen(false);
                        setIsFullModalOpen(true);
                      }}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>View all details</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
                  {visibleDropdownItems.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No matching or similar records found for &ldquo;
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{query}</span>&rdquo;.
                    </div>
                  ) : (
                    visibleDropdownItems.map((match, idx) => {
                      const badge = getSearchEntityBadgeMeta(match.entityType);
                      const Icon = badge.Icon;
                      const isHighlighted = idx === selectedIndex;

                      return (
                        <div
                          key={`${match.entityType}-${match.id}`}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => {
                            setPreviewRecord(match);
                            setIsDropdownOpen(false);
                            setIsFullModalOpen(true);
                          }}
                          className={`p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            isHighlighted
                              ? 'bg-blue-50/80 dark:bg-blue-950/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`mt-0.5 px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 shrink-0 ${badge.badgeClass}`}
                            >
                              <Icon className="w-3 h-3" aria-hidden="true" />
                              <span>{badge.label}</span>
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                                  {match.title}
                                </span>
                                {match.matchType === 'similar' && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-medium">
                                    Similar match
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {match.subtitle}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                Matched in: {match.matchedFields.slice(0, 3).join(', ')}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewRecord(match);
                                setIsDropdownOpen(false);
                                setIsFullModalOpen(true);
                              }}
                              className="px-2 py-1 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-600 hover:text-white transition-colors flex items-center gap-1"
                              title="Inspect full record data"
                            >
                              <Eye className="w-3 h-3" aria-hidden="true" />
                              <span className="hidden md:inline">Full Data</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigateToRecord(match);
                              }}
                              className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                              title={`Open in ${badge.label}s page`}
                              aria-label={`Open ${match.title} in ${badge.label}s page`}
                            >
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <GlobalSearchModal
        isOpen={isFullModalOpen}
        query={query}
        activeFilter={activeFilter}
        previewRecord={previewRecord}
        results={results}
        modalInputRef={modalInputRef}
        onClose={() => {
          setIsFullModalOpen(false);
          setPreviewRecord(null);
        }}
        onQueryChange={(val) => {
          setQuery(val);
          setPreviewRecord(null);
        }}
        onFilterChange={(filter) => {
          setActiveFilter(filter);
          setPreviewRecord(null);
        }}
        onClearPreview={() => setPreviewRecord(null)}
        onNavigateRecord={navigateToRecord}
      />
    </>
  );
};
