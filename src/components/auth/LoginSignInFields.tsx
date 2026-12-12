import React from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Lock, Mail, UserPlus } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { stripWhitespace } from '../../utils/inputSanitizers';

interface LoginSignInFieldsProps {
  activeTab: 'user' | 'admin';
  email: string;
  password: string;
  showPassword: boolean;
  rememberMe: boolean;
  isLoading: boolean;
  onEmailChange: (val: string) => void;
  onPasswordChange: (val: string) => void;
  onTogglePassword: () => void;
  onRememberMeChange: (val: boolean) => void;
  onForgotPassword: () => void;
  onSwitchToRegister: () => void;
}

/**
 * Administrator / Employee email & password authentication form fields.
 */
export const LoginSignInFields: React.FC<LoginSignInFieldsProps> = ({
  activeTab,
  email,
  password,
  showPassword,
  rememberMe,
  isLoading,
  onEmailChange,
  onPasswordChange,
  onTogglePassword,
  onRememberMeChange,
  onForgotPassword,
  onSwitchToRegister,
}) => {
  const { t } = useLanguage();

  return (
    <>
      <div>
        <label
          htmlFor="login-email-input"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
        >
          {t('login.work_email', 'Work Email')}
        </label>
        <div className="relative">
          <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="email"
            id="login-email-input"
            value={email}
            onKeyDown={(e) => {
              if (e.key === ' ') e.preventDefault();
            }}
            onChange={(e) => onEmailChange(stripWhitespace(e.target.value))}
            required
            placeholder="name@inboxinfotech.com"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all text-sm"
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="login-password-input"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider"
          >
            {t('login.password', 'Password')}
          </label>
          <button
            type="button"
            onClick={onForgotPassword}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
          >
            {t('login.forgot_password', 'Forgot password?')}
          </button>
        </div>
        <div className="relative">
          <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type={showPassword ? 'text' : 'password'}
            id="login-password-input"
            autoComplete="current-password"
            value={password}
            onKeyDown={(e) => {
              if (e.key === ' ') e.preventDefault();
            }}
            onChange={(e) => onPasswordChange(stripWhitespace(e.target.value))}
            required
            placeholder={t('login.enter_password', 'Enter password')}
            className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all text-sm"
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
      </div>

      <div className="flex items-center justify-between pt-1">
        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-600 dark:text-slate-400 select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => onRememberMeChange(e.target.checked)}
            className="w-4 h-4 rounded-sm border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
          />
          <span>{t('login.remember_me', 'Remember this device')}</span>
        </label>
        <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> {t('login.tls_encrypted', '256-bit TLS Encrypted')}
        </span>
      </div>

      <button
        type="submit"
        id="login-submit-btn"
        disabled={isLoading}
        className="w-full mt-2 py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold text-sm shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-70 cursor-pointer"
      >
        {isLoading ? (
          <span className="inline-block w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
        ) : (
          <>
            <span>
              {t('login.sign_in_as', `Sign in as ${activeTab === 'admin' ? 'Administrator' : 'Employee'}`, {
                role: activeTab === 'admin' ? t('role.Admin', 'Administrator') : t('role.Sales', 'Employee'),
              })}
            </span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </>
        )}
      </button>

      <div className="text-center pt-2">
        <button
          type="button"
          onClick={onSwitchToRegister}
          className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium inline-flex items-center gap-1"
        >
          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
          Don't have an account yet? Register here
        </button>
      </div>
    </>
  );
};
