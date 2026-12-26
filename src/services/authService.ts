import { User, Role, Permission, RegistrationRequestItem } from '../types';
import { DEFAULT_ORGANIZATIONS as MOCK_ORGANIZATIONS, ROLE_PERMISSIONS } from '../constants/crmDefaults';
import { hasMultipleSpaces, hasWhitespace } from '../utils/inputSanitizers';
import {
  ApiResponse,
  getActiveOrganizationId,
  getAuthHeaders,
  invalidateClientApiCache,
  notifyCrmDataChanged,
  simulateNetworkLatency,
} from './api';

const AUTH_USER_KEY = 'inbox_current_user_v2';
const LEGACY_AUTH_TOKEN_KEY = 'inbox_crm_auth_token_v2';

function clearLegacyTokenStorage(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export interface UserCredentialConfig {
  email: string;
  passwords: string[];
  user: User;
}

async function requestUserMutation<T>(
  url: string,
  init: RequestInit,
  actionVerb: string
): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(url, { credentials: 'include', ...init });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data: ApiResponse<T> = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          data: null as any,
          message: data.message || `Failed to ${actionVerb} (${res.status}).`,
        };
      }
      invalidateClientApiCache();
      notifyCrmDataChanged();
      return data;
    }
    return {
      success: false,
      data: null as any,
      message: `Unexpected response while trying to ${actionVerb}.`,
    };
  } catch (err: any) {
    return {
      success: false,
      data: null as any,
      message: err?.message || `Unable to reach server to ${actionVerb}.`,
    };
  }
}

export const authService = {
  /**
   * Synchronously reads the cached user profile for instant UI bootstrap.
   * Authoritative authentication is enforced via HttpOnly session cookie on /api/auth/me.
   */
  getCachedCurrentUser(): User | null {
    try {
      clearLegacyTokenStorage();
      if (typeof localStorage === 'undefined') return null;
      const stored = localStorage.getItem(AUTH_USER_KEY);
      if (!stored) return null;
      return JSON.parse(stored) as User;
    } catch {
      return null;
    }
  },

  /**
   * Retrieves the currently authenticated user.
   * Validates the HttpOnly session cookie with the backend /api/auth/me endpoint.
   */
  async getCurrentUser(): Promise<ApiResponse<User | null>> {
    clearLegacyTokenStorage();
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(AUTH_USER_KEY) : null;

    if (!stored) {
      return {
        success: false,
        data: null,
      };
    }

    try {
      // Validate HttpOnly cookie session with live backend (including active X-Organization-Id)
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });

      if (res.ok) {
        const payload = await res.json();
        if (payload.success && payload.data) {
          localStorage.setItem(AUTH_USER_KEY, JSON.stringify(payload.data));
          return {
            success: true,
            data: payload.data,
            message: payload.message,
          };
        }
      }

      // If session expired or revoked (401), clear cached user profile
      if (res.status === 401) {
        localStorage.removeItem(AUTH_USER_KEY);
        return {
          success: false,
          data: null,
          message: 'Session expired',
        };
      }
    } catch {
      // Network error (backend offline): gracefully fallback to cached user
    }

    // Local cached session fallback
    if (stored) {
      try {
        const user = JSON.parse(stored);
        return simulateNetworkLatency({
          success: true,
          data: user,
        }, 30);
      } catch {
        // Corrupted storage
      }
    }

    return {
      success: false,
      data: null,
    };
  },

  /**
   * Logs in a user by calling /api/auth/login.
   * Obtains and stores a signed JWT and user session.
   */
  async login(
    email: string,
    password?: string,
    targetRole?: 'admin' | 'user' | Role
  ): Promise<ApiResponse<User>> {
    const rawEmail = email || '';
    const cleanEmail = rawEmail.trim().toLowerCase();
    const rawPassword = password || '';

    if (!cleanEmail) {
      return {
        success: false,
        data: null as any,
        message: 'Please enter your work email address.',
      };
    }

    if (hasWhitespace(cleanEmail)) {
      return {
        success: false,
        data: null as any,
        message: 'Email address cannot contain spaces.',
      };
    }

    if (!rawPassword) {
      return {
        success: false,
        data: null as any,
        message: 'Please enter your password.',
      };
    }

    if (hasWhitespace(rawPassword)) {
      return {
        success: false,
        data: null as any,
        message: 'Password cannot contain spaces.',
      };
    }

    try {
      // Attempt backend login via Express API
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: cleanEmail,
          password: rawPassword,
          targetRole,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          data: null as any,
          message:
            res.status >= 500
              ? `Authentication server error (HTTP ${res.status}). Check Vercel function logs and environment variables (such as JWT_SECRET and DATABASE_URL).`
              : `Unexpected response from authentication server (HTTP ${res.status}).`,
        };
      }

      const data = await res.json();
      if (res.ok && data.success && data.data?.user) {
        invalidateClientApiCache();
        clearLegacyTokenStorage();
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.data.user));
        return {
          success: true,
          data: data.data.user,
          message: data.message,
        };
      } else {
        return {
          success: false,
          data: null as any,
          message: data.message || 'Authentication failed. Please verify credentials.',
        };
      }
    } catch {
      return {
        success: false,
        data: null as any,
        message: 'Unable to reach authentication server. Please verify the backend service is running.',
      };
    }
  },

  /**
   * Register a new user via /api/auth/register.
   */
  async register(
    data: {
      name: string;
      email: string;
      password: string;
      role?: Role;
      department?: string;
      organizationId?: string;
      selfRegister?: boolean;
    },
    options: { autoLogin?: boolean } = { autoLogin: true }
  ): Promise<ApiResponse<User> & { pendingApproval?: boolean }> {
    const autoLogin = options.autoLogin !== false;
    const activeOrgId = data.organizationId || getActiveOrganizationId();

    if (hasMultipleSpaces(data.name)) {
      return {
        success: false,
        data: null as any,
        message: 'Full name cannot contain multiple consecutive spaces.',
      };
    }
    if (hasWhitespace(data.email.trim())) {
      return {
        success: false,
        data: null as any,
        message: 'Email address cannot contain spaces.',
      };
    }
    if (hasWhitespace(data.password)) {
      return {
        success: false,
        data: null as any,
        message: 'Password cannot contain spaces.',
      };
    }

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...data, organizationId: activeOrgId }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          data: null as any,
          message:
            res.status >= 500
              ? `Authentication server error (HTTP ${res.status}). Check Vercel function logs and environment variables (such as JWT_SECRET and DATABASE_URL).`
              : `Unexpected response from authentication server (HTTP ${res.status}).`,
        };
      }

      const body = await res.json();
      if (res.ok && body.success && body.data?.pendingApproval) {
        return {
          success: true,
          pendingApproval: true,
          data: null as any,
          message:
            body.message ||
            'Your registration request has been sent to the Super Admin for approval.',
        };
      }
      if (res.ok && body.success && body.data?.user) {
        if (autoLogin) {
          clearLegacyTokenStorage();
          localStorage.setItem(AUTH_USER_KEY, JSON.stringify(body.data.user));
        }
        notifyCrmDataChanged();
        return {
          success: true,
          data: body.data.user,
          message: body.message,
        };
      }

      const errMsg = body.errors && Array.isArray(body.errors) && body.errors.length > 0
        ? body.errors.map((e: any) => e.message).join(' ')
        : body.message || 'Registration failed.';

      return {
        success: false,
        data: null as any,
        message: errMsg,
      };
    } catch (err: any) {
      return {
        success: false,
        data: null as any,
        message: err.message || 'Unable to reach authentication server. Please ensure backend server is running.',
      };
    }
  },

  async getPublicOrganizations(): Promise<Array<{ id: string; name: string; industry: string }>> {
    try {
      const res = await fetch('/api/auth/organizations');
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const body = await res.json();
        if (body.success && Array.isArray(body.data) && body.data.length > 0) {
          return body.data;
        }
      }
    } catch {
      // Fallback to seeded workspace list if backend is offline
    }
    return MOCK_ORGANIZATIONS.map(({ id, name, industry }) => ({ id, name, industry }));
  },

  async logout(): Promise<ApiResponse<null>> {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
    } catch {
      // Ignore network errors on logout
    }

    invalidateClientApiCache();
    clearLegacyTokenStorage();
    localStorage.removeItem(AUTH_USER_KEY);
    return {
      success: true,
      data: null,
      message: 'Logged out successfully',
    };
  },

  isAuthenticated(): boolean {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(AUTH_USER_KEY);
  },

  getToken(): string | null {
    // Raw JWTs are stored exclusively in HttpOnly session cookies and never exposed to JS.
    return null;
  },

  /**
   * Fetch all registered organization users from backend API.
   */
  async getUsers(): Promise<ApiResponse<User[]>> {
    if (this.isAuthenticated()) {
      try {
        const res = await fetch('/api/auth/users', {
          credentials: 'include',
          headers: getAuthHeaders(),
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = await res.json();
          if (data.success && Array.isArray(data.data)) {
            return data;
          }
        }
      } catch {
        // Ignore network error
      }
    }
    return {
      success: true,
      data: [],
      meta: { total: 0 },
    };
  },

  /**
   * Update a user's RBAC role or Active/Inactive status in PostgreSQL via API.
   */
  async updateUser(
    userId: string,
    updates: { role?: Role; status?: 'Active' | 'Inactive' }
  ): Promise<ApiResponse<User>> {
    return requestUserMutation<User>(
      `/api/auth/users/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify(updates),
      },
      'update user'
    );
  },

  /**
   * Permanently delete a user account via API (Super Admin / Admin).
   */
  async deleteUser(userId: string): Promise<ApiResponse<{ id: string }>> {
    return requestUserMutation<{ id: string }>(
      `/api/auth/users/${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
        headers: getAuthHeaders(),
      },
      'delete user'
    );
  },

  async switchUser(_userId: string): Promise<ApiResponse<User>> {
    throw new Error('Direct user switching is disabled in production.');
  },

  async switchRole(_role: Role): Promise<ApiResponse<User>> {
    throw new Error('Client-side role switching is disabled in production.');
  },

  getPermissionsForRole(role: Role): Permission[] {
    return ROLE_PERMISSIONS[role] || [];
  },

  hasPermission(role: Role, permission: Permission): boolean {
    const perms = this.getPermissionsForRole(role);
    return perms.includes(permission);
  },

  async getRegistrationRequests(
    status?: 'Pending' | 'Approved' | 'Rejected'
  ): Promise<ApiResponse<RegistrationRequestItem[]>> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`/api/auth/registration-requests${qs}`, {
      credentials: 'include',
      headers: getAuthHeaders(),
      cache: 'no-store',
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        data: [],
        message: body.message || `Failed to load registration requests (${res.status}).`,
      };
    }
    return { success: true, data: Array.isArray(body.data) ? body.data : [] };
  },

  async approveRegistrationRequest(
    id: string,
    options: { role: Role; organizationId?: string; note?: string }
  ): Promise<ApiResponse<{ request: RegistrationRequestItem; user: User }>> {
    const res = await fetch(`/api/auth/registration-requests/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders(),
      body: JSON.stringify(options),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        data: null as any,
        message: body.message || `Failed to approve request (${res.status}).`,
      };
    }
    notifyCrmDataChanged();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('inbox:registration-requests-updated'));
    }
    return { success: true, data: body.data, message: body.message };
  },

  async rejectRegistrationRequest(
    id: string,
    note?: string
  ): Promise<ApiResponse<RegistrationRequestItem>> {
    const res = await fetch(`/api/auth/registration-requests/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders(),
      body: JSON.stringify({ note }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        data: null as any,
        message: body.message || `Failed to reject request (${res.status}).`,
      };
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('inbox:registration-requests-updated'));
    }
    return { success: true, data: body.data, message: body.message };
  },

  async getPendingRegistrationCount(): Promise<number> {
    try {
      const res = await fetch('/api/auth/registration-requests/count', {
        credentials: 'include',
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) return 0;
      const body = await res.json().catch(() => ({}));
      const count = Number(body?.data?.pendingCount ?? 0);
      return Number.isFinite(count) && count > 0 ? count : 0;
    } catch {
      return 0;
    }
  },
};
