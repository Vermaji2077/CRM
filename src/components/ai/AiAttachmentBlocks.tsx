import React from 'react';
import { FileText, Image as ImageIcon, X } from 'lucide-react';
import { AiAttachmentMeta } from '../../types';
import { PreparedChatAttachment } from '../../utils/aiFileReader';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Staged attachment bar shown above the chat composer before sending.
 */
export const AiPendingAttachmentBar: React.FC<{
  attachment: PreparedChatAttachment;
  onRemove: () => void;
}> = ({ attachment, onRemove }) => (
  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/80 text-xs">
    <div className="flex items-center gap-2 min-w-0">
      {attachment.kind === 'image' && attachment.dataUrl ? (
        <img
          src={attachment.dataUrl}
          alt={attachment.name}
          className="w-8 h-8 rounded-lg object-cover border border-blue-200 dark:border-blue-700 shrink-0"
        />
      ) : (
        <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/70 flex items-center justify-center text-blue-600 dark:text-blue-300 shrink-0">
          {attachment.kind === 'image' ? (
            <ImageIcon className="w-4 h-4" aria-hidden="true" />
          ) : (
            <FileText className="w-4 h-4" aria-hidden="true" />
          )}
        </div>
      )}
      <div className="min-w-0">
        <p className="font-semibold text-slate-900 dark:text-white truncate text-[11px]">
          {attachment.name}
        </p>
        <p className="text-[10px] text-slate-500 dark:text-slate-400">
          {attachment.kind === 'image' ? 'Photo' : 'Document'} • {formatBytes(attachment.sizeBytes)}
        </p>
      </div>
    </div>
    <button
      type="button"
      onClick={onRemove}
      aria-label="Remove attached file"
      className="p-1 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer shrink-0"
    >
      <X className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  </div>
);

/**
 * Attachment thumbnail/chip rendered inside a sent user message bubble.
 */
export const AiUserAttachmentsView: React.FC<{
  attachments?: AiAttachmentMeta[];
}> = ({ attachments }) => {
  if (!attachments || attachments.length === 0) return null;
  return (
    <div className="mb-2 space-y-1.5">
      {attachments.map((att, idx) =>
        att.kind === 'image' && att.previewUrl ? (
          <div key={`${att.name}-${idx}`} className="overflow-hidden rounded-lg border border-white/25">
            <img
              src={att.previewUrl}
              alt={att.name}
              className="max-h-40 w-auto rounded-lg object-contain bg-black/10"
            />
            <div className="px-2 py-0.5 text-[10px] bg-black/20 text-white/90 truncate">
              {att.name}
            </div>
          </div>
        ) : (
          <div
            key={`${att.name}-${idx}`}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/15 border border-white/25 text-[11px] text-white"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-[14rem]">{att.name}</span>
          </div>
        )
      )}
    </div>
  );
};
