import React, { useState } from 'react';
import { Check, Clock, Trash2, UserPlus, X } from 'lucide-react';
import { RegistrationRequestItem, Role } from '../../types';
import { OrganizationUser } from '../../services/settingsService';

interface AdminUsersTabProps {
  users: OrganizationUser[];
  isSuperAdmin: boolean;
  currentUserId?: string;
  registrationRequests?: RegistrationRequestItem[];
  processingRequestId?: string | null;
  onApproveRequest?: (requestId: string, role: Role) => void;
  onRejectRequest?: (requestId: string) => void;
  onAddUserClick: () => void;
  onUpdateRole: (userId: string, role: Role) => void;
  onToggleStatus: (userId: string) => void;
  onDeleteUser?: (user: OrganizationUser) => void;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  users,
  isSuperAdmin,
  currentUserId,
  registrationRequests = [],
  processingRequestId = null,
  onApproveRequest,
  onRejectRequest,
  onAddUserClick,
  onUpdateRole,
  onToggleStatus,
  onDeleteUser,
}) => {
  const [selectedRoles, setSelectedRoles] = useState<Record<string, Role>>({});
  const pendingRequests = registrationRequests.filter((r) => r.status === 'Pending');

  return (
  <div className="space-y-4">
    {isSuperAdmin && pendingRequests.length > 0 && (
      <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-amber-200/80 dark:border-amber-900/50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Pending Registration Requests ({pendingRequests.length})
            </h4>
          </div>
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            Super Admin Approval Required
          </span>
        </div>
        <div className="divide-y divide-amber-200/60 dark:divide-amber-900/40 bg-white/80 dark:bg-slate-900/60">
          {pendingRequests.map((reqItem) => {
            const chosenRole: Role = selectedRoles[reqItem.id] || 'Sales';
            const busy = processingRequestId === reqItem.id;
            return (
              <div
                key={reqItem.id}
                className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">{reqItem.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {reqItem.email} • Dept: {reqItem.requestedDepartment || 'Sales'} • Org: {reqItem.organizationId}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Requested {new Date(reqItem.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Assign role for ${reqItem.name}`}
                    value={chosenRole}
                    disabled={busy}
                    onChange={(e) =>
                      setSelectedRoles((prev) => ({
                        ...prev,
                        [reqItem.id]: e.target.value as Role,
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    <option value="Admin">Admin</option>
                    <option value="Manager">Manager</option>
                    <option value="Sales">Sales</option>
                    <option value="Support Executive">Support Executive</option>
                    <option value="Marketing Executive">Marketing Executive</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onApproveRequest?.(reqItem.id, chosenRole)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{busy ? 'Working...' : 'Approve'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRejectRequest?.(reqItem.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    )}

    <div className="flex items-center justify-between">
      <div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Employees &amp; System Roles</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Grant or modify access levels across Super Admin, Admin, Manager, Sales, and Viewer.
        </p>
      </div>
      <button
        onClick={onAddUserClick}
        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
      >
        <UserPlus className="w-4 h-4" />
        <span>Add Employee</span>
      </button>
    </div>

    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-xs uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-3.5 px-4">Employee</th>
              <th className="py-3.5 px-4">Email</th>
              <th className="py-3.5 px-4">Role Assignment</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold text-xs">
                    {u.name.charAt(0)}
                  </div>
                  <div>
                    <div>{u.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">ID: {u.id}</div>
                  </div>
                </td>
                <td className="py-3 px-4 text-xs font-mono">{u.email}</td>
                <td className="py-3 px-4">
                  <select
                    aria-label={`Change role for ${u.name}`}
                    value={u.role}
                    onChange={(e) => onUpdateRole(u.id, e.target.value as Role)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="Super Admin" disabled={!isSuperAdmin}>
                      Super Admin
                    </option>
                    <option value="Admin">Admin</option>
                    <option value="Manager">Manager</option>
                    <option value="Sales">Sales</option>
                    <option value="Support Executive">Support Executive</option>
                    <option value="Marketing Executive">Marketing Executive</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                </td>
                <td className="py-3 px-4">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                      u.status === 'Active'
                        ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        u.status === 'Active' ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                    {u.status}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <div className="inline-flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleStatus(u.id)}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                      {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </button>
                    {isSuperAdmin && onDeleteUser && (() => {
                      const isSelf = u.id === currentUserId;
                      const isProtectedSuperAdmin = u.role === 'Super Admin';
                      const isDisabled = isSelf || isProtectedSuperAdmin;
                      const deleteTitle = isSelf
                        ? 'You cannot delete your own active session account'
                        : isProtectedSuperAdmin
                          ? 'Super Admin accounts cannot be deleted'
                          : `Delete ${u.name}`;

                      return (
                        <button
                          type="button"
                          onClick={() => onDeleteUser(u)}
                          disabled={isDisabled}
                          title={deleteTitle}
                          aria-label={`Delete ${u.name}`}
                          className="inline-flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:underline font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:no-underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      );
                    })()}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </div>
  );
};
