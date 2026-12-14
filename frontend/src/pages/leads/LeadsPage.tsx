import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  Flame,
  IndianRupee,
  Pencil,
  Plus,
  RotateCcw,
  Target,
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
  Client,
  Lead,
  LeadPriority,
  LeadSource,
  LeadStatus,
} from '../../types';
import {
  formatDate,
  formatIndianMobile,
  formatINR,
} from '../../utils/formatters';
import { usePermission } from '../../utils/permissions';
import {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  type LeadFormValues,
} from '../../utils/validators';
import { LeadFormModal } from './LeadFormModal';

interface LeadRow extends Lead {
  assigneeName: string;
}

export function LeadsPage() {
  const { user: currentUser } = useAuth();
  const { can } = usePermission();
  const { success, error: showError } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [executives, setExecutives] = useState<AuthUser[]>([]);
  const [allUsers, setAllUsers] = useState<AuthUser[]>([]);
  const [nextLeadCode, setNextLeadCode] = useState('PROJECT-0001');
  const [isLoading, setIsLoading] = useState(true);

  const initialStatus = searchParams.get('status') as LeadStatus | null;
  const initialScope = searchParams.get('scope');

  // Filters
  const [statusFilter, setStatusFilter] = useState<LeadStatus | ''>(
    initialStatus && LEAD_STATUSES.includes(initialStatus) ? initialStatus : ''
  );
  const [activeOnlyFilter, setActiveOnlyFilter] = useState(
    initialScope === 'active'
  );
  const [priorityFilter, setPriorityFilter] = useState<LeadPriority | ''>('');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | ''>('');
  const [executiveFilter, setExecutiveFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingLead, setEditingLead] = useState<Lead | null>(null);

  const canAssign = can('leads', 'assign');

  const loadReferenceData = useCallback(async () => {
    try {
      const [clientList, assignableExecs, userList, previewCode] =
        await Promise.all([
          api.getClients(),
          api.getAssignableExecutives(),
          api.getUsers(),
          api.getNextLeadCodePreview(),
        ]);
      setClients(clientList);
      setExecutives(assignableExecs);
      setAllUsers(userList);
      setNextLeadCode(previewCode);
    } catch (err) {
      showError(
        'Failed to load reference data',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  }, [showError]);

  const loadLeads = useCallback(async () => {
    setIsLoading(true);
    try {
      const leadList = await api.getLeads({
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        source: sourceFilter || undefined,
        assignedTo: executiveFilter || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      setLeads(leadList);
    } catch (err) {
      showError(
        'Failed to load projects',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [
    statusFilter,
    priorityFilter,
    sourceFilter,
    executiveFilter,
    dateFrom,
    dateTo,
    showError,
  ]);

  useEffect(() => {
    void loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    void loadLeads();
  }, [loadLeads]);

  const userNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of allUsers) {
      map.set(u.id, u.fullName);
    }
    return map;
  }, [allUsers]);

  const rows: LeadRow[] = useMemo(
    () =>
      leads
        .filter((lead) =>
          activeOnlyFilter && !statusFilter
            ? lead.status !== 'Won' && lead.status !== 'Lost'
            : true
        )
        .map((lead) => ({
          ...lead,
          assigneeName: userNameMap.get(lead.assignedTo) ?? 'Unassigned',
        })),
    [leads, userNameMap, activeOnlyFilter, statusFilter]
  );

  const stats = useMemo(() => {
    const activeLeads = leads.filter(
      (l) => l.status !== 'Won' && l.status !== 'Lost'
    );
    const pipelineValue = activeLeads.reduce(
      (sum, l) => sum + (Number(l.estimatedValue) || 0),
      0
    );
    const highPriorityCount = activeLeads.filter(
      (l) => l.priority === 'High'
    ).length;
    const wonCount = leads.filter((l) => l.status === 'Won').length;
    return {
      totalLeads: leads.length,
      pipelineValue,
      highPriorityCount,
      wonCount,
    };
  }, [leads]);

  const hasActiveFilters = Boolean(
    statusFilter ||
      activeOnlyFilter ||
      priorityFilter ||
      sourceFilter ||
      executiveFilter ||
      dateFrom ||
      dateTo
  );

  const handleResetFilters = () => {
    setStatusFilter('');
    setActiveOnlyFilter(false);
    setPriorityFilter('');
    setSourceFilter('');
    setExecutiveFilter('');
    setDateFrom('');
    setDateTo('');
    if (searchParams.toString()) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleOpenCreate = async () => {
    const preview = await api.getNextLeadCodePreview();
    setNextLeadCode(preview);
    setModalMode('create');
    setEditingLead(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (lead: Lead) => {
    setModalMode('edit');
    setEditingLead(lead);
    setModalOpen(true);
  };

  const handleClientCreated = (newClient: Client) => {
    setClients((prev) => [newClient, ...prev]);
    success(
      'Client created',
      `${newClient.companyName} (${newClient.clientCode}) is now linked to this lead.`
    );
  };

  const handleSaveLead = async (values: LeadFormValues) => {
    const matchedClient = clients.find((c) => c.id === values.clientId);
    if (modalMode === 'create') {
      const created = await api.createLead({
        clientId: values.clientId,
        clientName: matchedClient?.companyName ?? '',
        contactPerson: values.contactPerson,
        contactPhone: values.contactPhone,
        contactEmail: values.contactEmail,
        source: values.source,
        title: values.title,
        requirements: values.requirements,
        assignedTo: values.assignedTo,
        estimatedValue: Number(values.estimatedValue) || 0,
        expectedCloseDate: '',
        priority: values.priority,
        status: values.status,
        lostReason: values.status === 'Lost' ? values.lostReason : undefined,
      });
      success(
        'Project created',
        `${created.leadCode} for ${created.clientName} has been added.`
      );
    } else if (editingLead) {
      const updated = await api.updateLead(editingLead.id, {
        clientId: values.clientId,
        clientName: matchedClient?.companyName ?? editingLead.clientName,
        contactPerson: values.contactPerson,
        contactPhone: values.contactPhone,
        contactEmail: values.contactEmail,
        source: values.source,
        title: values.title,
        requirements: values.requirements,
        assignedTo: values.assignedTo,
        estimatedValue: Number(values.estimatedValue) || 0,
        priority: values.priority,
        status: values.status,
        lostReason: values.status === 'Lost' ? values.lostReason : undefined,
      });
      success('Project updated', `Saved changes for ${updated.leadCode}.`);
    }
    await Promise.all([loadLeads(), loadReferenceData()]);
  };

  const columns: DataTableColumn<LeadRow>[] = useMemo(
    () => [
      {
        key: 'leadCode',
        header: 'Project',
        sortable: true,
        className: '!px-2.5',
        render: (row) => (
          <div className="min-w-[140px] max-w-[180px]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/leads/${row.id}`);
              }}
              className="font-mono text-xs font-semibold text-brand-700 hover:underline"
            >
              {row.leadCode}
            </button>
            <p
              title={row.title}
              className="mt-0.5 truncate text-xs font-medium text-slate-900"
            >
              {row.title}
            </p>
          </div>
        ),
      },
      {
        key: 'clientName',
        header: 'Client & Contact',
        sortable: true,
        className: '!px-2.5',
        render: (row) => (
          <div className="min-w-[145px] max-w-[185px]">
            <p
              title={row.clientName}
              className="truncate text-xs font-medium text-slate-900"
            >
              {row.clientName}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums">
              {row.contactPerson} · {formatIndianMobile(row.contactPhone)}
            </p>
          </div>
        ),
      },
      {
        key: 'source',
        header: 'Source',
        sortable: true,
        className: '!px-2.5',
        render: (row) => (
          <span className="whitespace-nowrap text-xs text-slate-600">
            {row.source}
          </span>
        ),
      },
      {
        key: 'estimatedValue',
        header: 'Deal Value',
        sortable: true,
        align: 'right',
        className: '!px-2.5',
        render: (row) => (
          <span className="whitespace-nowrap text-xs font-semibold text-slate-900 tabular-nums">
            {formatINR(row.estimatedValue)}
          </span>
        ),
      },
      {
        key: 'priority',
        header: 'Priority',
        sortable: true,
        className: '!px-2.5',
        render: (row) => <StatusBadge status={row.priority} />,
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        className: '!px-2.5',
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: 'assigneeName',
        header: 'Assigned To',
        sortable: true,
        className: '!px-2.5',
        render: (row) => (
          <div className="whitespace-nowrap">
            <span className="block text-xs font-medium text-slate-800">
              {row.assigneeName}
            </span>
            <span className="block text-[11px] text-slate-500 tabular-nums">
              {formatDate(row.createdAt)}
            </span>
          </div>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        className: '!px-2.5',
        render: (row) => (
          <div
            className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => navigate(`/leads/${row.id}`)}
              aria-label={`View ${row.leadCode}`}
              title="View project details"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-700"
            >
              <Eye className="h-4 w-4" />
            </button>
            {can('leads', 'edit') && (
              <button
                type="button"
                onClick={() => handleOpenEdit(row)}
                aria-label={`Edit ${row.leadCode}`}
                title="Edit project"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-700"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
          </div>
        ),
      },
    ],
    [can, navigate]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Track B2B sales inquiries, assign executives, and monitor pipeline progression from initial inquiry to closure."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Projects' },
        ]}
        actions={
          can('leads', 'create') && (
            <button
              type="button"
              onClick={() => void handleOpenCreate()}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Project</span>
            </button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Visible Projects"
          value={stats.totalLeads}
          subtext={
            currentUser?.role === 'SALES_EXECUTIVE'
              ? 'Assigned to you'
              : currentUser?.role === 'SALES_MANAGER'
                ? 'Your team & created projects'
                : 'Across all teams'
          }
          icon={Target}
        />
        <StatCard
          label="Active Pipeline"
          value={formatINR(stats.pipelineValue)}
          subtext="Open deal value"
          icon={IndianRupee}
        />
        <StatCard
          label="High Priority"
          value={stats.highPriorityCount}
          subtext="Open high-priority projects"
          icon={Flame}
        />
        <StatCard
          label="Won Projects"
          value={stats.wonCount}
          subtext="Converted deals"
          icon={CheckCircle2}
        />
      </div>

      {/* Multi-Filter Bar */}
      <section
        aria-label="Project filters"
        className="rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label
              htmlFor="filter-status"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Status
            </label>
            <select
              id="filter-status"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as LeadStatus | '')
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              <option value="">All Statuses</option>
              {LEAD_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-priority"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Priority
            </label>
            <select
              id="filter-priority"
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as LeadPriority | '')
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              <option value="">All Priorities</option>
              {LEAD_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-source"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Lead Source
            </label>
            <select
              id="filter-source"
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as LeadSource | '')
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              <option value="">All Sources</option>
              {LEAD_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {source}
                </option>
              ))}
            </select>
          </div>

          {canAssign && (
            <div>
              <label
                htmlFor="filter-executive"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Assigned Executive
              </label>
              <select
                id="filter-executive"
                aria-label="Filter by assigned executive"
                value={executiveFilter}
                onChange={(e) => setExecutiveFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              >
                <option value="">All Executives</option>
                {executives.map((exec) => (
                  <option key={exec.id} value={exec.id}>
                    {exec.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="filter-date-from"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Created From
            </label>
            <input
              id="filter-date-from"
              type="date"
              aria-label="Created from date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 tabular-nums transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="filter-date-to"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Created To
            </label>
            <input
              id="filter-date-to"
              type="date"
              aria-label="Created to date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 tabular-nums transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            />
          </div>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-end border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          </div>
        )}
      </section>

      <DataTable
        data={rows}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Project ID, client, contact, mobile"
        searchFilter={(row, q) =>
          [
            row.leadCode,
            row.clientName,
            row.contactPerson,
            row.contactPhone,
            row.title,
          ].some((field) => (field ?? '').toLowerCase().includes(q))
        }
        onRowClick={(row) => navigate(`/leads/${row.id}`)}
        pageSize={10}
        emptyTitle="No projects found"
        emptyDescription={
          hasActiveFilters
            ? 'No projects matched your active filters. Try clearing one or more filters.'
            : 'Create your first B2B project to start tracking opportunities.'
        }
        emptyAction={
          hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset filters
            </button>
          ) : can('leads', 'create') ? (
            <button
              type="button"
              onClick={() => void handleOpenCreate()}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Project</span>
            </button>
          ) : undefined
        }
      />

      <LeadFormModal
        isOpen={modalOpen}
        mode={modalMode}
        initialLead={editingLead}
        clients={clients}
        executives={executives}
        nextLeadCode={nextLeadCode}
        canAssign={canAssign}
        currentUser={currentUser}
        onClientCreated={handleClientCreated}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveLead}
      />
    </div>
  );
}
