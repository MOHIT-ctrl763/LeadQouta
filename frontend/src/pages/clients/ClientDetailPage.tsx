import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  FileText,
  Pencil,
  Target,
} from 'lucide-react';
import {
  DataTable,
  EmptyState,
  PageHeader,
  StatusBadge,
  type DataTableColumn,
} from '../../components';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { Client, Lead, Quotation } from '../../types';
import {
  formatDate,
  formatDateTime,
  formatIndianMobile,
  formatINR,
} from '../../utils/formatters';
import { getGstStateCode } from '../../utils/indianStates';
import { usePermission } from '../../utils/permissions';
import type { ClientFormValues } from '../../utils/validators';
import { ClientFormModal } from './ClientFormModal';

type DetailTab = 'overview' | 'leads' | 'quotations';

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = usePermission();
  const { success, error: showError } = useToast();

  const [client, setClient] = useState<Client | null>(null);
  const [allClients, setAllClients] = useState<Client[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [editOpen, setEditOpen] = useState(false);

  const loadClientData = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    try {
      const [foundClient, clientList, clientLeads, clientQuotations] =
        await Promise.all([
          api.getClient(id),
          api.getClients(),
          api.getLeadsByClient(id),
          api.getQuotationsByClient(id),
        ]);
      setClient(foundClient);
      setAllClients(clientList);
      setLeads(clientLeads);
      setQuotations(clientQuotations);
    } catch (err) {
      showError(
        'Failed to load client details',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [id, showError]);

  useEffect(() => {
    void loadClientData();
  }, [loadClientData]);

  const handleSaveEdit = async (values: ClientFormValues) => {
    if (!client) return;
    const updated = await api.updateClient(client.id, {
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
    setClient(updated);
    success('Client updated', `Saved changes for ${updated.companyName}.`);
    await loadClientData();
  };

  const leadColumns: DataTableColumn<Lead>[] = useMemo(
    () => [
      {
        key: 'leadCode',
        header: 'Lead Code',
        sortable: true,
        render: (row) => (
          <span className="font-mono text-xs font-semibold text-brand-700">
            {row.leadCode}
          </span>
        ),
      },
      {
        key: 'title',
        header: 'Requirement',
        sortable: true,
        render: (row) => (
          <span className="font-medium text-slate-900">{row.title}</span>
        ),
      },
      {
        key: 'priority',
        header: 'Priority',
        sortable: true,
        render: (row) => <StatusBadge status={row.priority} />,
      },
      {
        key: 'estimatedValue',
        header: 'Estimated Value',
        sortable: true,
        align: 'right',
        render: (row) => (
          <span className="font-medium text-slate-900 tabular-nums">
            {formatINR(row.estimatedValue)}
          </span>
        ),
      },
      {
        key: 'expectedCloseDate',
        header: 'Expected Close',
        sortable: true,
        render: (row) => (
          <span className="whitespace-nowrap text-xs text-slate-600 tabular-nums">
            {formatDate(row.expectedCloseDate)}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        render: (row) => <StatusBadge status={row.status} />,
      },
    ],
    []
  );

  const quotationColumns: DataTableColumn<Quotation>[] = useMemo(
    () => [
      {
        key: 'quotationCode',
        header: 'Quotation Number',
        sortable: true,
        render: (row) => (
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-brand-700">
              {row.quotationCode}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              v{row.version}
            </span>
          </div>
        ),
      },
      {
        key: 'quotationDate',
        header: 'Date',
        sortable: true,
        render: (row) => (
          <span className="whitespace-nowrap text-xs text-slate-700 tabular-nums">
            {formatDate(row.quotationDate)}
          </span>
        ),
      },
      {
        key: 'grandTotal',
        header: 'Amount',
        sortable: true,
        align: 'right',
        render: (row) => (
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatINR(row.grandTotal)}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        render: (row) => <StatusBadge status={row.status} />,
      },
    ],
    []
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-14 w-72 rounded-lg bg-slate-200 animate-pulse" />
        <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (!client) {
    return (
      <div className="space-y-4">
        <Link
          to="/clients"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Clients</span>
        </Link>
        <EmptyState
          icon={Building2}
          title="Client not found"
          description="This client record could not be found or may have been removed."
          action={
            <Link
              to="/clients"
              className="inline-flex items-center rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
            >
              Return to Clients List
            </Link>
          }
        />
      </div>
    );
  }

  const gstStateCode = client.state ? getGstStateCode(client.state) : '';

  const tabs: Array<{ id: DetailTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'leads', label: 'Leads', count: leads.length },
    { id: 'quotations', label: 'Quotations', count: quotations.length },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={client.companyName}
        description={`${client.clientCode} · ${client.contactPerson}${client.city ? ` · ${client.city}` : ''}`}
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Clients', to: '/clients' },
          { label: client.companyName },
        ]}
        actions={
          <>
            <Link
              to="/clients"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All Clients</span>
            </Link>
            {can('clients', 'edit') && (
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                <span>Edit Client</span>
              </button>
            )}
          </>
        }
      />

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Client sections"
        className="flex items-center gap-1 border-b border-slate-200"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative -mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-brand-700 text-brand-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`text-xs tabular-nums ${
                    isActive ? 'text-brand-700 font-semibold' : 'text-slate-400'
                  }`}
                >
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <div
          role="tabpanel"
          aria-label="Overview"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <section className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Company & Contact Information
                  </h2>
                  <p className="text-xs text-slate-500">
                    Registered details used across leads and GST quotations.
                  </p>
                </div>
              </div>
              <StatusBadge status={client.status} size="md" />
            </div>

            <dl className="grid grid-cols-1 gap-x-6 gap-y-5 p-6 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Company Name
                </dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">
                  {client.companyName}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Contact Person
                </dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {client.contactPerson}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Mobile</dt>
                <dd className="mt-1 text-sm text-slate-900 tabular-nums">
                  {formatIndianMobile(client.mobile)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Email</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900">
                  {client.email || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  GST Number (GSTIN)
                </dt>
                <dd className="mt-1 font-mono text-sm text-slate-900">
                  {client.gstin || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  City & State
                </dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {[
                    client.city,
                    client.state
                      ? gstStateCode
                        ? `${client.state} (${gstStateCode})`
                        : client.state
                      : '',
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">
                  Company Address
                </dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-900">
                  {client.address || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2 border-t border-slate-100 pt-4">
                <dt className="text-xs font-medium text-slate-500">Remarks</dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {client.remarks || 'No remarks recorded.'}
                </dd>
              </div>
            </dl>
          </section>

          <aside className="space-y-4 lg:col-span-4">
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-slate-900">
                Account Summary
              </h3>
              <dl className="mt-4 space-y-3.5 text-sm">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Client Code</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {client.clientCode}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Total Leads</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {leads.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Total Quotations</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {quotations.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Created On</dt>
                  <dd className="text-slate-700 tabular-nums">
                    {formatDate(client.createdAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Last Updated</dt>
                  <dd className="text-xs text-slate-700 tabular-nums">
                    {formatDateTime(client.updatedAt)}
                  </dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      )}

      {/* Leads Tab */}
      {activeTab === 'leads' && (
        <div role="tabpanel" aria-label="Leads">
          {leads.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No leads for this client yet"
              description={`Sales inquiries created for ${client.companyName} will appear here once the Leads module is active.`}
            />
          ) : (
            <DataTable
              data={leads}
              columns={leadColumns}
              searchPlaceholder="Search client leads..."
              searchKeys={['leadCode', 'title', 'status']}
              pageSize={10}
            />
          )}
        </div>
      )}

      {/* Quotations Tab */}
      {activeTab === 'quotations' && (
        <div role="tabpanel" aria-label="Quotations">
          {quotations.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No quotations for this client yet"
              description={`Quotations prepared for ${client.companyName} will appear here with quotation number, date, ₹ amount, and approval status.`}
            />
          ) : (
            <DataTable
              data={quotations}
              columns={quotationColumns}
              searchPlaceholder="Search client quotations..."
              searchKeys={['quotationCode', 'status']}
              pageSize={10}
            />
          )}
        </div>
      )}

      <ClientFormModal
        isOpen={editOpen}
        mode="edit"
        initialClient={client}
        existingClients={allClients}
        onClose={() => setEditOpen(false)}
        onSubmit={handleSaveEdit}
      />
    </div>
  );
}
