import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Pencil,
  Power,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  PageHeader,
  RoleBadge,
  StatCard,
  StatusBadge,
  type DataTableColumn,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { AuthUser, UserRole, UserStatus } from '../../types';
import { formatIndianMobile } from '../../utils/formatters';
import { ROLE_LABELS, usePermission } from '../../utils/permissions';
import type { UserFormValues } from '../../utils/validators';
import { ResetPasswordModal } from './ResetPasswordModal';
import { UserFormModal } from './UserFormModal';

const ROLE_FILTER_OPTIONS = (Object.keys(ROLE_LABELS) as UserRole[]).map(
  (role) => ({
    value: role,
    label: ROLE_LABELS[role],
  })
);

export function UsersPage() {
  const { user: currentUser, refreshUser } = useAuth();
  const { can } = usePermission();
  const { success, error: showError } = useToast();

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [statusFilter, setStatusFilter] = useState<UserStatus | ''>('');

  // Modal states
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);

  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [statusTarget, setStatusTarget] = useState<AuthUser | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await api.getUsers();
      setUsers(list);
    } catch (err) {
      showError(
        'Failed to load users',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const usersById = useMemo(
    () => new Map(users.map((u) => [u.id, u])),
    [users]
  );

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter && u.status !== statusFilter) return false;
      return true;
    });
  }, [users, roleFilter, statusFilter]);

  const stats = useMemo(() => {
    const activeCount = users.filter((u) => u.status === 'Active').length;
    const inactiveCount = users.length - activeCount;
    const salesTeamCount = users.filter(
      (u) => u.role === 'SALES_MANAGER' || u.role === 'SALES_EXECUTIVE'
    ).length;
    return {
      total: users.length,
      active: activeCount,
      inactive: inactiveCount,
      salesTeam: salesTeamCount,
    };
  }, [users]);

  const handleOpenCreate = () => {
    setFormMode('create');
    setEditingUser(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = (target: AuthUser) => {
    setFormMode('edit');
    setEditingUser(target);
    setFormModalOpen(true);
  };

  const handleSaveUser = async (values: UserFormValues) => {
    if (formMode === 'create') {
      const created = await api.createUser({
        fullName: values.fullName,
        email: values.email,
        mobile: values.mobile,
        department: values.department,
        designation: values.designation,
        role: values.role,
        managerId: values.role === 'SALES_EXECUTIVE' ? values.managerId : null,
        status: values.status,
        password: values.password,
      });
      success('User created', `${created.fullName} has been added to LeadQuote.`);
    } else if (editingUser) {
      const updated = await api.updateUser(editingUser.id, {
        fullName: values.fullName,
        email: values.email,
        mobile: values.mobile,
        department: values.department,
        designation: values.designation,
        role: values.role,
        managerId: values.role === 'SALES_EXECUTIVE' ? values.managerId : null,
        status: values.status,
      });
      if (currentUser && updated.id === currentUser.id) {
        await refreshUser();
      }
      success('User updated', `Saved changes for ${updated.fullName}.`);
    }
    await loadUsers();
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget) return;
    const nextStatus: UserStatus =
      statusTarget.status === 'Active' ? 'Inactive' : 'Active';
    setIsUpdatingStatus(true);
    try {
      const updated = await api.setUserStatus(statusTarget.id, nextStatus);
      success(
        nextStatus === 'Active' ? 'User activated' : 'User deactivated',
        `${updated.fullName} is now ${updated.status}.`
      );
      setStatusTarget(null);
      await loadUsers();
    } catch (err) {
      showError(
        'Status update failed',
        err instanceof Error ? err.message : 'Unable to update user status.'
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleResetPassword = async (userId: string, newPassword: string) => {
    await api.resetPassword(userId, newPassword);
    const targetName = resetTarget?.fullName ?? 'user';
    success('Password reset', `Password updated for ${targetName}.`);
  };

  const columns: DataTableColumn<AuthUser>[] = useMemo(
    () => [
      {
        key: 'fullName',
        header: 'Full Name',
        sortable: true,
        className: '!px-2',
        render: (row) => (
          <div className="leading-snug text-xs">
            <span className="font-medium text-slate-900">{row.fullName}</span>
            {row.id === currentUser?.id && (
              <span className="ml-1 text-[11px] text-slate-400">(You)</span>
            )}
          </div>
        ),
      },
      {
        key: 'email',
        header: 'Email',
        sortable: true,
        className: '!px-2',
        render: (row) => (
          <span
            title={row.email}
            className="block max-w-[125px] truncate font-mono text-xs text-slate-600"
          >
            {row.email}
          </span>
        ),
      },
      {
        key: 'mobile',
        header: 'Mobile',
        sortable: true,
        className: '!px-2',
        render: (row) => (
          <span className="whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatIndianMobile(row.mobile)}
          </span>
        ),
      },
      {
        key: 'department',
        header: 'Department',
        sortable: true,
        className: '!px-2 text-xs',
        render: (row) => (
          <span title={row.department} className="block max-w-[98px] truncate">
            {row.department}
          </span>
        ),
      },
      {
        key: 'designation',
        header: 'Designation',
        sortable: true,
        className: '!px-2 text-xs',
        render: (row) => (
          <span title={row.designation} className="block max-w-[108px] truncate">
            {row.designation}
          </span>
        ),
      },
      {
        key: 'role',
        header: 'Role',
        sortable: true,
        className: '!px-2',
        accessor: (row) => ROLE_LABELS[row.role],
        render: (row) => <RoleBadge role={row.role} />,
      },
      {
        key: 'managerId',
        header: 'Reporting Manager',
        sortable: true,
        className: '!px-2 text-xs',
        accessor: (row) =>
          row.managerId ? (usersById.get(row.managerId)?.fullName ?? '—') : '—',
        render: (row) => {
          const manager = row.managerId ? usersById.get(row.managerId) : null;
          return manager ? (
            <span
              title={manager.fullName}
              className="block max-w-[105px] truncate text-slate-700"
            >
              {manager.fullName}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          );
        },
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        className: '!px-2',
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        className: '!px-2',
        render: (row) => {
          const isSelf = row.id === currentUser?.id;
          const isActive = row.status === 'Active';
          return (
            <div className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap">
              {can('users', 'edit') && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(row)}
                    aria-label={`Edit ${row.fullName}`}
                    title="Edit user"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-700"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetTarget(row)}
                    aria-label={`Reset password for ${row.fullName}`}
                    title="Reset password"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-amber-700"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusTarget(row)}
                    disabled={isSelf}
                    aria-label={
                      isActive
                        ? `Deactivate ${row.fullName}`
                        : `Activate ${row.fullName}`
                    }
                    title={
                      isSelf
                        ? 'You cannot deactivate your own account'
                        : isActive
                          ? 'Deactivate user'
                          : 'Activate user'
                    }
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      isActive
                        ? 'text-slate-500 hover:bg-rose-50 hover:text-rose-700'
                        : 'text-slate-500 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [can, currentUser?.id, usersById]
  );

  const hasFilters = Boolean(roleFilter || statusFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        description="Manage team accounts, roles, reporting managers, and workspace access."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Users' },
        ]}
        actions={
          can('users', 'create') && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>Add User</span>
            </button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Users"
          value={stats.total}
          subtext="Across all 6 roles"
          icon={Users}
        />
        <StatCard
          label="Active Accounts"
          value={stats.active}
          subtext="Enabled for sign-in"
          icon={UserCheck}
        />
        <StatCard
          label="Inactive Accounts"
          value={stats.inactive}
          subtext="Login access blocked"
          icon={UserX}
        />
        <StatCard
          label="Sales Team"
          value={stats.salesTeam}
          subtext="Managers & executives"
          icon={ShieldCheck}
        />
      </div>

      <DataTable
        data={filteredUsers}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Search by name, email, mobile, department..."
        searchKeys={['fullName', 'email', 'mobile', 'department', 'designation']}
        pageSize={10}
        emptyTitle="No users match the selected filters"
        emptyDescription="Try clearing the role or status filter, or add a new team member."
        toolbar={
          <>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as UserRole | '')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              <option value="">All Roles</option>
              {ROLE_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as UserStatus | '')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              <option value="">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setRoleFilter('');
                  setStatusFilter('');
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                Reset filters
              </button>
            )}
          </>
        }
      />

      <UserFormModal
        isOpen={formModalOpen}
        mode={formMode}
        initialUser={editingUser}
        currentUserId={currentUser?.id ?? null}
        allUsers={users}
        onClose={() => setFormModalOpen(false)}
        onSubmit={handleSaveUser}
      />

      <ResetPasswordModal
        isOpen={Boolean(resetTarget)}
        user={resetTarget}
        onClose={() => setResetTarget(null)}
        onSubmit={handleResetPassword}
      />

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusToggle}
        isLoading={isUpdatingStatus}
        variant={statusTarget?.status === 'Active' ? 'danger' : 'primary'}
        title={
          statusTarget?.status === 'Active'
            ? `Deactivate ${statusTarget?.fullName}?`
            : `Activate ${statusTarget?.fullName}?`
        }
        message={
          statusTarget?.status === 'Active'
            ? `${statusTarget?.fullName} will be immediately blocked from signing in to LeadQuote until reactivated by a Super Admin.`
            : `${statusTarget?.fullName} will regain access to sign in with their assigned role (${statusTarget ? ROLE_LABELS[statusTarget.role] : ''}).`
        }
        confirmLabel={
          statusTarget?.status === 'Active' ? 'Deactivate User' : 'Activate User'
        }
      />
    </div>
  );
}
