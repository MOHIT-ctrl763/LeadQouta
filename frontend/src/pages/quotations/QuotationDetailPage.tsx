import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CopyPlus,
  Download,
  Eye,
  FileSpreadsheet,
  GitBranch,
  Lock,
  Pencil,
  Plus,
  Send,
  Share2,
  XCircle,
} from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  PageHeader,
  StatusBadge,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type {
  ApprovalRecord,
  AuthUser,
  Client,
  CompanySettings,
  NegotiationRecord,
  Quotation,
} from '../../types';
import {
  canCreateRevisionFromStatus,
  computeNextRevision,
} from '../../utils/approvalRules';
import {
  formatDate,
  formatDateTime,
  formatINR,
  formatIndianMobile,
} from '../../utils/formatters';
import { getGstStateCode } from '../../utils/indianStates';
import {
  calculateDaysSinceShared,
  canDownloadCleanPdf,
  canNegotiateOrCloseStatus,
  canShareQuotationStatus,
  getLatestNegotiationEntry,
  isSalesOrAdminActor,
} from '../../utils/negotiationRules';
import { usePermission } from '../../utils/permissions';
import {
  canEditQuotationStatus,
  isQuotationPreApproved,
} from '../../utils/quotationCalc';
import { downloadQuotationPdf } from '../../utils/quotationPdf';
import { ApprovalHistoryTimeline } from '../approvals/ApprovalHistoryTimeline';
import { NegotiationTimeline } from '../negotiations/NegotiationTimeline';
import {
  AddNegotiationEntryModal,
  ClientAcceptedModal,
  ClientRejectedModal,
  MarkAsSharedModal,
  RequestRevisedQuotationModal,
} from '../negotiations/SharingNegotiationModals';
import { UnauthorizedPage } from '../common/UnauthorizedPage';
import { QuotationPreviewModal } from './QuotationPreviewModal';

type DetailTab = 'details' | 'approvals' | 'negotiation' | 'versions';

export function QuotationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { can } = usePermission();
  const { success, error: toastError } = useToast();

  const initialTabParam = searchParams.get('tab');
  const resolvedInitialTab: DetailTab =
    initialTabParam === 'approvals' ||
    initialTabParam === 'negotiation' ||
    initialTabParam === 'versions'
      ? initialTabParam
      : 'details';

  const [quotation, setQuotation] = useState<Quotation | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalRecord[]>([]);
  const [negotiations, setNegotiations] = useState<NegotiationRecord[]>([]);
  const [revisions, setRevisions] = useState<Quotation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [activeTab, setActiveTab] = useState<DetailTab>(resolvedInitialTab);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmRevisionOpen, setConfirmRevisionOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCreatingRevision, setIsCreatingRevision] = useState(false);

  // Stage 9 Modals
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [addNegotiationOpen, setAddNegotiationOpen] = useState(false);
  const [requestRevisionOpen, setRequestRevisionOpen] = useState(false);
  const [revisionSourceEntry, setRevisionSourceEntry] =
    useState<NegotiationRecord | null>(null);
  const [acceptedModalOpen, setAcceptedModalOpen] = useState(false);
  const [rejectedModalOpen, setRejectedModalOpen] = useState(false);

  const canEdit = can('quotations', 'edit');
  const canViewLeads = can('leads', 'view');
  const canViewRequests = can('quotation-requests', 'view');
  const isSalesRole =
    user?.role === 'SALES_EXECUTIVE' || user?.role === 'SALES_MANAGER';
  const isQuotationExecutive = user?.role === 'QUOTATION_EXECUTIVE';
  const hideCommercialTerms = true;

  const userNameById = useMemo(
    () => new Map(users.map((u) => [u.id, u.fullName])),
    [users]
  );

  const preparedByUser = useMemo(
    () => (quotation ? users.find((u) => u.id === quotation.preparedBy) ?? null : null),
    [users, quotation]
  );

  const loadData = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    try {
      const qt = await api.getQuotation(id);
      setQuotation(qt);
      if (!qt) {
        const access = await api.checkRecordAccess('Quotation', id);
        setAccessDenied(access === 'denied');
      } else {
        setAccessDenied(false);
      }
      if (qt) {
        const [clt, settings, allUsers, history, revList, negList] =
          await Promise.all([
            api.getClient(qt.clientId),
            api.getSettings(),
            api.getUsers(),
            api.getApprovalHistoryByQuotation(qt.id, true),
            api.getQuotationRevisions(qt.quotationCode),
            api.getNegotiationsByQuotation(qt.id),
          ]);
        setClient(clt);
        setCompany(settings);
        setUsers(allUsers);
        setApprovalHistory(history);
        setRevisions(revList);
        setNegotiations(negList);
      }
    } catch (err) {
      toastError(
        'Failed to load quotation',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [id, toastError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (
      tabParam === 'details' ||
      tabParam === 'approvals' ||
      tabParam === 'negotiation' ||
      tabParam === 'versions'
    ) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  const handleDownloadPdf = async (requireClean = false) => {
    if (!quotation || !company) return;
    try {
      if (requireClean) {
        const verified = await api.getQuotationForCleanPdf(quotation.id);
        const fileName = downloadQuotationPdf({
          quotation: verified,
          company,
          client,
          preparedByName: preparedByUser?.fullName,
          requireClean: true,
        });
        success('PDF downloaded', `Downloaded clean quotation PDF ${fileName}`);
      } else {
        const fileName = downloadQuotationPdf({
          quotation,
          company,
          client,
          preparedByName: preparedByUser?.fullName,
        });
        success('PDF downloaded', `Downloaded ${fileName}`);
      }
    } catch (err) {
      toastError(
        'Download blocked',
        err instanceof Error ? err.message : 'Unable to generate PDF.'
      );
    }
  };

  const handleSubmitForApproval = async () => {
    if (!quotation) return;
    setIsSubmitting(true);
    try {
      const updated = await api.submitQuotationForApproval(quotation.id);
      setQuotation(updated);
      setConfirmSubmitOpen(false);
      const [history, revList] = await Promise.all([
        api.getApprovalHistoryByQuotation(updated.id, true),
        api.getQuotationRevisions(updated.quotationCode),
      ]);
      setApprovalHistory(history);
      setRevisions(revList);
      success(
        'Submitted for Level 1 Approval',
        `${updated.quotationCode} (${updated.revision}) moved to Pending Level 1 Approval.`
      );
    } catch (err) {
      toastError(
        'Submission failed',
        err instanceof Error ? err.message : 'Unable to submit quotation.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateRevision = async () => {
    if (!quotation) return;
    setIsCreatingRevision(true);
    try {
      const created = await api.createQuotationRevision(quotation.id);
      setConfirmRevisionOpen(false);
      success(
        'Revision created',
        `${created.quotationCode} (${created.revision}) created in Draft status. Previous version marked Superseded.`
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

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-72 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-80 animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (accessDenied) {
    return (
      <UnauthorizedPage
        description="You do not have permission to view this quotation. Sales roles can only view quotations for their assigned leads after mandatory Level 2 approval."
        backTo="/quotations"
        backLabel="Return to Quotations"
      />
    );
  }

  if (!quotation) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Quotation Not Found"
          breadcrumbs={[
            { label: 'LeadQuote', to: '/dashboard' },
            { label: 'Quotations', to: '/quotations' },
            { label: 'Not Found' },
          ]}
        />
        <EmptyState
          icon={FileSpreadsheet}
          title="Quotation unavailable"
          description="This quotation could not be found or is not yet approved for your role to view."
          action={
            <Link
              to="/quotations"
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              Back to Quotations
            </Link>
          }
        />
      </div>
    );
  }

  const editableNow = canEdit && canEditQuotationStatus(quotation.status);
  const isLatestRevision = !revisions.some(
    (rev) => rev.id !== quotation.id && (rev.version ?? 0) > (quotation.version ?? 0)
  );
  const canCreateRevision =
    canEdit &&
    isLatestRevision &&
    canCreateRevisionFromStatus(quotation.status);
  const nextRevisionInfo = computeNextRevision(
    revisions.map((r) => r.revision || `R${r.version ?? 0}`)
  );
  const preApproved = isQuotationPreApproved(quotation.status);
  const cleanPdfAllowed = canDownloadCleanPdf(quotation.status);
  const canManageSalesActions = isSalesOrAdminActor(user?.role);
  const canShareNow =
    canManageSalesActions && canShareQuotationStatus(quotation.status);
  const canNegotiateOrCloseNow =
    canManageSalesActions && canNegotiateOrCloseStatus(quotation.status);
  const latestNegotiation = getLatestNegotiationEntry(negotiations);
  const hasRevisionNeededEntry = negotiations.some(
    (n) => n.status === 'Revision Needed'
  );
  const canRequestRevisionNow =
    canManageSalesActions &&
    quotation.status === 'Negotiation' &&
    isLatestRevision &&
    hasRevisionNeededEntry &&
    !quotation.revisionRequested;
  const daysSinceShared = calculateDaysSinceShared(
    quotation.sharedDate || quotation.sharedAt
  );
  const clientStateCode = client?.state ? getGstStateCode(client.state) : '';

  const latestFeedbackRecord = approvalHistory.find(
    (rec) =>
      rec.quotationId === quotation.id &&
      (rec.action === 'Changes Requested' || rec.action === 'Rejected')
  );

  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    { id: 'details', label: 'Details' },
    {
      id: 'approvals',
      label: 'Approval History',
      count: approvalHistory.length > 0 ? approvalHistory.length : undefined,
    },
    {
      id: 'negotiation',
      label: 'Sharing & Negotiation',
      count: negotiations.length > 0 ? negotiations.length : undefined,
    },
    {
      id: 'versions',
      label: 'Versions',
      count: revisions.length > 0 ? revisions.length : undefined,
    },
  ];

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title={`${quotation.quotationCode} (${quotation.revision || 'R0'}) — ${quotation.clientName}`}
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Quotations', to: '/quotations' },
          { label: `${quotation.quotationCode} (${quotation.revision || 'R0'})` },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/quotations"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All Quotations</span>
            </Link>

            {editableNow && (
              <Link
                to={`/quotations/${quotation.id}/edit`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                <span>Edit</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>Preview</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPdf(cleanPdfAllowed)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{cleanPdfAllowed ? 'Download PDF' : 'Draft PDF'}</span>
            </button>

            {canShareNow && (
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>Mark as Shared</span>
              </button>
            )}

            {canCreateRevision && (
              <button
                type="button"
                onClick={() => setConfirmRevisionOpen(true)}
                disabled={isCreatingRevision}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-800 transition-colors hover:bg-indigo-100 whitespace-nowrap disabled:opacity-50"
              >
                <CopyPlus className="h-4 w-4" aria-hidden="true" />
                <span>Create Revision</span>
              </button>
            )}

            {editableNow && (
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Submit for Approval</span>
              </button>
            )}
          </div>
        }
      />

      {/* Key Metadata Strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-500">Status</span>
          <StatusBadge status={quotation.status} size="md" />
        </div>
        <span className="text-slate-300" aria-hidden="true">
          |
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Lead:</span>
          {canViewLeads ? (
            <Link
              to={`/leads/${quotation.leadId}`}
              className="font-mono font-semibold text-brand-700 hover:underline"
            >
              {quotation.leadCode}
            </Link>
          ) : (
            <span className="font-mono font-semibold text-slate-900">
              {quotation.leadCode}
            </span>
          )}
        </div>
        {quotation.requestCode && (
          <>
            <span className="text-slate-300" aria-hidden="true">
              |
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-500">Request:</span>
              {canViewRequests && quotation.quotationRequestId ? (
                <Link
                  to={`/quotation-requests/${quotation.quotationRequestId}`}
                  className="font-mono font-semibold text-brand-700 hover:underline"
                >
                  {quotation.requestCode}
                </Link>
              ) : (
                <span className="font-mono font-semibold text-slate-900">
                  {quotation.requestCode}
                </span>
              )}
            </div>
          </>
        )}
        <span className="text-slate-300" aria-hidden="true">
          |
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Date:</span>
          <span className="font-medium text-slate-900 tabular-nums">
            {formatDate(quotation.quotationDate)}
          </span>
        </div>
        <span className="text-slate-300" aria-hidden="true">
          |
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Valid Until:</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatDate(quotation.validUntil)}
          </span>
        </div>
        <span className="text-slate-300" aria-hidden="true">
          |
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Grand Total:</span>
          <span className="font-bold text-brand-800 tabular-nums">
            {formatINR(quotation.grandTotal)}
          </span>
        </div>
      </div>

      {/* Latest Reviewer Feedback Banner when Rejected or Changes Requested */}
      {(quotation.status === 'Changes Requested' ||
        quotation.status === 'Rejected') &&
        latestFeedbackRecord && (
          <div
            role="alert"
            className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm ${
              quotation.status === 'Rejected'
                ? 'border-rose-200 bg-rose-50 text-rose-950'
                : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            <AlertTriangle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                quotation.status === 'Rejected'
                  ? 'text-rose-600'
                  : 'text-amber-600'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-semibold">
                {quotation.status === 'Rejected'
                  ? `Rejected at Level ${latestFeedbackRecord.approvalLevel} by ${latestFeedbackRecord.approverName}`
                  : `Changes Requested at Level ${latestFeedbackRecord.approvalLevel} by ${latestFeedbackRecord.approverName}`}
              </p>
              <p className="text-xs leading-relaxed whitespace-pre-line">
                {latestFeedbackRecord.rejectionReason ||
                  latestFeedbackRecord.remarks}
              </p>
            </div>
          </div>
        )}

      {/* Superseded notice */}
      {quotation.status === 'Superseded' && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-4 py-3 text-xs text-slate-700"
        >
          <span>
            This revision (<strong>{quotation.revision || 'R0'}</strong>) has
            been <strong>Superseded</strong> by a newer revision and is read-only.
          </span>
          <button
            type="button"
            onClick={() => setActiveTab('versions')}
            className="font-semibold text-brand-700 hover:underline"
          >
            View all versions
          </button>
        </div>
      )}

      {/* Pre-approval watermark notice */}
      {preApproved && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900"
        >
          <span>
            This quotation is <strong>{quotation.status}</strong>. Any PDF
            downloaded before approval carries a{' '}
            <strong>&ldquo;DRAFT - NOT APPROVED&rdquo;</strong> watermark.
          </span>
          {!editableNow && (
            <span className="inline-flex items-center gap-1 font-medium text-amber-800">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Editing locked
            </span>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav
          role="tablist"
          aria-label="Quotation sections"
          className="-mb-px flex flex-wrap gap-6"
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
                className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-brand-700 text-brand-700'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: Details */}
      {activeTab === 'details' && (
        <div className="space-y-6">
          {/* Bill To + Quotation Info */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Bill To (Client)
              </h2>
              <div className="mt-3 space-y-1.5 text-sm">
                <p className="text-base font-bold text-slate-900">
                  {client?.companyName || quotation.clientName}
                </p>
                {client?.contactPerson && (
                  <p className="text-slate-700">
                    Contact: <span className="font-medium">{client.contactPerson}</span>
                  </p>
                )}
                {client?.address && (
                  <p className="text-slate-600">
                    {[client.address, client.city, client.state, client.pincode]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-xs text-slate-600">
                  {client?.mobile && (
                    <span className="tabular-nums">
                      Mobile: {formatIndianMobile(client.mobile)}
                    </span>
                  )}
                  {client?.email && <span>Email: {client.email}</span>}
                  {client?.state && (
                    <span>
                      State: {client.state}
                      {clientStateCode ? ` (${clientStateCode})` : ''}
                    </span>
                  )}
                </div>
                {client?.gstin && (
                  <p className="pt-1 font-mono text-xs font-semibold text-slate-800">
                    GSTIN: {client.gstin}
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Document Information
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Quotation No.</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {quotation.quotationCode}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Revision</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {quotation.revision || 'R0'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Quotation Date</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {formatDate(quotation.quotationDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Validity</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {quotation.validityDays} days (until{' '}
                    {formatDate(quotation.validUntil)})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Prepared By</dt>
                  <dd className="font-medium text-slate-900">
                    {preparedByUser?.fullName ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Tax Regime</dt>
                  <dd className="font-medium text-slate-900">
                    {quotation.taxType === 'INTRA_STATE'
                      ? 'Intra-State (CGST + SGST)'
                      : 'Inter-State (IGST)'}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Uploaded Quotation PDF */}
          {quotation.attachmentPdfDataUrl && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Uploaded Quotation PDF
                  </h2>
                  <p className="text-xs text-slate-500">
                    {quotation.attachmentPdfName || 'Quotation.pdf'}
                  </p>
                </div>
                <a
                  href={quotation.attachmentPdfDataUrl}
                  download={quotation.attachmentPdfName || `${quotation.quotationCode}.pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Open / Download PDF
                </a>
              </div>
              <div className="p-4 bg-slate-50">
                <iframe
                  src={quotation.attachmentPdfDataUrl}
                  title={quotation.attachmentPdfName || 'Uploaded Quotation PDF'}
                  className="h-[520px] w-full rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </section>
          )}

          {/* Line Items Table */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Line Items
                </h2>
                <p className="text-xs text-slate-500">
                  Itemized pricing, discounts, taxable values, and GST.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500">
                {quotation.items.length}{' '}
                {quotation.items.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-3 text-center">#</th>
                    <th className="px-3 py-3 text-left">Product / Service</th>
                    <th className="px-3 py-3 text-center">HSN/SAC</th>
                    <th className="px-3 py-3 text-right">Qty</th>
                    <th className="px-3 py-3 text-right">Unit Price</th>
                    <th className="px-3 py-3 text-right">Disc</th>
                    <th className="px-3 py-3 text-right">Taxable</th>
                    <th className="px-3 py-3 text-right">GST</th>
                    <th className="px-3 py-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {quotation.items.map((item, idx) => (
                    <tr key={item.id || idx} className="hover:bg-slate-50/50">
                      <td className="px-3 py-3 text-center text-xs text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">
                          {item.productName}
                        </p>
                        {item.description && (
                          <p className="mt-0.5 text-xs text-slate-600">
                            {item.description}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-xs text-slate-600">
                        {item.hsnSacCode || '—'}
                      </td>
                      <td className="px-3 py-3 text-right text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-slate-800 tabular-nums whitespace-nowrap">
                        {formatINR(item.unitPrice)}
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {item.discountPercent > 0 ? (
                          <span>
                            {item.discountPercent}%
                            <span className="block text-[11px] text-rose-700">
                              -{formatINR(item.discountAmount)}
                            </span>
                          </span>
                        ) : (
                          '0%'
                        )}
                      </td>
                      <td className="px-3 py-3 text-right text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(item.taxableAmount)}
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {item.gstPercent}%
                        <span className="block text-[11px] text-slate-500">
                          {formatINR(item.gstAmount)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(item.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Terms & Internal Notes (Left) + Tax Summary (Right) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {!hideCommercialTerms && (
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 lg:col-span-7">
              <h2 className="text-base font-semibold text-slate-900">
                Commercial Terms
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Payment Terms
                  </p>
                  <p className="mt-1.5 text-slate-800 whitespace-pre-line">
                    {quotation.paymentTerms || '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Delivery Terms
                  </p>
                  <p className="mt-1.5 text-slate-800 whitespace-pre-line">
                    {quotation.deliveryTerms || '—'}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Terms &amp; Conditions
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {quotation.termsAndConditions || '—'}
                </p>
              </div>

              {!isSalesRole && (quotation.internalNotes || quotation.notes) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-900">
                    Internal Notes (Not Printed on PDF)
                  </p>
                  <p className="mt-1 text-sm text-amber-950 whitespace-pre-line">
                    {quotation.internalNotes || quotation.notes}
                  </p>
                </div>
              )}
            </section>
            )}

            <section className={`rounded-xl border border-slate-200 bg-white p-6 space-y-4 ${hideCommercialTerms ? 'lg:col-span-12' : 'lg:col-span-5'}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  Tax Summary
                </h2>
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    quotation.taxType === 'INTRA_STATE'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-indigo-200 bg-indigo-50 text-indigo-800'
                  }`}
                >
                  {quotation.taxType === 'INTRA_STATE'
                    ? 'CGST + SGST'
                    : 'IGST'}
                </span>
              </div>

              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Subtotal</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {formatINR(quotation.subtotal)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total Discount</dt>
                  <dd className="font-medium text-rose-700 tabular-nums">
                    {quotation.discountTotal > 0
                      ? `- ${formatINR(quotation.discountTotal)}`
                      : formatINR(0)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2.5">
                  <dt className="font-semibold text-slate-800">Taxable Value</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {formatINR(quotation.taxableValue)}
                  </dd>
                </div>

                {quotation.taxType === 'INTRA_STATE' ? (
                  <>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">CGST</dt>
                      <dd className="font-medium text-slate-900 tabular-nums">
                        {formatINR(quotation.cgstAmount)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">SGST</dt>
                      <dd className="font-medium text-slate-900 tabular-nums">
                        {formatINR(quotation.sgstAmount)}
                      </dd>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <dt className="text-slate-600">IGST</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {formatINR(quotation.igstAmount)}
                    </dd>
                  </div>
                )}

                <div className="flex justify-between">
                  <dt className="text-slate-600">Round Off</dt>
                  <dd className="font-medium text-slate-700 tabular-nums">
                    {quotation.roundOff > 0
                      ? `+ ${formatINR(quotation.roundOff)}`
                      : quotation.roundOff < 0
                        ? `- ${formatINR(Math.abs(quotation.roundOff))}`
                        : formatINR(0)}
                  </dd>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50/70 px-4 py-3 mt-2">
                  <dt className="text-base font-bold text-brand-900">
                    Grand Total
                  </dt>
                  <dd className="text-lg font-bold text-brand-900 tabular-nums">
                    {formatINR(quotation.grandTotal)}
                  </dd>
                </div>
              </dl>

              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Amount in Words
                </p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {quotation.amountInWords}
                </p>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Approval History */}
      {activeTab === 'approvals' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Two-Level Approval Timeline
              </h2>
              <p className="text-xs text-slate-500">
                Complete audit trail of submissions, Level 1 (Senior Manager)
                and Level 2 (Upper Manager) decisions for{' '}
                {quotation.quotationCode}.
              </p>
            </div>
          </div>
          <ApprovalHistoryTimeline
            records={approvalHistory}
            requestedBy={(() => {
              const requester = users.find(
                (u) => u.id === quotation.salesExecutiveId
              );
              if (!requester) return null;
              return {
                name: requester.fullName,
                roleLabel: requester.designation || 'Sales Manager',
                timestamp: quotation.createdAt,
                requestCode: quotation.requestCode,
              };
            })()}
          />
        </section>
      )}

      {/* TAB 3: Sharing & Negotiation (Stage 9) */}
      {activeTab === 'negotiation' && (
        <div className="space-y-6">
          {/* Pre-Approval Gate */}
          {preApproved ? (
            <section
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50/70 p-6"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-amber-950">
                    Sharing &amp; Clean PDF Blocked Before Approval
                  </h2>
                  <p className="text-sm text-amber-900">
                    This quotation is currently{' '}
                    <strong>{quotation.status}</strong>. Clean (unwatermarked)
                    PDF download and client sharing are locked until both Level
                    1 (Senior Manager) and Level 2 (Upper Manager) approvals are
                    completed.
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <>
              {/* Ready to Share Card (Approved) */}
              {quotation.status === 'Approved' && (
                <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <CheckCircle2
                          className="h-5 w-5 text-emerald-700"
                          aria-hidden="true"
                        />
                        <h2 className="text-base font-semibold text-emerald-950">
                          Approved &amp; Ready to Share with Client
                        </h2>
                      </div>
                      <p className="text-sm text-emerald-900">
                        Download the clean (no watermark) quotation PDF and
                        record sharing details to move this quotation to{' '}
                        <strong>Shared with Client</strong> and update{' '}
                        <strong>{quotation.leadCode}</strong> to{' '}
                        <strong>Quotation Sent</strong>.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDownloadPdf(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-sm font-medium text-emerald-900 transition-colors hover:bg-emerald-50 whitespace-nowrap"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>Download PDF</span>
                      </button>
                      {canShareNow && (
                        <button
                          type="button"
                          onClick={() => setShareModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap"
                        >
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                          <span>Mark as Shared</span>
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* Sharing Summary Card (once shared) */}
              {quotation.status !== 'Approved' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Client Sharing Summary
                      </h2>
                      <p className="text-xs text-slate-500">
                        Dispatch channel, date, and clean PDF access for{' '}
                        {quotation.quotationCode} ({quotation.revision || 'R0'}).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadPdf(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download PDF</span>
                    </button>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-slate-500">Shared Date</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                        {quotation.sharedDate
                          ? formatDate(quotation.sharedDate)
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Shared Via</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900">
                        {quotation.sharedVia || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Shared By</dt>
                      <dd className="mt-0.5 font-medium text-slate-900">
                        {quotation.sharedByName ||
                          (quotation.sharedBy
                            ? userNameById.get(quotation.sharedBy) ?? '—'
                            : '—')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">
                        Days Since Shared
                      </dt>
                      <dd className="mt-0.5 font-semibold text-brand-800 tabular-nums">
                        {daysSinceShared === null
                          ? '—'
                          : daysSinceShared === 0
                            ? 'Today (0 days)'
                            : `${daysSinceShared} ${daysSinceShared === 1 ? 'day' : 'days'}`}
                      </dd>
                    </div>
                  </dl>

                  {quotation.sharingRemarks && (
                    <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-700">
                      <span className="font-semibold text-slate-600">
                        Sharing Remarks:{' '}
                      </span>
                      <span>{quotation.sharingRemarks}</span>
                    </div>
                  )}
                </section>
              )}

              {/* Revision Requested Banner */}
              {quotation.revisionRequested &&
                quotation.status === 'Negotiation' && (
                  <section
                    role="status"
                    className="flex flex-col gap-3 rounded-xl border border-violet-200 bg-violet-50/80 p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <p className="flex items-center gap-2 text-sm font-semibold text-violet-950">
                        <GitBranch
                          className="h-4 w-4 text-violet-700"
                          aria-hidden="true"
                        />
                        <span>
                          Revised Quotation Requested by{' '}
                          {quotation.revisionRequestedByName || 'Sales'}
                        </span>
                      </p>
                      {quotation.revisionRequestedAt && (
                        <p className="text-xs text-violet-800 tabular-nums">
                          Requested on{' '}
                          {formatDateTime(quotation.revisionRequestedAt)} — queued
                          in Quotation Executive&apos;s Revision Requests list.
                        </p>
                      )}
                      {quotation.revisionRequestNotes && (
                        <p className="mt-1 text-xs text-violet-950 whitespace-pre-line">
                          {quotation.revisionRequestNotes}
                        </p>
                      )}
                    </div>
                    {canCreateRevision && (
                      <button
                        type="button"
                        onClick={() => setConfirmRevisionOpen(true)}
                        disabled={isCreatingRevision}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <CopyPlus className="h-4 w-4" aria-hidden="true" />
                        <span>
                          Create Revision ({nextRevisionInfo.revision})
                        </span>
                      </button>
                    )}
                  </section>
                )}

              {/* Closure Summary Cards (Accepted / Rejected by Client) */}
              {quotation.status === 'Accepted' && (
                <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className="h-5 w-5 text-emerald-700"
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-semibold text-emerald-950">
                        Client Accepted — Deal Won
                      </h2>
                    </div>
                    <StatusBadge status="Won" size="md" />
                  </div>
                  <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-xs text-emerald-800">
                        Final Agreed Amount
                      </dt>
                      <dd className="mt-0.5 text-base font-bold text-emerald-950 tabular-nums">
                        {formatINR(
                          quotation.finalAgreedAmount ?? quotation.grandTotal
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-emerald-800">
                        Acceptance Date
                      </dt>
                      <dd className="mt-0.5 font-semibold text-emerald-950 tabular-nums">
                        {quotation.closedDate
                          ? formatDate(quotation.closedDate)
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-emerald-800">Recorded By</dt>
                      <dd className="mt-0.5 font-medium text-emerald-950">
                        {quotation.closedByName || '—'}
                      </dd>
                    </div>
                  </dl>
                  {quotation.closureRemarks && (
                    <p className="mt-3 rounded-lg border border-emerald-200/80 bg-white/70 px-3.5 py-2.5 text-xs text-emerald-950 whitespace-pre-line">
                      <strong className="font-semibold">Remarks: </strong>
                      {quotation.closureRemarks}
                    </p>
                  )}
                </section>
              )}

              {quotation.status === 'Rejected by Client' && (
                <section className="rounded-xl border border-rose-200 bg-rose-50/70 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <XCircle
                        className="h-5 w-5 text-rose-700"
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-semibold text-rose-950">
                        Rejected by Client — Lead Lost
                      </h2>
                    </div>
                    <StatusBadge status="Lost" size="md" />
                  </div>
                  <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-rose-800">Closed Date</dt>
                      <dd className="mt-0.5 font-semibold text-rose-950 tabular-nums">
                        {quotation.closedDate
                          ? formatDate(quotation.closedDate)
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-rose-800">Recorded By</dt>
                      <dd className="mt-0.5 font-medium text-rose-950">
                        {quotation.closedByName || '—'}
                      </dd>
                    </div>
                  </dl>
                  {quotation.clientRejectionReason && (
                    <p className="mt-3 rounded-lg border border-rose-200/80 bg-white/70 px-3.5 py-2.5 text-xs text-rose-950 whitespace-pre-line">
                      <strong className="font-semibold">
                        Rejection Reason:{' '}
                      </strong>
                      {quotation.clientRejectionReason}
                    </p>
                  )}
                </section>
              )}

              {/* Active Negotiation & Closure Action Bar */}
              {canNegotiateOrCloseNow && (
                <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Negotiation &amp; Deal Closure Actions
                    </h2>
                    <p className="text-xs text-slate-500">
                      Log client feedback rounds, request a revised quotation, or
                      close as Accepted / Rejected.
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAddNegotiationOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Negotiation Entry</span>
                    </button>

                    {canRequestRevisionNow && (
                      <button
                        type="button"
                        onClick={() => {
                          const revEntry =
                            [...negotiations]
                              .reverse()
                              .find((n) => n.status === 'Revision Needed') ??
                            null;
                          setRevisionSourceEntry(revEntry);
                          setRequestRevisionOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800 transition-colors hover:bg-violet-100 whitespace-nowrap"
                      >
                        <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Request Revised Quotation</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setAcceptedModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>Client Accepted</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRejectedModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 whitespace-nowrap"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Client Rejected</span>
                    </button>
                  </div>
                </section>
              )}

              {/* Chronological Negotiation Timeline (oldest -> newest) */}
              <NegotiationTimeline
                entries={negotiations}
                canRequestRevision={canRequestRevisionNow}
                revisionAlreadyRequested={Boolean(quotation.revisionRequested)}
                onRequestRevision={(entry) => {
                  setRevisionSourceEntry(entry);
                  setRequestRevisionOpen(true);
                }}
                emptyTitle={
                  quotation.status === 'Approved'
                    ? 'Not shared with client yet'
                    : 'No negotiation entries logged yet'
                }
                emptyDescription={
                  quotation.status === 'Approved'
                    ? 'Mark this approved quotation as shared first before tracking negotiation entries.'
                    : 'Use "Add Negotiation Entry" above to log client feedback, discount requests, and counteroffers.'
                }
              />
            </>
          )}
        </div>
      )}

      {/* TAB 4: Versions */}
      {activeTab === 'versions' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Quotation Revisions ({quotation.quotationCode})
              </h2>
              <p className="text-xs text-slate-500">
                Every revision starts in Draft and must pass both Level 1 and
                Level 2 approval before becoming visible to Sales.
              </p>
            </div>
            {canCreateRevision && (
              <button
                type="button"
                onClick={() => setConfirmRevisionOpen(true)}
                disabled={isCreatingRevision}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap disabled:opacity-50"
              >
                <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create Revision ({nextRevisionInfo.revision})</span>
              </button>
            )}
          </div>

          {revisions.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={GitBranch}
                title={`Current revision: ${quotation.revision || 'R0'}`}
                description="No additional revisions have been created yet."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Revision</th>
                    <th className="px-4 py-3 text-left">Quotation Date</th>
                    <th className="px-4 py-3 text-left">Valid Until</th>
                    <th className="px-4 py-3 text-right">Grand Total</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Prepared By</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {revisions.map((rev) => {
                    const isCurrent = rev.id === quotation.id;
                    return (
                      <tr
                        key={rev.id}
                        className={
                          isCurrent ? 'bg-brand-50/40' : 'hover:bg-slate-50/60'
                        }
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {rev.quotationCode}-{rev.revision || 'R0'}
                            </span>
                            {isCurrent && (
                              <span className="inline-flex items-center rounded border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                                Viewing
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {formatDate(rev.quotationDate)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {formatDate(rev.validUntil)}
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatINR(rev.grandTotal)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge status={rev.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {userNameById.get(rev.preparedBy) ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {isCurrent ? (
                            <span className="text-xs font-medium text-slate-400">
                              Current
                            </span>
                          ) : (
                            <Link
                              to={`/quotations/${rev.id}`}
                              className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                            >
                              Open
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Preview Modal */}
      <QuotationPreviewModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        quotation={quotation}
        company={company}
        client={client}
        preparedByName={preparedByUser?.fullName}
        onDownloaded={(fileName) =>
          success('PDF downloaded', `Downloaded ${fileName}`)
        }
      />

      {/* Submit for Approval Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        onConfirm={() => void handleSubmitForApproval()}
        title={`Submit ${quotation.quotationCode} (${quotation.revision || 'R0'}) for Approval?`}
        message="This moves the quotation to Pending Level 1 Approval and marks the linked quotation request as Quotation Prepared. Both Level 1 (Senior Manager) and Level 2 (Upper Manager) approvals are required before Sales can view it."
        confirmLabel="Submit for Approval"
        isLoading={isSubmitting}
      />

      {/* Create Revision Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmRevisionOpen}
        onClose={() => setConfirmRevisionOpen(false)}
        onConfirm={() => void handleCreateRevision()}
        title={`Create Revision ${quotation.quotationCode}-${nextRevisionInfo.revision}?`}
        message={`This will copy ${quotation.quotationCode} (${quotation.revision || 'R0'}) into a new Draft revision (${nextRevisionInfo.revision}) and mark the current version as Superseded (read-only). The new revision must pass both Level 1 and Level 2 approvals again.`}
        confirmLabel={`Create ${nextRevisionInfo.revision}`}
        variant="primary"
        isLoading={isCreatingRevision}
      />

      {/* Stage 9: Mark as Shared Modal */}
      <MarkAsSharedModal
        isOpen={shareModalOpen}
        quotation={quotation}
        onClose={() => setShareModalOpen(false)}
        onShared={(updated) => {
          setQuotation(updated);
          setActiveTab('negotiation');
          success(
            'Quotation shared with client',
            `${updated.quotationCode} (${updated.revision || 'R0'}) marked as Shared with Client. Linked lead updated to Quotation Sent.`
          );
          void loadData();
        }}
      />

      {/* Stage 9: Add Negotiation Entry Modal */}
      <AddNegotiationEntryModal
        isOpen={addNegotiationOpen}
        quotation={quotation}
        onClose={() => setAddNegotiationOpen(false)}
        onSaved={({ entry, quotation: updated }) => {
          setQuotation(updated);
          success(
            'Negotiation entry logged',
            `Round #${entry.roundNumber} (${entry.status}) recorded for ${updated.quotationCode}.`
          );
          void loadData();
        }}
      />

      {/* Stage 9: Request Revised Quotation Modal */}
      <RequestRevisedQuotationModal
        isOpen={requestRevisionOpen}
        quotation={quotation}
        sourceEntry={revisionSourceEntry}
        onClose={() => {
          setRequestRevisionOpen(false);
          setRevisionSourceEntry(null);
        }}
        onRequested={(updated) => {
          setQuotation(updated);
          success(
            'Revision requested',
            `${updated.quotationCode} (${updated.revision || 'R0'}) has been sent to the Quotation Executive's Revision Requests queue.`
          );
          void loadData();
        }}
      />

      {/* Stage 9: Client Accepted Modal */}
      <ClientAcceptedModal
        isOpen={acceptedModalOpen}
        quotation={quotation}
        suggestedAmount={latestNegotiation?.companyRevisedAmount ?? null}
        onClose={() => setAcceptedModalOpen(false)}
        onAccepted={(updated) => {
          setQuotation(updated);
          success(
            'Deal closed — Won',
            `${updated.quotationCode} (${updated.revision || 'R0'}) marked Accepted and lead ${updated.leadCode} moved to Won.`
          );
          void loadData();
        }}
      />

      {/* Stage 9: Client Rejected Modal */}
      <ClientRejectedModal
        isOpen={rejectedModalOpen}
        quotation={quotation}
        onClose={() => setRejectedModalOpen(false)}
        onRejected={(updated) => {
          setQuotation(updated);
          success(
            'Quotation marked Rejected by Client',
            `${updated.quotationCode} (${updated.revision || 'R0'}) closed as Rejected by Client and lead ${updated.leadCode} moved to Lost.`
          );
          void loadData();
        }}
      />
    </div>
  );
}
