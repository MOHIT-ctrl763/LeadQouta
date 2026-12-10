import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { FormInput, RoleBadge, StatusBadge } from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getDemoAccounts, type DemoAccountInfo } from '../../services/api';

export function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountInfo[]>([]);

  const rawFrom = (location.state as { from?: { pathname?: string } } | null)?.from
    ?.pathname;
  const redirectTo =
    rawFrom && rawFrom !== '/' && rawFrom !== '/login' ? rawFrom : '/dashboard';

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    let active = true;
    void getDemoAccounts().then((accounts) => {
      if (active) setDemoAccounts(accounts);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signedInUser = await login(trimmedEmail, password);
      success('Welcome back', `Signed in as ${signedInUser.fullName}.`);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to sign in. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectDemoAccount = (account: DemoAccountInfo) => {
    setEmail(account.email);
    setPassword('demo123');
    setErrorMessage('');
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl">
        {/* Brand Header */}
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-sm font-bold tracking-tight text-white">
            LQ
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              LeadQuote
            </h1>
            <p className="text-xs text-slate-500">
              B2B Lead & Quotation Management System
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Login Form Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5">
            <div className="mb-6">
              <h2 className="text-lg font-semibold text-slate-900">
                Sign in to your account
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter your work email and password to access your workspace.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <FormInput
                  label="Work Email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  placeholder="name@leadquote.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="login-password"
                  className="text-sm font-medium text-slate-700"
                >
                  Password<span className="ml-0.5 text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    required
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition-colors hover:text-slate-600"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
                {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Inactive user accounts are blocked from signing in.</span>
              </div>
            </div>
          </section>

          {/* Compact Demo Logins Reference Box */}
          <aside
            aria-label="Demo login credentials"
            className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Demo Accounts
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Select any role to auto-fill credentials. Default password:{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-800">
                    demo123
                  </code>
                </p>
              </div>
            </div>

            <div className="mt-3 divide-y divide-slate-100">
              {demoAccounts.map((account) => {
                const isSelected =
                  email.trim().toLowerCase() === account.email.toLowerCase();
                return (
                  <div
                    key={account.email}
                    className={`flex flex-wrap items-center justify-between gap-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-brand-50/50 -mx-2 rounded-lg px-2' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {account.fullName}
                        </span>
                        <RoleBadge role={account.role} />
                        {account.status === 'Inactive' && (
                          <StatusBadge status="Inactive" />
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Mail className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          {account.email}
                        </span>
                        {account.managerName && account.role === 'SALES_EXECUTIVE' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Reports to {account.managerName}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectDemoAccount(account)}
                      aria-label={`Fill login for ${account.fullName}`}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'border-brand-700 bg-brand-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-brand-700 hover:bg-brand-50 hover:text-brand-700'
                      }`}
                    >
                      {isSelected ? 'Filled' : 'Use Login'}
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
