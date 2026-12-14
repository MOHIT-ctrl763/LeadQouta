import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  Handshake,
  History,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  EmptyState,
  FormSelect,
  FormTextarea,
  Modal,
  PageHeader,
  StatusBadge,
  type SelectOption,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type {
  ActivityLog,
  AuthUser,
  Client,
  FollowUp,
  FollowUpType,
  Lead,
  LeadStatus,
  NegotiationRecord,
  Quotation,
  QuotationRequest,
} from '../../types';
import {
  formatDate,
  formatDateTime,
  formatIndianMobile,
  formatINR,
} from '../../utils/formatters';
import { getRoleLabel, usePermission } from '../../utils/permissions';
import {
  LEAD_STATUSES,
  canEditQuotationRequest,
  isFollowUpOverdue,
  type LeadFormValues,
} from '../../utils/validators';
import {
  CompleteFollowUpModal,
  RescheduleFollowUpModal,
} from '../follow-ups/FollowUpActionModals';
import { FollowUpFormModal } from '../follow-ups/FollowUpFormModal';
import { UnauthorizedPage } from '../common/UnauthorizedPage';
import { NegotiationTimeline } from '../negotiations/NegotiationTimeline';
import { QuotationRequestFormModal } from '../quotation-requests/QuotationRequestFormModal';
import { LeadFormModal } from './LeadFormModal';

type LeadDetailTab =
  | 'details'
  | 'follow-ups'
  | 'quotation-requests'
  | 'quotations'
  | 'negotiations'
  | 'activity';

const STATUS_OPTIONS: SelectOption[] = LEAD_STATUSES.map((status) => ({
  value: status,
  label: status,
}));

function getActivityMeta(action: string): {
  label: string;
  toneClass: string;
} {
  switch (action) {
    case 'CREATED':
      return {
        label: 'Created',
        toneClass: 'bg-brand-50 text-brand-700 border-brand-200',
      };
    case 'STATUS_CHANGED':
      return {
        label: 'Status Changed',
        toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'ASSIGNED':
      return {
        label: 'Assigned',
        toneClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    case 'FOLLOWUP_ADDED':
      return {
        label: 'Follow-up Logged',
        toneClass: 'bg-sky-50 text-sky-800 border-sky-200',
      };
    case 'FOLLOWUP_COMPLETED':
      return {
        label: 'Follow-up Completed',
        toneClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'FOLLOWUP_RESCHEDULED':
      return {
        label: 'Rescheduled',
        toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'QR_CREATED':
      return {
        label: 'QR Draft Saved',
        toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    case 'QR_SUBMITTED':
      return {
        label: 'QR Submitted',
        toneClass: 'bg-blue-50 text-blue-800 border-blue-200',
      };
    case 'QR_UNDER_REVIEW':
      return {
        label: 'QR Under Review',
        toneClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
      };
    case 'QR_CLARIFICATION_ASKED':
      return {
        label: 'Clarification Asked',
        toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'QR_ACCEPTED':
      return {
        label: 'QR Accepted',
        toneClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    case 'QUOTATION_SHARED':
      return {
        label: 'Quotation Shared',
        toneClass: 'bg-blue-50 text-blue-800 border-blue-200',
      };
    case 'NEGOTIATION_LOGGED':
      return {
        label: 'Negotiation Logged',
        toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'QUOTATION_REVISION_REQUESTED':
      return {
        label: 'Revision Requested',
        toneClass: 'bg-violet-50 text-violet-800 border-violet-200',
      };
    case 'CLIENT_ACCEPTED':
      return {
        label: 'Client Accepted',
        toneClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'CLIENT_REJECTED':
      return {
        label: 'Client Rejected',
        toneClass: 'bg-rose-50 text-rose-800 border-rose-200',
      };
    default:
      return {
        label: 'Updated',
        toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

function getFollowUpTypeIcon(type: FollowUpType) {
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

export function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user: currentUser } = useAuth();
  const { can } = usePermission();
  const { success, error: showError } = useToast();

  const [lead, setLead] = useState<Lead | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [executives, setExecutives] = useState<AuthUser[]>([]);
  const [allUsers, setAllUsers] = useState<AuthUser[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [quotationRequests, setQuotationRequests] = useState<QuotationRequest[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [negotiations, setNegotiations] = useState<NegotiationRecord[]>([]);
  const [nextRequestCode, setNextRequestCode] = useState('QR-0001');
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [activeTab, setActiveTab] = useState<LeadDetailTab>('details');

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [addFollowUpOpen, setAddFollowUpOpen] = useState(false);
  const [completingFollowUp, setCompletingFollowUp] =
    useState<FollowUp | null>(null);
  const [reschedulingFollowUp, setReschedulingFollowUp] =
    useState<FollowUp | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [editingQr, setEditingQr] = useState<QuotationRequest | null>(null);

  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<LeadStatus>('New');
  const [lostReason, setLostReason] = useState('');
  const [statusError, setStatusError] = useState('');
  const [isSavingStatus, setIsSavingStatus] = useState(false);

  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [nextAssigneeId, setNextAssigneeId] = useState('');
  const [assignError, setAssignError] = useState('');
  const [isSavingAssign, setIsSavingAssign] = useState(false);

  const canAssign = can('leads', 'assign');
  const canEdit = can('leads', 'edit');
  const canCreateFollowUp = can('follow-ups', 'create');
  const canEditFollowUp = can('follow-ups', 'edit');
  const canCreateQr = can('quotation-requests', 'create');

  const loadLeadData = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    try {
      const [
        foundLead,
        clientList,
        assignableExecs,
        userList,
        leadFollowUps,
        leadRequests,
        leadQuotations,
        leadNegotiations,
        previewQrCode,
        logs,
      ] = await Promise.all([
        api.getLead(id),
        api.getClients(),
        api.getAssignableExecutives(),
        api.getUsers(),
        api.getFollowUpsByLead(id),
        api.getQuotationRequestsByLead(id),
        api.getQuotationsByLead(id),
        api.getNegotiationsByLead(id),
        api.previewNextQuotationRequestCode(),
        api.getLeadActivityLogs(id),
      ]);
      setLead(foundLead);
      if (!foundLead) {
        const access = await api.checkRecordAccess('Lead', id);
        setAccessDenied(access === 'denied');
      } else {
        setAccessDenied(false);
      }
      setClients(clientList);
      setExecutives(assignableExecs);
      setAllUsers(userList);
      setFollowUps(leadFollowUps);
      setQuotationRequests(leadRequests);
      setQuotations(leadQuotations);
      setNegotiations(leadNegotiations);
      setNextRequestCode(previewQrCode);
      setActivityLogs(logs);
    } catch (err) {
      showError(
        'Failed to load project details',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [id, showError]);

  useEffect(() => {
    void loadLeadData();
  }, [loadLeadData]);

  const userMap = useMemo(() => {
    const map = new Map<string, AuthUser>();
    for (const u of allUsers) {
      map.set(u.id, u);
    }
    return map;
  }, [allUsers]);

  const executiveOptions: SelectOption[] = useMemo(
    () =>
      executives.map((exec) => ({
        value: exec.id,
        label: `${exec.fullName} (${exec.designation})`,
      })),
    [executives]
  );

  const handleOpenStatusModal = () => {
    if (!lead) return;
    setNextStatus(lead.status);
    setLostReason(lead.lostReason ?? '');
    setStatusError('');
    setStatusModalOpen(true);
  };

  const handleSaveStatus = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!lead) return;
    setStatusError('');

    if (nextStatus === 'Lost' && !lostReason.trim()) {
      setStatusError('Please enter a Lost Reason before marking this project as Lost.');
      return;
    }

    setIsSavingStatus(true);
    try {
      const updated = await api.updateLeadStatus(
        lead.id,
        nextStatus,
        nextStatus === 'Lost' ? lostReason.trim() : undefined
      );
      setLead(updated);
      setStatusModalOpen(false);
      success(
        'Status updated',
        `${updated.leadCode} status changed to ${updated.status}.`
      );
      await loadLeadData();
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to update project status.'
      );
    } finally {
      setIsSavingStatus(false);
    }
  };

  const handleOpenAssignModal = () => {
    if (!lead) return;
    setNextAssigneeId(lead.assignedTo);
    setAssignError('');
    setAssignModalOpen(true);
  };

  const handleSaveAssign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!lead) return;
    setAssignError('');

    if (!nextAssigneeId) {
      setAssignError('Please select a sales executive.');
      return;
    }

    setIsSavingAssign(true);
    try {
      const updated = await api.assignLead(lead.id, nextAssigneeId);
      const assignedName =
        userMap.get(updated.assignedTo)?.fullName ?? 'selected executive';
      setLead(updated);
      setAssignModalOpen(false);
      success('Project assigned', `${updated.leadCode} assigned to ${assignedName}.`);
      await loadLeadData();
    } catch (err) {
      setAssignError(
        err instanceof Error ? err.message : 'Unable to assign project.'
      );
    } finally {
      setIsSavingAssign(false);
    }
  };

  const handleSaveEdit = async (values: LeadFormValues) => {
    if (!lead) return;
    const matchedClient = clients.find((c) => c.id === values.clientId);
    const updated = await api.updateLead(lead.id, {
      clientId: values.clientId,
      clientName: matchedClient?.companyName ?? lead.clientName,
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
    setLead(updated);
    success('Project updated', `Saved changes for ${updated.leadCode}.`);
    await loadLeadData();
  };

  const handleClientCreated = (newClient: Client) => {
    setClients((prev) => [newClient, ...prev]);
    success(
      'Client created',
      `${newClient.companyName} (${newClient.clientCode}) is now available.`
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-16 w-80 rounded-lg bg-slate-200 animate-pulse" />
        <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (accessDenied) {
    return (
      <UnauthorizedPage
        description="You do not have permission to view this project. Sales Executives can only view projects assigned to them, and Sales Managers can only view projects within their team."
        backTo="/leads"
        backLabel="Return to Projects"
      />
    );
  }

  if (!lead) {
    return (
      <div className="space-y-4">
        <Link
          to="/leads"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Projects</span>
        </Link>
        <EmptyState
          icon={Target}
          title="Project not found"
          description="This project record does not exist or is outside your assigned visibility."
          action={
            <Link
              to="/leads"
              className="inline-flex items-center rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
            >
              Return to Leads List
            </Link>
          }
        />
      </div>
    );
  }

  const assignedUser = userMap.get(lead.assignedTo);
  const createdByUser = userMap.get(lead.createdBy);

  const tabs: Array<{ id: LeadDetailTab; label: string; count?: number }> = [
    { id: 'details', label: 'Details' },
    { id: 'follow-ups', label: 'Follow-ups', count: followUps.length },
    {
      id: 'quotation-requests',
      label: 'Quotation Requests',
      count: quotationRequests.length,
    },
    { id: 'quotations', label: 'Quotations', count: quotations.length },
    { id: 'negotiations', label: 'Negotiations', count: negotiations.length },
    { id: 'activity', label: 'Activity History', count: activityLogs.length },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <PageHeader
          title={`${lead.leadCode} — ${lead.title}`}
          breadcrumbs={[
            { label: 'LeadQuote', to: '/dashboard' },
            { label: 'Projects', to: '/leads' },
            { label: lead.leadCode },
          ]}
          actions={
            <>
              <Link
                to="/leads"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>All Projects</span>
              </Link>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
              {canAssign && (
                <button
                  type="button"
                  onClick={handleOpenAssignModal}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Assign</span>
                </button>
              )}
              {canCreateQr && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingQr(null);
                    setQrModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3.5 py-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100 whitespace-nowrap shrink-0"
                >
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  <span>Request Quotation</span>
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={handleOpenStatusModal}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Change Status</span>
                </button>
              )}
            </>
          }
        />

        {/* Lead Key Metadata Strip */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-500">Status</span>
            <StatusBadge status={lead.status} size="md" />
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-500">Priority</span>
            <StatusBadge status={lead.priority} size="md" />
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Assigned Executive:</span>
            <span className="font-semibold text-slate-900">
              {assignedUser?.fullName ?? 'Unassigned'}
            </span>
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Expected Value:</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {formatINR(lead.estimatedValue)}
            </span>
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Created:</span>
            <span className="text-slate-800 tabular-nums">
              {formatDate(lead.createdAt)}
            </span>
          </div>
        </div>
      </div>

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Project sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-200"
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
              className={`relative -mb-px inline-flex items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-brand-700 text-brand-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`text-xs tabular-nums ${
                    isActive ? 'font-semibold text-brand-700' : 'text-slate-400'
                  }`}
                >
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Details Tab */}
      {activeTab === 'details' && (
        <div
          role="tabpanel"
          aria-label="Details"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <section className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <Target className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Project & Requirement Details
                  </h2>
                  <p className="text-xs text-slate-500">
                    Client contact, source channel, and scope of inquiry.
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-semibold text-brand-700">
                {lead.leadCode}
              </span>
            </div>

            <dl className="grid grid-cols-1 gap-x-6 gap-y-5 p-6 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Client</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">
                  {can('clients', 'view') ? (
                    <Link
                      to={`/clients/${lead.clientId}`}
                      className="text-brand-700 hover:underline"
                    >
                      {lead.clientName}
                    </Link>
                  ) : (
                    lead.clientName
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Project Source
                </dt>
                <dd className="mt-1 text-sm text-slate-900">{lead.source}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Contact Person
                </dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {lead.contactPerson}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Mobile</dt>
                <dd className="mt-1 text-sm text-slate-900 tabular-nums">
                  {formatIndianMobile(lead.contactPhone)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">Email</dt>
                <dd className="mt-1 font-mono text-sm text-slate-900">
                  {lead.contactEmail || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2 border-t border-slate-100 pt-4">
                <dt className="text-xs font-medium text-slate-500">
                  Product / Service Requirement
                </dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">
                  {lead.title}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">
                  Project Description
                </dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {lead.requirements || 'No additional description recorded.'}
                </dd>
              </div>
              {lead.status === 'Lost' && lead.lostReason && (
                <div className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3">
                  <dt className="text-xs font-semibold text-rose-800">
                    Lost Reason
                  </dt>
                  <dd className="mt-1 text-sm text-rose-900 whitespace-pre-line">
                    {lead.lostReason}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <aside className="space-y-4 lg:col-span-4">
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-slate-900">
                Commercial & Ownership
              </h3>
              <dl className="mt-4 space-y-3.5 text-sm">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Expected Deal Value</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {formatINR(lead.estimatedValue)}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Status</dt>
                  <dd>
                    <StatusBadge status={lead.status} />
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Priority</dt>
                  <dd>
                    <StatusBadge status={lead.priority} />
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Assigned Executive</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {assignedUser?.fullName ?? 'Unassigned'}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Created By</dt>
                  <dd className="text-right text-slate-700">
                    {createdByUser?.fullName ?? 'System'}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <dt className="text-slate-500">Created Date</dt>
                  <dd className="text-slate-700 tabular-nums">
                    {formatDate(lead.createdAt)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Last Updated</dt>
                  <dd className="text-xs text-slate-700 tabular-nums">
                    {formatDateTime(lead.updatedAt)}
                  </dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      )}

      {/* Follow-ups Tab */}
      {activeTab === 'follow-ups' && (
        <div role="tabpanel" aria-label="Follow-ups" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Follow-up History
              </h2>
              <p className="text-xs text-slate-500">
                Complete chronological record of calls, meetings, WhatsApp updates, emails, and visits for {lead.leadCode} (newest first).
              </p>
            </div>
            {canCreateFollowUp && (
              <button
                type="button"
                onClick={() => setAddFollowUpOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Follow-up</span>
              </button>
            )}
          </div>

          {followUps.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No follow-ups logged yet"
              description={`Log your first call, meeting, or site visit for ${lead.leadCode} to track client responses and schedule next steps.`}
              action={
                canCreateFollowUp ? (
                  <button
                    type="button"
                    onClick={() => setAddFollowUpOpen(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add Follow-up</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              {followUps.map((fu) => {
                const TypeIcon = getFollowUpTypeIcon(fu.type);
                const overdue = isFollowUpOverdue(fu);
                const execName =
                  userMap.get(fu.assignedTo)?.fullName ?? 'Unassigned';
                const creatorName =
                  userMap.get(fu.createdBy)?.fullName ?? 'System';

                return (
                  <article
                    key={fu.id}
                    className={`rounded-xl border bg-white p-5 ${
                      overdue ? 'border-rose-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800">
                          <TypeIcon
                            className="h-3.5 w-3.5 text-brand-700"
                            aria-hidden="true"
                          />
                          <span>{fu.type}</span>
                        </span>
                        <StatusBadge status={fu.status} />
                        {overdue && (
                          <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                            Overdue
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-xs tabular-nums ${
                            overdue
                              ? 'font-semibold text-rose-700'
                              : 'text-slate-600'
                          }`}
                        >
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Scheduled: {formatDateTime(fu.scheduledAt)}</span>
                        </span>
                      </div>

                      {fu.status === 'Pending' && canEditFollowUp && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setCompletingFollowUp(fu)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap"
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Mark Completed</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReschedulingFollowUp(fu)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                          >
                            <CalendarClock
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Reschedule</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-3.5 space-y-3">
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          Conversation / Call Notes
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-slate-800 whitespace-pre-line">
                          {fu.notes}
                        </p>
                      </div>

                      {(fu.meetingRemarks || fu.clientResponse) && (
                        <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3.5 sm:grid-cols-2">
                          {fu.meetingRemarks && (
                            <div>
                              <p className="text-xs font-medium text-slate-500">
                                Meeting Remarks
                              </p>
                              <p className="mt-1 text-sm text-slate-700 whitespace-pre-line">
                                {fu.meetingRemarks}
                              </p>
                            </div>
                          )}
                          {fu.clientResponse && (
                            <div>
                              <p className="text-xs font-medium text-slate-500">
                                Client Response
                              </p>
                              <p className="mt-1 text-sm text-slate-700 whitespace-pre-line">
                                {fu.clientResponse}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {fu.nextFollowUpDate && (
                        <div className="inline-flex items-center gap-1.5 rounded-md border border-brand-200 bg-brand-50/70 px-2.5 py-1 text-xs text-brand-900 tabular-nums">
                          <CalendarClock
                            className="h-3.5 w-3.5 text-brand-700"
                            aria-hidden="true"
                          />
                          <span>
                            Next Follow-up Scheduled:{' '}
                            <strong className="font-semibold">
                              {formatDateTime(fu.nextFollowUpDate)}
                            </strong>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                      <span>
                        Executive:{' '}
                        <strong className="font-medium text-slate-700">
                          {execName}
                        </strong>
                      </span>
                      <span>
                        Created By:{' '}
                        <strong className="font-medium text-slate-700">
                          {creatorName}
                        </strong>
                      </span>
                      <span className="tabular-nums">
                        Logged: {formatDateTime(fu.createdAt)}
                      </span>
                      {fu.completedAt && (
                        <span className="tabular-nums text-emerald-700">
                          Completed: {formatDateTime(fu.completedAt)}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quotation Requests Tab */}
      {activeTab === 'quotation-requests' && (
        <div role="tabpanel" aria-label="Quotation Requests" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Quotation Requests
              </h2>
              <p className="text-xs text-slate-500">
                Technical quotation requests raised for {lead.leadCode} and their estimation review status.
              </p>
            </div>
            {canCreateQr && (
              <button
                type="button"
                onClick={() => {
                  setEditingQr(null);
                  setQrModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Request Quotation</span>
              </button>
            )}
          </div>

          {quotationRequests.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No quotation requests yet"
              description={`Raise a quotation request for ${lead.leadCode} with item specifications and required-by date for the estimation team.`}
              action={
                canCreateQr ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQr(null);
                      setQrModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Request Quotation</span>
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3 whitespace-nowrap">Request ID</th>
                      <th className="px-4 py-3">Requirements &amp; Scope</th>
                      <th className="px-4 py-3 whitespace-nowrap">Items</th>
                      <th className="px-4 py-3 whitespace-nowrap">Requested By</th>
                      <th className="px-4 py-3 whitespace-nowrap">Date</th>
                      <th className="px-4 py-3 whitespace-nowrap">Required By</th>
                      <th className="px-4 py-3 whitespace-nowrap">Status</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {quotationRequests.map((qr) => {
                      const requesterName =
                        userMap.get(qr.requestedBy)?.fullName ?? 'Unknown';
                      const editable =
                        canCreateQr && canEditQuotationRequest(qr.status);
                      return (
                        <tr key={qr.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Link
                              to={`/quotation-requests/${qr.id}`}
                              className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                            >
                              {qr.requestCode}
                            </Link>
                          </td>
                          <td className="px-4 py-3 max-w-[260px]">
                            <p
                              className="truncate text-xs text-slate-700"
                              title={qr.clientRequirements}
                            >
                              {qr.clientRequirements}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {qr.items.length}{' '}
                            {qr.items.length === 1 ? 'item' : 'items'}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                            {requesterName}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {formatDate(qr.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {qr.requiredByDate ? formatDate(qr.requiredByDate) : '—'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge status={qr.status} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {editable && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingQr(qr);
                                    setQrModalOpen(true);
                                  }}
                                  className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Edit
                                </button>
                              )}
                              <Link
                                to={`/quotation-requests/${qr.id}`}
                                className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100"
                              >
                                View
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quotations Tab */}
      {activeTab === 'quotations' && (
        <div role="tabpanel" aria-label="Quotations">
          {quotations.length === 0 ? (
            <EmptyState
              icon={FileSpreadsheet}
              title="No approved quotations visible yet"
              description={`Approved quotations and client-ready commercial proposals linked to ${lead.leadCode} will appear here once approved.`}
            />
          ) : (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Quotations for {lead.leadCode}
                </h2>
                <p className="text-xs text-slate-500">
                  Approved and shared commercial proposals linked to this lead.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-left">Quotation No.</th>
                      <th className="px-4 py-3 text-left">Date</th>
                      <th className="px-4 py-3 text-right">Grand Total</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {quotations.map((qt) => (
                      <tr key={qt.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-xs font-semibold text-brand-700">
                          <Link
                            to={`/quotations/${qt.id}`}
                            className="hover:underline"
                          >
                            {qt.quotationCode} ({qt.revision || 'R0'})
                          </Link>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-700 tabular-nums">
                          {formatDate(qt.quotationDate)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right text-sm font-semibold text-slate-900 tabular-nums">
                          {formatINR(qt.grandTotal)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge status={qt.status} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <Link
                            to={`/quotations/${qt.id}?tab=negotiation`}
                            className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Negotiations Tab (Stage 9) */}
      {activeTab === 'negotiations' && (
        <div role="tabpanel" aria-label="Negotiations" className="space-y-4">
          {quotations.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Negotiation History — {lead.leadCode}
                </h2>
                <p className="text-xs text-slate-500">
                  Chronological negotiation timeline across quotations for this
                  lead. Open a quotation to log new entries or record closure.
                </p>
              </div>
              <Link
                to={`/quotations/${quotations[0].id}?tab=negotiation`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap"
              >
                <Handshake className="h-4 w-4" aria-hidden="true" />
                <span>
                  Manage on {quotations[0].quotationCode} (
                  {quotations[0].revision || 'R0'})
                </span>
              </Link>
            </div>
          )}

          <NegotiationTimeline
            entries={negotiations}
            showQuotationLink
            emptyTitle="No negotiation entries logged yet"
            emptyDescription={`Once an approved quotation for ${lead.leadCode} is shared with the client, negotiation entries and counteroffers will appear here chronologically.`}
          />
        </div>
      )}

      {/* Activity History Tab */}
      {activeTab === 'activity' && (
        <div role="tabpanel" aria-label="Activity History">
          {activityLogs.length === 0 ? (
            <EmptyState
              icon={History}
              title="No activity recorded yet"
              description={`Updates, assignments, and status changes for ${lead.leadCode} will be logged in this timeline.`}
            />
          ) : (
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="mb-5 flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Lead Activity Timeline
                  </h2>
                  <p className="text-xs text-slate-500">
                    Chronological audit trail of creation, edits, reassignments, and status changes.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  {activityLogs.length}{' '}
                  {activityLogs.length === 1 ? 'event' : 'events'}
                </span>
              </div>

              <ol className="relative space-y-6 border-l border-slate-200 pl-6">
                {activityLogs.map((entry) => {
                  const meta = getActivityMeta(entry.action);
                  return (
                    <li key={entry.id} className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[31px] top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-brand-700"
                      />
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium leading-none ${meta.toneClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-xs font-semibold text-slate-900">
                              {entry.performedByName}
                            </span>
                            <span className="text-xs text-slate-500">
                              · {getRoleLabel(entry.performedByRole)}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700">
                            {entry.description}
                          </p>
                        </div>
                        <time
                          dateTime={entry.timestamp}
                          className="inline-flex items-center gap-1 text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0"
                        >
                          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span>{formatDateTime(entry.timestamp)}</span>
                        </time>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>
      )}

      {/* Change Status Modal */}
      <Modal
        isOpen={statusModalOpen}
        onClose={isSavingStatus ? () => {} : () => setStatusModalOpen(false)}
        title={`Change Status — ${lead.leadCode}`}
        description="Update the pipeline stage for this project. Marking a project as Lost requires a reason."
        size="md"
        closeOnBackdrop={!isSavingStatus}
        footer={
          <>
            <button
              type="button"
              onClick={() => setStatusModalOpen(false)}
              disabled={isSavingStatus}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="change-status-form"
              disabled={isSavingStatus}
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
            >
              {isSavingStatus ? 'Updating...' : 'Update Status'}
            </button>
          </>
        }
      >
        <form
          id="change-status-form"
          onSubmit={handleSaveStatus}
          className="space-y-4"
          noValidate
        >
          {statusError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              {statusError}
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <span className="font-medium text-slate-600">Current Status</span>
            <StatusBadge status={lead.status} size="md" />
          </div>

          <FormSelect
            label="New Status"
            required
            options={STATUS_OPTIONS}
            value={nextStatus}
            onChange={(e) => {
              const val = e.target.value as LeadStatus;
              setNextStatus(val);
              if (val !== 'Lost') setLostReason('');
              setStatusError('');
            }}
          />

          {nextStatus === 'Lost' && (
            <FormTextarea
              label="Lost Reason"
              required
              rows={3}
              placeholder="Explain why this opportunity was lost (e.g., budget constraints, went with competitor)..."
              value={lostReason}
              onChange={(e) => {
                setLostReason(e.target.value);
                setStatusError('');
              }}
            />
          )}
        </form>
      </Modal>

      {/* Assign Executive Modal */}
      <Modal
        isOpen={assignModalOpen}
        onClose={isSavingAssign ? () => {} : () => setAssignModalOpen(false)}
        title={`Assign Lead — ${lead.leadCode}`}
        description="Assign or reassign ownership of this project to an active sales executive."
        size="md"
        closeOnBackdrop={!isSavingAssign}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              disabled={isSavingAssign}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="assign-lead-form"
              disabled={isSavingAssign}
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
            >
              {isSavingAssign ? 'Assigning...' : 'Save Assignment'}
            </button>
          </>
        }
      >
        <form
          id="assign-lead-form"
          onSubmit={handleSaveAssign}
          className="space-y-4"
          noValidate
        >
          {assignError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              {assignError}
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <span className="font-medium text-slate-600">Current Owner</span>
            <span className="font-semibold text-slate-900">
              {assignedUser?.fullName ?? 'Unassigned'}
            </span>
          </div>

          <FormSelect
            label="Assign to Sales Executive"
            required
            placeholder="Select executive"
            options={executiveOptions}
            value={nextAssigneeId}
            onChange={(e) => {
              setNextAssigneeId(e.target.value);
              setAssignError('');
            }}
          />
        </form>
      </Modal>

      {/* Edit Lead Modal */}
      <LeadFormModal
        isOpen={editOpen}
        mode="edit"
        initialLead={lead}
        clients={clients}
        executives={executives}
        nextLeadCode={lead.leadCode}
        canAssign={canAssign}
        currentUser={currentUser}
        onClientCreated={handleClientCreated}
        onClose={() => setEditOpen(false)}
        onSubmit={handleSaveEdit}
      />

      {/* Add Follow-up Modal */}
      <FollowUpFormModal
        isOpen={addFollowUpOpen}
        leads={[lead]}
        lockedLead={lead}
        currentUserName={currentUser?.fullName ?? 'Current User'}
        onClose={() => setAddFollowUpOpen(false)}
        onSaved={async ({ leadCode, autoCreatedNext }) => {
          success(
            'Follow-up saved',
            autoCreatedNext
              ? `Logged follow-up for ${leadCode} and scheduled the next pending follow-up.`
              : `Logged follow-up for ${leadCode}.`
          );
          await loadLeadData();
        }}
      />

      {/* Mark Follow-up Completed Modal */}
      <CompleteFollowUpModal
        followUp={completingFollowUp}
        lead={lead}
        onClose={() => setCompletingFollowUp(null)}
        onCompleted={async ({ autoCreatedNext }) => {
          success(
            'Follow-up completed',
            autoCreatedNext
              ? 'Marked completed and auto-created the next pending follow-up.'
              : 'Follow-up marked as completed with notes.'
          );
          await loadLeadData();
        }}
      />

      {/* Reschedule Follow-up Modal */}
      <RescheduleFollowUpModal
        followUp={reschedulingFollowUp}
        lead={lead}
        onClose={() => setReschedulingFollowUp(null)}
        onRescheduled={async () => {
          success(
            'Follow-up rescheduled',
            'Updated the scheduled follow-up date and time.'
          );
          await loadLeadData();
        }}
      />

      {/* Request Quotation Modal (Create / Edit) */}
      <QuotationRequestFormModal
        isOpen={qrModalOpen}
        mode={editingQr ? 'edit' : 'create'}
        lead={lead}
        initialRequest={editingQr}
        nextRequestCode={nextRequestCode}
        onClose={() => {
          setQrModalOpen(false);
          setEditingQr(null);
        }}
        onSaved={async (saved, action) => {
          success(
            action === 'submit'
              ? 'Quotation request submitted'
              : editingQr
                ? 'Quotation request updated'
                : 'Quotation request saved as draft',
            action === 'submit'
              ? `${saved.requestCode} submitted for review. Lead status updated to Quotation Requested.`
              : `${saved.requestCode} saved.`
          );
          setActiveTab('quotation-requests');
          await loadLeadData();
        }}
      />
    </div>
  );
}
