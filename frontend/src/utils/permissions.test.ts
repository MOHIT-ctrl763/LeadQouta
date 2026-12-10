import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessModule,
  getAllowedModules,
  getRoleLabel,
  hasPermission,
  ROLE_PERMISSIONS,
} from './permissions';

test('SUPER_ADMIN has access to all 12 modules', () => {
  const modules = getAllowedModules('SUPER_ADMIN');
  assert.equal(modules.length, 12);
  assert.equal(canAccessModule('SUPER_ADMIN', 'users'), true);
  assert.equal(canAccessModule('SUPER_ADMIN', 'settings'), true);
  assert.equal(hasPermission('SUPER_ADMIN', 'users', 'delete'), true);
});

test('SALES_EXECUTIVE is restricted from users, approvals, reports, and settings', () => {
  assert.equal(canAccessModule('SALES_EXECUTIVE', 'leads'), true);
  assert.equal(hasPermission('SALES_EXECUTIVE', 'leads', 'create'), true);
  assert.equal(canAccessModule('SALES_EXECUTIVE', 'users'), false);
  assert.equal(canAccessModule('SALES_EXECUTIVE', 'approvals'), false);
  assert.equal(canAccessModule('SALES_EXECUTIVE', 'reports'), false);
  assert.equal(canAccessModule('SALES_EXECUTIVE', 'settings'), false);
});

test('QUOTATION_EXECUTIVE can create quotations but not approve or manage users', () => {
  assert.equal(hasPermission('QUOTATION_EXECUTIVE', 'quotations', 'create'), true);
  assert.equal(hasPermission('QUOTATION_EXECUTIVE', 'quotations', 'approve'), false);
  assert.equal(canAccessModule('QUOTATION_EXECUTIVE', 'approvals'), false);
  assert.equal(canAccessModule('QUOTATION_EXECUTIVE', 'users'), false);
});

test('SENIOR_MANAGER, UPPER_MANAGER, and SALES_MANAGER permissions follow Stage 2, 3, 4 & 8 rules', () => {
  assert.equal(hasPermission('SENIOR_MANAGER', 'approvals', 'approve'), true);
  assert.equal(hasPermission('UPPER_MANAGER', 'approvals', 'approve'), true);
  assert.equal(canAccessModule('SUPER_ADMIN', 'approvals'), true);
  assert.equal(hasPermission('SUPER_ADMIN', 'approvals', 'approve'), false);
  assert.equal(canAccessModule('SALES_MANAGER', 'approvals'), false);
  assert.equal(canAccessModule('SALES_MANAGER', 'users'), false);
  assert.equal(canAccessModule('UPPER_MANAGER', 'settings'), false);
  assert.equal(canAccessModule('SENIOR_MANAGER', 'settings'), false);

  // Clients module access: SUPER_ADMIN, SALES_MANAGER, SALES_EXECUTIVE only
  assert.equal(hasPermission('SUPER_ADMIN', 'clients', 'create'), true);
  assert.equal(hasPermission('SALES_MANAGER', 'clients', 'edit'), true);
  assert.equal(hasPermission('SALES_EXECUTIVE', 'clients', 'create'), true);
  assert.equal(canAccessModule('QUOTATION_EXECUTIVE', 'clients'), false);
  assert.equal(canAccessModule('SENIOR_MANAGER', 'clients'), false);
  assert.equal(canAccessModule('UPPER_MANAGER', 'clients'), false);

  // Leads module access: SUPER_ADMIN, SALES_MANAGER, SALES_EXECUTIVE only; assign for Manager/Admin only
  assert.equal(hasPermission('SUPER_ADMIN', 'leads', 'assign'), true);
  assert.equal(hasPermission('SALES_MANAGER', 'leads', 'assign'), true);
  assert.equal(hasPermission('SALES_EXECUTIVE', 'leads', 'assign'), false);
  assert.equal(canAccessModule('QUOTATION_EXECUTIVE', 'leads'), false);
  assert.equal(canAccessModule('SENIOR_MANAGER', 'leads'), false);
  assert.equal(canAccessModule('UPPER_MANAGER', 'leads'), false);

  // Stage 10 Reports access: SUPER_ADMIN and SALES_MANAGER only
  assert.equal(canAccessModule('SUPER_ADMIN', 'reports'), true);
  assert.equal(canAccessModule('SALES_MANAGER', 'reports'), true);
  assert.equal(canAccessModule('SALES_EXECUTIVE', 'reports'), false);
  assert.equal(canAccessModule('QUOTATION_EXECUTIVE', 'reports'), false);
  assert.equal(canAccessModule('SENIOR_MANAGER', 'reports'), false);
  assert.equal(canAccessModule('UPPER_MANAGER', 'reports'), false);
});

test('all 6 roles are defined in ROLE_PERMISSIONS with human-readable labels', () => {
  const roles = Object.keys(ROLE_PERMISSIONS);
  assert.equal(roles.length, 6);
  assert.equal(getRoleLabel('SUPER_ADMIN'), 'Super Admin');
  assert.equal(getRoleLabel('QUOTATION_EXECUTIVE'), 'Quotation Executive');
  assert.equal(canAccessModule(null, 'dashboard'), false);
});
