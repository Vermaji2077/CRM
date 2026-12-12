import { AiChatMessage } from '../types';
import { PreparedChatAttachment } from './aiFileReader';

export interface AiChatSessionSnapshot {
  messages: AiChatMessage[];
  inputPrompt?: string;
  pendingAttachment?: PreparedChatAttachment | null;
}

const SESSION_MARKER_PREFIX = 'inbox_crm_ai_chat_session:';
const memorySessions = new Map<string, AiChatSessionSnapshot>();

function getStorageKey(orgId?: string, userId?: string, userRole?: string): string {
  const safeOrg = orgId || 'org_inbox_01';
  const safeUser = userId || 'guest';
  const safeRole = userRole ? `:${userRole}` : '';
  return `${SESSION_MARKER_PREFIX}${safeOrg}:${safeUser}${safeRole}`;
}

/**
 * Reads the persisted AI chat conversation shared between FloatingAiChatbot
 * and the full-screen AiAssistant view for the active organization + user + role.
 */
export function loadAiChatSession(
  orgId?: string,
  userId?: string,
  userRole?: string
): AiChatSessionSnapshot | null {
  const key = getStorageKey(orgId, userId, userRole);

  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem(key);
    if (!raw) {
      // localStorage was cleared (e.g. logout or test reset) — clear in-memory mirror too
      memorySessions.delete(key);
      return null;
    }

    const inMem = memorySessions.get(key);
    if (inMem && inMem.messages.length > 0) {
      return inMem;
    }

    try {
      const parsed = JSON.parse(raw) as AiChatSessionSnapshot;
      if (parsed && Array.isArray(parsed.messages) && parsed.messages.length > 0) {
        memorySessions.set(key, parsed);
        return parsed;
      }
    } catch {
      // Ignore malformed cache
    }
  }

  return memorySessions.get(key) || null;
}

/**
 * Saves the active chat history & staged composer state so switching between
 * FloatingAiChatbot and full-screen AiAssistant never loses or resets the chat,
 * while strictly isolating chats across different logged-in users and roles.
 */
export function saveAiChatSession(
  orgId: string | undefined,
  snapshot: AiChatSessionSnapshot,
  userId?: string,
  userRole?: string
): void {
  const key = getStorageKey(orgId, userId, userRole);
  memorySessions.set(key, snapshot);

  if (typeof localStorage === 'undefined') return;

  try {
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Retry without large inline image Data URLs if localStorage quota is full;
    // in-memory mirror still keeps full thumbnails during SPA navigation.
    try {
      const trimmed: AiChatSessionSnapshot = {
        inputPrompt: snapshot.inputPrompt,
        pendingAttachment: null,
        messages: snapshot.messages.slice(-40).map((m) => ({
          ...m,
          attachments: m.attachments?.map((att) => ({ ...att, previewUrl: undefined })),
        })),
      };
      localStorage.setItem(key, JSON.stringify(trimmed));
    } catch {
      // Ignore storage failures safely
    }
  }
}

export function clearAiChatSession(orgId?: string, userId?: string, userRole?: string): void {
  const key = getStorageKey(orgId, userId, userRole);
  memorySessions.delete(key);
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(key);
  }
}
