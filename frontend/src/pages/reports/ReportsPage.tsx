import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Filter,
  Target,
  Trophy,
  X,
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
  FollowUpReportResult,
  LeadReportResult,
  LeadReportRow,
  QuotationReportResult,
  QuotationReportRow,
  WonLostReportResult,
  WonLostReportRow,
} from '../../services/api';
import { downloadCsvFile } from '../../utils/csvExport';
import type { FollowUpReportExecutiveRow } from '../../utils/dashboardReports';
import { formatDate, formatINR } from '../../utils/formatters';

type ReportTab = 'leads' | 'follow-ups' | 'quotations' | 'won-lost';

export function ReportsPage() {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ReportTab>('leads');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const [leadReport, setLeadReport] = useState<LeadReportResult | null>(null);
  const [followUpReport, setFollowUpReport] =
    useState<FollowUpReportResult | null>(null);
  const [quotationReport, setQuotationReport] =
    useState<QuotationReportResult | null>(null);
  const [wonLostReport, setWonLostReport] =
    useState<WonLostReportResult | null>(null);

  const loadReports = useCallback(async () => {
    setIsLoading(true);
    try {
      const filters = {
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      };
      const [leadsRes, fuRes, qtRes, wlRes] = await Promise.all([
        api.getLeadReport(filters),
        api.getFollowUpReport(filters),
        api.getQuotationReport(filters),
        api.getWonLostReport(filters),
      ]);
      setLeadReport(leadsRes);
      setFollowUpReport(fuRes);
      setQuotationReport(qtRes);
      setWonLostReport(wlRes);
    } catch (err) {
      toastError(
        'Failed to load reports',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [dateFrom, dateTo, toastError]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleExportCsv = () => {
    const suffix =
      dateFrom || dateTo
        ? `_${dateFrom || 'start'}_to_${dateTo || 'today'}`
        : '';

    if (activeTab === 'leads' && leadReport) {
      downloadCsvFile(`leadquote-lead-report${suffix}.csv`, leadReport.rows, [
        { header: 'Lead ID', accessor: (r) => r.leadCode },
        { header: 'Created Date', accessor: (r) => formatDate(r.createdAt) },
        { header: 'Client', accessor: (r) => r.clientName },
        { header: 'Requirement', accessor: (r) => r.title },
        { header: 'Source', accessor: (r) => r.source },
        { header: 'Executive', accessor: (r) => r.executiveName },
        { header: 'Status', accessor: (r) => r.status },
        {
          header: 'Expected Value (INR)',
          accessor: (r) => formatINR(r.estimatedValue),
        },
      ]);
      success('CSV exported', 'Lead Report downloaded.');
      return;
    }

    if (activeTab === 'follow-ups' && followUpReport) {
      downloadCsvFile(
        `leadquote-followup-report${suffix}.csv`,
        followUpReport.byExecutive,
        [
          { header: 'Executive', accessor: (r) => r.executiveName },
          { header: 'Completed', accessor: (r) => r.completed },
          { header: 'Pending', accessor: (r) => r.pending },
          { header: 'Overdue', accessor: (r) => r.overdue },
          { header: 'Total', accessor: (r) => r.total },
        ]
      );
      success('CSV exported', 'Follow-up Report downloaded.');
      return;
    }

    if (activeTab === 'quotations' && quotationReport) {
      downloadCsvFile(
        `leadquote-quotation-report${suffix}.csv`,
        quotationReport.rows,
        [
          { header: 'Quotation Number', accessor: (r) => r.quotationCode },
          { header: 'Revision', accessor: (r) => r.revision },
          {
            header: 'Quotation Date',
            accessor: (r) => formatDate(r.quotationDate),
          },
          { header: 'Client', accessor: (r) => r.clientName },
          { header: 'Lead ID', accessor: (r) => r.leadCode },
          { header: 'Executive', accessor: (r) => r.salesExecutiveName },
          { header: 'Amount (INR)', accessor: (r) => formatINR(r.grandTotal) },
          { header: 'Status', accessor: (r) => r.status },
          {
            header: 'L1 Approval Date',
            accessor: (r) =>
              r.level1ApprovedAt ? formatDate(r.level1ApprovedAt) : '—',
          },
          {
            header: 'L2 Approval Date',
            accessor: (r) =>
              r.level2ApprovedAt ? formatDate(r.level2ApprovedAt) : '—',
          },
        ]
      );
      success('CSV exported', 'Quotation Report downloaded.');
      return;
    }

    if (activeTab === 'won-lost' && wonLostReport) {
      downloadCsvFile(
        `leadquote-won-lost-report${suffix}.csv`,
        wonLostReport.rows,
        [
          { header: 'Lead ID', accessor: (r) => r.leadCode },
          { header: 'Client', accessor: (r) => r.clientName },
          { header: 'Requirement', accessor: (r) => r.title },
          { header: 'Outcome', accessor: (r) => r.outcome },
          { header: 'Quotation', accessor: (r) => r.quotationCode },
          { header: 'Executive', accessor: (r) => r.executiveName },
          { header: 'Closed Date', accessor: (r) => formatDate(r.closedDate) },
          {
            header: 'Final Agreed Amount (INR)',
            accessor: (r) =>
              r.finalAgreedAmount !== null
                ? formatINR(r.finalAgreedAmount)
                : '—',
          },
          { header: 'Lost Reason', accessor: (r) => r.lostReason || '—' },
        ]
      );
      success('CSV exported', 'Won / Lost Report downloaded.');
    }
  };

  const leadColumns: DataTableColumn<LeadReportRow>[] = useMemo(
    () => [
      {
        key: 'leadCode',
        header: 'Lead ID',
        sortable: true,
        className: 'whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/leads/${row.id}`}
            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
          >
            {row.leadCode}
          </Link>
        ),
      },
      {
        key: 'createdAt',
        header: 'Date',
        sortable: true,
        className: 'whitespace-nowrap tabular-nums text-slate-600',
        render: (row) => formatDate(row.createdAt),
      },
      {
        key: 'clientName',
        header: 'Client & Requirement',
        sortable: true,
        render: (row) => (
          <div className="min-w-[180px]">
            <p className="font-medium text-slate-900">{row.clientName}</p>
            <p className="truncate text-xs text-slate-500 max-w-[260px]">
              {row.title}
            </p>
          </div>
        ),
      },
      {
        key: 'source',
        header: 'Source',
        sortable: true,
        className: 'whitespace-nowrap text-slate-700',
      },
      {
        key: 'executiveName',
        header: 'Executive',
        sortable: true,
        className: 'whitespace-nowrap text-slate-700',
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        className: 'whitespace-nowrap',
        render: (row) => <StatusBadge status={row.status} size="sm" />,
      },
      {
        key: 'estimatedValue',
        header: 'Expected Value',
        sortable: true,
        align: 'right',
        className: 'whitespace-nowrap font-semibold tabular-nums text-slate-900',
        render: (row) => formatINR(row.estimatedValue),
      },
    ],
    []
  );

  const followUpColumns: DataTableColumn<FollowUpReportExecutiveRow>[] =
    useMemo(
      () => [
        {
          key: 'executiveName',
          header: 'Executive',
          sortable: true,
          className: 'font-medium text-slate-900 whitespace-nowrap',
        },
        {
          key: 'completed',
          header: 'Completed',
          sortable: true,
          align: 'right',
          className: 'font-semibold text-emerald-700 tabular-nums',
        },
        {
          key: 'pending',
          header: 'Pending',
          sortable: true,
          align: 'right',
          className: 'font-semibold text-amber-700 tabular-nums',
        },
        {
          key: 'overdue',
          header: 'Overdue',
          sortable: true,
          align: 'right',
          className: 'font-semibold text-rose-700 tabular-nums',
        },
        {
          key: 'total',
          header: 'Total Follow-ups',
          sortable: true,
          align: 'right',
          className: 'font-semibold text-slate-900 tabular-nums',
        },
      ],
      []
    );

  const quotationColumns: DataTableColumn<QuotationReportRow>[] = useMemo(
    () => [
      {
        key: 'quotationCode',
        header: 'Quotation',
        sortable: true,
        className: 'whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/quotations/${row.id}`}
            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
          >
            {row.quotationCode}
          </Link>
        ),
      },
      {
        key: 'revision',
        header: 'Rev.',
        sortable: true,
        className: 'font-mono text-xs font-medium text-slate-600 whitespace-nowrap',
      },
      {
        key: 'clientName',
        header: 'Client',
        sortable: true,
        render: (row) => (
          <div className="min-w-[160px]">
            <p className="font-medium text-slate-900">{row.clientName}</p>
            <p className="font-mono text-xs text-slate-500">{row.leadCode}</p>
          </div>
        ),
      },
      {
        key: 'grandTotal',
        header: 'Amount',
        sortable: true,
        align: 'right',
        className: 'whitespace-nowrap font-semibold tabular-nums text-slate-900',
        render: (row) => formatINR(row.grandTotal),
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        className: 'whitespace-nowrap',
        render: (row) => <StatusBadge status={row.status} size="sm" />,
      },
      {
        key: 'level1ApprovedAt',
        header: 'L1 Approval Date',
        sortable: true,
        className: 'whitespace-nowrap tabular-nums text-slate-600',
        render: (row) =>
          row.level1ApprovedAt ? formatDate(row.level1ApprovedAt) : '—',
      },
      {
        key: 'level2ApprovedAt',
        header: 'L2 Approval Date',
        sortable: true,
        className: 'whitespace-nowrap tabular-nums text-slate-600',
        render: (row) =>
          row.level2ApprovedAt ? formatDate(row.level2ApprovedAt) : '—',
      },
    ],
    []
  );

  const wonLostColumns: DataTableColumn<WonLostReportRow>[] = useMemo(
    () => [
      {
        key: 'leadCode',
        header: 'Lead ID',
        sortable: true,
        className: 'whitespace-nowrap',
        render: (row) => (
          <Link
            to={`/leads/${row.id}`}
            className="font-mono text-xs font-semibold text-brand-700 hover:underline"
          >
            {row.leadCode}
          </Link>
        ),
      },
      {
        key: 'clientName',
        header: 'Client & Deal',
        sortable: true,
        render: (row) => (
          <div className="min-w-[170px]">
            <p className="font-medium text-slate-900">{row.clientName}</p>
            <p className="truncate text-xs text-slate-500 max-w-[240px]">
              {row.title}
            </p>
          </div>
        ),
      },
      {
        key: 'outcome',
        header: 'Outcome',
        sortable: true,
        className: 'whitespace-nowrap',
        render: (row) => <StatusBadge status={row.outcome} size="sm" />,
      },
      {
        key: 'executiveName',
        header: 'Executive',
        sortable: true,
        className: 'whitespace-nowrap text-slate-700',
      },
      {
        key: 'closedDate',
        header: 'Closed Date',
        sortable: true,
        className: 'whitespace-nowrap tabular-nums text-slate-600',
        render: (row) => formatDate(row.closedDate),
      },
      {
        key: 'finalAgreedAmount',
        header: 'Final Agreed Amount',
        sortable: true,
        align: 'right',
        className: 'whitespace-nowrap font-semibold tabular-nums text-emerald-700',
        render: (row) =>
          row.finalAgreedAmount !== null
            ? formatINR(row.finalAgreedAmount)
            : '—',
      },
      {
        key: 'lostReason',
        header: 'Lost Reason',
        render: (row) =>
          row.lostReason ? (
            <span className="text-xs text-rose-700">{row.lostReason}</span>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
    ],
    []
  );

  const tabs: Array<{ id: ReportTab; label: string; icon: typeof Target }> = [
    { id: 'leads', label: 'Lead Report', icon: Target },
    { id: 'follow-ups', label: 'Follow-up Report', icon: CalendarClock },
    { id: 'quotations', label: 'Quotation Report', icon: FileText },
    { id: 'won-lost', label: 'Won / Lost Report', icon: Trophy },
  ];

  const scopeNote =
    user?.role === 'SALES_MANAGER'
      ? 'Showing your sales team records only.'
      : 'Showing company-wide records.';

  const currentRowCount =
    activeTab === 'leads'
      ? leadReport?.rows.length ?? 0
      : activeTab === 'follow-ups'
        ? followUpReport?.byExecutive.length ?? 0
        : activeTab === 'quotations'
          ? quotationReport?.rows.length ?? 0
          : wonLostReport?.rows.length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description={`Operational lead, follow-up, quotation, and closure reports. ${scopeNote}`}
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Reports' },
        ]}
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={isLoading || currentRowCount === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        }
      />

      {/* Shared Date-Range Filter Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Filter className="h-4 w-4 text-brand-700" aria-hidden="true" />
            <span>Date Range Filter</span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div>
              <label
                htmlFor="report-date-from"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                From Date
              </label>
              <input
                id="report-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>

            <div>
              <label
                htmlFor="report-date-to"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                To Date
              </label>
              <input
                id="report-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
            </div>

            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Dates</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Report Tabs */}
      <div className="border-b border-slate-200 overflow-x-auto">
        <nav
          role="tablist"
          aria-label="Report types"
          className="-mb-px flex gap-6 min-w-max"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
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
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* 1. LEAD REPORT */}
      {activeTab === 'leads' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* By Status */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Leads by Status
              </h3>
              {!leadReport || leadReport.byStatus.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">No leads in range.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {leadReport.byStatus.map((item) => (
                    <li
                      key={item.label}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <StatusBadge status={item.label} size="sm" />
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {item.count} · {formatINR(item.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* By Source */}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Leads by Source
              </h3>
              {!leadReport || leadReport.bySource.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">No leads in range.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {leadReport.bySource.map((item) => (
                    <li
                      key={item.label}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-slate-700">
                        {item.label}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {item.count} · {formatINR(item.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* By Executive */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-2 lg:col-span-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Leads by Executive
              </h3>
              {!leadReport || leadReport.byExecutive.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">No leads in range.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {leadReport.byExecutive.map((item) => (
                    <li
                      key={item.label}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-medium text-slate-700">
                        {item.label}
                      </span>
                      <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                        {item.count} · {formatINR(item.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <DataTable
            columns={leadColumns}
            data={leadReport?.rows ?? []}
            isLoading={isLoading}
            searchable
            searchPlaceholder="Search lead ID, client, source, executive..."
            emptyTitle="No leads in selected date range"
            emptyDescription="Adjust or clear the date range filter to view leads."
          />
        </div>
      )}

      {/* 2. FOLLOW-UP REPORT */}
      {activeTab === 'follow-ups' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Follow-ups"
              value={followUpReport?.totalCount ?? 0}
              icon={CalendarClock}
            />
            <StatCard
              label="Completed"
              value={followUpReport?.totalCompleted ?? 0}
              icon={CheckCircle2}
              tone="success"
            />
            <StatCard
              label="Pending"
              value={followUpReport?.totalPending ?? 0}
              icon={CalendarClock}
              tone="warning"
            />
            <StatCard
              label="Overdue"
              value={followUpReport?.totalOverdue ?? 0}
              icon={CalendarClock}
              tone="danger"
            />
          </div>

          <DataTable
            columns={followUpColumns}
            data={followUpReport?.byExecutive ?? []}
            isLoading={isLoading}
            searchable
            searchPlaceholder="Search executive..."
            emptyTitle="No follow-ups in selected date range"
            emptyDescription="Adjust or clear the date range filter to view executive follow-up activity."
          />
        </div>
      )}

      {/* 3. QUOTATION REPORT */}
      {activeTab === 'quotations' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard
              label="Quotations in Range"
              value={quotationReport?.totalCount ?? 0}
              icon={FileText}
            />
            <StatCard
              label="Total Quoted Value"
              value={formatINR(quotationReport?.totalValue ?? 0)}
              icon={FileText}
            />
          </div>

          <DataTable
            columns={quotationColumns}
            data={quotationReport?.rows ?? []}
            isLoading={isLoading}
            searchable
            searchPlaceholder="Search quotation number, client, status..."
            emptyTitle="No quotations in selected date range"
            emptyDescription="Adjust or clear the date range filter to view quotations."
          />
        </div>
      )}

      {/* 4. WON / LOST REPORT */}
      {activeTab === 'won-lost' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Won Deals"
              value={wonLostReport?.wonCount ?? 0}
              icon={CheckCircle2}
              tone="success"
            />
            <StatCard
              label="Lost Deals"
              value={wonLostReport?.lostCount ?? 0}
              icon={Trophy}
              tone="danger"
            />
            <StatCard
              label="Final Agreed Won Value"
              value={formatINR(wonLostReport?.totalWonValue ?? 0)}
              icon={Trophy}
              tone="success"
            />
            <StatCard
              label="Win Rate"
              value={`${wonLostReport?.winRatePercent ?? 0}%`}
              subtext="Of closed deals in range"
              icon={Target}
            />
          </div>

          <DataTable
            columns={wonLostColumns}
            data={wonLostReport?.rows ?? []}
            isLoading={isLoading}
            searchable
            searchPlaceholder="Search client, executive, lost reason..."
            emptyTitle="No Won or Lost deals in selected date range"
            emptyDescription="Closed deals (Won or Lost) will appear here with final agreed amounts and lost reasons."
          />
        </div>
      )}
    </div>
  );
}
