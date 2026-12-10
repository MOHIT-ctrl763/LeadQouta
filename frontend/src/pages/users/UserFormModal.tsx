import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { FormInput, FormSelect, Modal, type SelectOption } from '../../components';
import type { AuthUser, UserRole, UserStatus } from '../../types';
import { ROLE_LABELS } from '../../utils/permissions';
import {
  validateUserForm,
  type UserFormErrors,
  type UserFormValues,
} from '../../utils/validators';

export interface UserFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialUser: AuthUser | null;
  currentUserId: string | null;
  allUsers: AuthUser[];
  onClose: () => void;
  onSubmit: (values: UserFormValues) => Promise<void>;
}

const ROLE_OPTIONS: SelectOption[] = (
  Object.keys(ROLE_LABELS) as UserRole[]
).map((role) => ({
  value: role,
  label: ROLE_LABELS[role],
}));

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'Active', label: 'Active' },
  { value: 'Inactive', label: 'Inactive' },
];

const EMPTY_FORM: UserFormValues = {
  fullName: '',
  email: '',
  mobile: '',
  department: '',
  designation: '',
  role: 'SALES_EXECUTIVE',
  managerId: '',
  status: 'Active',
  password: '',
};

export function UserFormModal({
  isOpen,
  mode,
  initialUser,
  currentUserId,
  allUsers,
  onClose,
  onSubmit,
}: UserFormModalProps) {
  const [values, setValues] = useState<UserFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<UserFormErrors>({});
  const [formError, setFormError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const activeSalesManagers = useMemo(
    () =>
      allUsers.filter(
        (u) =>
          u.role === 'SALES_MANAGER' &&
          u.status === 'Active' &&
          u.id !== initialUser?.id
      ),
    [allUsers, initialUser]
  );

  const managerOptions: SelectOption[] = useMemo(
    () =>
      activeSalesManagers.map((mgr) => ({
        value: mgr.id,
        label: `${mgr.fullName} (${mgr.designation})`,
      })),
    [activeSalesManagers]
  );

  const isEditingSelf =
    mode === 'edit' && Boolean(initialUser && initialUser.id === currentUserId);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialUser) {
      setValues({
        fullName: initialUser.fullName,
        email: initialUser.email,
        mobile: initialUser.mobile,
        department: initialUser.department,
        designation: initialUser.designation,
        role: initialUser.role,
        managerId: initialUser.managerId ?? '',
        status: initialUser.status,
        password: '',
      });
    } else {
      setValues({
        ...EMPTY_FORM,
        managerId: activeSalesManagers[0]?.id ?? '',
      });
    }
    setErrors({});
    setFormError('');
    setShowPassword(false);
  }, [isOpen, mode, initialUser, activeSalesManagers]);

  const handleChange = <K extends keyof UserFormValues>(
    field: K,
    value: UserFormValues[K]
  ) => {
    setValues((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'role' && value !== 'SALES_EXECUTIVE') {
        next.managerId = '';
      }
      return next;
    });
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');

    const validationErrors = validateUserForm(values, {
      mode,
      existingEmails: allUsers.map((u) => u.email),
      originalEmail: initialUser?.email,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save user details.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const title = mode === 'create' ? 'Add New User' : `Edit User — ${initialUser?.fullName ?? ''}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={title}
      description={
        mode === 'create'
          ? 'Create a team member account and assign their workspace role.'
          : 'Update user profile, role assignment, or reporting hierarchy.'
      }
      size="lg"
      closeOnBackdrop={!isSaving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="user-form"
            disabled={isSaving}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {isSaving
              ? 'Saving...'
              : mode === 'create'
                ? 'Create User'
                : 'Save Changes'}
          </button>
        </>
      }
    >
      <form id="user-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Full Name"
            required
            placeholder="e.g., Arjun Mehta"
            value={values.fullName}
            onChange={(e) => handleChange('fullName', e.target.value)}
            error={errors.fullName}
          />

          <FormInput
            label="Work Email"
            type="email"
            required
            placeholder="e.g., arjun.mehta@leadquote.in"
            value={values.email}
            onChange={(e) => handleChange('email', e.target.value)}
            error={errors.email}
          />

          <FormInput
            label="Mobile Number"
            type="tel"
            required
            maxLength={10}
            placeholder="10-digit Indian mobile (e.g., 9820112233)"
            value={values.mobile}
            onChange={(e) =>
              handleChange('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))
            }
            error={errors.mobile}
            helperText="10-digit Indian mobile starting with 6–9"
          />

          <FormInput
            label="Department"
            required
            placeholder="e.g., Enterprise Sales"
            value={values.department}
            onChange={(e) => handleChange('department', e.target.value)}
            error={errors.department}
          />

          <FormInput
            label="Designation"
            required
            placeholder="e.g., Senior Sales Executive"
            value={values.designation}
            onChange={(e) => handleChange('designation', e.target.value)}
            error={errors.designation}
          />

          <FormSelect
            label="Role"
            required
            options={ROLE_OPTIONS}
            value={values.role}
            onChange={(e) => handleChange('role', e.target.value as UserRole)}
            error={errors.role}
          />

          {values.role === 'SALES_EXECUTIVE' && (
            <FormSelect
              label="Reporting Manager"
              required
              placeholder={
                managerOptions.length > 0
                  ? 'Select active Sales Manager'
                  : 'No active Sales Managers available'
              }
              options={managerOptions}
              value={values.managerId}
              onChange={(e) => handleChange('managerId', e.target.value)}
              error={errors.managerId}
              helperText="Lists active Sales Managers only"
            />
          )}

          <FormSelect
            label="Account Status"
            required
            options={STATUS_OPTIONS}
            value={values.status}
            disabled={isEditingSelf}
            onChange={(e) => handleChange('status', e.target.value as UserStatus)}
            helperText={
              isEditingSelf
                ? 'You cannot change your own active status.'
                : undefined
            }
          />

          {mode === 'create' && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label
                htmlFor="user-create-password"
                className="text-sm font-medium text-slate-700"
              >
                Initial Password<span className="ml-0.5 text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="user-create-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Minimum 6 characters"
                  value={values.password}
                  onChange={(e) => handleChange('password', e.target.value)}
                  aria-invalid={Boolean(errors.password)}
                  className={`w-full rounded-lg border bg-white py-2 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
                    errors.password
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 hover:border-slate-400 focus:border-brand-700 focus:ring-brand-700/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p role="alert" className="text-xs text-rose-600">
                  {errors.password}
                </p>
              )}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
