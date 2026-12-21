import { Role } from '../db/usersDb';
import { AppError } from './httpHelpers';

const ORG_WIDE_ROLES = new Set<Role>(['Super Admin', 'Admin', 'Manager']);

export function hasOrgWideWriteAccess(role?: Role | string): boolean {
  return Boolean(role && ORG_WIDE_ROLES.has(role as Role));
}

/**
 * Enforces row-level ownership for non-manager/non-admin roles (e.g., Sales, Marketing Executive).
 * Super Admin, Admin, and Manager may manage all records inside their organization.
 */
export function assertRecordOwnership(
  actor: { id?: string; role?: Role | string } | undefined,
  recordOwnerId: string | null | undefined,
  entityLabel: string
): void {
  if (!actor) {
    throw new AppError(401, 'Authentication required.');
  }
  if (hasOrgWideWriteAccess(actor.role)) {
    return;
  }
  if (!recordOwnerId || recordOwnerId !== actor.id) {
    throw new AppError(
      403,
      `Forbidden: You can only modify ${entityLabel} records assigned to your account.`
    );
  }
}

/**
 * Prevents non-manager/non-admin users from reassigning ownership of a record to another user.
 */
export function assertOwnerReassignmentAllowed(
  actor: { id?: string; role?: Role | string } | undefined,
  requestedOwnerId: string | null | undefined,
  currentOwnerId: string | null | undefined,
  entityLabel: string
): void {
  if (!requestedOwnerId || hasOrgWideWriteAccess(actor?.role)) {
    return;
  }
  if (requestedOwnerId !== currentOwnerId && requestedOwnerId !== actor?.id) {
    throw new AppError(
      403,
      `Forbidden: Only Managers or Administrators can reassign ${entityLabel} ownership.`
    );
  }
}
