import React, { useState } from 'react';
import { Check, Edit3, FileText, Lock, Sparkles } from 'lucide-react';
import { AiFormFillPayload } from '../../types';
import { CRM_FORM_SCHEMAS } from '../../utils/crmFormFillExtractor';
import { canRoleFillForm, getActiveOpenFormType } from '../../utils/aiFormFillBridge';
import { useAuth } from '../../context/AuthContext';

interface AiFormFillPanelProps {
  formFill: AiFormFillPayload;
  compact?: boolean;
  onApplyForm: (payload: AiFormFillPayload) => void;
}

export const AiFormFillPanel: React.FC<AiFormFillPanelProps> = ({
  formFill,
  compact = false,
  onApplyForm,
}) => {
  const { currentUser, hasPermission } = useAuth();
  const schema = CRM_FORM_SCHEMAS[formFill.formType];
  const isViewer = currentUser?.role === 'Viewer';
  const permitted =
    !isViewer &&
    (!currentUser || (canRoleFillForm(currentUser.role, formFill.formType) && hasPermission(schema.permission)));

  const [fields, setFields] = useState<Record<string, string | number | null>>(
    () => ({ ...formFill.fields })
  );
  const [editing, setEditing] = useState(false);
  const [applied, setApplied] = useState(Boolean(formFill.autoApply));

  if (isViewer || !permitted) {
    return (
      <div className="mt-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-2">
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>Form auto-fill is disabled for your role ({currentUser?.role || 'Viewer'}).</span>
      </div>
    );
  }

  const isFormAlreadyOpen = getActiveOpenFormType() === formFill.formType;

  const missingRequired = schema.fields
    .filter((def) => {
      if (!def.required) return false;
      const v = fields[def.key];
      return v === null || v === undefined || String(v).trim() === '';
    })
    .map((def) => def.label);

  const handleFieldChange = (key: string, val: string, isNumber: boolean) => {
    const trimmed = val.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') {
      setFields((prev) => ({ ...prev, [key]: null }));
      return;
    }
    if (isNumber) {
      const n = Number(trimmed);
      setFields((prev) => ({ ...prev, [key]: Number.isFinite(n) && n >= 0 ? n : null }));
      return;
    }
    setFields((prev) => ({ ...prev, [key]: val }));
  };

  const handleApplyClick = () => {
    // Normalize empty optional fields strictly to `null` before dispatching
    const normalizedFields: Record<string, string | number | null> = {};
    for (const def of schema.fields) {
      const raw = fields[def.key];
      if (raw === undefined || raw === '' || (typeof raw === 'string' && raw.trim() === '')) {
        normalizedFields[def.key] = null;
      } else {
        normalizedFields[def.key] = raw;
      }
    }
    setApplied(true);
    onApplyForm({
      ...formFill,
      missingRequiredFields: missingRequired,
      fields: normalizedFields,
    });
  };

  return (
    <div
      className={`mt-2.5 w-full rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 ${
        compact ? 'p-2.5 text-[11px]' : 'p-3.5 text-xs'
      } space-y-2.5`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1.5 font-semibold text-indigo-800 dark:text-indigo-200">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>{formFill.formLabel}</span>
          {applied && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <Check className="w-2.5 h-2.5" />
              Filled
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
        >
          <Edit3 className="w-3 h-3" />
          <span>{editing ? 'Done' : 'Edit Fields'}</span>
        </button>
      </div>

      {editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {schema.fields.map((def) => {
            const val = fields[def.key];
            return (
              <div key={def.key} className="space-y-0.5">
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300">
                  {def.label} {def.required ? '*' : '(optional -> null)'}
                </label>
                <input
                  type={def.type === 'date' ? 'date' : def.type === 'number' ? 'number' : 'text'}
                  value={val === null || val === undefined ? '' : String(val)}
                  placeholder={def.required ? `Enter ${def.label}` : 'null'}
                  onChange={(e) => handleFieldChange(def.key, e.target.value, def.type === 'number')}
                  className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400"
                />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {schema.fields.map((def) => {
            const val = fields[def.key];
            const isNull = val === null || val === undefined || String(val).trim() === '';
            return (
              <span
                key={def.key}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] ${
                  isNull
                    ? 'bg-slate-100/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    : 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-700 text-slate-800 dark:text-slate-100 font-medium'
                }`}
              >
                <span className="opacity-75">{def.label}:</span>
                <span className={isNull ? 'font-mono italic' : ''}>{isNull ? 'null' : String(val)}</span>
              </span>
            );
          })}
        </div>
      )}

      {missingRequired.length > 0 && (
        <p className="text-[10px] text-amber-700 dark:text-amber-300">
          Still needed before saving: {missingRequired.join(', ')}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleApplyClick}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shadow-xs transition-colors cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>{isFormAlreadyOpen ? 'Fill Open Form' : `Open & Fill ${schema.label}`}</span>
        </button>
      </div>
    </div>
  );
};
