import type { AnyEntityStatus, UserRole } from '../types';
import { getRoleLabel } from '../utils/permissions';

type BadgeTone = 'blue' | 'emerald' | 'amber' | 'rose' | 'slate' | 'indigo' | 'violet' | 'cyan';

const TONE_CLASSES: Record<BadgeTone, string> = {
  blue: 'bg-blue-50 text-blue-800 border-blue-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  violet: 'bg-violet-50 text-violet-800 border-violet-200',
  cyan: 'bg-cyan-50 text-cyan-800 border-cyan-200',
};

const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  // User / Client status
  Active: 'emerald',
  Inactive: 'slate',
  Prospect: 'blue',

  // Lead status
  New: 'blue',
  Contacted: 'cyan',
  Interested: 'indigo',
  'Follow-up Required': 'amber',
  'Quotation Requested': 'violet',
  'Quotation Sent': 'blue',
  Negotiation: 'amber',
  Won: 'emerald',
  Lost: 'rose',

  // Priority
  Low: 'slate',
  Medium: 'blue',
  High: 'rose',

  // Follow-up status
  Pending: 'amber',
  Completed: 'emerald',
  Cancelled: 'slate',

  // Quotation Request status
  Submitted: 'blue',
  'Under Review': 'cyan',
  'Clarification Required': 'amber',
  'In Progress': 'indigo',
  'Quotation Prepared': 'emerald',
  Rejected: 'rose',

  // Quotation status
  Draft: 'slate',
  'Pending Level 1 Approval': 'amber',
  'Pending Level 2 Approval': 'amber',
  'Changes Requested': 'amber',
  Approved: 'emerald',
  'Shared with Client': 'blue',
  Accepted: 'emerald',
  'Rejected by Client': 'rose',
  Superseded: 'slate',
  // Legacy fallback mappings
  'Pending Approval': 'amber',
  'Sent to Client': 'blue',
  'Under Negotiation': 'violet',
  Revised: 'cyan',
  Expired: 'slate',

  // Negotiation status (Stage 9)
  Ongoing: 'blue',
  'Awaiting Client': 'amber',
  'Revision Needed': 'violet',
  Agreed: 'emerald',
  Closed: 'slate',
  // Legacy negotiation status fallbacks
  Open: 'blue',
  'Counter Offered': 'amber',
  'Awaiting Approval': 'violet',
  'Closed Lost': 'rose',
};

const ROLE_TONE_MAP: Record<UserRole, BadgeTone> = {
  SUPER_ADMIN: 'indigo',
  SALES_MANAGER: 'blue',
  SALES_EXECUTIVE: 'cyan',
  QUOTATION_EXECUTIVE: 'violet',
  SENIOR_MANAGER: 'amber',
  UPPER_MANAGER: 'emerald',
};

export interface StatusBadgeProps {
  status: AnyEntityStatus | string;
  size?: 'sm' | 'md';
  className?: string;
}

export function StatusBadge({
  status,
  size = 'sm',
  className = '',
}: StatusBadgeProps) {
  const tone = STATUS_TONE_MAP[status] ?? 'slate';
  const sizeClass =
    size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';

  return (
    <span
      className={`inline-flex items-center font-medium leading-none rounded-md border whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]} ${sizeClass} ${className}`}
    >
      {status}
    </span>
  );
}

export interface RoleBadgeProps {
  role: UserRole;
  size?: 'sm' | 'md';
  className?: string;
}

export function RoleBadge({ role, size = 'sm', className = '' }: RoleBadgeProps) {
  const tone = ROLE_TONE_MAP[role] ?? 'slate';
  const sizeClass =
    size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';

  return (
    <span
      className={`inline-flex items-center font-medium leading-none rounded-md border whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]} ${sizeClass} ${className}`}
    >
      {getRoleLabel(role)}
    </span>
  );
}
