import type {
  DiscountInputType,
  NegotiationRecord,
  NegotiationStatus,
  QuotationStatus,
  SharingChannel,
  UserRole,
} from '../types';
import { isQuotationPreApproved, round2 } from './quotationCalc';

export const SHARING_CHANNELS: readonly SharingChannel[] = [
  'Email',
  'WhatsApp',
  'Hand Delivery',
  'Courier',
  'Other',
];

export const NEGOTIATION_STATUSES: readonly NegotiationStatus[] = [
  'Ongoing',
  'Awaiting Client',
  'Revision Needed',
  'Agreed',
  'Closed',
];

export const ACTIVE_NEGOTIATION_QUOTATION_STATUSES: readonly QuotationStatus[] = [
  'Shared with Client',
  'Negotiation',
];

/**
 * Clean (non-watermarked) PDF download is strictly blocked for any status before Approved.
 */
export function canDownloadCleanPdf(status: QuotationStatus): boolean {
  return !isQuotationPreApproved(status);
}

/**
 * Only quotations in Approved status can be marked as shared with the client.
 */
export function canShareQuotationStatus(status: QuotationStatus): boolean {
  return status === 'Approved';
}

/**
 * Negotiation entries and client closure actions are allowed once shared with client
 * or while in active negotiation.
 */
export function canNegotiateOrCloseStatus(status: QuotationStatus): boolean {
  return status === 'Shared with Client' || status === 'Negotiation';
}

/**
 * Roles permitted to perform sharing, negotiation updates, revision requests, and closure
 * (subject to lead ownership checks in api.ts for Sales Executive / Sales Manager).
 */
export function isSalesOrAdminActor(role: UserRole | null | undefined): boolean {
  return (
    role === 'SUPER_ADMIN' ||
    role === 'SALES_MANAGER' ||
    role === 'SALES_EXECUTIVE'
  );
}

/**
 * Computes discount percentage from either a percentage input or a flat rupee discount
 * against the quotation's original grand total.
 */
export function computeRequestedDiscountPercent(
  originalAmount: number,
  discountType: DiscountInputType,
  discountValue?: number | null
): number {
  const safeVal = Number(discountValue ?? 0);
  if (!Number.isFinite(safeVal) || safeVal <= 0) return 0;
  if (discountType === 'percent') {
    return round2(Math.min(100, safeVal));
  }
  if (!Number.isFinite(originalAmount) || originalAmount <= 0) return 0;
  return round2(Math.min(100, (safeVal / originalAmount) * 100));
}

/**
 * Calculates whole calendar days elapsed since a quotation was shared (YYYY-MM-DD or ISO).
 * Returns null if no shared date is present.
 */
export function calculateDaysSinceShared(
  sharedDateOrIso: string | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!sharedDateOrIso) return null;
  const datePart = sharedDateOrIso.slice(0, 10);
  const parts = datePart.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const parsed = new Date(sharedDateOrIso);
    if (Number.isNaN(parsed.getTime())) return null;
    const refUtc = Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate()
    );
    const sharedUtc = Date.UTC(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate()
    );
    return Math.max(0, Math.floor((refUtc - sharedUtc) / 86_400_000));
  }

  const refUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const sharedUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.max(0, Math.floor((refUtc - sharedUtc) / 86_400_000));
}

/**
 * Sorts negotiation entries chronologically from oldest to newest.
 */
export function sortNegotiationsChronological(
  entries: NegotiationRecord[]
): NegotiationRecord[] {
  return [...entries].sort((a, b) => {
    const dateA = a.entryDate || a.createdAt.slice(0, 10);
    const dateB = b.entryDate || b.createdAt.slice(0, 10);
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    const createdDiff =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (createdDiff !== 0) return createdDiff;
    return (a.roundNumber ?? 0) - (b.roundNumber ?? 0);
  });
}

/**
 * Returns the latest negotiation entry (by chronological order), or null if none exist.
 */
export function getLatestNegotiationEntry(
  entries: NegotiationRecord[]
): NegotiationRecord | null {
  if (entries.length === 0) return null;
  const sorted = sortNegotiationsChronological(entries);
  return sorted[sorted.length - 1] ?? null;
}

/**
 * Validates the "Mark as Shared" form payload.
 */
export function validateShareQuotationInput(input: {
  sharedDate?: string;
  sharedVia?: string;
}): string | null {
  if (!input.sharedDate?.trim()) {
    return 'Shared date is required.';
  }
  if (
    !input.sharedVia ||
    !SHARING_CHANNELS.includes(input.sharedVia as SharingChannel)
  ) {
    return 'Select how the quotation was shared with the client.';
  }
  return null;
}

/**
 * Validates the "Add Negotiation Entry" form payload.
 */
export function validateNegotiationEntryInput(input: {
  entryDate?: string;
  clientFeedback?: string;
  status?: string;
  requestedDiscountType?: DiscountInputType;
  requestedDiscountValue?: number | null;
  clientExpectedAmount?: number | null;
  ourCounteroffer?: number | null;
}): string | null {
  if (!input.entryDate?.trim()) {
    return 'Negotiation date is required.';
  }
  if (!input.clientFeedback?.trim()) {
    return 'Client feedback is required.';
  }
  if (
    !input.status ||
    !NEGOTIATION_STATUSES.includes(input.status as NegotiationStatus)
  ) {
    return 'Select a valid negotiation status.';
  }
  if (
    input.requestedDiscountValue !== undefined &&
    input.requestedDiscountValue !== null
  ) {
    if (
      !Number.isFinite(input.requestedDiscountValue) ||
      input.requestedDiscountValue < 0
    ) {
      return 'Requested discount cannot be negative.';
    }
    if (
      input.requestedDiscountType === 'percent' &&
      input.requestedDiscountValue > 100
    ) {
      return 'Requested discount percentage cannot exceed 100%.';
    }
  }
  if (
    input.clientExpectedAmount !== undefined &&
    input.clientExpectedAmount !== null &&
    (!Number.isFinite(input.clientExpectedAmount) || input.clientExpectedAmount < 0)
  ) {
    return 'Client expected amount must be a valid non-negative number.';
  }
  if (
    input.ourCounteroffer !== undefined &&
    input.ourCounteroffer !== null &&
    (!Number.isFinite(input.ourCounteroffer) || input.ourCounteroffer < 0)
  ) {
    return 'Our counteroffer must be a valid non-negative number.';
  }
  return null;
}

/**
 * Validates the "Client Accepted" closure payload.
 */
export function validateClientAcceptanceInput(input: {
  finalAgreedAmount?: number | null;
  acceptedDate?: string;
}): string | null {
  if (
    input.finalAgreedAmount === undefined ||
    input.finalAgreedAmount === null ||
    !Number.isFinite(input.finalAgreedAmount) ||
    input.finalAgreedAmount <= 0
  ) {
    return 'Final agreed amount must be greater than 0.';
  }
  if (!input.acceptedDate?.trim()) {
    return 'Acceptance date is required.';
  }
  return null;
}

/**
 * Validates the "Client Rejected" closure payload.
 */
export function validateClientRejectionInput(input: {
  reason?: string;
}): string | null {
  if (!input.reason?.trim()) {
    return 'Rejection reason is required when marking a quotation as rejected by client.';
  }
  return null;
}
