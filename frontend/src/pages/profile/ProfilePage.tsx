import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Save, UserCircle } from 'lucide-react';
import {
  FormInput,
  PageHeader,
  RoleBadge,
  StatusBadge,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { AuthUser } from '../../types';
import { formatDate, formatDateTime } from '../../utils/formatters';
import {
  validatePasswordChange,
  validateProfileEdit,
  type PasswordChangeErrors,
  type ProfileEditErrors,
} from '../../utils/validators';

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { success, error: showError } = useToast();

  // Editable profile fields (name & mobile only)
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [profileErrors, setProfileErrors] = useState<ProfileEditErrors>({});
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Reporting manager lookup
  const [manager, setManager] = useState<AuthUser | null>(null);

  // Change password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState<PasswordChangeErrors>({});
  const [passwordApiError, setPasswordApiError] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setMobile(user.mobile);
    setProfileErrors({});

    if (user.managerId) {
      let active = true;
      void api.getUser(user.managerId).then((mgr) => {
        if (active) setManager(mgr);
      });
      return () => {
        active = false;
      };
    }
    setManager(null);
  }, [user]);

  if (!user) return null;

  const isProfileDirty =
    fullName.trim() !== user.fullName || mobile.trim() !== user.mobile;

  const handleProfileSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validateProfileEdit(fullName, mobile);
    if (Object.keys(validationErrors).length > 0) {
      setProfileErrors(validationErrors);
      return;
    }

    setIsSavingProfile(true);
    try {
      await api.updateUser(user.id, {
        fullName: fullName.trim(),
        mobile: mobile.trim(),
      });
      await refreshUser();
      success('Profile updated', 'Your name and mobile number have been saved.');
    } catch (err) {
      showError(
        'Update failed',
        err instanceof Error ? err.message : 'Unable to update your profile.'
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordApiError('');

    const validationErrors = validatePasswordChange(
      currentPassword,
      newPassword,
      confirmPassword
    );
    if (Object.keys(validationErrors).length > 0) {
      setPasswordErrors(validationErrors);
      return;
    }

    setIsUpdatingPassword(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordErrors({});
      success('Password changed', 'Your account password has been updated.');
    } catch (err) {
      setPasswordApiError(
        err instanceof Error ? err.message : 'Unable to change password.'
      );
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile"
        description="View your workspace account details, update your contact info, and manage your password."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Profile' },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Account Details & Editable Name / Mobile */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <UserCircle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Account Details
                </h2>
                <p className="text-xs text-slate-500">
                  Only your full name and mobile number can be edited here.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <RoleBadge role={user.role} size="md" />
              <StatusBadge status={user.status} size="md" />
            </div>
          </div>

          {/* Read-only Metadata Grid */}
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 border-b border-slate-100 bg-slate-50/50 px-6 py-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Work Email</dt>
              <dd className="mt-1 font-mono text-sm text-slate-900">
                {user.email}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Department</dt>
              <dd className="mt-1 text-sm text-slate-900">{user.department}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Designation</dt>
              <dd className="mt-1 text-sm text-slate-900">{user.designation}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">
                Reporting Manager
              </dt>
              <dd className="mt-1 text-sm text-slate-900">
                {manager ? `${manager.fullName} (${manager.designation})` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Member Since</dt>
              <dd className="mt-1 text-sm text-slate-700 tabular-nums">
                {formatDate(user.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Last Updated</dt>
              <dd className="mt-1 text-sm text-slate-700 tabular-nums">
                {formatDateTime(user.updatedAt)}
              </dd>
            </div>
          </dl>

          {/* Editable Form: Name & Mobile Only */}
          <form onSubmit={handleProfileSubmit} className="p-6 space-y-4" noValidate>
            <h3 className="text-sm font-semibold text-slate-900">
              Edit Personal Information
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormInput
                label="Full Name"
                required
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (profileErrors.fullName) {
                    setProfileErrors((prev) => ({ ...prev, fullName: undefined }));
                  }
                }}
                error={profileErrors.fullName}
              />

              <FormInput
                label="Mobile Number"
                type="tel"
                required
                maxLength={10}
                value={mobile}
                onChange={(e) => {
                  setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                  if (profileErrors.mobile) {
                    setProfileErrors((prev) => ({ ...prev, mobile: undefined }));
                  }
                }}
                error={profileErrors.mobile}
                helperText="10-digit Indian mobile (starts with 6–9)"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              {isProfileDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setFullName(user.fullName);
                    setMobile(user.mobile);
                    setProfileErrors({});
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSavingProfile || !isProfileDirty}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{isSavingProfile ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Change Password */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Change Password
              </h2>
              <p className="text-xs text-slate-500">
                Choose a strong password with at least 8 characters.
              </p>
            </div>
          </div>

          <form
            onSubmit={handlePasswordSubmit}
            className="p-6 space-y-4"
            noValidate
          >
            {passwordApiError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
              >
                {passwordApiError}
              </div>
            )}

            {/* Current Password */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="profile-current-password"
                className="text-sm font-medium text-slate-700"
              >
                Current Password<span className="ml-0.5 text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="profile-current-password"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  placeholder="Enter your current password"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (passwordErrors.currentPassword) {
                      setPasswordErrors((prev) => ({
                        ...prev,
                        currentPassword: undefined,
                      }));
                    }
                    if (passwordApiError) setPasswordApiError('');
                  }}
                  aria-invalid={Boolean(passwordErrors.currentPassword)}
                  className={`w-full rounded-lg border bg-white py-2 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
                    passwordErrors.currentPassword
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 hover:border-slate-400 focus:border-brand-700 focus:ring-brand-700/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={
                    showCurrent
                      ? 'Hide current password'
                      : 'Show current password'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                >
                  {showCurrent ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {passwordErrors.currentPassword && (
                <p role="alert" className="text-xs text-rose-600">
                  {passwordErrors.currentPassword}
                </p>
              )}
            </div>

            {/* New Password */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="profile-new-password"
                className="text-sm font-medium text-slate-700"
              >
                New Password<span className="ml-0.5 text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="profile-new-password"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordErrors.newPassword) {
                      setPasswordErrors((prev) => ({
                        ...prev,
                        newPassword: undefined,
                      }));
                    }
                  }}
                  aria-invalid={Boolean(passwordErrors.newPassword)}
                  className={`w-full rounded-lg border bg-white py-2 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
                    passwordErrors.newPassword
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 hover:border-slate-400 focus:border-brand-700 focus:ring-brand-700/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                >
                  {showNew ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {passwordErrors.newPassword && (
                <p role="alert" className="text-xs text-rose-600">
                  {passwordErrors.newPassword}
                </p>
              )}
            </div>

            {/* Confirm Password */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="profile-confirm-password"
                className="text-sm font-medium text-slate-700"
              >
                Confirm New Password
                <span className="ml-0.5 text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="profile-confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordErrors.confirmPassword) {
                      setPasswordErrors((prev) => ({
                        ...prev,
                        confirmPassword: undefined,
                      }));
                    }
                  }}
                  aria-invalid={Boolean(passwordErrors.confirmPassword)}
                  className={`w-full rounded-lg border bg-white py-2 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
                    passwordErrors.confirmPassword
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 hover:border-slate-400 focus:border-brand-700 focus:ring-brand-700/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={
                    showConfirm
                      ? 'Hide confirm password'
                      : 'Show confirm password'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                >
                  {showConfirm ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {passwordErrors.confirmPassword && (
                <p role="alert" className="text-xs text-rose-600">
                  {passwordErrors.confirmPassword}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
            >
              <span>
                {isUpdatingPassword ? 'Updating Password...' : 'Update Password'}
              </span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
