import type {
  ApprovalLevelNumber,
  ApprovalRecord,
  QuotationStatus,
  UserRole,
} from '../types';

export type ApprovalDecisionAction = 'Approved' | 'Rejected' | 'Changes Requested';

export const REVISION_ELIGIBLE_STATUSES: readonly QuotationStatus[] = [
  'Rejected',
  'Changes Requested',
  'Negotiation',
];

export function canCreateRevisionFromStatus(status: QuotationStatus): boolean {
  return REVISION_ELIGIBLE_STATUSES.includes(status);
}

/**
 * Computes the next revision label (R1, R2, ...) and numeric version
 * from all existing revision strings for the same quotation number.
 */
export function computeNextRevision(existingRevisions: string[]): {
  revision: string;
  version: number;
} {
  let maxVersion = 0;
  for (const rev of existingRevisions) {
    const match = /^R(\d+)$/i.exec((rev ?? '').trim());
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxVersion) {
        maxVersion = parsed;
      }
    }
  }
  const nextVersion = maxVersion + 1;
  return {
    revision: `R${nextVersion}`,
    version: nextVersion,
  };
}

/**
 * Returns the approval level required for a quotation's current status, or null
 * if the quotation is not awaiting an approval decision.
 */
export function getRequiredApprovalLevelForStatus(
  status: QuotationStatus
): ApprovalLevelNumber | null {
  if (status === 'Pending Level 1 Approval') return 1;
  if (status === 'Pending Level 2 Approval') return 2;
  return null;
}

export function getExpectedRoleForLevel(
  level: ApprovalLevelNumber
): 'SENIOR_MANAGER' | 'UPPER_MANAGER' {
  return level === 1 ? 'SENIOR_MANAGER' : 'UPPER_MANAGER';
}

export function getApprovalLevelLabel(level: ApprovalLevelNumber): string {
  return level === 1
    ? 'Level 1 (Senior Manager)'
    : 'Level 2 (Upper Manager)';
}

/**
 * Finds the Level 1 Approved record within the latest submission cycle for a
 * specific quotation ID. Re-submitting after Changes Requested starts a new cycle,
 * requiring both Level 1 and Level 2 approval again.
 */
export function getLatestCycleLevel1Approval(
  records: ApprovalRecord[],
  quotationId: string
): ApprovalRecord | null {
  const quoteRecords = records
    .filter((r) => r.quotationId === quotationId)
    .sort((a, b) => {
      const tA = new Date(a.decidedAt || a.createdAt).getTime();
      const tB = new Date(b.decidedAt || b.createdAt).getTime();
      return tA - tB;
    });

  let lastSubmitIdx = -1;
  for (let i = 0; i < quoteRecords.length; i += 1) {
    if (quoteRecords[i].action === 'Submitted') {
      lastSubmitIdx = i;
    }
  }

  const cycleRecords =
    lastSubmitIdx >= 0 ? quoteRecords.slice(lastSubmitIdx + 1) : quoteRecords;

  for (let i = cycleRecords.length - 1; i >= 0; i -= 1) {
    const rec = cycleRecords[i];
    if (rec.approvalLevel === 1 && rec.action === 'Approved') {
      return rec;
    }
  }
  return null;
}

export interface ApprovalEligibilityCheck {
  allowed: boolean;
  level: ApprovalLevelNumber | null;
  reason?: string;
}

/**
 * Enforces mandatory two-level approval rules:
 * - Only Pending Level 1 Approval (SENIOR_MANAGER) and Pending Level 2 Approval (UPPER_MANAGER) can be acted on.
 * - Super Admin is strictly read-only on approvals.
 * - No level can be skipped (Level 2 requires a prior Level 1 Approved record in the current cycle).
 * - The same user cannot approve both Level 1 and Level 2.
 */
export function canUserActOnApproval(params: {
  userRole: UserRole | null | undefined;
  userId: string | null | undefined;
  quotationStatus: QuotationStatus;
  latestCycleLevel1Approval?: ApprovalRecord | null;
}): ApprovalEligibilityCheck {
  const { userRole, userId, quotationStatus, latestCycleLevel1Approval } = params;
  const requiredLevel = getRequiredApprovalLevelForStatus(quotationStatus);

  if (!userRole || !userId) {
    return {
      allowed: false,
      level: requiredLevel,
      reason: 'You must be signed in to act on approvals.',
    };
  }

  if (userRole === 'SUPER_ADMIN') {
    return {
      allowed: false,
      level: requiredLevel,
      reason: 'Super Admin has read-only visibility on approvals.',
    };
  }

  if (!requiredLevel) {
    return {
      allowed: false,
      level: null,
      reason: `This quotation is currently "${quotationStatus}" and not pending approval.`,
    };
  }

  const expectedRole = getExpectedRoleForLevel(requiredLevel);
  if (userRole !== expectedRole) {
    const roleHint =
      requiredLevel === 1 ? 'Senior Manager (Level 1)' : 'Upper Manager (Level 2)';
    return {
      allowed: false,
      level: requiredLevel,
      reason: `Only ${roleHint} can act on quotations in "${quotationStatus}" status.`,
    };
  }

  if (requiredLevel === 2) {
    if (!latestCycleLevel1Approval) {
      return {
        allowed: false,
        level: 2,
        reason: 'Level 1 Senior Manager approval cannot be skipped before Level 2 approval.',
      };
    }
    if (latestCycleLevel1Approval.approverId === userId) {
      return {
        allowed: false,
        level: 2,
        reason: 'The same user cannot approve both Level 1 and Level 2.',
      };
    }
  }

  return {
    allowed: true,
    level: requiredLevel,
  };
}

/**
 * Validates required remarks / rejection reason for approval decisions.
 */
export function validateApprovalDecision(params: {
  decision: ApprovalDecisionAction;
  remarks?: string;
  rejectionReason?: string;
}): string | null {
  if (params.decision === 'Rejected') {
    if (!params.rejectionReason?.trim()) {
      return 'Rejection reason is required when rejecting a quotation.';
    }
  }
  if (params.decision === 'Changes Requested') {
    if (!params.remarks?.trim()) {
      return 'Remarks are required when requesting changes.';
    }
  }
  return null;
}

/**
 * Resolves the next QuotationStatus after a valid Level 1 or Level 2 decision.
 */
export function getNextStatusAfterApprovalDecision(
  level: ApprovalLevelNumber,
  decision: ApprovalDecisionAction
): QuotationStatus {
  if (decision === 'Rejected') return 'Rejected';
  if (decision === 'Changes Requested') return 'Changes Requested';
  return level === 1 ? 'Pending Level 2 Approval' : 'Approved';
}
