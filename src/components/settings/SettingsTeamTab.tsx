import React from 'react';
import { Plus } from 'lucide-react';
import { OrganizationUser } from '../../services/settingsService';
import { Avatar } from '../common/Avatar';

interface SettingsTeamTabProps {
  users: OrganizationUser[];
  onInviteClick: () => void;
}

export const SettingsTeamTab: React.FC<SettingsTeamTabProps> = ({ users, onInviteClick }) => (
  <div className="space-y-4">
    <div className="flex items-center justify-between">
      <div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Authorized Users &amp; Roles
        </h2>
        <p className="text-xs text-slate-500">
          Manage user access permissions across Super Admin, Admin, Manager, and Sales roles.
        </p>
      </div>
      <button
        type="button"
        onClick={onInviteClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Invite Member</span>
      </button>
    </div>

    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-500 uppercase font-semibold">
            <th className="py-3 px-4">User</th>
            <th className="py-3 px-4">Email</th>
            <th className="py-3 px-4">Assigned Role</th>
            <th className="py-3 px-4">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {users.map((u) => (
            <tr key={u.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50">
              <td className="py-3 px-4 flex items-center gap-2">
                <Avatar name={u.name} size="xs" />
                <span className="font-semibold text-slate-900 dark:text-white">{u.name}</span>
              </td>
              <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">{u.email}</td>
              <td className="py-3 px-4">
                <span className="font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                  {u.role}
                </span>
              </td>
              <td className="py-3 px-4">
                <span className="text-emerald-600 font-semibold">{u.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);
