import React from 'react';
import { Calendar } from 'lucide-react';

interface DateRangeSelectProps {
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  allLabel?: string;
  className?: string;
}

/**
 * Standardized date-window selector shared across Leads, Deals, and Activities filter bars.
 */
export const DateRangeSelect: React.FC<DateRangeSelectProps> = ({
  value,
  onChange,
  ariaLabel = 'Filter by date window',
  allLabel = 'All Dates',
  className = 'px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 font-medium',
}) => (
  <select
    aria-label={ariaLabel}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className={className}
  >
    <option value="All">{allLabel}</option>
    <option value="Today">Today</option>
    <option value="This Week">This Week</option>
    <option value="This Month">This Month</option>
    <option value="Custom">Custom Range</option>
  </select>
);

interface CustomDateRangeInputsProps {
  startDate: string;
  endDate: string;
  onStartChange: (date: string) => void;
  onEndChange: (date: string) => void;
  startAriaLabel?: string;
  endAriaLabel?: string;
  variant?: 'inline' | 'row';
}

/**
 * Accessible start/end `<input type="date">` controls shown when `dateRange === 'Custom'`.
 */
export const CustomDateRangeInputs: React.FC<CustomDateRangeInputsProps> = ({
  startDate,
  endDate,
  onStartChange,
  onEndChange,
  startAriaLabel = 'Filter from date',
  endAriaLabel = 'Filter to date',
  variant = 'inline',
}) => {
  if (variant === 'row') {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        <span className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
          Custom Window:
        </span>
        <div className="flex items-center gap-1.5">
          <label htmlFor="custom-range-start-date" className="text-slate-600 dark:text-slate-400">
            From
          </label>
          <input
            id="custom-range-start-date"
            type="date"
            aria-label={startAriaLabel}
            value={startDate}
            onChange={(e) => onStartChange(e.target.value)}
            className="px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <label htmlFor="custom-range-end-date" className="text-slate-600 dark:text-slate-400">
            To
          </label>
          <input
            id="custom-range-end-date"
            type="date"
            aria-label={endAriaLabel}
            value={endDate}
            onChange={(e) => onEndChange(e.target.value)}
            className="px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        type="date"
        aria-label={startAriaLabel}
        value={startDate}
        onChange={(e) => onStartChange(e.target.value)}
        className="px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
      />
      <span className="text-slate-500 dark:text-slate-400" aria-hidden="true">
        –
      </span>
      <input
        type="date"
        aria-label={endAriaLabel}
        value={endDate}
        onChange={(e) => onEndChange(e.target.value)}
        className="px-2 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
      />
    </div>
  );
};
