import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  CopyPlus,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  IndianRupee,
} from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  PageHeader,
  StatCard,
  StatusBadge,
  type DataTableColumn,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { RevisionRequestItem } from '../../services/api';
import type { AuthUser, Quotation, QuotationStatus } from '../../types';
import { formatDate, formatINR } from '../../utils/formatters';
import { usePermission } from '../../utils/permissions';
import {
  canEditQuotationStatus,
  QUOTATION_STATUSES,
  SALES_VISIBLE_QUOTATION_STATUSES,
} from '../../utils/quotationCalc';

type QuotationsTab = 'all' | 'revision_requests';

export function QuotationsPage() {
  const { user } = useAuth();
  const { can } = usePermission();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [revisionRequests, setRevisionRequests] = useState<
    RevisionRequestItem[]
  >([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const initialTabParam = searchParams.get('tab');
  const initialStatusParam = searchParams.get('status') as QuotationStatus | null;
  const initialScopeParam = searchParams.get('scope') ?? '';

  const [activeTab, setActiveTab] = useState<QuotationsTab>(
    initialTabParam === 'revision_requests' ? 'revision_requests' : 'all'
  );
  const [statusFilter, setStatusFilter] = useState<QuotationStatus | ''>(
    initialStatusParam && QUOTATION_STATUSES.includes(initialStatusParam)
      ? initialStatusParam
      : ''
  );
  const [scopeFilter, setScopeFilter] = useState<string>(initialScopeParam);
  const [revisionTarget, setRevisionTarget] =
    useState<RevisionRequestItem | null>(null);
  const [isCreatingRevision, setIsCreatingRevision] = useState(false);

  const isSalesRole =
    user?.role === 'SALES_EXECUTIVE' || user?.role === 'SALES_MANAGER';
  const showRevisionRequestsTab =
    user?.role === 'QUOTATION_EXECUTIVE' || user?.role === 'SUPER_ADMIN';
  const canCreateQuotation = can('quotations', 'create');
  const canEditQuotation = can('quotations', 'edit');
  const canViewLeads = can('leads', 'view');

  const availableStatuses = useMemo(
    () =>
      isSalesRole ? SALES_VISIBLE_QUOTATION_STATUSES : QUOTATION_STATUSES,
    [isSalesRole]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [qtList, userList, revReqs] = await Promise.all([
        api.getQuotations(),
        api.getUsers(),
        api.getRevisionRequests(),
      ]);
      setQuotations(qtList);
      setUsers(userList);
      setRevisionRequests(revReqs);
    } catch (err) {
      toastError(
        'Failed to load quotations',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmCreateRevision = async () => {
    if (!revisionTarget) return;
    setIsCreatingRevision(true);
    try {
      const created = await api.createQuotationRevision(
        revisionTarget.quotation.id
      );
      setRevisionTarget(null);
      success(
        'Revision created',
        `${created.quotationCode} (${created.revision}) created in Draft status. Previous revision marked Superseded.`
      );
      navigate(`/quotations/${created.id}`);
    } catch (err) {
      toastError(
        'Could not create revision',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsCreatingRevision(false);
    }
  };

  const userNameById = useMemo(
    () => new Map(users.map((u) => [u.id, u.fullName])),
    [users]
  );

  const filteredQuotations = useMemo(() => {
    return quotations.filter((qt) => {
      if (statusFilter) return qt.status === statusFilter;
      if (scopeFilter === 'pending') {
        return qt.status === 'Draft' || qt.status === 'Changes Requested';
      }
      if (scopeFilter === 'pending_approvals') {
        return (
          qt.status === 'Pending Level 1 Approval' ||
          qt.status === 'Pending Level 2 Approval'
        );
      }
      if (scopeFilter === 'approved_all') {
        return (
          qt.status === 'Approved' ||
          qt.status === 'Shared with Client' ||
          qt.status === 'Negotiation' ||
          qt.status === 'Accepted' ||
          qt.status === 'Rejected by Client'
        );
      }
      return true;
    });
  }, [quotations, statusFilter, scopeFilter]);

  const stats = useMemo(() => {
    let drafts = 0;
    let pending = 0;
    let approvedAndActive = 0;
    let sharedOrNegotiation = 0;
    let accepted = 0;
    let totalApprovedValue = 0;

    for (const qt of quotations) {
      if (qt.status === 'Draft' || qt.status === 'Changes Requested') {
        drafts += 1;
      } else if (
        qt.status === 'Pending Level 1 Approval' ||
        qt.status === 'Pending Level 2 Approval'
      ) {
        pending += 1;
      }
      if (
        qt.status === 'Approved' ||
        qt.status === 'Shared with Client' ||
        qt.status === 'Negotiation' ||
        qt.status === 'Accepted'
      ) {
        approvedAndActive += 1;
        totalApprovedValue += qt.grandTotal;
      }
      if (qt.status === 'Shared with Client' || qt.status === 'Negotiation') {
        sharedOrNegotiation += 1;
      }
      if (qt.status === 'Accepted') {
        accepted += 1;
      }
    }

    return {
      total: quotations.length,
      drafts,
      pending,
      approvedAndActive,
      sharedOrNegotiation,
      accepted,
      totalApprovedValue,
    };
  }, [quotations]);

  const columns: DataTableColumn<Quotation>[] = useMemo(
    () => [
      {
        key: 'quotationCode',
        header: 'Quotation No.',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/quotations/${row.id}`}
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
        className: '!px-2.5 max-w-[200px]',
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
        className: '!px-2.5 whitespace-nowrap',
        render: (row) =>
          canViewLeads ? (
            <Link
              to={`/leads/${row.leadId}`}
              onClick={(e) => e.stopPropagation()}
              className="font-mono text-xs font-medium text-slate-700 hover:text-brand-700 hover:underline"
            >
              {row.leadCode}
            </Link>
          ) : (
            <span className="font-mono text-xs font-medium text-slate-700">
              {row.leadCode}
            </span>
          ),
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
        key: 'status',
        header: 'Status',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: 'preparedBy',
        header: 'Prepared By',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap text-xs text-slate-700',
        render: (row) => userNameById.get(row.preparedBy) ?? '—',
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => {
          const showEdit =
            canEditQuotation && canEditQuotationStatus(row.status);
          return (
            <div className="inline-flex items-center justify-end gap-1.5">
              {showEdit && (
                <Link
                  to={`/quotations/${row.id}/edit`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Edit
                </Link>
              )}
              <Link
                to={`/quotations/${row.id}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                View
              </Link>
            </div>
          );
        },
      },
    ],
    [canViewLeads, canEditQuotation, userNameById]
  );

  const revisionColumns: DataTableColumn<RevisionRequestItem>[] = useMemo(
    () => [
      {
        key: 'quotationCode',
        header: 'Quotation',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/quotations/${row.quotation.id}?tab=negotiation`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
          >
            {row.quotation.quotationCode} ({row.quotation.revision || 'R0'})
          </Link>
        ),
      },
      {
        key: 'client',
        header: 'Client',
        className: '!px-2.5 max-w-[190px]',
        render: (row) => (
          <span
            className="block truncate font-medium text-slate-900"
            title={row.quotation.clientName}
          >
            {row.quotation.clientName}
          </span>
        ),
      },
      {
        key: 'requestedBy',
        header: 'Requested By',
        className: '!px-2.5 whitespace-nowrap text-xs text-slate-700',
        render: (row) => row.requestedByName,
      },
      {
        key: 'requestedAt',
        header: 'Requested Date',
        className: '!px-2.5 whitespace-nowrap tabular-nums text-xs text-slate-700',
        render: (row) => formatDate(row.requestedAt),
      },
      {
        key: 'notes',
        header: 'Revision Notes / Client Feedback',
        className: '!px-2.5 max-w-[260px]',
        render: (row) => (
          <span
            className="block truncate text-xs text-slate-700"
            title={row.notes || row.lastFeedback}
          >
            {row.notes || row.lastFeedback || '—'}
          </span>
        ),
      },
      {
        key: 'counteroffer',
        header: 'Counteroffer',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap tabular-nums text-xs font-semibold text-brand-800',
        render: (row) =>
          row.lastCounteroffer ? formatINR(row.lastCounteroffer) : '—',
      },
      {
        key: 'actions',
        header: 'Action',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRevisionTarget(row);
              }}
              className="inline-flex items-center gap-1 rounded-md bg-violet-700 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-violet-800"
            >
              <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Revision</span>
            </button>
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotations"
        description={
          isSalesRole
            ? 'View approved and client-ready commercial quotations for your assigned leads.'
            : 'Prepare commercial quotations from accepted requests, download GST PDFs, and submit for approval.'
        }
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Quotations' },
        ]}
        actions={
          canCreateQuotation && (
            <Link
              to="/quotation-requests"
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Create from Request</span>
            </Link>
          )
        }
      />

      {/* Summary Cards */}
      {isSalesRole ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Visible Quotations"
            value={stats.total}
            subtext="Approved & client-ready"
            icon={FileSpreadsheet}
          />
          <StatCard
            label="Active Proposals"
            value={stats.sharedOrNegotiation}
            subtext="Shared or in negotiation"
            icon={FileText}
          />
          <StatCard
            label="Accepted Quotes"
            value={stats.accepted}
            subtext="Confirmed by clients"
            icon={CheckCircle2}
          />
          <StatCard
            label="Approved Value"
            value={formatINR(stats.totalApprovedValue)}
            subtext="Total grand value"
            icon={IndianRupee}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total Quotations"
            value={stats.total}
            subtext="All revisions & drafts"
            icon={FileSpreadsheet}
          />
          <StatCard
            label="Drafts"
            value={stats.drafts}
            subtext="Editable in progress"
            icon={FileText}
          />
          <StatCard
            label="Pending Approval"
            value={stats.pending}
            subtext="Awaiting L1 / L2 review"
            icon={Clock}
          />
          <StatCard
            label="Approved & Active"
            value={stats.approvedAndActive}
            subtext="Cleared for client sharing"
            icon={CheckCircle2}
          />
        </div>
      )}

      {/* Tabs for Quotation Executive / Super Admin */}
      {showRevisionRequestsTab && (
        <div className="border-b border-slate-200">
          <nav
            role="tablist"
            aria-label="Quotation views"
            className="-mb-px flex flex-wrap gap-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'all'}
              onClick={() => setActiveTab('all')}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'all'
                  ? 'border-brand-700 text-brand-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
              }`}
            >
              <span>All Quotations</span>
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                {quotations.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'revision_requests'}
              onClick={() => setActiveTab('revision_requests')}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'revision_requests'
                  ? 'border-violet-700 text-violet-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
              }`}
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              <span>Revision Requests</span>
              <span
                className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                  revisionRequests.length > 0
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {revisionRequests.length}
              </span>
            </button>
          </nav>
        </div>
      )}

      {/* Quotations Table OR Revision Requests Table */}
      {activeTab === 'revision_requests' && showRevisionRequestsTab ? (
        <DataTable
          columns={revisionColumns}
          data={revisionRequests}
          isLoading={isLoading}
          searchable
          searchPlaceholder="Search QT no., client, notes..."
          searchFilter={(row, query) =>
            [
              row.quotation.quotationCode,
              row.quotation.revision,
              row.quotation.clientName,
              row.quotation.leadCode,
              row.requestedByName,
              row.notes,
              row.lastFeedback,
            ]
              .join(' ')
              .toLowerCase()
              .includes(query)
          }
          onRowClick={(row) =>
            navigate(`/quotations/${row.quotation.id}?tab=negotiation`)
          }
          emptyTitle="No pending revision requests"
          emptyDescription="When Sales marks a negotiation entry as Revision Needed and requests a revised quotation, it appears here for you to create the next revision."
        />
      ) : (
        <DataTable
          columns={columns}
          data={filteredQuotations}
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
              row.requestCode ?? '',
              preparedByName,
            ]
              .join(' ')
              .toLowerCase()
              .includes(query);
          }}
          onRowClick={(row) => navigate(`/quotations/${row.id}`)}
          emptyTitle="No quotations found"
          emptyDescription={
            statusFilter
              ? 'No quotations match the selected status filter.'
              : isSalesRole
                ? 'Only Approved or later quotations for your leads appear here.'
                : 'Open an "In Progress" quotation request to prepare your first quotation.'
          }
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              {scopeFilter && !statusFilter && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-medium text-brand-700">
                  <span>
                    {scopeFilter === 'pending'
                      ? 'Draft / Changes Requested'
                      : scopeFilter === 'pending_approvals'
                        ? 'Pending Approvals (L1 + L2)'
                        : 'Approved & Active'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setScopeFilter('');
                      setSearchParams({}, { replace: true });
                    }}
                    className="ml-0.5 font-semibold hover:text-brand-900"
                    aria-label="Clear filter"
                  >
                    ×
                  </button>
                </span>
              )}
              <select
                aria-label="Filter by quotation status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as QuotationStatus | '');
                  if (scopeFilter) {
                    setScopeFilter('');
                    setSearchParams({}, { replace: true });
                  }
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              >
                <option value="">All Statuses</option>
                {availableStatuses.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
              {(statusFilter || scopeFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('');
                    setScopeFilter('');
                    setSearchParams({}, { replace: true });
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Clear
                </button>
              )}
            </div>
          }
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(revisionTarget)}
        onClose={() => setRevisionTarget(null)}
        onConfirm={() => void handleConfirmCreateRevision()}
        title={
          revisionTarget
            ? `Create Revision for ${revisionTarget.quotation.quotationCode}?`
            : 'Create Revision?'
        }
        message={
          revisionTarget
            ? `This will copy ${revisionTarget.quotation.quotationCode} (${revisionTarget.quotation.revision || 'R0'}) into a new Draft revision and mark the current version as Superseded. The new revision must pass both Level 1 and Level 2 approval again.`
            : ''
        }
        confirmLabel="Create Revision"
        variant="primary"
        isLoading={isCreatingRevision}
      />
    </div>
  );
}
