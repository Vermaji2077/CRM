import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ArrowRight, Eye } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLanguage } from '../../context/LanguageContext';
import {
  searchAllCrmEntities,
  SearchEntityType,
  UnifiedSearchMatch,
} from '../../utils/smartSearch';
import { getSearchEntityBadgeMeta } from '../../utils/entityBadgeMeta';

interface SearchBarProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  scope?: SearchEntityType;
  onSelectMatch?: (match: UnifiedSearchMatch) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  id = 'search-input',
  value,
  onChange,
  placeholder,
  className = '',
  scope,
  onSelectMatch,
}) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const effectivePlaceholder =
    placeholder ?? t('leads.search_placeholder', 'Search by name, company, or email...');

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const suggestions = useMemo(() => {
    if (!scope || !value.trim()) return { sameScope: [], otherScopes: [] };
    const res = searchAllCrmEntities(value);
    const sameScope = res.all.filter((m) => m.entityType === scope).slice(0, 6);
    const otherScopes = res.all.filter((m) => m.entityType !== scope).slice(0, 5);
    return { sameScope, otherScopes };
  }, [scope, value]);

  const hasAnySuggestions =
    suggestions.sameScope.length > 0 || suggestions.otherScopes.length > 0;

  const handleItemClick = (match: UnifiedSearchMatch) => {
    setIsOpen(false);
    if (match.entityType === scope && onSelectMatch) {
      onSelectMatch(match);
      return;
    }

    const routeBase =
      match.entityType === 'contact'
        ? '/contacts'
        : match.entityType === 'company'
        ? '/companies'
        : '/leads';

    navigate(
      `${routeBase}?search=${encodeURIComponent(match.title)}&open=${encodeURIComponent(match.id)}`
    );
  };

  return (
    <div ref={wrapperRef} className={`relative flex items-center ${className}`}>
      <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 pointer-events-none z-10" aria-hidden="true" />
      <input
        id={id}
        type="text"
        value={value}
        aria-label={effectivePlaceholder}
        onFocus={() => {
          if (scope && value.trim()) setIsOpen(true);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          if (scope) setIsOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setIsOpen(false);
        }}
        placeholder={effectivePlaceholder}
        className="w-full pl-9 pr-8 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white placeholder-slate-500 dark:placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            setIsOpen(false);
          }}
          className="absolute right-2.5 p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded z-10"
          aria-label={t('common.clear', 'Clear search')}
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}

      {/* Live Similar & Cross-Module Suggestions */}
      <AnimatePresence>
        {scope && isOpen && value.trim().length > 0 && hasAnySuggestions && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden z-40 max-h-80 overflow-y-auto"
          >
            {suggestions.sameScope.length > 0 && (
              <div>
                <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-100 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Matching &amp; Similar Results
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {suggestions.sameScope.map((match) => (
                    <button
                      key={`same-${match.id}`}
                      type="button"
                      onClick={() => handleItemClick(match)}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50/70 dark:hover:bg-blue-950/30 transition-colors flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                            {match.title}
                          </span>
                          {match.matchType === 'similar' && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-medium">
                              Similar
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {match.subtitle}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {suggestions.otherScopes.length > 0 && (
              <div>
                <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 border-y border-slate-100 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Also Found in Contacts, Companies &amp; Leads
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {suggestions.otherScopes.map((match) => {
                    const meta = getSearchEntityBadgeMeta(match.entityType);
                    const Icon = meta.Icon;
                    return (
                      <button
                        key={`other-${match.entityType}-${match.id}`}
                        type="button"
                        onClick={() => handleItemClick(match)}
                        className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 shrink-0 ${meta.pillClass}`}>
                            <Icon className="w-3 h-3" />
                            <span>{meta.label}</span>
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                              {match.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {match.subtitle}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
