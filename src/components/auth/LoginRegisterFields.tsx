import React from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { collapseMultipleSpaces, stripWhitespace } from '../../utils/inputSanitizers';

export const DEPARTMENT_OPTIONS = [
  'Sales',
  'Sales Operations',
  'Business Development',
  'Account Management',
  'Customer Success',
  'Marketing',
  'Product & Engineering',
  'Finance & Billing',
  'IT / Systems',
  'Executive Management',
] as const;

export const PASSWORD_VALIDATION_RULES: ReadonlyArray<{
  id: string;
  label: string;
  test: (val: string) => boolean;
}> = [
  { id: 'length', label: 'At least 8 characters', test: (v) => v.length >= 8 },
  { id: 'upper', label: '1 uppercase letter (A-Z)', test: (v) => /[A-Z]/.test(v) },
  { id: 'lower', label: '1 lowercase letter (a-z)', test: (v) => /[a-z]/.test(v) },
  { id: 'digit', label: '1 number (0-9)', test: (v) => /\d/.test(v) },
  {
    id: 'symbol',
    label: '1 special symbol (!@#$...)',
    test: (v) => /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(v),
  },
  { id: 'nospace', label: 'No spaces', test: (v) => v.length > 0 && !/\s/.test(v) },
];

interface LoginRegisterFieldsProps {
  regName: string;
  regEmail: string;
  regPassword: string;
  regOrgId: string;
  regDepartment: string;
  publicOrgs: Array<{ id: string; name: string; industry: string }>;
  passwordRuleResults: Array<{ id: string; label: string; passed: boolean }>;
  isRegPasswordValid: boolean;
  showPassword: boolean;
  isLoading: boolean;
  onNameChange: (val: string) => void;
  onEmailChange: (val: string) => void;
  onPasswordChange: (val: string) => void;
  onOrgChange: (val: string) => void;
  onDepartmentChange: (val: string) => void;
  onTogglePassword: () => void;
  onSwitchToLogin: () => void;
}

/**
 * Staff self-registration fields with workspace selector, department dropdown, and live password strength checklist.
 */
export const LoginRegisterFields: React.FC<LoginRegisterFieldsProps> = ({
  regName,
  regEmail,
  regPassword,
  regOrgId,
  regDepartment,
  publicOrgs,
  passwordRuleResults,
  isRegPasswordValid,
  showPassword,
  isLoading,
  onNameChange,
  onEmailChange,
  onPasswordChange,
  onOrgChange,
  onDepartmentChange,
  onTogglePassword,
  onSwitchToLogin,
}) => (
  <>
    <div>
      <label
        htmlFor="register-name-input"
        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
      >
        Full Name *
      </label>
      <div className="relative">
        <UserIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="text"
          id="register-name-input"
          value={regName}
          onChange={(e) => onNameChange(collapseMultipleSpaces(e.target.value))}
          required
          placeholder="e.g. Shalini Nair"
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all text-sm"
        />
      </div>
    </div>

    <div>
      <label
        htmlFor="register-email-input"
        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
      >
        Work Email *
      </label>
      <div className="relative">
        <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="email"
          id="register-email-input"
          value={regEmail}
          onKeyDown={(e) => {
            if (e.key === ' ') e.preventDefault();
          }}
          onChange={(e) => onEmailChange(stripWhitespace(e.target.value))}
          required
          placeholder="shalini@inboxinfotech.com"
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all text-sm"
        />
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label
          htmlFor="register-org-select"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
        >
          Organization *
        </label>
        <div className="relative">
          <Building2
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            aria-hidden="true"
          />
          <select
            id="register-org-select"
            value={regOrgId}
            onChange={(e) => onOrgChange(e.target.value)}
            required
            className="w-full appearance-none pl-10 pr-8 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all text-sm cursor-pointer"
          >
            {publicOrgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
          <ChevronDown
            className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            aria-hidden="true"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="register-dept-select"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
        >
          Department
        </label>
        <div className="relative">
          <Briefcase
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            aria-hidden="true"
          />
          <select
            id="register-dept-select"
            value={regDepartment}
            onChange={(e) => onDepartmentChange(e.target.value)}
            className="w-full appearance-none pl-10 pr-8 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all text-sm cursor-pointer"
          >
            {DEPARTMENT_OPTIONS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
          <ChevronDown
            className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>

    <div>
      <label
        htmlFor="register-password-input"
        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
      >
        Password *
      </label>
      <div className="relative">
        <Lock
          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type={showPassword ? 'text' : 'password'}
          id="register-password-input"
          autoComplete="new-password"
          value={regPassword}
          onKeyDown={(e) => {
            if (e.key === ' ') e.preventDefault();
          }}
          onChange={(e) => onPasswordChange(stripWhitespace(e.target.value))}
          required
          aria-invalid={regPassword.length > 0 && !isRegPasswordValid}
          placeholder="e.g. Welcome@2026!"
          className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all text-sm font-mono"
        />
        <button
          type="button"
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          onClick={onTogglePassword}
          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
        </button>
      </div>
      <div
        id="register-password-checklist"
        className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]"
      >
        {passwordRuleResults.map((rule) => (
          <div
            key={rule.id}
            className={`flex items-center gap-1.5 transition-colors ${
              rule.passed
                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Check className={`w-3 h-3 shrink-0 ${rule.passed ? 'opacity-100' : 'opacity-30'}`} aria-hidden="true" />
            <span>{rule.label}</span>
          </div>
        ))}
      </div>
    </div>

    <button
      type="submit"
      id="register-submit-btn"
      disabled={isLoading}
      className="w-full mt-2 py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-semibold text-sm shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-70 cursor-pointer"
    >
      {isLoading ? (
        <span className="inline-block w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      ) : (
        <>
          <span>Create Account & Sign In</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </>
      )}
    </button>

    <div className="text-center pt-2">
      <button
        type="button"
        onClick={onSwitchToLogin}
        className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
      >
        Already have an account? Sign in here
      </button>
    </div>
  </>
);
