import { useEffect, useState } from 'react';
import { AiFormFillPayload, CrmFormType } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CRM_FORM_SCHEMAS } from '../utils/crmFormFillExtractor';
import {
  AI_FORM_FILL_EVENT,
  canRoleFillForm,
  consumePendingChatbotFormFill,
  setActiveOpenFormType,
} from '../utils/aiFormFillBridge';

/** Registers an open CRM creation modal so the chatbot knows which form is active on screen. */
export function useRegisterOpenForm(formType: CrmFormType, isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return;
    setActiveOpenFormType(formType);
    return () => {
      setActiveOpenFormType(null);
    };
  }, [formType, isOpen]);
}

/**
 * Listens for chatbot form-fill events and queued cross-route fills for a specific CRM form.
 * Strictly ignores Viewer accounts and unauthorized roles.
 */
export function useChatbotFormListener(
  formType: CrmFormType,
  onOpenWithPrefill: (fields: Record<string, string | number | null>) => void
) {
  const { currentUser, hasPermission } = useAuth();
  const { showToast } = useToast();
  const [chatbotPrefill, setChatbotPrefill] = useState<Record<string, string | number | null> | null>(
    null
  );

  const schema = CRM_FORM_SCHEMAS[formType];
  const isAuthorized =
    Boolean(currentUser) &&
    currentUser?.role !== 'Viewer' &&
    canRoleFillForm(currentUser?.role, formType) &&
    hasPermission(schema.permission);

  useEffect(() => {
    if (!isAuthorized) return;

    const applyPayload = (payload: AiFormFillPayload) => {
      if (payload.formType !== formType) return;
      setChatbotPrefill(payload.fields);
      onOpenWithPrefill(payload.fields);
      showToast(`Chatbot filled ${schema.label} (non-required fields left null)`, 'success');
    };

    const pending = consumePendingChatbotFormFill(formType, currentUser?.role);
    if (pending) {
      applyPayload(pending);
    }

    const handleEvent = (e: Event) => {
      const detail = (e as CustomEvent<AiFormFillPayload>).detail;
      if (!detail || detail.formType !== formType) return;
      consumePendingChatbotFormFill(formType, currentUser?.role);
      applyPayload(detail);
    };

    window.addEventListener(AI_FORM_FILL_EVENT, handleEvent);
    return () => {
      window.removeEventListener(AI_FORM_FILL_EVENT, handleEvent);
    };
  }, [isAuthorized, formType, currentUser?.role, onOpenWithPrefill, schema.label, showToast]);

  return {
    chatbotPrefill,
    clearChatbotPrefill: () => setChatbotPrefill(null),
  };
}
