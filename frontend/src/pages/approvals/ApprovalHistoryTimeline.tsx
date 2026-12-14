import {
  CheckCircle2,
  CheckSquare,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import { EmptyState, StatusBadge } from '../../components';
import type { ApprovalAction, ApprovalRecord } from '../../types';
import { formatDate, formatTime12h } from '../../utils/formatters';

export interface ApprovalHistoryTimelineProps {
  records: ApprovalRecord[];
  requestedBy?: {
    name: string;
    roleLabel?: string;
    timestamp?: string;
    requestCode?: string;
  } | null;
  emptyTitle?: string;
  emptyDescription?: string;
  compact?: boolean;
}

function getActionVisual(action: ApprovalAction) {
  switch (action) {
    case 'Approved':
      return {
        icon: CheckCircle2,
        ringClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'Rejected':
      return {
        icon: XCircle,
        ringClass: 'border-rose-200 bg-rose-50 text-rose-700',
      };
    case 'Changes Requested':
      return {
        icon: RotateCcw,
        ringClass: 'border-amber-200 bg-amber-50 text-amber-700',
      };
    case 'Submitted':
    default:
      return {
        icon: Send,
        ringClass: 'border-blue-200 bg-blue-50 text-blue-700',
      };
  }
}

export function ApprovalHistoryTimeline({
  records,
  requestedBy,
  emptyTitle = 'No approval history yet',
  emptyDescription = 'Submission, Level 1, and Level 2 approval decisions with timestamps and remarks will appear here.',
  compact = false,
}: ApprovalHistoryTimelineProps) {
  if ((!records || records.length === 0) && !requestedBy) {
    return (
      <EmptyState
        icon={CheckSquare}
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return (
    <ol
      aria-label="Approval history timeline"
      className={compact ? 'space-y-3' : 'space-y-4'}
    >
      {records.map((record, index) => {
        const visual = getActionVisual(record.action);
        const Icon = visual.icon;
        const timestamp = record.decidedAt || record.createdAt;
        const isLast = index === records.length - 1;
        const levelLabel =
          record.action === 'Submitted'
            ? 'Level 1 Queue'
            : `Level ${record.approvalLevel}`;

        return (
          <li key={record.id} className="relative flex gap-3.5">
            {/* Vertical connector line */}
            {!isLast && (
              <span
                aria-hidden="true"
                className="absolute left-[17px] top-9 bottom-[-16px] w-px bg-slate-200"
              />
            )}

            {/* Action Icon Node */}
            <div
              className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${visual.ringClass}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>

            {/* Content Card */}
            <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {record.approverName}
                  </span>
                  <StatusBadge status={record.action} size="sm" />
                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {levelLabel}
                  </span>
                  <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-800">
                    {record.revision || 'R0'}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                  <span>{formatDate(timestamp)}</span>
                  <span aria-hidden="true">&bull;</span>
                  <span>{formatTime12h(timestamp)}</span>
                </div>
              </div>

              {record.rejectionReason && (
                <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs text-rose-900">
                  <span className="font-semibold">Rejection Reason: </span>
                  <span className="whitespace-pre-line">
                    {record.rejectionReason}
                  </span>
                </div>
              )}

              {record.remarks && (
                <div className="mt-2.5 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs text-slate-700">
                  <span className="font-semibold text-slate-800">
                    {record.action === 'Submitted' ? 'Note: ' : 'Remarks: '}
                  </span>
                  <span className="whitespace-pre-line">{record.remarks}</span>
                </div>
              )}
            </div>
          </li>
        );
      })}
      {requestedBy && (
        <li className="relative flex gap-3.5">
          <div
            className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-indigo-700"
            aria-hidden="true"
          >
            <Send className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {requestedBy.name}
                </span>
                <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  Requested
                </span>
                {requestedBy.roleLabel && (
                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {requestedBy.roleLabel}
                  </span>
                )}
              </div>
              {requestedBy.timestamp && (
                <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                  <span>{formatDate(requestedBy.timestamp)}</span>
                  <span aria-hidden="true">&bull;</span>
                  <span>{formatTime12h(requestedBy.timestamp)}</span>
                </div>
              )}
            </div>
            {requestedBy.requestCode && (
              <div className="mt-2.5 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold text-slate-800">Note: </span>
                <span>
                  Requested quotation ({requestedBy.requestCode})
                </span>
              </div>
            )}
          </div>
        </li>
      )}
    </ol>
  );
}
