import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import type { AppModule, ModuleAction, UserRole } from '../types';

/**
 * Single Source of Truth for Role-Based Access Control (RBAC).
 * Sidebar items, protected routes, and module action buttons ALL read from this map.
 */
export const ROLE_PERMISSIONS: Record<
  UserRole,
  Partial<Record<AppModule, readonly ModuleAction[]>>
> = {
  SUPER_ADMIN: {
    dashboard: ['view', 'export'],
    users: ['view', 'create', 'edit', 'delete'],
    clients: ['view', 'create', 'edit', 'delete', 'export'],
    leads: ['view', 'create', 'edit', 'delete', 'assign', 'export'],
    'follow-ups': ['view', 'create', 'edit', 'delete'],
    'quotation-requests': ['view', 'create', 'edit', 'delete', 'assign'],
    quotations: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
    approvals: ['view'],
    negotiations: ['view', 'create', 'edit', 'approve'],
    reports: ['view', 'export'],
    settings: ['view', 'edit'],
    profile: ['view', 'edit'],
  },
  SALES_MANAGER: {
    dashboard: ['view', 'export'],
    clients: ['view', 'create', 'edit', 'export'],
    leads: ['view', 'create', 'edit', 'assign', 'export'],
    'follow-ups': ['view', 'create', 'edit'],
    'quotation-requests': ['view', 'create', 'edit', 'assign'],
    quotations: ['view', 'export'],
    negotiations: ['view', 'create', 'edit', 'approve'],
    reports: ['view', 'export'],
    profile: ['view', 'edit'],
  },
  SALES_EXECUTIVE: {
    dashboard: ['view'],
    clients: ['view', 'create', 'edit'],
    leads: ['view', 'create', 'edit'],
    'follow-ups': ['view', 'create', 'edit'],
    'quotation-requests': ['view', 'create', 'edit'],
    quotations: ['view', 'export'],
    negotiations: ['view', 'create', 'edit'],
    profile: ['view', 'edit'],
  },
  QUOTATION_EXECUTIVE: {
    dashboard: ['view'],
    'quotation-requests': ['view', 'edit'],
    quotations: ['view', 'create', 'edit', 'export'],
    negotiations: ['view', 'edit'],
    profile: ['view', 'edit'],
  },
  SENIOR_MANAGER: {
    dashboard: ['view', 'export'],
    'quotation-requests': ['view'],
    quotations: ['view', 'export'],
    approvals: ['view', 'approve'],
    negotiations: ['view', 'approve'],
    profile: ['view', 'edit'],
  },
  UPPER_MANAGER: {
    dashboard: ['view', 'export'],
    quotations: ['view', 'export'],
    approvals: ['view', 'approve'],
    negotiations: ['view', 'approve'],
    profile: ['view', 'edit'],
  },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  SALES_MANAGER: 'Sales Manager',
  SALES_EXECUTIVE: 'Sales Executive',
  QUOTATION_EXECUTIVE: 'Quotation Executive',
  SENIOR_MANAGER: 'Senior Manager',
  UPPER_MANAGER: 'Upper Manager',
};

export function getRoleLabel(role: UserRole): string {
  return ROLE_LABELS[role] ?? role;
}

export function getRoleActions(
  role: UserRole | null | undefined,
  module: AppModule
): readonly ModuleAction[] {
  if (!role) return [];
  return ROLE_PERMISSIONS[role]?.[module] ?? [];
}

export function hasPermission(
  role: UserRole | null | undefined,
  module: AppModule,
  action: ModuleAction = 'view'
): boolean {
  const actions = getRoleActions(role, module);
  return actions.includes(action);
}

export function canAccessModule(
  role: UserRole | null | undefined,
  module: AppModule
): boolean {
  return hasPermission(role, module, 'view');
}

export function getAllowedModules(role: UserRole | null | undefined): AppModule[] {
  if (!role) return [];
  const roleMap = ROLE_PERMISSIONS[role];
  if (!roleMap) return [];
  return (Object.keys(roleMap) as AppModule[]).filter(
    (mod) => (roleMap[mod]?.length ?? 0) > 0
  );
}

export interface UsePermissionResult {
  role: UserRole | null;
  roleLabel: string;
  allowedModules: AppModule[];
  can: (module: AppModule, action?: ModuleAction) => boolean;
  canAccess: (module: AppModule) => boolean;
  canAny: (module: AppModule, actions: ModuleAction[]) => boolean;
  getActions: (module: AppModule) => readonly ModuleAction[];
}

export function usePermission(): UsePermissionResult {
  const { user } = useAuth();
  const role = user?.role ?? null;

  return useMemo<UsePermissionResult>(() => {
    const allowedModules = getAllowedModules(role);
    return {
      role,
      roleLabel: role ? getRoleLabel(role) : '',
      allowedModules,
      can: (module, action = 'view') => hasPermission(role, module, action),
      canAccess: (module) => canAccessModule(role, module),
      canAny: (module, actions) =>
        actions.some((action) => hasPermission(role, module, action)),
      getActions: (module) => getRoleActions(role, module),
    };
  }, [role]);
}
