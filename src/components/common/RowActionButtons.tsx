import React from 'react';
import { PhoneCall, Mail, Edit, Eye, Trash2 } from 'lucide-react';

interface RowActionButtonsProps {
  onLogCall?: () => void;
  logCallTitle?: string;
  emailHref?: string;
  emailTitle?: string;
  onEdit?: () => void;
  editTitle?: string;
  onView?: () => void;
  viewTitle?: string;
  onDelete?: () => void;
  deleteTitle?: string;
}

const ACTION_BTN_BASE =
  'p-1.5 text-slate-500 dark:text-slate-400 rounded-lg transition-colors cursor-pointer';

/**
 * Standardized quick-action icon cluster for CRM entity table rows.
 */
export const RowActionButtons: React.FC<RowActionButtonsProps> = ({
  onLogCall,
  logCallTitle = 'Log Outbound Call',
  emailHref,
  emailTitle = 'Send Email',
  onEdit,
  editTitle = 'Edit',
  onView,
  viewTitle = 'View Details',
  onDelete,
  deleteTitle = 'Delete',
}) => (
  <div className="flex items-center justify-end gap-1">
    {onLogCall && (
      <button
        type="button"
        onClick={onLogCall}
        title={logCallTitle}
        aria-label={logCallTitle}
        className={`${ACTION_BTN_BASE} hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40`}
      >
        <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    )}

    {emailHref && (
      <a
        href={emailHref}
        title={emailTitle}
        aria-label={emailTitle}
        className={`${ACTION_BTN_BASE} hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40`}
      >
        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
      </a>
    )}

    {onEdit && (
      <button
        type="button"
        onClick={onEdit}
        title={editTitle}
        aria-label={editTitle}
        className={`${ACTION_BTN_BASE} hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40`}
      >
        <Edit className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    )}

    {onView && (
      <button
        type="button"
        onClick={onView}
        title={viewTitle}
        aria-label={viewTitle}
        className={`${ACTION_BTN_BASE} hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40`}
      >
        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    )}

    {onDelete && (
      <button
        type="button"
        onClick={onDelete}
        title={deleteTitle}
        aria-label={deleteTitle}
        className={`${ACTION_BTN_BASE} hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40`}
      >
        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    )}
  </div>
);
