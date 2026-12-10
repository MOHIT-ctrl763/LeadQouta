import test from 'node:test';
import assert from 'node:assert/strict';
import type { ApprovalRecord } from '../types';
import {
  canCreateRevisionFromStatus,
  canUserActOnApproval,
  computeNextRevision,
  getLatestCycleLevel1Approval,
  getNextStatusAfterApprovalDecision,
  getRequiredApprovalLevelForStatus,
  validateApprovalDecision,
} from './approvalRules';

function makeRecord(overrides: Partial<ApprovalRecord>): ApprovalRecord {
  const ts = overrides.decidedAt || overrides.createdAt || '2026-12-06T10:00:00.000Z';
  return {
    id: overrides.id ?? 'apr_test',
    quotationId: overrides.quotationId ?? 'qt_1',
    quotationCode: overrides.quotationCode ?? 'QT-0001',
    revision: overrides.revision ?? 'R0',
    requestedBy: overrides.requestedBy ?? 'usr_quote_exec',
    approverId: overrides.approverId ?? 'usr_senior_mgr',
    approverName: overrides.approverName ?? 'Vikramaditya Rao',
    approverRole: overrides.approverRole ?? 'SENIOR_MANAGER',
    level: overrides.level ?? 'SENIOR_MANAGER',
    approvalLevel: overrides.approvalLevel ?? 1,
    action: overrides.action ?? 'Approved',
    status: overrides.status ?? 'Approved',
    quotationAmount: overrides.quotationAmount ?? 100000,
    discountPercent: overrides.discountPercent ?? 0,
    requestedAt: ts,
    decidedAt: ts,
    remarks: overrides.remarks,
    rejectionReason: overrides.rejectionReason,
    createdAt: ts,
    updatedAt: ts,
    createdBy: overrides.createdBy ?? 'usr_senior_mgr',
  };
}

test('computeNextRevision increments cleanly from R0 to R1, R2, etc.', () => {
  assert.deepEqual(computeNextRevision(['R0']), { revision: 'R1', version: 1 });
  assert.deepEqual(computeNextRevision(['R0', 'R1', 'R2']), {
    revision: 'R3',
    version: 3,
  });
  assert.deepEqual(computeNextRevision([]), { revision: 'R1', version: 1 });
});

test('canCreateRevisionFromStatus allows only Rejected, Changes Requested, and Negotiation', () => {
  assert.equal(canCreateRevisionFromStatus('Rejected'), true);
  assert.equal(canCreateRevisionFromStatus('Changes Requested'), true);
  assert.equal(canCreateRevisionFromStatus('Negotiation'), true);
  assert.equal(canCreateRevisionFromStatus('Draft'), false);
  assert.equal(canCreateRevisionFromStatus('Pending Level 1 Approval'), false);
  assert.equal(canCreateRevisionFromStatus('Pending Level 2 Approval'), false);
  assert.equal(canCreateRevisionFromStatus('Approved'), false);
  assert.equal(canCreateRevisionFromStatus('Superseded'), false);
});

test('canUserActOnApproval enforces strict role, level, no-skip, and no-same-user rules', () => {
  assert.equal(getRequiredApprovalLevelForStatus('Pending Level 1 Approval'), 1);
  assert.equal(getRequiredApprovalLevelForStatus('Pending Level 2 Approval'), 2);
  assert.equal(getRequiredApprovalLevelForStatus('Approved'), null);

  // Level 1: only SENIOR_MANAGER
  assert.equal(
    canUserActOnApproval({
      userRole: 'SENIOR_MANAGER',
      userId: 'usr_senior_mgr',
      quotationStatus: 'Pending Level 1 Approval',
    }).allowed,
    true
  );
  assert.equal(
    canUserActOnApproval({
      userRole: 'UPPER_MANAGER',
      userId: 'usr_upper_mgr',
      quotationStatus: 'Pending Level 1 Approval',
    }).allowed,
    false
  );
  assert.equal(
    canUserActOnApproval({
      userRole: 'SUPER_ADMIN',
      userId: 'usr_super_admin',
      quotationStatus: 'Pending Level 1 Approval',
    }).allowed,
    false
  );

  // Level 2: requires Level 1 approval record and a different UPPER_MANAGER user
  const l1Approval = makeRecord({
    approverId: 'usr_senior_mgr',
    approvalLevel: 1,
    action: 'Approved',
  });

  // No Level 1 record -> cannot skip Level 1
  assert.equal(
    canUserActOnApproval({
      userRole: 'UPPER_MANAGER',
      userId: 'usr_upper_mgr',
      quotationStatus: 'Pending Level 2 Approval',
      latestCycleLevel1Approval: null,
    }).allowed,
    false
  );

  // Same user cannot approve both Level 1 and Level 2
  const sameUserResult = canUserActOnApproval({
    userRole: 'UPPER_MANAGER',
    userId: 'usr_senior_mgr',
    quotationStatus: 'Pending Level 2 Approval',
    latestCycleLevel1Approval: l1Approval,
  });
  assert.equal(sameUserResult.allowed, false);
  assert.match(sameUserResult.reason ?? '', /same user/i);

  // Valid Level 2 approval by distinct UPPER_MANAGER
  assert.equal(
    canUserActOnApproval({
      userRole: 'UPPER_MANAGER',
      userId: 'usr_upper_mgr',
      quotationStatus: 'Pending Level 2 Approval',
      latestCycleLevel1Approval: l1Approval,
    }).allowed,
    true
  );

  // SENIOR_MANAGER cannot act on Level 2
  assert.equal(
    canUserActOnApproval({
      userRole: 'SENIOR_MANAGER',
      userId: 'usr_senior_mgr',
      quotationStatus: 'Pending Level 2 Approval',
      latestCycleLevel1Approval: l1Approval,
    }).allowed,
    false
  );
});

test('getLatestCycleLevel1Approval resets after re-submission', () => {
  const records: ApprovalRecord[] = [
    makeRecord({
      id: 'a1',
      action: 'Submitted',
      status: 'Pending',
      approvalLevel: 1,
      decidedAt: '2026-12-01T10:00:00.000Z',
    }),
    makeRecord({
      id: 'a2',
      action: 'Approved',
      status: 'Approved',
      approvalLevel: 1,
      approverId: 'usr_senior_mgr',
      decidedAt: '2026-12-01T11:00:00.000Z',
    }),
    makeRecord({
      id: 'a3',
      action: 'Changes Requested',
      status: 'Changes Requested',
      approvalLevel: 2,
      approverId: 'usr_upper_mgr',
      decidedAt: '2026-12-01T12:00:00.000Z',
    }),
    makeRecord({
      id: 'a4',
      action: 'Submitted',
      status: 'Pending',
      approvalLevel: 1,
      decidedAt: '2026-12-02T09:00:00.000Z',
    }),
  ];

  // After re-submit, no Level 1 approval exists yet in the new cycle
  assert.equal(getLatestCycleLevel1Approval(records, 'qt_1'), null);

  // Once Level 1 approves in the new cycle, it is returned
  const newL1 = makeRecord({
    id: 'a5',
    action: 'Approved',
    status: 'Approved',
    approvalLevel: 1,
    approverId: 'usr_senior_mgr',
    decidedAt: '2026-12-02T10:00:00.000Z',
  });
  assert.equal(
    getLatestCycleLevel1Approval([...records, newL1], 'qt_1')?.id,
    'a5'
  );
});

test('validateApprovalDecision and status transitions follow Stage 8 rules', () => {
  assert.ok(validateApprovalDecision({ decision: 'Rejected', rejectionReason: '  ' }));
  assert.equal(
    validateApprovalDecision({ decision: 'Rejected', rejectionReason: 'Margin too low' }),
    null
  );
  assert.ok(validateApprovalDecision({ decision: 'Changes Requested', remarks: '' }));
  assert.equal(
    validateApprovalDecision({ decision: 'Changes Requested', remarks: 'Update HSN' }),
    null
  );
  assert.equal(validateApprovalDecision({ decision: 'Approved' }), null);

  assert.equal(
    getNextStatusAfterApprovalDecision(1, 'Approved'),
    'Pending Level 2 Approval'
  );
  assert.equal(getNextStatusAfterApprovalDecision(2, 'Approved'), 'Approved');
  assert.equal(getNextStatusAfterApprovalDecision(1, 'Rejected'), 'Rejected');
  assert.equal(
    getNextStatusAfterApprovalDecision(2, 'Changes Requested'),
    'Changes Requested'
  );
});
