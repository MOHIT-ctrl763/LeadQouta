import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Clock,
  CopyPlus,
  GitBranch,
  Handshake,
  IndianRupee,
  Share2,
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
import type {
  NegotiationPipelineItem,
  RevisionRequestItem,
} from '../../services/api';
import type { AuthUser } from '../../types';
import { formatDate, formatINR } from '../../utils/formatters';
import { usePermission } from '../../utils/permissions';

type NegotiationsTab = 'active' | 'revision_requests';

export function NegotiationsPage() {
  const { user } = useAuth();
  const { can } = usePermission();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [pipeline, setPipeline] = useState<NegotiationPipelineItem[]>([]);
  const [revisionRequests, setRevisionRequests] = useState<
    RevisionRequestItem[]
  >([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const initialStatusParam = searchParams.get('status');

  const [activeTab, setActiveTab] = useState<NegotiationsTab>(
    initialTabParam === 'revision_requests' ? 'revision_requests' : 'active'
  );
  const [statusFilter, setStatusFilter] = useState<
    '' | 'Shared with Client' | 'Negotiation'
  >(
    initialStatusParam === 'Shared with Client' ||
      initialStatusParam === 'Negotiation'
      ? initialStatusParam
      : ''
  );
  const [executiveFilter, setExecutiveFilter] = useState('');

  const [revisionTarget, setRevisionTarget] =
    useState<RevisionRequestItem | null>(null);
  const [isCreatingRevision, setIsCreatingRevision] = useState(false);

  const canViewLeads = can('leads', 'view');
  const showExecutiveFilter = user?.role !== 'SALES_EXECUTIVE';
  const showRevisionRequestsTab =
    user?.role === 'QUOTATION_EXECUTIVE' || user?.role === 'SUPER_ADMIN';

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [items, revReqs, userList] = await Promise.all([
        api.getNegotiationPipeline(),
        api.getRevisionRequests(),
        api.getUsers(),
      ]);
      setPipeline(items);
      setRevisionRequests(revReqs);
      setUsers(userList);
    } catch (err) {
      toastError(
        'Failed to load negotiations',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const executiveOptions = useMemo(() => {
    const execIds = new Set(pipeline.map((p) => p.quotation.salesExecutiveId));
    return users
      .filter(
        (u) =>
          execIds.has(u.id) ||
          u.role === 'SALES_EXECUTIVE' ||
          u.role === 'SALES_MANAGER'
      )
      .filter((u) => execIds.has(u.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [pipeline, users]);

  const filteredPipeline = useMemo(() => {
    return pipeline.filter((item) => {
      if (statusFilter && item.quotation.status !== statusFilter) return false;
      if (
        executiveFilter &&
        item.quotation.salesExecutiveId !== executiveFilter
      ) {
        return false;
      }
      return true;
    });
  }, [pipeline, statusFilter, executiveFilter]);

  const stats = useMemo(() => {
    let sharedCount = 0;
    let negotiatingCount = 0;
    let totalPipelineValue = 0;

    for (const item of pipeline) {
      if (item.quotation.status === 'Shared with Client') {
        sharedCount += 1;
      } else if (item.quotation.status === 'Negotiation') {
        negotiatingCount += 1;
      }
      totalPipelineValue += item.quotation.grandTotal;
    }

    return {
      total: pipeline.length,
      sharedCount,
      negotiatingCount,
      totalPipelineValue,
    };
  }, [pipeline]);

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

  const activeColumns: DataTableColumn<NegotiationPipelineItem>[] = useMemo(
    () => [
      {
        key: 'quotationCode',
        header: 'Quotation',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <div className="space-y-0.5">
            <Link
              to={`/quotations/${row.quotation.id}?tab=negotiation`}
              onClick={(e) => e.stopPropagation()}
              className="font-mono text-xs font-semibold text-brand-700 hover:underline"
            >
              {row.quotation.quotationCode} ({row.quotation.revision || 'R0'})
            </Link>
            {row.revisionRequested && (
              <span className="block text-[10px] font-semibold text-violet-700">
                Revision Requested
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'clientName',
        header: 'Client / Lead',
        className: '!px-2.5 max-w-[195px]',
        render: (row) => (
          <div className="min-w-0">
            <p
              className="truncate text-xs font-semibold text-slate-900"
              title={row.quotation.clientName}
            >
              {row.quotation.clientName}
            </p>
            {canViewLeads ? (
              <Link
                to={`/leads/${row.quotation.leadId}`}
                onClick={(e) => e.stopPropagation()}
                className="font-mono text-[11px] text-slate-500 hover:text-brand-700 hover:underline"
              >
                {row.quotation.leadCode}
              </Link>
            ) : (
              <span className="font-mono text-[11px] text-slate-500">
                {row.quotation.leadCode}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <div className="space-y-1">
            <StatusBadge status={row.quotation.status} />
            {row.lastNegotiationStatus && (
              <span className="block text-[10px] text-slate-500">
                Round: {row.lastNegotiationStatus}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'lastFeedback',
        header: 'Last Feedback',
        className: '!px-2.5 max-w-[260px]',
        render: (row) => (
          <p
            className="line-clamp-2 text-xs text-slate-700"
            title={row.lastFeedback}
          >
            {row.lastFeedback}
          </p>
        ),
      },
      {
        key: 'lastCounteroffer',
        header: 'Last Counteroffer',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap tabular-nums',
        render: (row) => (
          <div>
            <p className="text-xs font-semibold text-brand-800">
              {row.lastCounteroffer ? formatINR(row.lastCounteroffer) : '—'}
            </p>
            <p className="text-[10px] text-slate-500">
              Quote: {formatINR(row.quotation.grandTotal)}
            </p>
          </div>
        ),
      },
      {
        key: 'daysSinceShared',
        header: 'Days Since Shared',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap tabular-nums',
        render: (row) => {
          const days = row.daysSinceShared;
          if (days === null) {
            return <span className="text-xs text-slate-400">—</span>;
          }
          const isAging = days >= 7;
          return (
            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                isAging
                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {days === 0 ? 'Today' : `${days}d`}
            </span>
          );
        },
      },
      {
        key: 'salesExecutiveName',
        header: 'Executive',
        className: '!px-2.5 whitespace-nowrap text-xs text-slate-700',
        render: (row) => row.salesExecutiveName,
      },
      {
        key: 'action',
        header: 'Action',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/quotations/${row.quotation.id}?tab=negotiation`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Open
          </Link>
        ),
      },
    ],
    [canViewLeads]
  );

  const revisionColumns: DataTableColumn<RevisionRequestItem>[] = useMemo(
    () => [
      {
        key: 'quotationCode',
        header: 'Quotation',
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
        key: 'clientName',
        header: 'Client',
        className: '!px-2.5 max-w-[190px]',
        render: (row) => (
          <span
            className="block truncate text-xs font-semibold text-slate-900"
            title={row.quotation.clientName}
          >
            {row.quotation.clientName}
          </span>
        ),
      },
      {
        key: 'requestedByName',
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
        header: 'Revision Notes / Feedback',
        className: '!px-2.5 max-w-[260px]',
        render: (row) => (
          <p
            className="line-clamp-2 text-xs text-slate-700"
            title={row.notes || row.lastFeedback}
          >
            {row.notes || row.lastFeedback || '—'}
          </p>
        ),
      },
      {
        key: 'lastCounteroffer',
        header: 'Counteroffer',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap tabular-nums text-xs font-semibold text-brand-800',
        render: (row) =>
          row.lastCounteroffer ? formatINR(row.lastCounteroffer) : '—',
      },
      {
        key: 'action',
        header: 'Action',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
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
        ),
      },
    ],
    []
  );

  const hasFilters = Boolean(statusFilter || executiveFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Negotiations"
        description="Track shared quotations, client feedback, counteroffers, and commercial closures."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Negotiations' },
        ]}
      />

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Proposals"
          value={stats.total}
          subtext="Shared & negotiating"
          icon={Handshake}
        />
        <StatCard
          label="Shared with Client"
          value={stats.sharedCount}
          subtext="Awaiting first response"
          icon={Share2}
        />
        <StatCard
          label="In Negotiation"
          value={stats.negotiatingCount}
          subtext="Active counteroffer rounds"
          icon={Clock}
        />
        <StatCard
          label="Pipeline Value"
          value={formatINR(stats.totalPipelineValue)}
          subtext="Active quoted total"
          icon={IndianRupee}
        />
      </div>

      {/* Tabs for Quotation Executive / Super Admin */}
      {showRevisionRequestsTab && (
        <div className="border-b border-slate-200">
          <nav
            role="tablist"
            aria-label="Negotiation sections"
            className="-mb-px flex flex-wrap gap-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'active'}
              onClick={() => setActiveTab('active')}
              className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'active'
                  ? 'border-brand-700 text-brand-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
              }`}
            >
              <span>Active Negotiations</span>
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                {pipeline.length}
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

      {/* Table View */}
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
          emptyDescription="Quotations flagged with Revision Needed during client negotiation will appear here for revision creation."
        />
      ) : (
        <DataTable
          columns={activeColumns}
          data={filteredPipeline}
          isLoading={isLoading}
          searchable
          searchPlaceholder="Search QT no., client, feedback..."
          searchFilter={(row, query) =>
            [
              row.quotation.quotationCode,
              row.quotation.revision,
              row.quotation.clientName,
              row.quotation.leadCode,
              row.salesExecutiveName,
              row.lastFeedback,
            ]
              .join(' ')
              .toLowerCase()
              .includes(query)
          }
          onRowClick={(row) =>
            navigate(`/quotations/${row.quotation.id}?tab=negotiation`)
          }
          emptyTitle="No active negotiations"
          emptyDescription={
            hasFilters
              ? 'No shared or negotiating quotations match the selected filters.'
              : 'Approved quotations marked as Shared with Client or moved into Negotiation will appear here.'
          }
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by negotiation stage"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as '' | 'Shared with Client' | 'Negotiation'
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              >
                <option value="">All Active Statuses</option>
                <option value="Shared with Client">Shared with Client</option>
                <option value="Negotiation">Negotiation</option>
              </select>

              {showExecutiveFilter && (
                <select
                  aria-label="Filter by sales executive"
                  value={executiveFilter}
                  onChange={(e) => setExecutiveFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
                >
                  <option value="">All Executives</option>
                  {executiveOptions.map((exec) => (
                    <option key={exec.id} value={exec.id}>
                      {exec.fullName}
                    </option>
                  ))}
                </select>
              )}

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('');
                    setExecutiveFilter('');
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
