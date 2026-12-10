import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  DataTable,
  PageHeader,
  StatCard,
  StatusBadge,
  type DataTableColumn,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type {
  AuthUser,
  FollowUp,
  FollowUpType,
  Lead,
} from '../../types';
import {
  formatDate,
  formatIndianMobile,
  formatTime12h,
} from '../../utils/formatters';
import { usePermission } from '../../utils/permissions';
import {
  FOLLOW_UP_TYPES,
  classifyFollowUpBucket,
  isFollowUpOverdue,
  toLocalDateKey,
  type FollowUpBucket,
} from '../../utils/validators';
import {
  CompleteFollowUpModal,
  RescheduleFollowUpModal,
} from './FollowUpActionModals';
import { FollowUpFormModal } from './FollowUpFormModal';

type FollowUpTab = 'today' | 'overdue' | 'upcoming' | 'completed';

interface EnrichedFollowUp extends FollowUp {
  companyName: string;
  contactPerson: string;
  contactPhone: string;
  executiveName: string;
  isOverdue: boolean;
  bucket: FollowUpBucket;
}

const TABS: Array<{ id: FollowUpTab; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

function getTypeIcon(type: FollowUpType) {
  switch (type) {
    case 'Call':
      return Phone;
    case 'Meeting':
      return Users;
    case 'WhatsApp':
      return MessageSquare;
    case 'Email':
      return Mail;
    case 'Visit':
      return MapPin;
  }
}

function toTelHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `tel:+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `tel:+${digits}`;
  return `tel:+${digits}`;
}

export function FollowUpsPage() {
  const { user: currentUser } = useAuth();
  const { can } = usePermission();
  const { success, error: showError } = useToast();

  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const initialTab: FollowUpTab =
    initialTabParam === 'today' ||
    initialTabParam === 'overdue' ||
    initialTabParam === 'upcoming' ||
    initialTabParam === 'completed'
      ? initialTabParam
      : 'today';

  const [activeTab, setActiveTab] = useState<FollowUpTab>(initialTab);
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [executiveFilter, setExecutiveFilter] = useState<string>('');

  // Modals
  const [addOpen, setAddOpen] = useState(false);
  const [completingFollowUp, setCompletingFollowUp] =
    useState<FollowUp | null>(null);
  const [reschedulingFollowUp, setReschedulingFollowUp] =
    useState<FollowUp | null>(null);

  const canCreate = can('follow-ups', 'create');
  const canEdit = can('follow-ups', 'edit');
  const canFilterExecutive =
    currentUser?.role === 'SUPER_ADMIN' ||
    currentUser?.role === 'SALES_MANAGER';

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [followUpList, leadList, userList] = await Promise.all([
        api.getFollowUps(),
        api.getLeads(),
        api.getUsers(),
      ]);
      setFollowUps(followUpList);
      setLeads(leadList);
      setUsers(userList);
    } catch (err) {
      showError(
        'Failed to load follow-ups',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const leadMap = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const lead of leads) {
      map.set(lead.id, lead);
    }
    return map;
  }, [leads]);

  const userMap = useMemo(() => {
    const map = new Map<string, AuthUser>();
    for (const u of users) {
      map.set(u.id, u);
    }
    return map;
  }, [users]);

  const enrichedFollowUps = useMemo<EnrichedFollowUp[]>(() => {
    const todayKey = toLocalDateKey(new Date());
    return followUps.map((fu) => {
      const lead = leadMap.get(fu.leadId);
      const exec = userMap.get(fu.assignedTo);
      return {
        ...fu,
        companyName: lead?.clientName ?? '—',
        contactPerson: lead?.contactPerson ?? '—',
        contactPhone: lead?.contactPhone ?? '',
        executiveName: exec?.fullName ?? 'Unassigned',
        isOverdue: isFollowUpOverdue(fu, todayKey),
        bucket: classifyFollowUpBucket(fu, todayKey),
      };
    });
  }, [followUps, leadMap, userMap]);

  const bucketCounts = useMemo(() => {
    const counts: Record<FollowUpTab, number> = {
      today: 0,
      overdue: 0,
      upcoming: 0,
      completed: 0,
    };
    for (const item of enrichedFollowUps) {
      if (item.bucket === 'cancelled') continue;
      counts[item.bucket] += 1;
    }
    return counts;
  }, [enrichedFollowUps]);

  const executiveOptions = useMemo(() => {
    const ids = new Set(enrichedFollowUps.map((f) => f.assignedTo));
    return users
      .filter((u) => ids.has(u.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [enrichedFollowUps, users]);

  const tabRows = useMemo(() => {
    const filtered = enrichedFollowUps.filter((item) => {
      if (item.status === 'Cancelled') return false;
      if (item.bucket !== activeTab) return false;
      if (typeFilter && item.type !== typeFilter) return false;
      if (executiveFilter && item.assignedTo !== executiveFilter) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      const timeA = new Date(a.scheduledAt).getTime();
      const timeB = new Date(b.scheduledAt).getTime();
      if (activeTab === 'completed') {
        const compA = new Date(a.completedAt ?? a.updatedAt).getTime();
        const compB = new Date(b.completedAt ?? b.updatedAt).getTime();
        return compB - compA;
      }
      return timeA - timeB;
    });
  }, [enrichedFollowUps, activeTab, typeFilter, executiveFilter]);

  const hasActiveFilters = Boolean(typeFilter || executiveFilter);

  const columns: DataTableColumn<EnrichedFollowUp>[] = useMemo(
    () => [
      {
        key: 'leadCode',
        header: 'Lead ID',
        sortable: true,
        className: '!px-2 whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/leads/${row.leadId}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
          >
            {row.leadCode}
          </Link>
        ),
      },
      {
        key: 'companyName',
        header: 'Company',
        sortable: true,
        className: '!px-2 max-w-[135px]',
        render: (row) => (
          <span
            className="block truncate text-xs font-medium text-slate-900"
            title={row.companyName}
          >
            {row.companyName}
          </span>
        ),
      },
      {
        key: 'contactPerson',
        header: 'Contact',
        sortable: true,
        className: '!px-2 max-w-[105px]',
        render: (row) => (
          <span
            className="block truncate text-xs text-slate-700"
            title={row.contactPerson}
          >
            {row.contactPerson}
          </span>
        ),
      },
      {
        key: 'contactPhone',
        header: 'Mobile',
        className: '!px-2 whitespace-nowrap',
        render: (row) => {
          const href = toTelHref(row.contactPhone);
          if (!href) return <span className="text-slate-400">—</span>;
          return (
            <a
              href={href}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline tabular-nums text-xs"
            >
              <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{formatIndianMobile(row.contactPhone)}</span>
            </a>
          );
        },
      },
      {
        key: 'type',
        header: 'Type',
        sortable: true,
        className: '!px-2 whitespace-nowrap',
        render: (row) => {
          const Icon = getTypeIcon(row.type);
          return (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
              <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>{row.type}</span>
            </span>
          );
        },
      },
      {
        key: 'scheduledAt',
        header: 'Scheduled Date',
        sortable: true,
        className: '!px-2 whitespace-nowrap',
        render: (row) => (
          <div className="tabular-nums leading-tight">
            <div
              className={`text-xs font-medium ${
                row.isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-900'
              }`}
            >
              {formatDate(row.scheduledAt)}
            </div>
            <div
              className={`mt-0.5 text-[11px] ${
                row.isOverdue ? 'text-rose-600 font-medium' : 'text-slate-500'
              }`}
            >
              {formatTime12h(row.scheduledAt)}
              {row.isOverdue && ' · Overdue'}
            </div>
          </div>
        ),
      },
      {
        key: 'executiveName',
        header: 'Executive',
        sortable: true,
        className: '!px-2 max-w-[100px]',
        render: (row) => (
          <span
            className="block truncate text-xs text-slate-700"
            title={row.executiveName}
          >
            {row.executiveName}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        className: '!px-2 whitespace-nowrap',
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        className: '!px-2 whitespace-nowrap',
        render: (row) =>
          row.status === 'Pending' && canEdit ? (
            <div className="inline-flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCompletingFollowUp(row);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>Mark Completed</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setReschedulingFollowUp(row);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <CalendarClock className="h-3 w-3" aria-hidden="true" />
                <span>Reschedule</span>
              </button>
            </div>
          ) : (
            <Link
              to={`/leads/${row.leadId}`}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              View Lead
            </Link>
          ),
      },
    ],
    [canEdit]
  );

  const emptyCopy = useMemo(() => {
    switch (activeTab) {
      case 'today':
        return {
          title: 'No follow-ups scheduled for today',
          description:
            'You are all caught up for today. Add a follow-up to schedule a call, meeting, or visit.',
        };
      case 'overdue':
        return {
          title: 'No overdue follow-ups',
          description:
            'All past scheduled follow-ups have been completed or rescheduled.',
        };
      case 'upcoming':
        return {
          title: 'No upcoming follow-ups',
          description:
            'Schedule future touchpoints to keep active leads moving through the pipeline.',
        };
      case 'completed':
        return {
          title: 'No completed follow-ups yet',
          description:
            'Completed calls, meetings, and client responses will appear here for reference.',
        };
    }
  }, [activeTab]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Follow-ups"
        description="Track scheduled calls, meetings, WhatsApp updates, emails, and site visits across your active leads."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Follow-ups' },
        ]}
        actions={
          canCreate && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Follow-up</span>
            </button>
          )
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Today's Follow-ups"
          value={bucketCounts.today}
          subtext="Scheduled for today"
          icon={CalendarClock}
        />
        <StatCard
          label="Overdue"
          value={bucketCounts.overdue}
          subtext={
            bucketCounts.overdue > 0 ? 'Past due' : 'All up to date'
          }
          trend={
            bucketCounts.overdue > 0
              ? { label: 'Action needed', direction: 'down' }
              : { label: 'On track', direction: 'up' }
          }
          icon={AlertTriangle}
          className={
            bucketCounts.overdue > 0 ? 'border-rose-200 bg-rose-50/30' : ''
          }
        />
        <StatCard
          label="Upcoming"
          value={bucketCounts.upcoming}
          subtext="Scheduled after today"
          icon={CalendarDays}
        />
        <StatCard
          label="Completed"
          value={bucketCounts.completed}
          subtext="Logged with notes"
          icon={CalendarCheck2}
        />
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Follow-up schedule buckets"
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-200"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          const count = bucketCounts[tab.id];
          const isOverdueTab = tab.id === 'overdue' && count > 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative -mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? isOverdueTab
                    ? 'border-rose-600 text-rose-700'
                    : 'border-brand-700 text-brand-700'
                  : isOverdueTab
                    ? 'border-transparent text-rose-700 hover:border-rose-300'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums leading-none ${
                  isOverdueTab
                    ? 'bg-rose-100 text-rose-800'
                    : isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* DataTable */}
      <DataTable
        data={tabRows}
        columns={columns}
        isLoading={isLoading}
        searchable
        searchPlaceholder="Search lead, company, mobile..."
        searchFilter={(row, query) =>
          row.leadCode.toLowerCase().includes(query) ||
          row.companyName.toLowerCase().includes(query) ||
          row.contactPerson.toLowerCase().includes(query) ||
          row.contactPhone.toLowerCase().includes(query) ||
          row.executiveName.toLowerCase().includes(query) ||
          row.notes.toLowerCase().includes(query)
        }
        emptyTitle={
          hasActiveFilters
            ? 'No follow-ups match active filters'
            : emptyCopy.title
        }
        emptyDescription={
          hasActiveFilters
            ? 'Try clearing the type or executive filter to view all follow-ups in this tab.'
            : emptyCopy.description
        }
        emptyAction={
          hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('');
                setExecutiveFilter('');
              }}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset filters
            </button>
          ) : canCreate && activeTab !== 'completed' ? (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Follow-up</span>
            </button>
          ) : undefined
        }
        toolbar={
          <>
            <select
              aria-label="Filter by follow-up type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              <option value="">All Types</option>
              {FOLLOW_UP_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            {canFilterExecutive && (
              <select
                aria-label="Filter by executive"
                value={executiveFilter}
                onChange={(e) => setExecutiveFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              >
                <option value="">All Executives</option>
                {executiveOptions.map((exec) => (
                  <option key={exec.id} value={exec.id}>
                    {exec.fullName}
                  </option>
                ))}
              </select>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('');
                  setExecutiveFilter('');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </>
        }
      />

      {/* Add Follow-up Modal */}
      <FollowUpFormModal
        isOpen={addOpen}
        leads={leads}
        currentUserName={currentUser?.fullName ?? 'Current User'}
        onClose={() => setAddOpen(false)}
        onSaved={async ({ leadCode, autoCreatedNext }) => {
          success(
            'Follow-up saved',
            autoCreatedNext
              ? `Logged follow-up for ${leadCode} and scheduled the next pending follow-up.`
              : `Logged follow-up for ${leadCode}.`
          );
          await loadData();
        }}
      />

      {/* Mark Completed Modal */}
      <CompleteFollowUpModal
        followUp={completingFollowUp}
        lead={
          completingFollowUp
            ? leadMap.get(completingFollowUp.leadId) ?? null
            : null
        }
        onClose={() => setCompletingFollowUp(null)}
        onCompleted={async ({ autoCreatedNext }) => {
          success(
            'Follow-up completed',
            autoCreatedNext
              ? 'Marked completed and auto-created the next pending follow-up.'
              : 'Follow-up marked as completed with notes.'
          );
          await loadData();
        }}
      />

      {/* Reschedule Modal */}
      <RescheduleFollowUpModal
        followUp={reschedulingFollowUp}
        lead={
          reschedulingFollowUp
            ? leadMap.get(reschedulingFollowUp.leadId) ?? null
            : null
        }
        onClose={() => setReschedulingFollowUp(null)}
        onRescheduled={async () => {
          success(
            'Follow-up rescheduled',
            'Updated the scheduled follow-up date and time.'
          );
          await loadData();
        }}
      />
    </div>
  );
}
