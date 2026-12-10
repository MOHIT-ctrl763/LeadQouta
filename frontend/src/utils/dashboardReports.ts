import type {
  ApprovalRecord,
  FollowUp,
  Lead,
  LeadSource,
  LeadStatus,
  Quotation,
  QuotationStatus,
  User,
} from '../types';
import { classifyFollowUpBucket, toLocalDateKey } from './validators';

export const LEAD_STATUS_ORDER: readonly LeadStatus[] = [
  'New',
  'Contacted',
  'Interested',
  'Follow-up Required',
  'Quotation Requested',
  'Quotation Sent',
  'Negotiation',
  'Won',
  'Lost',
];

export const ACTIVE_LEAD_EXCLUDED_STATUSES: readonly LeadStatus[] = [
  'Won',
  'Lost',
];

export const PENDING_QUOTATION_STATUSES: readonly QuotationStatus[] = [
  'Draft',
  'Changes Requested',
];

export const APPROVED_PIPELINE_QUOTATION_STATUSES: readonly QuotationStatus[] = [
  'Approved',
  'Shared with Client',
  'Negotiation',
  'Accepted',
  'Rejected by Client',
];

export interface DateRangeFilter {
  dateFrom?: string;
  dateTo?: string;
}

/**
 * Checks whether an ISO date or YYYY-MM-DD string falls within [dateFrom, dateTo] (inclusive).
 */
export function isDateInRange(
  isoOrDate: string | undefined | null,
  range: DateRangeFilter
): boolean {
  if (!range.dateFrom && !range.dateTo) return true;
  if (!isoOrDate) return false;
  const datePart = isoOrDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return false;
  if (range.dateFrom && datePart < range.dateFrom) return false;
  if (range.dateTo && datePart > range.dateTo) return false;
  return true;
}

/**
 * Checks whether an ISO timestamp falls in the same local calendar month as `referenceDate`.
 */
export function isInSameMonth(
  isoOrDate: string | undefined | null,
  referenceDate: Date = new Date()
): boolean {
  if (!isoOrDate) return false;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getFullYear() === referenceDate.getFullYear() &&
    parsed.getMonth() === referenceDate.getMonth()
  );
}

export interface LeadsByStatusPoint {
  status: LeadStatus;
  shortLabel: string;
  count: number;
}

const SHORT_STATUS_LABELS: Record<LeadStatus, string> = {
  New: 'New',
  Contacted: 'Contacted',
  Interested: 'Interested',
  'Follow-up Required': 'Follow-up',
  'Quotation Requested': 'Qt. Req.',
  'Quotation Sent': 'Qt. Sent',
  Negotiation: 'Negotiation',
  Won: 'Won',
  Lost: 'Lost',
};

export function aggregateLeadsByStatus(
  leads: readonly Lead[]
): LeadsByStatusPoint[] {
  const counts = new Map<LeadStatus, number>();
  for (const status of LEAD_STATUS_ORDER) {
    counts.set(status, 0);
  }
  for (const lead of leads) {
    counts.set(lead.status, (counts.get(lead.status) ?? 0) + 1);
  }
  return LEAD_STATUS_ORDER.map((status) => ({
    status,
    shortLabel: SHORT_STATUS_LABELS[status],
    count: counts.get(status) ?? 0,
  }));
}

export interface ExecutivePerformanceRow {
  id: string;
  executiveId: string;
  executiveName: string;
  leadsAssigned: number;
  followUpsDoneThisMonth: number;
  quotationsShared: number;
  wonCount: number;
  lostCount: number;
  wonValue: number;
}

export function computeExecutivePerformance(
  executives: readonly User[],
  leads: readonly Lead[],
  followUps: readonly FollowUp[],
  quotations: readonly Quotation[],
  referenceDate: Date = new Date()
): ExecutivePerformanceRow[] {
  const leadById = new Map(leads.map((l) => [l.id, l]));

  return executives.map((exec) => {
    const execLeads = leads.filter((l) => l.assignedTo === exec.id);
    const execLeadIds = new Set(execLeads.map((l) => l.id));

    const followUpsDoneThisMonth = followUps.filter((fu) => {
      if (fu.status !== 'Completed') return false;
      const belongsToExec =
        execLeadIds.has(fu.leadId) ||
        fu.createdBy === exec.id ||
        leadById.get(fu.leadId)?.assignedTo === exec.id;
      if (!belongsToExec) return false;
      return isInSameMonth(fu.completedAt || fu.updatedAt || fu.scheduledAt, referenceDate);
    }).length;

    const execQuotes = quotations.filter((qt) => qt.salesExecutiveId === exec.id);
    const quotationsShared = execQuotes.filter(
      (qt) =>
        qt.status === 'Shared with Client' ||
        qt.status === 'Negotiation' ||
        qt.status === 'Accepted' ||
        qt.status === 'Rejected by Client' ||
        Boolean(qt.sharedDate || qt.sharedAt)
    ).length;

    const wonLeads = execLeads.filter((l) => l.status === 'Won');
    const lostLeads = execLeads.filter((l) => l.status === 'Lost');

    // Sum finalAgreedAmount of accepted quotation for each won lead, fallback to lead estimatedValue
    const wonValue = wonLeads.reduce((sum, lead) => {
      const acceptedQt = execQuotes
        .filter((qt) => qt.leadId === lead.id && qt.status === 'Accepted')
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )[0];
      const dealValue =
        acceptedQt?.finalAgreedAmount ??
        acceptedQt?.grandTotal ??
        lead.estimatedValue ??
        0;
      return sum + dealValue;
    }, 0);

    return {
      id: exec.id,
      executiveId: exec.id,
      executiveName: exec.fullName,
      leadsAssigned: execLeads.length,
      followUpsDoneThisMonth,
      quotationsShared,
      wonCount: wonLeads.length,
      lostCount: lostLeads.length,
      wonValue,
    };
  });
}

export interface KeyCountItem {
  label: string;
  count: number;
  value: number;
}

export function groupLeadsByKey(
  leads: readonly Lead[],
  getKey: (lead: Lead) => string
): KeyCountItem[] {
  const map = new Map<string, KeyCountItem>();
  for (const lead of leads) {
    const label = getKey(lead) || 'Unassigned';
    const existing = map.get(label);
    if (existing) {
      existing.count += 1;
      existing.value += lead.estimatedValue || 0;
    } else {
      map.set(label, {
        label,
        count: 1,
        value: lead.estimatedValue || 0,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export interface FollowUpReportExecutiveRow {
  id: string;
  executiveId: string;
  executiveName: string;
  completed: number;
  pending: number;
  overdue: number;
  total: number;
}

export function buildFollowUpReportRows(
  followUps: readonly FollowUp[],
  leads: readonly Lead[],
  users: readonly User[],
  referenceDate: Date = new Date()
): FollowUpReportExecutiveRow[] {
  const leadMap = new Map(leads.map((l) => [l.id, l]));
  const userMap = new Map(users.map((u) => [u.id, u]));
  const rowMap = new Map<string, FollowUpReportExecutiveRow>();
  const todayKey = toLocalDateKey(referenceDate);

  for (const fu of followUps) {
    const lead = leadMap.get(fu.leadId);
    const execId = lead?.assignedTo || fu.createdBy || 'unassigned';
    const execName = userMap.get(execId)?.fullName ?? 'Unassigned';

    let row = rowMap.get(execId);
    if (!row) {
      row = {
        id: execId,
        executiveId: execId,
        executiveName: execName,
        completed: 0,
        pending: 0,
        overdue: 0,
        total: 0,
      };
      rowMap.set(execId, row);
    }

    const bucket = classifyFollowUpBucket(fu, todayKey);
    if (bucket === 'completed') {
      row.completed += 1;
    } else if (bucket === 'overdue') {
      row.overdue += 1;
      row.pending += 1;
    } else if (bucket === 'today' || bucket === 'upcoming') {
      row.pending += 1;
    }
    row.total += 1;
  }

  return Array.from(rowMap.values()).sort((a, b) => b.total - a.total);
}

/**
 * Extracts the latest Level 1 and Level 2 approval dates for a specific quotation from ApprovalRecords.
 */
export function extractApprovalDates(
  quotationId: string,
  approvals: readonly ApprovalRecord[]
): { level1ApprovedAt: string | null; level2ApprovedAt: string | null } {
  const matching = approvals
    .filter((a) => a.quotationId === quotationId && a.action === 'Approved')
    .sort(
      (a, b) =>
        new Date(b.decidedAt || b.createdAt).getTime() -
        new Date(a.decidedAt || a.createdAt).getTime()
    );

  const l1 = matching.find((a) => a.approvalLevel === 1);
  const l2 = matching.find((a) => a.approvalLevel === 2);

  return {
    level1ApprovedAt: l1 ? l1.decidedAt || l1.createdAt : null,
    level2ApprovedAt: l2 ? l2.decidedAt || l2.createdAt : null,
  };
}

export function getLeadSourcesSummary(leads: readonly Lead[]): KeyCountItem[] {
  return groupLeadsByKey(leads, (l) => l.source as LeadSource);
}
