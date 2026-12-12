import React from 'react';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

interface KpiCardProps {
  id?: string;
  title: string;
  value: string | number;
  change?: number;
  changePeriod?: string;
  icon: LucideIcon;
  iconColor?: string;
  iconBg?: string;
  subtitle?: string;
  onClick?: () => void;
}

export const KpiCard: React.FC<KpiCardProps> = React.memo(({
  id,
  title,
  value,
  change,
  changePeriod,
  icon: Icon,
  iconColor = 'text-blue-600 dark:text-blue-400',
  iconBg = 'bg-blue-50 dark:bg-blue-950/50',
  subtitle,
  onClick,
}) => {
  const { t } = useLanguage();
  const effectivePeriod = changePeriod ?? t('dashboard.vs_last_month', 'vs last month');
  const isPositive = change !== undefined ? change >= 0 : true;

  return (
    <div
      id={id}
      onClick={onClick}
      className={`min-w-0 overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-xs transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md active:translate-y-0' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
          {title}
        </span>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums leading-none text-slate-900 dark:text-white">
          {value}
        </span>
      </div>

      {(change !== undefined || subtitle) && (
        <div className="mt-2.5 flex items-center gap-2 text-xs">
          {change !== undefined && (
            <span
              className={`inline-flex items-center gap-0.5 font-semibold px-1.5 py-0.5 rounded ${
                isPositive
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
              }`}
            >
              {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              {Math.abs(change)}%
            </span>
          )}
          <span className="text-slate-500 dark:text-slate-400 truncate">
            {subtitle || effectivePeriod}
          </span>
        </div>
      )}
    </div>
  );
});

KpiCard.displayName = 'KpiCard';
