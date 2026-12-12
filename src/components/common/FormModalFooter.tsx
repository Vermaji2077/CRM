import React from 'react';

interface FormModalFooterProps {
  onCancel: () => void;
  cancelLabel?: string;
  submitLabel: string;
  submittingLabel?: string;
  submitting?: boolean;
  variant?: 'primary' | 'emerald' | 'rose';
  submitIcon?: React.ReactNode;
  submitType?: 'submit' | 'button';
  onSubmitClick?: () => void;
}

export const FormModalFooter: React.FC<FormModalFooterProps> = ({
  onCancel,
  cancelLabel = 'Cancel',
  submitLabel,
  submittingLabel,
  submitting = false,
  variant = 'primary',
  submitIcon,
  submitType = 'submit',
  onSubmitClick,
}) => {
  const submitColors =
    variant === 'emerald'
      ? 'bg-emerald-600 hover:bg-emerald-700'
      : variant === 'rose'
      ? 'bg-rose-600 hover:bg-rose-700'
      : 'bg-blue-600 hover:bg-blue-700';

  return (
    <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
      >
        {cancelLabel}
      </button>
      <button
        type={submitType}
        onClick={onSubmitClick}
        disabled={submitting}
        className={`px-4 py-2 font-semibold text-white rounded-lg shadow-xs disabled:opacity-60 flex items-center gap-1.5 cursor-pointer ${submitColors}`}
      >
        {submitIcon}
        <span>{submitting && submittingLabel ? submittingLabel : submitLabel}</span>
      </button>
    </div>
  );
};
