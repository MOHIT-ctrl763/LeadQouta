import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Eye,
  FileCheck2,
  MapPin,
  Pencil,
  Plus,
  Target,
} from 'lucide-react';
import {
  DataTable,
  PageHeader,
  StatCard,
  type DataTableColumn,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { Client } from '../../types';
import { formatIndianMobile } from '../../utils/formatters';
import { INDIAN_STATES } from '../../utils/indianStates';
import { usePermission } from '../../utils/permissions';
import type { ClientFormValues } from '../../utils/validators';
import { ClientFormModal } from './ClientFormModal';

interface ClientRow extends Client {
  leadsCount: number;
}

export function ClientsPage() {
  const { user: currentUser } = useAuth();
  const { can } = usePermission();
  const { success, error: showError } = useToast();
  const navigate = useNavigate();

  const [clients, setClients] = useState<Client[]>([]);
  const [leadCounts, setLeadCounts] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [stateFilter, setStateFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  const loadClients = useCallback(async () => {
    setIsLoading(true);
    try {
      const [clientList, counts] = await Promise.all([
        api.getClients(),
        api.getClientLeadCounts(),
      ]);
      setClients(clientList);
      setLeadCounts(counts);
    } catch (err) {
      showError(
        'Failed to load clients',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const rows: ClientRow[] = useMemo(() => {
    return clients
      .filter((c) => (!stateFilter ? true : c.state === stateFilter))
      .map((c) => ({
        ...c,
        leadsCount: leadCounts[c.id] ?? 0,
      }));
  }, [clients, leadCounts, stateFilter]);

  const stats = useMemo(() => {
    const distinctStates = new Set(
      clients.map((c) => c.state).filter(Boolean)
    ).size;
    const gstRegistered = clients.filter((c) => Boolean(c.gstin?.trim())).length;
    const totalLinkedLeads = Object.values(leadCounts).reduce(
      (sum, count) => sum + count,
      0
    );
    return {
      totalClients: clients.length,
      distinctStates,
      gstRegistered,
      totalLinkedLeads,
    };
  }, [clients, leadCounts]);

  const handleOpenCreate = () => {
    setModalMode('create');
    setEditingClient(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (client: Client) => {
    setModalMode('edit');
    setEditingClient(client);
    setModalOpen(true);
  };

  const handleSaveClient = async (values: ClientFormValues) => {
    if (modalMode === 'create') {
      const created = await api.createClient({
        companyName: values.companyName,
        contactPerson: values.contactPerson,
        mobile: values.mobile,
        email: values.email,
        address: values.address,
        city: values.city,
        state: values.state,
        gstin: values.gstin,
        remarks: values.remarks,
        status: 'Active',
        assignedTo: currentUser?.id,
      });
      success(
        'Client added',
        `${created.companyName} (${created.clientCode}) has been saved.`
      );
    } else if (editingClient) {
      const updated = await api.updateClient(editingClient.id, {
        companyName: values.companyName,
        contactPerson: values.contactPerson,
        mobile: values.mobile,
        email: values.email,
        address: values.address,
        city: values.city,
        state: values.state,
        gstin: values.gstin,
        remarks: values.remarks,
      });
      success('Client updated', `Saved changes for ${updated.companyName}.`);
    }
    await loadClients();
  };

  const columns: DataTableColumn<ClientRow>[] = useMemo(
    () => [
      {
        key: 'companyName',
        header: 'Company',
        sortable: true,
        render: (row) => (
          <div className="min-w-[170px]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/clients/${row.id}`);
              }}
              className="text-left font-medium text-slate-900 transition-colors hover:text-brand-700"
            >
              {row.companyName}
            </button>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
              <span className="font-mono">{row.clientCode}</span>
              {row.gstin && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{row.gstin}</span>
                </>
              )}
            </div>
          </div>
        ),
      },
      {
        key: 'contactPerson',
        header: 'Contact',
        sortable: true,
        render: (row) => (
          <span className="text-slate-800">{row.contactPerson}</span>
        ),
      },
      {
        key: 'mobile',
        header: 'Mobile',
        sortable: true,
        render: (row) => (
          <span className="whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatIndianMobile(row.mobile)}
          </span>
        ),
      },
      {
        key: 'email',
        header: 'Email',
        sortable: true,
        render: (row) =>
          row.email ? (
            <span
              title={row.email}
              className="block max-w-[180px] truncate font-mono text-xs text-slate-600"
            >
              {row.email}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'city',
        header: 'City',
        sortable: true,
        render: (row) => (
          <div className="leading-snug">
            <span className="text-slate-800">{row.city || '—'}</span>
            {row.state && (
              <span className="block text-[11px] text-slate-500">
                {row.state}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'leadsCount',
        header: 'Leads',
        sortable: true,
        align: 'right',
        render: (row) => (
          <span className="font-semibold text-slate-900 tabular-nums">
            {row.leadsCount}
          </span>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (row) => (
          <div
            className="inline-flex items-center justify-end gap-1 whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => navigate(`/clients/${row.id}`)}
              aria-label={`View ${row.companyName}`}
              title="View client details"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-700"
            >
              <Eye className="h-4 w-4" />
            </button>
            {can('clients', 'edit') && (
              <button
                type="button"
                onClick={() => handleOpenEdit(row)}
                aria-label={`Edit ${row.companyName}`}
                title="Edit client"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-700"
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
        title="Clients"
        description="Manage B2B customer accounts, GST registrations, and view linked leads and quotations."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Clients' },
        ]}
        actions={
          can('clients', 'create') && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Client</span>
            </button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Clients"
          value={stats.totalClients}
          subtext="B2B directory"
          icon={Building2}
        />
        <StatCard
          label="States Covered"
          value={stats.distinctStates}
          subtext="Indian states & UTs"
          icon={MapPin}
        />
        <StatCard
          label="GST Registered"
          value={stats.gstRegistered}
          subtext="Verified 15-char GSTIN"
          icon={FileCheck2}
        />
        <StatCard
          label="Linked Leads"
          value={stats.totalLinkedLeads}
          subtext="Across all clients"
          icon={Target}
        />
      </div>

      <DataTable
        data={rows}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Company, contact, mobile, GST..."
        searchFilter={(row, q) =>
          [
            row.companyName,
            row.contactPerson,
            row.mobile,
            row.gstin,
            row.clientCode,
            row.city,
            row.email,
          ].some((field) => (field ?? '').toLowerCase().includes(q))
        }
        onRowClick={(row) => navigate(`/clients/${row.id}`)}
        pageSize={10}
        emptyTitle="No clients found"
        emptyDescription={
          stateFilter
            ? `No clients registered in ${stateFilter}. Clear the state filter or add a new client.`
            : 'Add your first B2B client to begin tracking leads and quotations.'
        }
        toolbar={
          <>
            <select
              aria-label="Filter by state"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            >
              <option value="">All States</option>
              {INDIAN_STATES.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>

            {stateFilter && (
              <button
                type="button"
                onClick={() => setStateFilter('')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                Reset filter
              </button>
            )}
          </>
        }
      />

      <ClientFormModal
        isOpen={modalOpen}
        mode={modalMode}
        initialClient={editingClient}
        existingClients={clients}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveClient}
      />
    </div>
  );
}
