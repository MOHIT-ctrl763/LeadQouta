import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Eye,
  IndianRupee,
  RotateCcw,
  ShieldCheck,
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
import type { ApprovalQueueTab } from '../../services/api';
import type { AuthUser, Quotation } from '../../types';
import { formatDate, formatINR } from '../../utils/formatters';

interface TabConfig {
  id: ApprovalQueueTab;
  label: string;
}

export function ApprovalsPage() {
  const { user } = useAuth();
  const { error: toastError } = useToast();
  const navigate = useNavigate();

  const isSeniorManager = user?.role === 'SENIOR_MANAGER';
  const isUpperManager = user?.role === 'UPPER_MANAGER';
  const isAdmin = user?.role === 'SUPER_ADMIN';

  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const initialTab: ApprovalQueueTab =
    initialTabParam === 'pending' ||
    initialTabParam === 'approved' ||
    initialTabParam === 'rejected_returned' ||
    (initialTabParam === 'all' && isAdmin)
      ? initialTabParam
      : 'pending';

  const [activeTab, setActiveTab] = useState<ApprovalQueueTab>(initialTab);
  const [pendingList, setPendingList] = useState<Quotation[]>([]);
  const [approvedList, setApprovedList] = useState<Quotation[]>([]);
  const [rejectedReturnedList, setRejectedReturnedList] = useState<Quotation[]>([]);
  const [allList, setAllList] = useState<Quotation[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [pending, approved, returned, allQuotes, userList] =
        await Promise.all([
          api.getApprovalQueue('pending'),
          api.getApprovalQueue('approved'),
          api.getApprovalQueue('rejected_returned'),
          isAdmin ? api.getApprovalQueue('all') : Promise.resolve([]),
          api.getUsers(),
        ]);
      setPendingList(pending);
      setApprovedList(approved);
      setRejectedReturnedList(returned);
      setAllList(allQuotes);
      setUsers(userList);
    } catch (err) {
      toastError(
        'Failed to load approvals',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, toastError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const userNameById = useMemo(
    () => new Map(users.map((u) => [u.id, u.fullName])),
    [users]
  );

  const tabs: TabConfig[] = useMemo(() => {
    if (isAdmin) {
      return [
        { id: 'pending', label: 'All Pending' },
        { id: 'approved', label: 'Approved' },
        { id: 'rejected_returned', label: 'Rejected / Returned' },
        { id: 'all', label: 'All Quotations' },
      ];
    }
    return [
      { id: 'pending', label: 'Pending My Approval' },
      { id: 'approved', label: 'Approved by Me' },
      { id: 'rejected_returned', label: 'Rejected / Returned' },
    ];
  }, [isAdmin]);

  const activeRows = useMemo(() => {
    if (activeTab === 'pending') return pendingList;
    if (activeTab === 'approved') return approvedList;
    if (activeTab === 'rejected_returned') return rejectedReturnedList;
    return allList;
  }, [activeTab, pendingList, approvedList, rejectedReturnedList, allList]);

  const tabCounts = useMemo(
    () => ({
      pending: pendingList.length,
      approved: approvedList.length,
      rejected_returned: rejectedReturnedList.length,
      all: allList.length,
    }),
    [pendingList.length, approvedList.length, rejectedReturnedList.length, allList.length]
  );

  const pendingValue = useMemo(
    () => pendingList.reduce((sum, q) => sum + q.grandTotal, 0),
    [pendingList]
  );

  const adminPendingL1 = useMemo(
    () =>
      pendingList.filter((q) => q.status === 'Pending Level 1 Approval').length,
    [pendingList]
  );
  const adminPendingL2 = useMemo(
    () =>
      pendingList.filter((q) => q.status === 'Pending Level 2 Approval').length,
    [pendingList]
  );

  const columns: DataTableColumn<Quotation>[] = useMemo(
    () => [
      {
        key: 'quotationCode',
        header: 'Quotation No.',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/approvals/${row.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
          >
            {row.quotationCode}
          </Link>
        ),
      },
      {
        key: 'revision',
        header: 'Rev',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
            {row.revision || 'R0'}
          </span>
        ),
      },
      {
        key: 'clientName',
        header: 'Client',
        sortable: true,
        className: '!px-2.5 max-w-[220px]',
        render: (row) => (
          <span
            className="block truncate font-medium text-slate-900"
            title={row.clientName}
          >
            {row.clientName}
          </span>
        ),
      },
      {
        key: 'leadCode',
        header: 'Lead ID',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap font-mono text-xs text-slate-700',
        render: (row) => row.leadCode,
      },
      {
        key: 'quotationDate',
        header: 'Date',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap tabular-nums text-xs text-slate-700',
        render: (row) => formatDate(row.quotationDate),
      },
      {
        key: 'grandTotal',
        header: 'Grand Total',
        align: 'right',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap tabular-nums font-semibold text-slate-900',
        render: (row) => formatINR(row.grandTotal),
      },
      {
        key: 'preparedBy',
        header: 'Prepared By',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap text-xs text-slate-700',
        render: (row) => userNameById.get(row.preparedBy) ?? '—',
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: 'actions',
        header: 'Action',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => {
          const canReviewNow =
            (isSeniorManager && row.status === 'Pending Level 1 Approval') ||
            (isUpperManager && row.status === 'Pending Level 2 Approval');
          return (
            <Link
              to={`/approvals/${row.id}`}
              onClick={(e) => e.stopPropagation()}
              className={
                canReviewNow
                  ? 'inline-flex items-center rounded-md bg-brand-700 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-brand-800'
                  : 'inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50'
              }
            >
              {canReviewNow ? 'Review' : 'View'}
            </Link>
          );
        },
      },
    ],
    [isSeniorManager, isUpperManager, userNameById]
  );

  const pageTitle = isSeniorManager
    ? 'Approvals — Level 1 (Senior Manager)'
    : isUpperManager
      ? 'Approvals — Level 2 (Upper Manager)'
      : 'Approvals — Overview (Read-Only)';

  const pageDescription = isSeniorManager
    ? 'Review newly submitted quotations at Level 1 before forwarding them to Upper Manager for final sign-off.'
    : isUpperManager
      ? 'Review Level 1 approved quotations and grant final Level 2 approval to release them to Sales.'
      : 'Monitor all quotations across Level 1 and Level 2 approval stages. Super Admin has read-only access.';

  return (
    <div className="space-y-6">
      <PageHeader
        title={pageTitle}
        description={pageDescription}
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Approvals' },
        ]}
        actions={
          isAdmin ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
              <Eye className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>Read-Only Mode</span>
            </span>
          ) : null
        }
      />

      {/* KPI Summary Cards */}
      {isAdmin ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Pending Level 1"
            value={adminPendingL1}
            subtext="Awaiting Senior Manager"
            icon={Clock}
          />
          <StatCard
            label="Pending Level 2"
            value={adminPendingL2}
            subtext="Awaiting Upper Manager"
            icon={ShieldCheck}
          />
          <StatCard
            label="Approved Quotations"
            value={approvedList.length}
            subtext="Cleared both levels"
            icon={CheckCircle2}
          />
          <StatCard
            label="Rejected / Returned"
            value={rejectedReturnedList.length}
            subtext="Needs rework or revision"
            icon={RotateCcw}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Pending My Approval"
            value={pendingList.length}
            subtext={
              isSeniorManager ? 'Level 1 queue' : 'Level 2 final queue'
            }
            icon={Clock}
          />
          <StatCard
            label="Approved by Me"
            value={approvedList.length}
            subtext={
              isSeniorManager
                ? 'Forwarded to Level 2'
                : 'Released to Sales team'
            }
            icon={CheckCircle2}
          />
          <StatCard
            label="Rejected / Returned"
            value={rejectedReturnedList.length}
            subtext="Changes requested or rejected"
            icon={RotateCcw}
          />
          <StatCard
            label="Pending Queue Value"
            value={formatINR(pendingValue)}
            subtext="Total awaiting review"
            icon={IndianRupee}
          />
        </div>
      )}

      {/* Queue Tabs */}
      <div className="border-b border-slate-200">
        <nav
          role="tablist"
          aria-label="Approval queue tabs"
          className="-mb-px flex flex-wrap gap-6"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const count = tabCounts[tab.id];
            const isPendingAlert = tab.id === 'pending' && count > 0;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-brand-700 text-brand-700'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                    isPendingAlert
                      ? 'bg-rose-600 text-white'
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
        </nav>
      </div>

      {/* Queue DataTable */}
      <DataTable
        columns={columns}
        data={activeRows}
        isLoading={isLoading}
        searchable
        searchPlaceholder="Search QT no., client, lead..."
        searchFilter={(row, query) => {
          const preparedByName = userNameById.get(row.preparedBy) ?? '';
          return [
            row.quotationCode,
            row.revision,
            row.clientName,
            row.leadCode,
            row.status,
            preparedByName,
          ]
            .join(' ')
            .toLowerCase()
            .includes(query);
        }}
        onRowClick={(row) => navigate(`/approvals/${row.id}`)}
        emptyTitle={
          activeTab === 'pending'
            ? 'No quotations pending approval'
            : activeTab === 'approved'
              ? 'No approved quotations yet'
              : activeTab === 'rejected_returned'
                ? 'No rejected or returned quotations'
                : 'No quotations in approval workflow'
        }
        emptyDescription={
          activeTab === 'pending'
            ? isSeniorManager
              ? 'Submitted quotations awaiting Level 1 Senior Manager review will appear here.'
              : isUpperManager
                ? 'Quotations approved at Level 1 and awaiting Level 2 Upper Manager sign-off will appear here.'
                : 'All Level 1 and Level 2 pending quotations are currently cleared.'
            : 'Records matching this category will appear here once approval actions are taken.'
        }
      />
    </div>
  );
}
