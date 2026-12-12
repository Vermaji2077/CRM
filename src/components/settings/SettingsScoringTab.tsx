import React from 'react';
import { Save } from 'lucide-react';
import { OrganizationSettings, ScoringWeights } from '../../services/settingsService';

export const WEIGHT_SLIDER_DEFS: Array<{
  key: keyof ScoringWeights;
  criterion: string;
  description: string;
  accent: string;
}> = [
  {
    key: 'seniority',
    criterion: 'Decision-Maker Seniority Weight',
    description: 'Points awarded for C-Level, VP, Director, or Manager titles.',
    accent: 'accent-blue-600',
  },
  {
    key: 'companySize',
    criterion: 'Company Size / Headcount Weight',
    description: 'Points scaled across Enterprise (500+), Mid-Market (100-499), and SMB.',
    accent: 'accent-emerald-600',
  },
  {
    key: 'inboundChannel',
    criterion: 'Inbound Acquisition Channel Weight',
    description: 'Priority bonus for Referrals, Direct Website demo requests, and LinkedIn.',
    accent: 'accent-amber-500',
  },
  {
    key: 'engagement',
    criterion: 'Engagement Frequency Weight',
    description: 'Recent touchpoints, calls logged, and email interaction recency.',
    accent: 'accent-purple-600',
  },
];

interface SettingsScoringTabProps {
  settings: OrganizationSettings;
  saving: boolean;
  onSliderChange: (key: keyof ScoringWeights, value: number) => void;
  onSave: () => void;
}

export const SettingsScoringTab: React.FC<SettingsScoringTabProps> = ({
  settings,
  saving,
  onSliderChange,
  onSave,
}) => {
  const totalWeightsPoints =
    (settings.scoringWeights?.seniority || 0) +
    (settings.scoringWeights?.companySize || 0) +
    (settings.scoringWeights?.inboundChannel || 0) +
    (settings.scoringWeights?.engagement || 0);

  return (
    <div className="space-y-4 max-w-3xl text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Lead Scoring Configuration Rules
          </h2>
          <p className="text-xs text-slate-500">
            Adjust predictive weightings for seniority, company size, inbound acquisition, and engagement behavior.
          </p>
        </div>
        <span
          className={`font-mono font-bold px-3 py-1 rounded-full border ${
            totalWeightsPoints === 100
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
          }`}
        >
          Total Cap: {totalWeightsPoints} pts
        </span>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs divide-y divide-slate-100 dark:divide-slate-800">
        {WEIGHT_SLIDER_DEFS.map((item) => {
          const val = settings.scoringWeights?.[item.key] ?? 0;
          return (
            <div key={item.key} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{item.criterion}</p>
                  <p className="text-slate-400 text-[11px]">{item.description}</p>
                </div>
                <span className="font-mono font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-lg shrink-0">
                  +{val} pts
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                step={5}
                value={val}
                onChange={(e) => onSliderChange(item.key, Number(e.target.value))}
                className={`w-full cursor-pointer ${item.accent}`}
              />
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="inline-flex items-center gap-2 px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg shadow-xs cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving Weights...' : 'Save Scoring Weights'}</span>
        </button>
      </div>
    </div>
  );
};
