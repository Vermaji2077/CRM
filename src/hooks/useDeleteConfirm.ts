import { useCallback, useRef, useState } from 'react';

/**
 * Manages confirmation dialog state, target ID, and duplicate-click guard for destructive actions.
 */
export function useDeleteConfirm<TId = string>(
  onConfirmDelete: (id: TId) => Promise<void> | void
) {
  const [isOpen, setIsOpen] = useState(false);
  const [targetId, setTargetId] = useState<TId | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const confirmingRef = useRef(false);

  const requestDelete = useCallback((id: TId) => {
    if (confirmingRef.current) return;
    setTargetId(id);
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    if (confirmingRef.current) return;
    setIsOpen(false);
  }, []);

  const confirm = useCallback(async () => {
    if (targetId === null || confirmingRef.current) return;
    confirmingRef.current = true;
    setIsConfirming(true);
    try {
      await onConfirmDelete(targetId);
    } finally {
      confirmingRef.current = false;
      setIsConfirming(false);
      setIsOpen(false);
      setTargetId(null);
    }
  }, [targetId, onConfirmDelete]);

  return {
    isOpen,
    targetId,
    isConfirming,
    requestDelete,
    close,
    confirm,
  };
}
