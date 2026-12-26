import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentMeta } from '../hooks/useDocumentMeta';
import { authService } from '../services/authService';
import { DEFAULT_ORGANIZATIONS as MOCK_ORGANIZATIONS } from '../constants/crmDefaults';
import { LanguageSelector } from '../components/common/LanguageSelector';
import { InboxLogo } from '../components/common/InboxLogo';
import {
  LoginRegisterFields,
  PASSWORD_VALIDATION_RULES,
} from '../components/auth/LoginRegisterFields';
import { LoginSignInFields } from '../components/auth/LoginSignInFields';
import { pageLoaders } from '../utils/routePrefetch';
import { hasMultipleSpaces, hasWhitespace } from '../utils/inputSanitizers';
import {
  ShieldCheck,
  UserCheck,
  UserPlus,
  Sun,
  Moon,
  AlertCircle,
} from 'lucide-react';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const { login, register, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();

  useDocumentMeta({
    title: 'Inbox Sales CRM | Enterprise Revenue Platform',
    description:
      'Enterprise B2B Sales CRM by Inbox Infotech Pvt. Ltd. for leads, contacts, companies, deals, tickets, reports, and AI revenue intelligence.',
    robots: 'index, follow',
    canonical: 'https://crm.inbox-infotech.com/login',
  });

  const [activeTab, setActiveTab] = useState<'user' | 'admin' | 'register'>('user');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [approvalBanner, setApprovalBanner] = useState<string | null>(null);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regDepartment, setRegDepartment] = useState<string>('Sales');
  const [regOrgId, setRegOrgId] = useState<string>(MOCK_ORGANIZATIONS[0]?.id || 'org_inbox_01');
  const [publicOrgs, setPublicOrgs] = useState<Array<{ id: string; name: string; industry: string }>>(
    () => MOCK_ORGANIZATIONS.map(({ id, name, industry }) => ({ id, name, industry }))
  );

  const passwordRuleResults = useMemo(
    () => PASSWORD_VALIDATION_RULES.map((rule) => ({ ...rule, passed: rule.test(regPassword) })),
    [regPassword]
  );
  const isRegPasswordValid = passwordRuleResults.every((rule) => rule.passed);

  React.useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
      return;
    }
    let mounted = true;
    void authService.getPublicOrganizations().then((orgs) => {
      if (mounted && orgs.length > 0) {
        setPublicOrgs(orgs);
        setRegOrgId((prev) => (orgs.some((o) => o.id === prev) ? prev : orgs[0].id));
      }
    });
    const timer = setTimeout(() => {
      void pageLoaders.dashboard().catch(() => {});
    }, 250);
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [isAuthenticated, navigate]);

  const handleTabChange = (tab: 'user' | 'admin' | 'register') => {
    setActiveTab(tab);
    setErrorMessage(null);
    setApprovalBanner(null);
    setEmail('');
    setPassword('');
    setShowPassword(false);
  };

  const failWithToast = (msg: string) => {
    setErrorMessage(msg);
    showToast(msg, 'error');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (activeTab === 'register') {
      const trimmedName = regName.trim();
      const trimmedEmail = regEmail.trim();

      if (!trimmedName) return failWithToast('Please enter your full name');
      if (hasMultipleSpaces(regName)) {
        return failWithToast('Full name cannot contain multiple consecutive spaces');
      }
      if (!trimmedEmail || hasWhitespace(trimmedEmail)) {
        return failWithToast(
          trimmedEmail ? 'Email address cannot contain spaces' : 'Please enter your work email address'
        );
      }
      if (!regPassword) return failWithToast('Please enter a password');
      if (hasWhitespace(regPassword)) return failWithToast('Password cannot contain spaces');

      const failedRule = passwordRuleResults.find((rule) => !rule.passed);
      if (failedRule) {
        return failWithToast(`Password requirement not met: ${failedRule.label}`);
      }

      setIsLoading(true);
      try {
        const res = await register({
          name: trimmedName,
          email: trimmedEmail,
          password: regPassword,
          department: regDepartment || 'Sales',
          organizationId: regOrgId || 'org_inbox_01',
          selfRegister: true,
        });

        if (res.success && res.pendingApproval) {
          setErrorMessage(null);
          const msg =
            res.message ||
            'Your registration request has been sent to the Super Admin for approval. You can sign in once it is approved.';
          setApprovalBanner(msg);
          setRegName('');
          setRegEmail('');
          setRegPassword('');
          showToast('Registration request sent for Super Admin approval!', 'success');
        } else if (res.success) {
          setErrorMessage(null);
          setApprovalBanner(null);
          showToast(`Account created successfully! Welcome, ${trimmedName}!`, 'success');
          navigate('/dashboard');
        } else {
          failWithToast(res.message || 'Registration failed.');
        }
      } catch (err: any) {
        failWithToast(err.message || 'An unexpected error occurred during account registration.');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      return failWithToast(t('login.email_required', 'Please enter your work email address'));
    }
    if (hasWhitespace(trimmedEmail)) return failWithToast('Email address cannot contain spaces');
    if (!password) {
      return failWithToast(t('login.pass_required', 'Please enter your password'));
    }
    if (hasWhitespace(password)) return failWithToast('Password cannot contain spaces');

    setIsLoading(true);
    try {
      const res = await login(trimmedEmail, password, activeTab);
      if (res.success) {
        setErrorMessage(null);
        showToast(t('login.success', 'Login successful! Welcome to Inbox Sales CRM.'), 'success');
        navigate('/dashboard');
      } else {
        failWithToast(
          res.message || t('login.invalid', 'Invalid email or password. Please verify your credentials.')
        );
      }
    } catch {
      failWithToast(t('login.auth_failed', 'An unexpected error occurred during authentication.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-dvh w-full flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      <header className="w-full px-4 sm:px-6 xl:px-8 py-4 flex items-center justify-between max-w-[2400px] mx-auto">
        <div className="flex items-center gap-3">
          <InboxLogo size="md" crmBadge={true} />
        </div>

        <div className="flex items-center gap-3">
          <LanguageSelector />
          <button
            type="button"
            onClick={toggleTheme}
            id="theme-toggle-login"
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shadow-xs"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl p-8 sm:p-10 shadow-xl shadow-slate-200/40 dark:shadow-black/40 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-orange-500 via-emerald-500 to-blue-600" />

            <div className="text-center mb-7">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700 shadow-md mb-4 relative group">
                <InboxLogo size="lg" showText={false} />
                <span
                  className={`absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border shadow-xs ${
                    activeTab === 'admin'
                      ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                      : activeTab === 'register'
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                  }`}
                >
                  {activeTab === 'admin'
                    ? t('login.admin_tab', 'Admin')
                    : activeTab === 'register'
                    ? 'Register'
                    : t('login.staff_tab', 'Staff')}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {activeTab === 'admin'
                  ? t('login.admin_portal', 'Administrator Portal')
                  : activeTab === 'register'
                  ? 'Create New Account'
                  : t('login.employee_workspace', 'Employee Workspace')}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                {activeTab === 'register'
                  ? 'Register a new workspace account to get started'
                  : t('login.subtitle', 'Sign in to access your Inbox Infotech CRM instance')}
              </p>
            </div>

            <div className="grid grid-cols-3 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 mb-6 border border-slate-200/70 dark:border-slate-700/60">
              <button
                type="button"
                id="login-tab-admin"
                onClick={() => handleTabChange('admin')}
                className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'admin'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/60 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('login.admin_tab', 'Admin')}</span>
              </button>
              <button
                type="button"
                id="login-tab-user"
                onClick={() => handleTabChange('user')}
                className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'user'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm border border-slate-200/60 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('login.staff_tab', 'Staff')}</span>
              </button>
              <button
                type="button"
                id="login-tab-register"
                onClick={() => handleTabChange('register')}
                className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'register'
                    ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm border border-slate-200/60 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Register</span>
              </button>
            </div>

            <AnimatePresence>
              {errorMessage && (
                <motion.div
                  id="login-error-banner"
                  role="alert"
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="mb-5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2.5 shadow-xs"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <div className="flex-1">
                    <p className="font-semibold text-rose-900 dark:text-rose-100">
                      {t('login.auth_failed', 'Authentication Failed')}
                    </p>
                    <p className="mt-0.5 opacity-90 leading-relaxed">{errorMessage}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {approvalBanner && (
              <div
                role="status"
                className="mb-5 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/80 text-xs text-emerald-800 dark:text-emerald-200 space-y-1"
              >
                <div className="font-bold">Request Sent for Approval</div>
                <p className="leading-relaxed">{approvalBanner}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {activeTab === 'register' ? (
                <LoginRegisterFields
                  regName={regName}
                  regEmail={regEmail}
                  regPassword={regPassword}
                  regOrgId={regOrgId}
                  regDepartment={regDepartment}
                  publicOrgs={publicOrgs}
                  passwordRuleResults={passwordRuleResults}
                  isRegPasswordValid={isRegPasswordValid}
                  showPassword={showPassword}
                  isLoading={isLoading}
                  onNameChange={(val) => {
                    setRegName(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onEmailChange={(val) => {
                    setRegEmail(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onPasswordChange={(val) => {
                    setRegPassword(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onOrgChange={setRegOrgId}
                  onDepartmentChange={setRegDepartment}
                  onTogglePassword={() => setShowPassword((prev) => !prev)}
                  onSwitchToLogin={() => handleTabChange('admin')}
                />
              ) : (
                <LoginSignInFields
                  activeTab={activeTab}
                  email={email}
                  password={password}
                  showPassword={showPassword}
                  rememberMe={rememberMe}
                  isLoading={isLoading}
                  onEmailChange={(val) => {
                    setEmail(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onPasswordChange={(val) => {
                    setPassword(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  onTogglePassword={() => setShowPassword((prev) => !prev)}
                  onRememberMeChange={setRememberMe}
                  onForgotPassword={() =>
                    showToast('Please contact your workspace administrator to reset your password.', 'info')
                  }
                  onSwitchToRegister={() => handleTabChange('register')}
                />
              )}
            </form>
          </div>
        </motion.div>
      </main>

      <footer className="w-full py-4 text-center text-xs text-slate-500 dark:text-slate-400">
        © {new Date().getFullYear()} Inbox Infotech Pvt. Ltd. •{' '}
        {t('login.rights_reserved', 'All Rights Reserved • Enterprise CRM Solution')}
      </footer>
    </div>
  );
};
