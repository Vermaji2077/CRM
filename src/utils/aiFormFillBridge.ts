import { AiFormFillPayload, CrmFormType, Permission, Role } from '../types';
import { ROLE_PERMISSIONS } from '../constants/crmDefaults';
import { CRM_FORM_SCHEMAS } from './crmFormFillExtractor';

export const AI_FORM_FILL_EVENT = 'inbox-crm:ai-fill-form';
const STORAGE_KEY = 'inbox_crm_pending_form_fill_v1';

let activeOpenFormType: CrmFormType | null = null;
let pendingPayload: AiFormFillPayload | null = null;

export function setActiveOpenFormType(formType: CrmFormType | null): void {
  activeOpenFormType = formType;
}

export function getActiveOpenFormType(): CrmFormType | null {
  return activeOpenFormType;
}

function readStoredPending(): AiFormFillPayload | null {
  if (pendingPayload) return pendingPayload;
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AiFormFillPayload;
  } catch {
    return null;
  }
}

function writeStoredPending(payload: AiFormFillPayload | null): void {
  pendingPayload = payload;
  if (typeof sessionStorage === 'undefined') return;
  try {
    if (payload) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function canRoleFillForm(role: string | undefined, formType: CrmFormType): boolean {
  if (!role || role === 'Viewer') return false;
  const schema = CRM_FORM_SCHEMAS[formType];
  if (!schema) return false;
  const perms: Permission[] = ROLE_PERMISSIONS[role as Role] || [];
  return perms.includes(schema.permission);
}

export interface DispatchFormFillResult {
  applied: boolean;
  navigated: boolean;
  blockedReason?: string;
}

/**
 * Dispatches a chatbot-extracted form fill payload to an open modal or navigates to the target page.
 * Strictly disabled for the `Viewer` role and roles lacking the entity's create permission.
 */
export function dispatchChatbotFormFill(
  payload: AiFormFillPayload,
  userRole: string | undefined,
  navigate?: (to: string) => void,
  currentPathname?: string
): DispatchFormFillResult {
  if (!userRole || userRole === 'Viewer') {
    return {
      applied: false,
      navigated: false,
      blockedReason: 'Read-only Viewer role cannot fill or submit CRM forms.',
    };
  }

  if (!canRoleFillForm(userRole, payload.formType)) {
    return {
      applied: false,
      navigated: false,
      blockedReason: `Role "${userRole}" does not have permission to fill the ${payload.formLabel}.`,
    };
  }

  const sameRoute = Boolean(
    currentPathname &&
      (currentPathname === payload.route || currentPathname.startsWith(`${payload.route}/`))
  );

  writeStoredPending(payload);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AiFormFillPayload>(AI_FORM_FILL_EVENT, { detail: payload }));
  }

  if (!sameRoute && navigate) {
    navigate(payload.route);
    return { applied: true, navigated: true };
  }

  return { applied: true, navigated: false };
}

export function consumePendingChatbotFormFill(
  formType: CrmFormType,
  userRole: string | undefined
): AiFormFillPayload | null {
  if (!canRoleFillForm(userRole, formType)) {
    return null;
  }
  const current = readStoredPending();
  if (!current || current.formType !== formType) return null;
  writeStoredPending(null);
  return current;
}

export function clearPendingChatbotFormFill(): void {
  writeStoredPending(null);
}
