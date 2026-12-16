import React, { useState } from 'react';
import { Role } from '../../types';
import { authService } from '../../services/authService';
import { OrganizationUser } from '../../services/settingsService';
import { useToast } from '../../context/ToastContext';
import { collapseMultipleSpaces, hasMultipleSpaces, hasWhitespace, stripWhitespace } from '../../utils/inputSanitizers';
import { Modal } from '../common/Modal';
import { FormModalFooter } from '../common/FormModalFooter';

interface InviteUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  submittingLabel?: string;
  allowSuperAdmin?: boolean;
  organizationId?: string;
  department?: string;
  onUserCreated: (user: OrganizationUser) => void;
}

export const InviteUserModal: React.FC<InviteUserModalProps> = ({
  isOpen,
  onClose,
  title = 'Invite Team Member',
  subtitle = 'Grant role-based access privileges to staff.',
  submitLabel = 'Send Invitation',
  submittingLabel = 'Sending...',
  allowSuperAdmin = true,
  organizationId,
  department = 'Sales',
  onUserCreated,
}) => {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('Sales');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = () => {
    setName('');
    setEmail('');
    setPassword('');
    setRole('Sales');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password) {
      showToast('Please fill out name, email, and password', 'error');
      return;
    }
    if (hasMultipleSpaces(name)) {
      showToast('Name cannot contain multiple consecutive spaces', 'error');
      return;
    }
    if (hasWhitespace(email.trim())) {
      showToast('Email cannot contain spaces', 'error');
      return;
    }
    if (hasWhitespace(password)) {
      showToast('Password cannot contain spaces', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authService.register(
        {
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          department,
          ...(organizationId ? { organizationId } : {}),
        },
        { autoLogin: false }
      );

      if (res.success && res.data) {
        onUserCreated({
          id: res.data.id,
          name: res.data.name,
          email: res.data.email,
          role: res.data.role,
          status: 'Active',
        });
        resetForm();
        onClose();
      } else {
        showToast(res.message || 'Failed to register user.', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Error communicating with database.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} subtitle={subtitle}>
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label htmlFor="invite-user-name" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
            Full Name *
          </label>
          <input
            id="invite-user-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(collapseMultipleSpaces(e.target.value))}
            placeholder="e.g. Rahul Verma"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label htmlFor="invite-user-email" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
            Corporate Email *
          </label>
          <input
            id="invite-user-email"
            type="email"
            required
            value={email}
            onKeyDown={(e) => {
              if (e.key === ' ') e.preventDefault();
            }}
            onChange={(e) => setEmail(stripWhitespace(e.target.value))}
            placeholder="name@company.com"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label htmlFor="invite-user-password" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
            Password (Min 8 chars, 1 Upper, 1 Lower, 1 Num, 1 Symbol) *
          </label>
          <input
            id="invite-user-password"
            type="text"
            required
            value={password}
            onKeyDown={(e) => {
              if (e.key === ' ') e.preventDefault();
            }}
            onChange={(e) => setPassword(stripWhitespace(e.target.value))}
            placeholder="Enter strong password"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono"
          />
        </div>

        <div>
          <label htmlFor="invite-user-role" className="block font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
            System Role
          </label>
          <select
            id="invite-user-role"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          >
            <option value="Sales">Sales Executive</option>
            <option value="Support Executive">Support Executive</option>
            <option value="Marketing Executive">Marketing Executive</option>
            <option value="Manager">Sales Manager</option>
            <option value="Admin">Operations Admin</option>
            {allowSuperAdmin && <option value="Super Admin">Super Admin</option>}
            <option value="Viewer">Auditor / Viewer</option>
          </select>
        </div>

        <FormModalFooter
          onCancel={onClose}
          submitLabel={submitLabel}
          submittingLabel={submittingLabel}
          submitting={isSubmitting}
        />
      </form>
    </Modal>
  );
};
