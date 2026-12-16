import React from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { Role } from '../../types';
import { OrganizationUser } from '../../services/settingsService';

interface AdminUsersTabProps {
  users: OrganizationUser[];
  isSuperAdmin: boolean;
  currentUserId?: string;
  onAddUserClick: () => void;
  onUpdateRole: (userId: string, role: Role) => void;
  onToggleStatus: (userId: string) => void;
  onDeleteUser?: (user: OrganizationUser) => void;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  users,
  isSuperAdmin,
  currentUserId,
  onAddUserClick,
  onUpdateRole,
  onToggleStatus,
  onDeleteUser,
}) => (
  <div className="space-y-4">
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
