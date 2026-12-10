import { Link } from 'react-router-dom';
import {
  Clock,
  FileText,
  GitBranch,
  Handshake,
  MessageSquareText,
  User as UserIcon,
} from 'lucide-react';
import { EmptyState, StatusBadge } from '../../components';
import type { NegotiationRecord } from '../../types';
import { formatDate, formatDateTime, formatINR } from '../../utils/formatters';
import { getRoleLabel } from '../../utils/permissions';

export interface NegotiationTimelineProps {
  entries: NegotiationRecord[];
  showQuotationLink?: boolean;
  canRequestRevision?: boolean;
  revisionAlreadyRequested?: boolean;
  onRequestRevision?: (entry: NegotiationRecord) => void;
  emptyTitle?: string;
  emptyDescription?: string;
}

function formatRequestedDiscount(entry: NegotiationRecord): string {
  if (
    entry.requestedDiscountType === 'amount' &&
    entry.requestedDiscountValue &&
    entry.requestedDiscountValue > 0
  ) {
    const pctPart =
      entry.discountRequestedPercent > 0
        ? ` (${entry.discountRequestedPercent}%)`
        : '';
    return `${formatINR(entry.requestedDiscountValue)}${pctPart}`;
  }
  if (
    entry.requestedDiscountValue &&
    entry.requestedDiscountValue > 0 &&
    entry.requestedDiscountType === 'percent'
  ) {
    return `${entry.requestedDiscountValue}%`;
  }
  if (entry.discountRequestedPercent > 0) {
    return `${entry.discountRequestedPercent}%`;
  }
  return '—';
}

function getMarkerColor(status: NegotiationRecord['status']): string {
  switch (status) {
    case 'Agreed':
      return 'bg-emerald-600';
    case 'Revision Needed':
      return 'bg-violet-600';
    case 'Awaiting Client':
      return 'bg-amber-500';
    case 'Closed':
      return 'bg-slate-500';
    default:
      return 'bg-brand-700';
  }
}

export function NegotiationTimeline({
  entries,
  showQuotationLink = false,
  canRequestRevision = false,
  revisionAlreadyRequested = false,
  onRequestRevision,
  emptyTitle = 'No negotiation entries yet',
  emptyDescription = 'Log client feedback, requested discounts, and counteroffers once the quotation has been shared.',
}: NegotiationTimelineProps) {
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={Handshake}
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Negotiation Timeline
          </h3>
          <p className="text-xs text-slate-500">
            Chronological history from oldest to newest, with client feedback,
            discounts, and counteroffers.
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500 tabular-nums">
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      <ol className="relative space-y-6 border-l border-slate-200 pl-6">
        {entries.map((entry, idx) => {
          const isRevisionNeeded = entry.status === 'Revision Needed';
          const showRevisionAction =
            isRevisionNeeded &&
            canRequestRevision &&
            !revisionAlreadyRequested &&
            Boolean(onRequestRevision);
          const authorName = entry.addedByName || 'Sales Team';
          const authorRoleLabel = entry.addedByRole
            ? getRoleLabel(entry.addedByRole)
            : '';

          return (
            <li key={entry.id} className="relative">
              <span
                aria-hidden="true"
                className={`absolute -left-[31px] top-1.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white ${getMarkerColor(
                  entry.status
                )}`}
              />

              <article className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:p-5">
                {/* Entry Header */}
                <div className="flex flex-col gap-2 border-b border-slate-200/80 pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 tabular-nums">
                      Round #{entry.roundNumber || idx + 1}
                    </span>
                    <StatusBadge status={entry.status} />
                    {showQuotationLink && (
                      <Link
                        to={`/quotations/${entry.quotationId}?tab=negotiation`}
                        className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 font-mono text-xs font-semibold text-brand-700 hover:bg-brand-100"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {entry.quotationCode}
                          {entry.quotationRevision
                            ? ` (${entry.quotationRevision})`
                            : ''}
                        </span>
                      </Link>
                    )}
                    <span className="text-xs font-medium text-slate-600 tabular-nums">
                      Date: {formatDate(entry.entryDate || entry.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <UserIcon
                        className="h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                      <span>{authorName}</span>
                      {authorRoleLabel && (
                        <span className="font-normal text-slate-500">
                          · {authorRoleLabel}
                        </span>
                      )}
                    </span>
                    <time
                      dateTime={entry.createdAt}
                      className="inline-flex items-center gap-1 tabular-nums whitespace-nowrap"
                    >
                      <Clock
                        className="h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                      <span>{formatDateTime(entry.createdAt)}</span>
                    </time>
                  </div>
                </div>

                {/* Client Feedback */}
                <div className="mt-3.5 space-y-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <MessageSquareText
                        className="h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                      <span>Client Feedback</span>
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-900 whitespace-pre-line">
                      {entry.clientFeedback}
                    </p>
                  </div>

                  {/* Commercial Numbers */}
                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200/80 bg-white p-3.5 sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">
                        Quoted Value
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-800 tabular-nums">
                        {formatINR(entry.originalAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">
                        Requested Discount
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-rose-700 tabular-nums">
                        {formatRequestedDiscount(entry)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">
                        Client Expected
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900 tabular-nums">
                        {entry.clientProposedAmount &&
                        entry.clientProposedAmount > 0
                          ? formatINR(entry.clientProposedAmount)
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">
                        Our Counteroffer
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-brand-800 tabular-nums">
                        {entry.companyRevisedAmount &&
                        entry.companyRevisedAmount > 0
                          ? formatINR(entry.companyRevisedAmount)
                          : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Remarks */}
                  {(entry.remarks || entry.internalNotes) && (
                    <div className="rounded-lg border border-slate-200/70 bg-white/80 px-3.5 py-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Remarks
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                        {entry.remarks || entry.internalNotes}
                      </p>
                    </div>
                  )}

                  {/* Revision Needed Action */}
                  {showRevisionAction && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3.5 py-2.5">
                      <p className="text-xs font-medium text-violet-900">
                        Commercial revision needed — notify the Quotation
                        Executive to prepare a revised quotation.
                      </p>
                      <button
                        type="button"
                        onClick={() => onRequestRevision?.(entry)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-800 whitespace-nowrap"
                      >
                        <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Request Revised Quotation</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
