import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config, resolveEffectiveRole } from '../config';
import { usersDb, SafeUser, Role } from '../db/usersDb';
import { getDb, isDbConnected, safeUserSelect } from '../db/connection';
import { performanceCache } from '../utils/performanceCache';
import { verifyApiKeyToken } from '../services/enterpriseService';
import { extractAuthToken, isTokenRevoked } from '../utils/sessionSecurity';

const BUILTIN_TENANT_IDS = new Set([
  'org_inbox_01',
  'org_apex_02',
  'org_starlight_03',
]);

function mapLeanSafeUser(raw: any): SafeUser {
  const now = new Date().toISOString();
  return {
    id: raw.id,
    organizationId: raw.organizationId,
    name: raw.name,
    email: raw.email,
    role: raw.role,
    department: raw.department,
    phone: raw.phone,
    avatarUrl: raw.avatarUrl,
    status: raw.status,
    createdAt: raw.createdAt ? new Date(raw.createdAt).toISOString() : now,
    updatedAt: raw.updatedAt ? new Date(raw.updatedAt).toISOString() : now,
  };
}

export interface AuthenticatedRequest extends Request {
  user?: SafeUser;
  apiKeyScopes?: string[];
  tokenPayload?: {
    id: string;
    email: string;
    role: Role;
    organizationId: string;
    jti?: string;
    iat?: number;
    iatMs?: number;
    exp?: number;
  };
}

function resolveApiKeyRole(scopes: string[]): Role {
  const normalized = scopes.map((s) => String(s).trim().toLowerCase());
  if (normalized.some((s) => s === '*' || s === 'admin' || s === 'admin:*')) {
    return 'Admin';
  }
  if (
    normalized.some(
      (s) =>
        s.endsWith(':write') ||
        s.endsWith(':create') ||
        s.endsWith(':update') ||
        s === 'write'
    )
  ) {
    return 'Sales';
  }
  return 'Viewer';
}

export async function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const { token } = extractAuthToken(req);
  const apiKeyHeader = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';

  if (!token && apiKeyHeader) {
    const matchedKey = await verifyApiKeyToken(apiKeyHeader);
    if (matchedKey) {
      const scopes = Array.isArray(matchedKey.scopes) ? matchedKey.scopes : [];
      req.apiKeyScopes = scopes;
      req.user = {
        id: `apikey:${matchedKey.name}`,
        organizationId: matchedKey.organizationId,
        name: `API Key (${matchedKey.name})`,
        email: 'api-integration@inboxinfotech.com',
        role: resolveApiKeyRole(scopes),
        status: 'Active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      next();
      return;
    }
  }

  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Access denied: No authentication token provided.',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as {
      id: string;
      email: string;
      role: Role;
      organizationId: string;
      jti?: string;
      iat?: number;
      iatMs?: number;
      exp?: number;
    };

    if (await isTokenRevoked(decoded.jti, decoded.id, decoded.iat, decoded.iatMs)) {
      res.status(401).json({
        success: false,
        message: 'Session has been revoked. Please log in again.',
      });
      return;
    }

    const userCacheKey = `auth:user:id:${decoded.id}`;
    let safeUser: SafeUser | null = performanceCache.get<SafeUser>(userCacheKey) || null;

    if (!safeUser && isDbConnected()) {
      const dbUser = await getDb().user.findUnique({
        where: { id: decoded.id },
        select: safeUserSelect,
      });
      if (dbUser && dbUser.status === 'Active') {
        safeUser = mapLeanSafeUser(dbUser);
        performanceCache.set(userCacheKey, safeUser, 60_000);
      }
    }

    if (!safeUser) {
      const userRecord = usersDb.findById(decoded.id);
      if (userRecord && userRecord.status === 'Active') {
        safeUser = usersDb.toSafeUser(userRecord);
        performanceCache.set(userCacheKey, safeUser, 60_000);
      }
    }

    if (!safeUser) {
      res.status(401).json({
        success: false,
        message: 'Invalid session: User account is inactive or not found.',
      });
      return;
    }

    safeUser = {
      ...safeUser,
      role: resolveEffectiveRole(safeUser.email, safeUser.role),
    };

    const requestedOrgHeader = req.headers['x-organization-id'];
    const requestedOrgId =
      typeof requestedOrgHeader === 'string' && requestedOrgHeader.trim()
        ? requestedOrgHeader.trim()
        : undefined;

    if (requestedOrgId && requestedOrgId !== safeUser.organizationId && safeUser.role === 'Super Admin') {
      let allowed = BUILTIN_TENANT_IDS.has(requestedOrgId);
      if (!allowed && isDbConnected()) {
        const orgCacheKey = `auth:org:exists:${requestedOrgId}`;
        const cachedExists = performanceCache.get<boolean>(orgCacheKey);
        if (cachedExists !== undefined) {
          allowed = cachedExists;
        } else {
          const orgRow = await getDb().organization.findUnique({
            where: { id: requestedOrgId },
            select: { id: true },
          });
          allowed = Boolean(orgRow);
          performanceCache.set(orgCacheKey, allowed, 120_000);
        }
      }
      if (allowed) {
        safeUser = { ...safeUser, organizationId: requestedOrgId };
      }
    }

    req.user = safeUser;
    req.tokenPayload = decoded;
    next();
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      res.status(401).json({
        success: false,
        message: 'Authentication token has expired. Please log in again.',
      });
      return;
    }

    res.status(401).json({
      success: false,
      message: 'Invalid authentication token.',
    });
  }
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: `Forbidden: Your role (${req.user.role}) does not have permission to access this resource.`,
      });
      return;
    }

    next();
  };
}

/**
 * Enforce strict RBAC per HTTP method across CRM entity routers.
 * GET/HEAD/OPTIONS remain readable to all authenticated roles;
 * POST uses createRoles, PUT/PATCH use updateRoles (default Admin/Super Admin only), and DELETE uses deleteRoles.
 */
export function enforceMethodRbac(options: {
  createRoles?: Role[];
  updateRoles?: Role[];
  deleteRoles?: Role[];
} = {}) {
  const createRoles: Role[] = options.createRoles ?? ['Super Admin', 'Admin', 'Manager', 'Sales'];
  const updateRoles: Role[] = options.updateRoles ?? ['Super Admin', 'Admin'];
  const deleteRoles: Role[] = options.deleteRoles ?? ['Super Admin', 'Admin'];

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }
    const allowed =
      method === 'DELETE'
        ? deleteRoles
        : method === 'POST'
        ? createRoles
        : updateRoles;
    requireRole(...allowed)(req, res, next);
  };
}

