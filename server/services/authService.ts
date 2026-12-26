import { Request } from 'express';
import jwt from 'jsonwebtoken';
import { config, isSuperAdminEmail, resolveEffectiveRole } from '../config';
import { getDb, getDatabaseName, isDbConnected, safeUserSelect, stripPasswordHash } from '../db/connection';
import { Role, usersDb } from '../db/usersDb';
import { getOrgWhere } from '../utils/activityLogger';
import { performanceCache } from '../utils/performanceCache';
import { hashPassword, verifyPassword } from '../utils/passwordHash';
import { extractClientIp, recordAuditLog } from '../utils/auditLogger';
import { submitRegistrationRequest } from './registrationRequestService';
import { parsePaginationParams } from '../utils/queryHelpers';
import { AppError } from '../utils/httpHelpers';
import {
  extractAuthToken,
  generateJwtId,
  revokeToken,
  revokeUserSessions,
} from '../utils/sessionSecurity';

const AUTH_USER_TTL_MS = 30 * 60_000;
let dbWarmed = false;
let warmedUserCount = 0;

const PUBLIC_ORG_DEFAULTS = [
  { id: 'org_inbox_01', name: 'Inbox Infotech Pvt. Ltd.', industry: 'Enterprise Software & IT Solutions' },
  { id: 'org_apex_02', name: 'Apex Industrial Dynamics', industry: 'Manufacturing & Distribution' },
  { id: 'org_starlight_03', name: 'Starlight Ventures Ltd', industry: 'Financial & Capital Management' },
];

export async function listPublicOrganizations() {
  const cached = performanceCache.get<Array<{ id: string; name: string; industry: string }>>(
    'auth:public_organizations'
  );
  if (cached && cached.length > 0) return cached;

  try {
    if (isDbConnected()) {
      const dbOrgs = await getDb().organization.findMany({
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, industry: true },
      });
      if (dbOrgs.length > 0) {
        performanceCache.set('auth:public_organizations', dbOrgs, 300_000);
        return dbOrgs;
      }
    }
  } catch (err) {
    console.warn('Public organizations lookup fell back to defaults:', err);
  }
  return PUBLIC_ORG_DEFAULTS;
}

export async function warmAuthCache(): Promise<void> {
  if (!isDbConnected()) return;
  try {
    const dbUsers = await getDb().user.findMany();
    warmedUserCount = dbUsers.length;
    dbWarmed = true;
    for (const u of dbUsers) {
      if (u.email) {
        performanceCache.set(`auth:user:email:${u.email.toLowerCase()}`, u, AUTH_USER_TTL_MS);
      }
      if (u.id) {
        performanceCache.set(
          `auth:user:id:${u.id}`,
          { ...stripPasswordHash(u), role: resolveEffectiveRole(u.email, u.role) },
          AUTH_USER_TTL_MS
        );
      }
    }
  } catch (err) {
    console.warn('Auth cache warmup skipped:', err);
  }
}

export function signAuthToken(user: {
  id: string;
  email: string;
  role: string;
  organizationId: string;
  name: string;
}) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      name: user.name,
      jti: generateJwtId(),
      iatMs: Date.now(),
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn as any }
  );
}

export async function logoutSession(req: Request): Promise<void> {
  const { token } = extractAuthToken(req);
  if (!token) return;
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as {
      id?: string;
      email?: string;
      organizationId?: string;
      name?: string;
      jti?: string;
      exp?: number;
    };
    await revokeToken(decoded.jti, decoded.exp);
    void recordAuditLog({
      organizationId: decoded.organizationId || 'org_inbox_01',
      action: 'Session Terminated (Token Revoked)',
      actorName: decoded.name || decoded.email || 'User',
      actorEmail: decoded.email,
      target: 'Authentication Gateway',
      ip: extractClientIp(req),
      status: 'INFO',
    });
  } catch {
    // Token already invalid/expired — still clear cookie cleanly in route handler
  }
}

export async function refreshAuthSession(
  req: Request,
  user: { id: string; email: string; role: string; organizationId: string; name: string },
  previousTokenPayload?: { jti?: string; exp?: number }
) {
  await revokeToken(previousTokenPayload?.jti, previousTokenPayload?.exp);
  const token = signAuthToken(user);
  void recordAuditLog({
    organizationId: user.organizationId,
    action: 'Session Token Rotated',
    actorName: user.name,
    actorEmail: user.email,
    target: 'Authentication Gateway',
    ip: extractClientIp(req),
    status: 'INFO',
  });
  return { user, token };
}

export async function loginUser(
  req: Request,
  body: { email: string; password: string; targetRole?: string }
) {
  const { email, password, targetRole } = body;
  const cleanEmail = email.trim().toLowerCase();

  const emailCacheKey = `auth:user:email:${cleanEmail}`;
  let userRecord: any = performanceCache.get(emailCacheKey) || null;

  if (!userRecord && isDbConnected()) {
    userRecord = await getDb().user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    });
    if (userRecord) performanceCache.set(emailCacheKey, userRecord, AUTH_USER_TTL_MS);
  }

  if (!userRecord) {
    userRecord = usersDb.findByEmail(cleanEmail);
    if (userRecord) performanceCache.set(emailCacheKey, userRecord, AUTH_USER_TTL_MS);
  }

  if (!userRecord) {
    throw new AppError(401, `No registered account found for "${cleanEmail}".`);
  }

  const isPasswordMatch = await verifyPassword(password, userRecord.passwordHash);
  if (!isPasswordMatch) {
    void recordAuditLog({
      organizationId: userRecord.organizationId,
      action: 'Failed Sign-In Attempt (Invalid Password)',
      actorName: userRecord.name || cleanEmail,
      actorEmail: cleanEmail,
      target: 'Authentication Gateway',
      ip: extractClientIp(req),
      status: 'WARN',
    });
    throw new AppError(401, 'Invalid password. Please check your credentials.');
  }

  if (typeof userRecord.passwordHash === 'string' && !userRecord.passwordHash.startsWith('scrypt$')) {
    void hashPassword(password)
      .then((upgradedHash) => {
        userRecord.passwordHash = upgradedHash;
        performanceCache.set(emailCacheKey, userRecord, AUTH_USER_TTL_MS);
        usersDb.update(userRecord.id, { passwordHash: upgradedHash });
        if (isDbConnected()) {
          void getDb()
            .user.update({ where: { id: userRecord.id }, data: { passwordHash: upgradedHash } })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }

  const effectiveRole = resolveEffectiveRole(userRecord.email, userRecord.role);
  const isAdmin = effectiveRole === 'Super Admin' || effectiveRole === 'Admin';

  if (targetRole === 'admin' && !isAdmin) {
    void recordAuditLog({
      organizationId: userRecord.organizationId,
      action: 'Blocked Cross-Portal Admin Sign-In Attempt',
      actorName: userRecord.name,
      actorEmail: userRecord.email,
      target: `Admin Tab Gate (Role: ${effectiveRole})`,
      ip: extractClientIp(req),
      status: 'WARN',
    });
    throw new AppError(
      403,
      `Access denied: ${userRecord.name} (${effectiveRole}) does not have Administrator privileges. Please use the Staff login tab.`
    );
  }

  if (targetRole === 'user' && isAdmin) {
    void recordAuditLog({
      organizationId: userRecord.organizationId,
      action: 'Redirected Admin Login from Staff Portal',
      actorName: userRecord.name,
      actorEmail: userRecord.email,
      target: `Staff Tab Gate (Role: ${effectiveRole})`,
      ip: extractClientIp(req),
      status: 'INFO',
    });
    throw new AppError(
      403,
      `Access denied: ${userRecord.name} (${effectiveRole}) has Administrator privileges. Please sign in from the Admin tab.`
    );
  }

  const safeUser = { ...(stripPasswordHash(userRecord) as Record<string, any>), role: effectiveRole };
  performanceCache.set(`auth:user:id:${userRecord.id}`, safeUser, AUTH_USER_TTL_MS);

  void recordAuditLog({
    organizationId: userRecord.organizationId,
    action: `Authenticated Session Started (${effectiveRole})`,
    actorName: userRecord.name,
    actorEmail: userRecord.email,
    target: targetRole === 'admin' ? 'Admin Portal' : 'CRM Workspace',
    ip: extractClientIp(req),
    status: 'SUCCESS',
  });

  const token = signAuthToken({
    id: userRecord.id,
    email: userRecord.email,
    role: effectiveRole,
    organizationId: userRecord.organizationId,
    name: userRecord.name,
  });

  return {
    user: safeUser,
    token,
    message: `Welcome back, ${userRecord.name}! Signed in as ${effectiveRole}.`,
  };
}

export async function registerUser(
  req: Request,
  body: {
    name: string;
    email: string;
    password: string;
    role?: string;
    department?: string;
    phone?: string;
    organizationId?: string;
    selfRegister?: boolean;
  }
) {
  const { name, email, password, role, department, phone, organizationId, selfRegister } = body;
  const cleanEmail = email.trim().toLowerCase();

  let invokerAdmin: any = null;
  let invokerRole: string | null = null;
  const { token: invokerToken } = extractAuthToken(req);
  if (invokerToken && !selfRegister) {
    try {
      const decoded = jwt.verify(invokerToken, config.jwtSecret) as { id: string };
      const cachedInvoker = performanceCache.get<any>(`auth:user:id:${decoded.id}`);
      let invoker = cachedInvoker || usersDb.findById(decoded.id);
      if (!invoker && isDbConnected()) {
        invoker = await getDb().user.findUnique({ where: { id: decoded.id }, select: safeUserSelect });
      }
      if (invoker) {
        const effectiveInvokerRole = resolveEffectiveRole(invoker.email, invoker.role);
        if (effectiveInvokerRole === 'Super Admin' || effectiveInvokerRole === 'Admin') {
          invokerAdmin = { ...invoker, role: effectiveInvokerRole };
          invokerRole = effectiveInvokerRole;
        }
      }
    } catch {
      // Unauthenticated registration
    }
  }

  let existing: any = performanceCache.get(`auth:user:email:${cleanEmail}`) || usersDb.findByEmail(cleanEmail);
  let existingCount = usersDb.count();

  if (!existing && isDbConnected()) {
    if (dbWarmed) {
      existingCount = warmedUserCount;
    } else {
      const prisma = getDb();
      const [dbExisting, dbCount] = await Promise.all([
        prisma.user.findFirst({
          where: { email: { equals: cleanEmail, mode: 'insensitive' } },
          select: { id: true },
        }),
        prisma.user.count(),
      ]);
      existing = dbExisting || null;
      existingCount = dbCount;
    }
  }

  if (existing) {
    throw new AppError(409, `An account with email "${cleanEmail}" already exists.`);
  }

  if (!invokerAdmin && !config.allowPublicRegistration) {
    let requestedPublicOrg = 'org_inbox_01';
    if (organizationId) {
      const isDefaultOrg = PUBLIC_ORG_DEFAULTS.some((org) => org.id === organizationId);
      if (isDefaultOrg) {
        requestedPublicOrg = organizationId;
      } else if (isDbConnected()) {
        const foundOrg = await getDb().organization.findUnique({
          where: { id: organizationId },
          select: { id: true },
        });
        if (foundOrg) requestedPublicOrg = foundOrg.id;
      }
    }

    const requestRecord = await submitRegistrationRequest(req, {
      name,
      email: cleanEmail,
      password,
      department,
      phone,
      organizationId: requestedPublicOrg,
    });

    return {
      pendingApproval: true as const,
      request: requestRecord,
      user: null,
      token: null,
      isAdminProvision: false,
      message:
        'Your registration request has been sent to the Super Admin for approval. You can sign in once it is approved.',
    };
  }

  if (invokerAdmin && invokerRole !== 'Super Admin' && role === 'Super Admin') {
    throw new AppError(403, 'Only Super Admin users can grant Super Admin privileges.');
  }

  if (invokerAdmin && invokerRole !== 'Super Admin' && organizationId && organizationId !== invokerAdmin.organizationId) {
    throw new AppError(403, 'Admins can only create users inside their own organization.');
  }

  // Never auto-grant Admin to unauthenticated callers (even on empty DB race conditions)
  const baseRole = invokerAdmin ? role || 'Sales' : 'Sales';
  const assignedRole = resolveEffectiveRole(cleanEmail, baseRole) as Role;

  const requestedHeaderOrg =
    typeof req.headers['x-organization-id'] === 'string' && req.headers['x-organization-id'].trim()
      ? req.headers['x-organization-id'].trim()
      : undefined;

  let publicOrgId = 'org_inbox_01';
  if (!invokerAdmin && organizationId) {
    const isDefaultOrg = PUBLIC_ORG_DEFAULTS.some((org) => org.id === organizationId);
    if (isDefaultOrg) {
      publicOrgId = organizationId;
    } else if (isDbConnected()) {
      const foundOrg = await getDb().organization.findUnique({
        where: { id: organizationId },
        select: { id: true },
      });
      if (foundOrg) publicOrgId = foundOrg.id;
    }
  }

  const orgId =
    invokerRole === 'Super Admin'
      ? organizationId || requestedHeaderOrg || invokerAdmin.organizationId
      : invokerAdmin
        ? invokerAdmin.organizationId
        : publicOrgId;
  const userId = `usr_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
  const passwordHash = await hashPassword(password);

  let createdUser: any = null;
  if (isDbConnected()) {
    try {
      createdUser = await getDb().user.create({
        data: {
          id: userId,
          organizationId: orgId,
          name: name.trim(),
          email: cleanEmail,
          passwordHash,
          role: assignedRole,
          department: department || 'Sales Operations',
          phone: phone || '',
          status: 'Active',
        },
        select: safeUserSelect,
      });
      warmedUserCount += 1;
      console.log(`✅ [Prisma + PostgreSQL] New user registered: ${cleanEmail} (${assignedRole}) in "${getDatabaseName()}"`);
    } catch (dbErr: any) {
      if (dbErr?.code === 'P2002') {
        throw new AppError(409, `An account with email "${cleanEmail}" already exists.`);
      }
      throw dbErr;
    }
  } else {
    console.warn(`⚠️ [Local JSON] PostgreSQL not connected, registered to usersDb fallback: ${cleanEmail}`);
  }

  let cachedUserForEmail: Record<string, any>;
  let safeUser: any;
  if (createdUser) {
    safeUser = createdUser;
    cachedUserForEmail = { ...createdUser, passwordHash };
  } else {
    const fallbackUser = usersDb.create({
      id: userId,
      name: name.trim(),
      email: cleanEmail,
      passwordHash,
      role: assignedRole,
      department: department || 'Sales Operations',
      phone: phone || '',
      organizationId: orgId,
    });
    safeUser = usersDb.toSafeUser(fallbackUser);
    cachedUserForEmail = fallbackUser;
  }

  performanceCache.invalidatePrefix('http:auth:');
  performanceCache.invalidateOrg(safeUser.organizationId);
  performanceCache.set(`auth:user:id:${safeUser.id}`, safeUser, AUTH_USER_TTL_MS);
  performanceCache.set(`auth:user:email:${cleanEmail}`, cachedUserForEmail, AUTH_USER_TTL_MS);

  void recordAuditLog({
    organizationId: safeUser.organizationId,
    action: `Provisioned User Account (${safeUser.role})`,
    actorName: invokerAdmin?.name || safeUser.name,
    actorEmail: invokerAdmin?.email || safeUser.email,
    target: `${safeUser.name} (${safeUser.email})`,
    ip: extractClientIp(req),
    status: 'SUCCESS',
  });

  const token = signAuthToken({
    id: safeUser.id,
    email: safeUser.email,
    role: safeUser.role,
    organizationId: safeUser.organizationId,
    name: safeUser.name,
  });

  return {
    pendingApproval: false as const,
    request: null,
    user: safeUser,
    token,
    isAdminProvision: Boolean(invokerAdmin),
    message: 'Account created successfully with strong credentials!',
  };
}

export async function listTeamUsers(orgIdInput: string | undefined, query: Record<string, unknown>) {
  const orgId = orgIdInput || 'org_inbox_01';
  const orgWhere = getOrgWhere(orgId);
  const pagination = parsePaginationParams(query);
  let userList: any[] = [];
  let totalCount: number | null = null;

  if (isDbConnected()) {
    if (pagination.hasPagination) {
      const [dbTotal, dbRows] = await Promise.all([
        getDb().user.count({ where: { organizationId: orgWhere } }),
        getDb().user.findMany({
          where: { organizationId: orgWhere },
          select: safeUserSelect,
          orderBy: { createdAt: 'desc' },
          ...pagination.prismaArgs,
        }),
      ]);
      totalCount = dbTotal;
      userList = dbRows;
    } else {
      userList = await getDb().user.findMany({
        where: { organizationId: orgWhere },
        select: safeUserSelect,
        orderBy: { createdAt: 'desc' },
      });
    }
  }

  if (userList.length === 0 && totalCount === null) {
    const allLocal = usersDb.list(orgId);
    totalCount = allLocal.length;
    userList = pagination.hasPagination
      ? allLocal.slice(
          pagination.prismaArgs.skip || 0,
          (pagination.prismaArgs.skip || 0) + (pagination.prismaArgs.take || allLocal.length)
        )
      : allLocal;
  }

  const normalizedUsers = userList.map((u) => ({
    ...u,
    role: resolveEffectiveRole(u.email, u.role),
  }));

  return {
    data: normalizedUsers,
    meta: pagination.hasPagination
      ? pagination.buildMeta(totalCount ?? normalizedUsers.length, normalizedUsers.length)
      : { total: normalizedUsers.length },
  };
}

async function findUserAcrossStores(userId: string) {
  let existingUser: any = null;
  if (isDbConnected()) {
    existingUser = await getDb().user.findUnique({ where: { id: userId }, select: safeUserSelect });
  }
  if (!existingUser) {
    const localUser = usersDb.findById(userId);
    if (localUser) existingUser = usersDb.toSafeUser(localUser);
  }
  return existingUser;
}

function clearUserAuthCaches(userId: string, email: string | undefined, organizationId: string) {
  performanceCache.delete(`auth:user:id:${userId}`);
  if (email) {
    performanceCache.delete(`auth:user:email:${String(email).toLowerCase()}`);
  }
  performanceCache.invalidatePrefix('http:auth:');
  performanceCache.invalidateOrg(organizationId);
}

export async function updateUserAccess(
  req: Request,
  actor: { id?: string; name?: string; email?: string; role?: string; organizationId?: string } | undefined,
  targetUserIdRaw: string,
  body: { role?: string; status?: string }
) {
  const targetUserId = String(targetUserIdRaw || '').trim();
  const { role: requestedRole, status: requestedStatus } = body || {};

  if (!targetUserId) throw new AppError(400, 'User ID is required.');

  const validRoles = new Set([
    'Super Admin',
    'Admin',
    'Manager',
    'Sales',
    'Support Executive',
    'Marketing Executive',
    'Viewer',
  ]);
  if (requestedRole !== undefined && !validRoles.has(requestedRole)) {
    throw new AppError(400, `Invalid role "${requestedRole}".`);
  }

  const validStatuses = new Set(['Active', 'Inactive']);
  if (requestedStatus !== undefined && !validStatuses.has(requestedStatus)) {
    throw new AppError(400, `Invalid status "${requestedStatus}".`);
  }

  if (requestedRole === undefined && requestedStatus === undefined) {
    throw new AppError(400, 'No valid role or status updates supplied.');
  }

  const existingUser = await findUserAcrossStores(targetUserId);
  if (!existingUser) throw new AppError(404, 'User not found.');

  const invokerRole = actor?.role || 'Viewer';
  const invokerOrgId = actor?.organizationId || 'org_inbox_01';

  if (invokerRole !== 'Super Admin' && existingUser.organizationId !== invokerOrgId) {
    throw new AppError(403, 'Admins can only modify users within their own organization.');
  }

  const currentEffectiveRole = resolveEffectiveRole(existingUser.email, existingUser.role);
  if (invokerRole !== 'Super Admin' && (currentEffectiveRole === 'Super Admin' || requestedRole === 'Super Admin')) {
    throw new AppError(403, 'Only Super Admin users can assign or modify Super Admin privileges.');
  }

  if (requestedRole !== undefined) {
    if (isSuperAdminEmail(existingUser.email) && requestedRole !== 'Super Admin') {
      throw new AppError(400, `${existingUser.email} is configured in SUPER_ADMIN_EMAILS (.env) and cannot be downgraded.`);
    }
    if (requestedRole === 'Super Admin' && !isSuperAdminEmail(existingUser.email)) {
      throw new AppError(400, `To promote ${existingUser.email} to Super Admin, add their email to SUPER_ADMIN_EMAILS in .env.`);
    }
  }

  if (requestedStatus === 'Inactive' && existingUser.id === actor?.id) {
    throw new AppError(400, 'You cannot deactivate your own active session account.');
  }

  const updates: Record<string, any> = {};
  if (requestedRole !== undefined) updates.role = requestedRole;
  if (requestedStatus !== undefined) updates.status = requestedStatus;

  let updatedUser: any = null;
  if (isDbConnected()) {
    updatedUser = await getDb().user.update({
      where: { id: targetUserId },
      data: updates,
      select: safeUserSelect,
    });
  }

  const localUpdated = usersDb.update(targetUserId, updates);
  const finalUser = updatedUser || (localUpdated ? usersDb.toSafeUser(localUserOrFallback(localUpdated)) : { ...existingUser, ...updates });
  const normalized = {
    ...finalUser,
    role: resolveEffectiveRole(finalUser.email, finalUser.role),
  };

  clearUserAuthCaches(targetUserId, normalized.email, normalized.organizationId);
  await revokeUserSessions(targetUserId);

  const changeParts: string[] = [];
  if (requestedRole !== undefined) changeParts.push(`Role -> ${normalized.role}`);
  if (requestedStatus !== undefined) changeParts.push(`Status -> ${normalized.status}`);

  void recordAuditLog({
    organizationId: normalized.organizationId,
    action: `Modified Employee Access (${changeParts.join(', ')})`,
    actorName: actor?.name || 'Administrator',
    actorEmail: actor?.email,
    target: `${normalized.name} (${normalized.email})`,
    ip: extractClientIp(req),
    status: normalized.status === 'Inactive' ? 'WARN' : 'SUCCESS',
  });

  return normalized;
}

function localUserOrFallback<T>(user: T): T {
  return user;
}

export async function deleteUserAccount(
  actor: { id?: string; name?: string; email?: string; role?: string; organizationId?: string } | undefined,
  targetUserIdRaw: string,
  req?: Request
) {
  const targetUserId = String(targetUserIdRaw || '').trim();
  if (!targetUserId) throw new AppError(400, 'User ID is required.');
  if (targetUserId === actor?.id) {
    throw new AppError(400, 'You cannot delete your own active session account.');
  }

  const existingUser = await findUserAcrossStores(targetUserId);
  if (!existingUser) throw new AppError(404, 'User not found.');

  const invokerRole = actor?.role || 'Viewer';
  const invokerOrgId = actor?.organizationId || 'org_inbox_01';

  if (invokerRole !== 'Super Admin' && existingUser.organizationId !== invokerOrgId) {
    throw new AppError(403, 'Admins can only delete users within their own organization.');
  }

  const effectiveRole = resolveEffectiveRole(existingUser.email, existingUser.role);
  if (effectiveRole === 'Super Admin' || isSuperAdminEmail(existingUser.email)) {
    throw new AppError(403, 'Super Admin accounts cannot be deleted.');
  }

  if (isDbConnected()) {
    await getDb().user.deleteMany({ where: { id: targetUserId } });
    if (warmedUserCount > 0) warmedUserCount -= 1;
  }

  usersDb.remove(targetUserId);
  clearUserAuthCaches(targetUserId, existingUser.email, existingUser.organizationId);
  await revokeUserSessions(targetUserId);

  void recordAuditLog({
    organizationId: existingUser.organizationId,
    action: `Deleted User Account (${effectiveRole})`,
    actorName: actor?.name || 'Administrator',
    actorEmail: actor?.email,
    target: `${existingUser.name} (${existingUser.email})`,
    ip: extractClientIp(req),
    status: 'WARN',
  });

  return existingUser;
}
