import React from 'react';
import { Sparkles } from 'lucide-react';
import { getIntentClassification } from '../../utils/leadScoring';

interface AiScoreIntentBadgeProps {
  score: number;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: 'sm' | 'md';
  title?: string;
  className?: string;
}

const INTENT_PALETTE = {
  High: {
    container:
      'bg-emerald-50/95 text-emerald-800 border-emerald-200/90 dark:bg-emerald-950/55 dark:text-emerald-200 dark:border-emerald-800/80',
    chip: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    icon: 'text-emerald-600 dark:text-emerald-400',
    stroke: 'text-emerald-500 dark:text-emerald-400',
  },
  Medium: {
    container:
      'bg-amber-50/95 text-amber-800 border-amber-200/90 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/80',
    chip: 'bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-950',
    dot: 'bg-amber-500 dark:bg-amber-400',
    icon: 'text-amber-600 dark:text-amber-400',
    stroke: 'text-amber-500 dark:text-amber-400',
  },
  Low: {
    container:
      'bg-slate-100/95 text-slate-700 border-slate-200 dark:bg-slate-800/85 dark:text-slate-300 dark:border-slate-700',
    chip: 'bg-slate-600 text-white dark:bg-slate-500 dark:text-white',
    dot: 'bg-slate-400 dark:bg-slate-400',
    icon: 'text-slate-500 dark:text-slate-400',
    stroke: 'text-slate-400 dark:text-slate-500',
  },
} as const;

const INTENT_KEY_ITEMS: Array<{
  level: 'High' | 'Medium' | 'Low';
  label: string;
  range: string;
}> = [
  { level: 'High', label: 'High Intent', range: '80%–100%' },
  { level: 'Medium', label: 'Medium Intent', range: '50%–79%' },
  { level: 'Low', label: 'Low Intent', range: '0%–49%' },
];

export const AiIntentKeyMap: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    aria-label="AI Score Intent Key Map"
    className={`inline-flex items-center flex-wrap gap-2.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs text-[11px] ${className}`}
  >
    <span className="font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
      AI Intent Key:
    </span>
    {INTENT_KEY_ITEMS.map((item) => (
      <span
        key={item.level}
        className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 whitespace-nowrap"
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${INTENT_PALETTE[item.level].dot}`} />
        <span className="font-semibold">{item.label}</span>
        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
          ({item.range})
        </span>
      </span>
    ))}
  </div>
);

export const AiScoreIntentBadge: React.FC<AiScoreIntentBadgeProps> = ({
  score,
  onClick,
  size = 'md',
  title,
  className = '',
}) => {
  const intent = getIntentClassification(score);
  const palette = INTENT_PALETTE[intent.level];
  const isCompact = size === 'sm';

  const content = (
    <>
      <Sparkles className={`${isCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0 ${palette.icon}`} />
      <span className="font-mono font-bold tabular-nums leading-none">
        {intent.numericScore}%
      </span>
    </>
  );

  const sharedClasses = `inline-flex items-center whitespace-nowrap rounded-full border transition-all shrink-0 ${
    isCompact ? 'gap-1 px-2 py-0.5 text-[10px]' : 'gap-1.5 px-2.5 py-0.5 text-[11px]'
  } ${palette.container} ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || `AI Score ${intent.numericScore}/100 (${intent.label}) — Click to inspect breakdown`}
        aria-label={`AI Score ${intent.numericScore} out of 100, ${intent.label}`}
        className={`${sharedClasses} cursor-pointer hover:shadow-xs hover:brightness-[0.98] dark:hover:brightness-110 active:scale-[0.98]`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      title={title || `AI Score ${intent.numericScore}/100 (${intent.label})`}
      className={sharedClasses}
    >
      {content}
    </span>
  );
};

interface AiScoreGaugeProps {
  score: number;
  size?: number;
}

export const AiScoreGauge: React.FC<AiScoreGaugeProps> = ({ score, size = 68 }) => {
  const intent = getIntentClassification(score);
  const palette = INTENT_PALETTE[intent.level];
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (intent.numericScore / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`Predictive score ${intent.numericScore} out of 100`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-700/80"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`transition-all duration-500 ${palette.stroke}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-base font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
          {intent.numericScore}
        </span>
        <span className="text-[9px] font-semibold text-slate-400 dark:text-slate-500 mt-0.5">
          /100
        </span>
      </div>
    </div>
  );
};
