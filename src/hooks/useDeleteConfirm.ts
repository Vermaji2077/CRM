import { useCallback, useState } from 'react';

/**
 * Manages confirmation dialog state and target ID for destructive record actions.
 */
export function useDeleteConfirm<TId = string>(
  onConfirmDelete: (id: TId) => Promise<void> | void
) {
  const [isOpen, setIsOpen] = useState(false);
  const [targetId, setTargetId] = useState<TId | null>(null);

  const requestDelete = useCallback((id: TId) => {
    setTargetId(id);
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  const confirm = useCallback(async () => {
    if (targetId === null) return;
    await onConfirmDelete(targetId);
    setIsOpen(false);
    setTargetId(null);
  }, [targetId, onConfirmDelete]);

  return {
    isOpen,
    targetId,
    requestDelete,
    close,
    confirm,
  };
}
