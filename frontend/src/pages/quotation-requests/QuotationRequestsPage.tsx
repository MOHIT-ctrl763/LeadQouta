import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  HelpCircle,
  Inbox,
  RotateCcw,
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
  QuotationRequest,
  QuotationRequestStatus,
} from '../../types';
import { formatDate } from '../../utils/formatters';
import { usePermission } from '../../utils/permissions';
import { QUOTATION_REQUEST_STATUSES } from '../../utils/validators';

type RequestStatusTab = 'All' | QuotationRequestStatus;

interface EnrichedQuotationRequest extends QuotationRequest {
  requestedByName: string;
}

export function QuotationRequestsPage() {
  const { user: currentUser } = useAuth();
  const { can } = usePermission();
  const { error: showError } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [requests, setRequests] = useState<QuotationRequest[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const initialStatus = searchParams.get('status') as RequestStatusTab | null;
  const initialScope = searchParams.get('scope');
  const validInitialTab: RequestStatusTab =
    initialStatus &&
    (initialStatus === 'All' ||
      QUOTATION_REQUEST_STATUSES.includes(initialStatus))
      ? initialStatus
      : 'All';

  const [activeTab, setActiveTab] = useState<RequestStatusTab>(validInitialTab);
  const [pendingScopeOnly, setPendingScopeOnly] = useState(
    initialScope === 'pending'
  );
  const [requestedByFilter, setRequestedByFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const canViewLeads = can('leads', 'view');
  const hidesDrafts =
    currentUser?.role === 'QUOTATION_EXECUTIVE' ||
    currentUser?.role === 'SENIOR_MANAGER';
  const canFilterRequester = currentUser?.role !== 'SALES_EXECUTIVE';

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [requestList, userList] = await Promise.all([
        api.getQuotationRequests(),
        api.getUsers(),
      ]);
      setRequests(requestList);
      setUsers(userList);
    } catch (err) {
      showError(
        'Failed to load quotation requests',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const userMap = useMemo(() => {
    const map = new Map<string, AuthUser>();
    for (const u of users) {
      map.set(u.id, u);
    }
    return map;
  }, [users]);

  const enrichedRequests = useMemo<EnrichedQuotationRequest[]>(
    () =>
      requests.map((qr) => ({
        ...qr,
        requestedByName: userMap.get(qr.requestedBy)?.fullName ?? 'Unknown',
      })),
    [requests, userMap]
  );

  const visibleTabs = useMemo<RequestStatusTab[]>(() => {
    const statuses = hidesDrafts
      ? QUOTATION_REQUEST_STATUSES.filter((s) => s !== 'Draft')
      : QUOTATION_REQUEST_STATUSES;
    return ['All', ...statuses];
  }, [hidesDrafts]);

  const statusCounts = useMemo(() => {
    const counts: Record<RequestStatusTab, number> = {
      All: enrichedRequests.length,
      Draft: 0,
      Submitted: 0,
      'Under Review': 0,
      'Clarification Required': 0,
      'In Progress': 0,
      'Quotation Prepared': 0,
    };
    for (const qr of enrichedRequests) {
      counts[qr.status] = (counts[qr.status] ?? 0) + 1;
    }
    return counts;
  }, [enrichedRequests]);

  const requesterOptions = useMemo(() => {
    const ids = new Set(enrichedRequests.map((r) => r.requestedBy));
    return users
      .filter((u) => ids.has(u.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [enrichedRequests, users]);

  const filteredRequests = useMemo(() => {
    return enrichedRequests.filter((qr) => {
      if (pendingScopeOnly && activeTab === 'All') {
        if (
          qr.status !== 'Under Review' &&
          qr.status !== 'Clarification Required'
        ) {
          return false;
        }
      } else if (activeTab !== 'All' && qr.status !== activeTab) {
        return false;
      }
      if (requestedByFilter && qr.requestedBy !== requestedByFilter) return false;
      if (dateFrom && qr.createdAt.slice(0, 10) < dateFrom) return false;
      if (dateTo && qr.createdAt.slice(0, 10) > dateTo) return false;
      return true;
    });
  }, [
    enrichedRequests,
    activeTab,
    pendingScopeOnly,
    requestedByFilter,
    dateFrom,
    dateTo,
  ]);

  const hasActiveFilters = Boolean(
    pendingScopeOnly || requestedByFilter || dateFrom || dateTo
  );

  const clearPendingScope = () => {
    setPendingScopeOnly(false);
    if (searchParams.get('scope')) {
      const next = new URLSearchParams(searchParams);
      next.delete('scope');
      setSearchParams(next, { replace: true });
    }
  };

  const columns: DataTableColumn<EnrichedQuotationRequest>[] = useMemo(
    () => [
      {
        key: 'requestCode',
        header: 'Request ID',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/quotation-requests/${row.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
          >
            {row.requestCode}
          </Link>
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
        key: 'clientName',
        header: 'Company',
        sortable: true,
        className: '!px-2.5 max-w-[195px]',
        render: (row) => (
          <span
            className="block truncate text-xs font-medium text-slate-900"
            title={row.clientName}
          >
            {row.clientName}
          </span>
        ),
      },
      {
        key: 'requestedByName',
        header: 'Requested By',
        sortable: true,
        className: '!px-2.5 max-w-[130px]',
        render: (row) => (
          <span
            className="block truncate text-xs text-slate-700"
            title={row.requestedByName}
          >
            {row.requestedByName}
          </span>
        ),
      },
      {
        key: 'createdAt',
        header: 'Date',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <span className="text-xs text-slate-700 tabular-nums">
            {formatDate(row.createdAt)}
          </span>
        ),
      },
      {
        key: 'requiredByDate',
        header: 'Required By',
        sortable: true,
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <span className="text-xs text-slate-700 tabular-nums">
            {row.requiredByDate ? formatDate(row.requiredByDate) : '—'}
          </span>
        ),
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
        header: 'Actions',
        align: 'right',
        className: '!px-2.5 whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/quotation-requests/${row.id}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            View
          </Link>
        ),
      },
    ],
    [canViewLeads]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotation Requests"
        description={
          hidesDrafts
            ? 'Review submitted quotation requests, ask technical clarifications, and accept scoped inquiries for costing.'
            : 'Track quotation requests raised from leads, respond to estimation clarifications, and monitor status progress.'
        }
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Quotation Requests' },
        ]}
        actions={
          canViewLeads && (
            <Link
              to="/leads"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              <span>Raise from Lead</span>
            </Link>
          )
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="New Submitted"
          value={statusCounts.Submitted}
          subtext="Awaiting review"
          icon={Inbox}
        />
        <StatCard
          label="Active Review"
          value={statusCounts['Under Review'] + statusCounts['In Progress']}
          subtext="Under review & in progress"
          icon={Clock}
        />
        <StatCard
          label="Clarification Required"
          value={statusCounts['Clarification Required']}
          subtext={
            statusCounts['Clarification Required'] > 0
              ? 'Pending sales reply'
              : 'No open queries'
          }
          icon={HelpCircle}
          className={
            statusCounts['Clarification Required'] > 0
              ? 'border-amber-200 bg-amber-50/30'
              : ''
          }
        />
        <StatCard
          label="Quotation Prepared"
          value={statusCounts['Quotation Prepared']}
          subtext="Proposal ready"
          icon={CheckCircle2}
        />
      </div>

      {/* Status Tabs */}
      <div
        role="tablist"
        aria-label="Quotation request status filters"
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-200"
      >
        {visibleTabs.map((tab) => {
          const isActive = activeTab === tab;
          const count = statusCounts[tab] ?? 0;
          const isClarificationHighlight =
            tab === 'Clarification Required' && count > 0;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab)}
              className={`relative -mb-px inline-flex items-center gap-1.5 border-b-2 px-3.5 py-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-brand-700 text-brand-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <span>{tab}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums leading-none ${
                  isClarificationHighlight
                    ? 'bg-amber-100 text-amber-800'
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
        data={filteredRequests}
        columns={columns}
        isLoading={isLoading}
        searchable
        searchPlaceholder="Search QR ID, lead, company..."
        searchFilter={(row, query) =>
          row.requestCode.toLowerCase().includes(query) ||
          row.leadCode.toLowerCase().includes(query) ||
          row.clientName.toLowerCase().includes(query) ||
          row.requestedByName.toLowerCase().includes(query) ||
          row.clientRequirements.toLowerCase().includes(query)
        }
        onRowClick={(row) => navigate(`/quotation-requests/${row.id}`)}
        emptyTitle={
          hasActiveFilters || activeTab !== 'All'
            ? 'No matching quotation requests'
            : 'No quotation requests yet'
        }
        emptyDescription={
          hasActiveFilters || activeTab !== 'All'
            ? 'Try switching status tabs or clearing active filters.'
            : hidesDrafts
              ? 'Submitted quotation requests from the sales team will appear here for review.'
              : 'Open any lead and click "Request Quotation" to create your first quotation request.'
        }
        emptyAction={
          hasActiveFilters || activeTab !== 'All' ? (
            <button
              type="button"
              onClick={() => {
                setActiveTab('All');
                clearPendingScope();
                setRequestedByFilter('');
                setDateFrom('');
                setDateTo('');
              }}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset filters
            </button>
          ) : undefined
        }
        toolbar={
          <>
            {pendingScopeOnly && activeTab === 'All' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-medium text-brand-700">
                <span>Under Review / Clarification</span>
                <button
                  type="button"
                  onClick={clearPendingScope}
                  className="ml-0.5 font-semibold hover:text-brand-900"
                  aria-label="Clear pending scope"
                >
                  ×
                </button>
              </span>
            )}
            {canFilterRequester && (
              <select
                aria-label="Filter by requested by"
                value={requestedByFilter}
                onChange={(e) => setRequestedByFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              >
                <option value="">All Requesters</option>
                {requesterOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
            )}

            <input
              type="date"
              aria-label="Filter from date"
              title="From date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 tabular-nums focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            />
            <input
              type="date"
              aria-label="Filter to date"
              title="To date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 tabular-nums focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            />

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setRequestedByFilter('');
                  setDateFrom('');
                  setDateTo('');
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
    </div>
  );
}
