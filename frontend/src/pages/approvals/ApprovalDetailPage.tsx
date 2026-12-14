import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Lock,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  FormTextarea,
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
  Quotation,
} from '../../types';
import {
  type ApprovalDecisionAction,
  canUserActOnApproval,
  getApprovalLevelLabel,
  getLatestCycleLevel1Approval,
  validateApprovalDecision,
} from '../../utils/approvalRules';
import {
  formatDate,
  formatINR,
  formatIndianMobile,
  formatTime12h,
} from '../../utils/formatters';
import { getGstStateCode } from '../../utils/indianStates';
import { downloadQuotationPdf } from '../../utils/quotationPdf';
import { UnauthorizedPage } from '../common/UnauthorizedPage';
import { QuotationPreviewModal } from '../quotations/QuotationPreviewModal';
import { ApprovalHistoryTimeline } from './ApprovalHistoryTimeline';

export function ApprovalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { success, error: toastError } = useToast();

  const [quotation, setQuotation] = useState<Quotation | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [remarksText, setRemarksText] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [pendingDecision, setPendingDecision] =
    useState<ApprovalDecisionAction | null>(null);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);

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
        const [clt, settings, allUsers, history] = await Promise.all([
          api.getClient(qt.clientId),
          api.getSettings(),
          api.getUsers(),
          api.getApprovalHistoryByQuotation(qt.id, true),
        ]);
        setClient(clt);
        setCompany(settings);
        setUsers(allUsers);
        setApprovalHistory(history);
      }
    } catch (err) {
      toastError(
        'Failed to load approval details',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [id, toastError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const preparedByUser = useMemo(
    () =>
      quotation ? users.find((u) => u.id === quotation.preparedBy) ?? null : null,
    [users, quotation]
  );

  const latestCycleL1 = useMemo(
    () =>
      quotation
        ? getLatestCycleLevel1Approval(approvalHistory, quotation.id)
        : null,
    [approvalHistory, quotation]
  );

  const eligibility = useMemo(() => {
    if (!quotation) {
      return { allowed: false, level: null, reason: '' };
    }
    return canUserActOnApproval({
      userRole: user?.role,
      userId: user?.id,
      quotationStatus: quotation.status,
      latestCycleLevel1Approval: latestCycleL1,
    });
  }, [quotation, user?.role, user?.id, latestCycleL1]);

  const handleDownloadPdf = () => {
    if (!quotation || !company) return;
    const fileName = downloadQuotationPdf({
      quotation,
      company,
      client,
      preparedByName: preparedByUser?.fullName,
    });
    success('PDF downloaded', `Downloaded ${fileName}`);
  };

  const handleRequestDecision = (decision: ApprovalDecisionAction) => {
    const trimmed = remarksText.trim();
    const validationError = validateApprovalDecision({
      decision,
      remarks: decision === 'Rejected' ? undefined : trimmed,
      rejectionReason: decision === 'Rejected' ? trimmed : undefined,
    });
    if (validationError) {
      setRemarksError(validationError);
      return;
    }
    setRemarksError('');
    setPendingDecision(decision);
  };

  const handleConfirmDecision = async () => {
    if (!quotation || !pendingDecision) return;
    setIsSubmittingDecision(true);
    try {
      const trimmed = remarksText.trim();
      const result = await api.decideQuotationApproval(quotation.id, {
        decision: pendingDecision,
        remarks: pendingDecision === 'Rejected' ? undefined : trimmed || undefined,
        rejectionReason: pendingDecision === 'Rejected' ? trimmed : undefined,
      });

      setQuotation(result.quotation);
      setPendingDecision(null);
      setRemarksText('');
      setRemarksError('');

      const updatedHistory = await api.getApprovalHistoryByQuotation(
        result.quotation.id,
        true
      );
      setApprovalHistory(updatedHistory);

      const label =
        pendingDecision === 'Approved'
          ? result.quotation.status === 'Pending Level 2 Approval'
            ? 'Level 1 Approved — Forwarded to Level 2'
            : 'Level 2 Approved — Released to Sales'
          : pendingDecision === 'Rejected'
            ? 'Quotation Rejected'
            : 'Changes Requested';

      success(
        label,
        `${result.quotation.quotationCode} (${result.quotation.revision}) is now ${result.quotation.status}.`
      );
    } catch (err) {
      toastError(
        'Approval action failed',
        err instanceof Error ? err.message : 'Unable to save decision.'
      );
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-80 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-96 animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (accessDenied) {
    return (
      <UnauthorizedPage
        description="You do not have permission to view this quotation approval record."
        backTo="/approvals"
        backLabel="Return to Approvals"
      />
    );
  }

  if (!quotation) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Approval Record Not Found"
          breadcrumbs={[
            { label: 'LeadQuote', to: '/dashboard' },
            { label: 'Approvals', to: '/approvals' },
            { label: 'Not Found' },
          ]}
        />
        <EmptyState
          icon={FileSpreadsheet}
          title="Quotation not available"
          description="This quotation could not be found or is still in Draft status."
          action={
            <button
              type="button"
              onClick={() => navigate('/approvals')}
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              Back to Approvals
            </button>
          }
        />
      </div>
    );
  }

  const clientStateCode = client?.state ? getGstStateCode(client.state) : '';
  const level1Done =
    quotation.status === 'Pending Level 2 Approval' ||
    quotation.status === 'Approved' ||
    quotation.status === 'Shared with Client' ||
    quotation.status === 'Negotiation' ||
    quotation.status === 'Accepted' ||
    quotation.status === 'Rejected by Client';
  const level2Done =
    quotation.status === 'Approved' ||
    quotation.status === 'Shared with Client' ||
    quotation.status === 'Negotiation' ||
    quotation.status === 'Accepted' ||
    quotation.status === 'Rejected by Client';

  const confirmDialogMeta = (() => {
    if (!pendingDecision) return null;
    const revTag = `${quotation.quotationCode} (${quotation.revision || 'R0'})`;
    if (pendingDecision === 'Approved') {
      const nextStepMsg =
        eligibility.level === 1
          ? `Approving at Level 1 will move ${revTag} to Pending Level 2 Approval for Upper Manager sign-off.`
          : `Granting final Level 2 approval will mark ${revTag} as Approved and make it visible to the lead's Sales Executive and Sales Manager.`;
      return {
        title: `Approve ${revTag} (Level ${eligibility.level})?`,
        message: nextStepMsg,
        confirmLabel:
          eligibility.level === 1
            ? 'Approve & Forward to Level 2'
            : 'Grant Final Approval',
        variant: 'primary' as const,
      };
    }
    if (pendingDecision === 'Changes Requested') {
      return {
        title: `Request Changes on ${revTag}?`,
        message: `This will return ${revTag} to the Quotation Executive in Changes Requested status. Once edited and re-submitted, it must pass both Level 1 and Level 2 approval again.`,
        confirmLabel: 'Request Changes',
        variant: 'warning' as const,
      };
    }
    return {
      title: `Reject ${revTag}?`,
      message: `This will mark ${revTag} as Rejected with your recorded rejection reason. A new revision will be required to continue.`,
      confirmLabel: 'Confirm Rejection',
      variant: 'danger' as const,
    };
  })();

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title={`${quotation.quotationCode} (${quotation.revision || 'R0'}) — Approval Review`}
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Approvals', to: '/approvals' },
          { label: `${quotation.quotationCode} (${quotation.revision || 'R0'})` },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/approvals"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All Approvals</span>
            </Link>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>Preview PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <Link
              to={`/quotations/${quotation.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              <span>Quotation View</span>
            </Link>
          </div>
        }
      />

      {/* Key Metadata Strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-500">Status</span>
          <StatusBadge status={quotation.status} size="md" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Client:</span>
          <span className="font-semibold text-slate-900">
            {quotation.clientName}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Lead:</span>
          <span className="font-mono font-semibold text-slate-900">
            {quotation.leadCode}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Date:</span>
          <span className="font-medium text-slate-900 tabular-nums">
            {formatDate(quotation.quotationDate)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-500">Valid Until:</span>
          <span className="font-medium text-slate-900 tabular-nums">
            {formatDate(quotation.validUntil)}
          </span>
        </div>
        <div className="flex items-center gap-1.5 sm:ml-auto">
          <span className="font-medium text-slate-500">Grand Total:</span>
          <span className="font-bold text-brand-800 tabular-nums">
            {formatINR(quotation.grandTotal)}
          </span>
        </div>
      </div>

      {/* Main 2-Column Approval Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: Full Quotation Details + Previous Approval History */}
        <div className="space-y-6 lg:col-span-8">
          {/* Bill To + Document Summary */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Bill To (Client)
              </h2>
              <div className="mt-2.5 space-y-1 text-sm">
                <p className="font-bold text-slate-900">
                  {client?.companyName || quotation.clientName}
                </p>
                {client?.contactPerson && (
                  <p className="text-xs text-slate-700">
                    Contact: {client.contactPerson}
                  </p>
                )}
                {client?.address && (
                  <p className="text-xs text-slate-600">
                    {[client.address, client.city, client.state, client.pincode]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                )}
                {client?.mobile && (
                  <p className="text-xs text-slate-600 tabular-nums">
                    Mobile: {formatIndianMobile(client.mobile)}
                  </p>
                )}
                {client?.state && (
                  <p className="text-xs text-slate-600">
                    State: {client.state}
                    {clientStateCode ? ` (${clientStateCode})` : ''}
                  </p>
                )}
                {client?.gstin && (
                  <p className="pt-0.5 font-mono text-xs font-semibold text-slate-800">
                    GSTIN: {client.gstin}
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Quotation Metadata
              </h2>
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div>
                  <dt className="text-slate-500">Quotation No.</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {quotation.quotationCode} ({quotation.revision || 'R0'})
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Prepared By</dt>
                  <dd className="font-medium text-slate-900">
                    {preparedByUser?.fullName ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Tax Regime</dt>
                  <dd className="font-medium text-slate-900">
                    {quotation.taxType === 'INTRA_STATE'
                      ? 'CGST + SGST'
                      : 'IGST'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Validity</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {quotation.validityDays} days
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Total Discount</dt>
                  <dd className="font-medium text-rose-700 tabular-nums">
                    {quotation.discountTotal > 0
                      ? `- ${formatINR(quotation.discountTotal)}`
                      : formatINR(0)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Total GST</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {formatINR(quotation.taxTotal)}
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

          {/* Line Items */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Quotation Line Items ({quotation.items.length})
              </h2>
              <span className="text-xs text-slate-500">
                All amounts in Indian Rupees (₹)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 text-center">#</th>
                    <th className="px-3 py-2.5 text-left">Product / Service</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-right">Unit Price</th>
                    <th className="px-3 py-2.5 text-right">Disc</th>
                    <th className="px-3 py-2.5 text-right">Taxable</th>
                    <th className="px-3 py-2.5 text-right">GST</th>
                    <th className="px-3 py-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {quotation.items.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td className="px-3 py-2.5 text-center text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900">
                          {item.productName}
                        </p>
                        {item.description && (
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            {item.description}
                          </p>
                        )}
                        {item.hsnSacCode && (
                          <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                            HSN/SAC: {item.hsnSacCode}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap text-slate-800">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap text-slate-800">
                        {formatINR(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap text-slate-700">
                        {item.discountPercent > 0
                          ? `${item.discountPercent}%`
                          : '0%'}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap font-medium text-slate-900">
                        {formatINR(item.taxableAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap text-slate-700">
                        {item.gstPercent}%
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap font-semibold text-slate-900">
                        {formatINR(item.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Summary Footer */}
            <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12 items-start">
                <div className="md:col-span-7 space-y-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Amount in Words
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-900">
                      {quotation.amountInWords}
                    </p>
                  </div>
                  {(quotation.internalNotes || quotation.notes) && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                        Internal Notes (Not Printed on PDF)
                      </p>
                      <p className="mt-1 text-xs text-amber-950 whitespace-pre-line">
                        {quotation.internalNotes || quotation.notes}
                      </p>
                    </div>
                  )}
                </div>

                <dl className="space-y-1.5 text-xs md:col-span-5">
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
                  <div className="flex justify-between border-t border-slate-200 pt-1.5">
                    <dt className="font-semibold text-slate-800">
                      Taxable Value
                    </dt>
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
                  <div className="flex justify-between rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-bold text-brand-900 mt-2">
                    <dt>Grand Total</dt>
                    <dd className="tabular-nums">
                      {formatINR(quotation.grandTotal)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>

          {/* Commercial Terms (hidden from UI) */}
          {false && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">
              Commercial Terms &amp; Conditions
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <p className="font-semibold uppercase tracking-wider text-slate-500 text-[11px]">
                  Payment Terms
                </p>
                <p className="mt-1 text-slate-800 whitespace-pre-line">
                  {quotation.paymentTerms || '—'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                <p className="font-semibold uppercase tracking-wider text-slate-500 text-[11px]">
                  Delivery Terms
                </p>
                <p className="mt-1 text-slate-800 whitespace-pre-line">
                  {quotation.deliveryTerms || '—'}
                </p>
              </div>
            </div>
            <div>
              <p className="font-semibold uppercase tracking-wider text-slate-500 text-[11px]">
                Terms &amp; Conditions
              </p>
              <p className="mt-1 leading-relaxed text-slate-700 whitespace-pre-line">
                {quotation.termsAndConditions || '—'}
              </p>
            </div>
          </section>
          )}

          {/* Previous Approval History Timeline */}
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Approval History
              </h2>
              <p className="text-xs text-slate-500">
                Chronological record of submissions, Level 1, and Level 2
                approval decisions.
              </p>
            </div>
            <ApprovalHistoryTimeline
              records={approvalHistory}
              compact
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
        </div>

        {/* RIGHT COLUMN: Two-Level Progress + Level 1 Decision Callout + Decision Form */}
        <aside className="space-y-4 lg:col-span-4 lg:sticky lg:top-20">
          {/* Mandatory Two-Level Gate Progress */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Mandatory Two-Level Workflow
            </h2>
            <ol className="space-y-2.5 text-xs">
              <li className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                <span className="font-semibold text-slate-800">
                  1. Level 1 — Senior Manager
                </span>
                <span
                  className={`font-semibold ${
                    level1Done
                      ? 'text-emerald-700'
                      : quotation.status === 'Pending Level 1 Approval'
                        ? 'text-amber-700'
                        : 'text-slate-500'
                  }`}
                >
                  {level1Done
                    ? 'Approved'
                    : quotation.status === 'Pending Level 1 Approval'
                      ? 'Pending'
                      : quotation.status}
                </span>
              </li>
              <li className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                <span className="font-semibold text-slate-800">
                  2. Level 2 — Upper Manager
                </span>
                <span
                  className={`font-semibold ${
                    level2Done
                      ? 'text-emerald-700'
                      : quotation.status === 'Pending Level 2 Approval'
                        ? 'text-amber-700'
                        : 'text-slate-400'
                  }`}
                >
                  {level2Done
                    ? 'Approved'
                    : quotation.status === 'Pending Level 2 Approval'
                      ? 'Pending'
                      : 'Waiting'}
                </span>
              </li>
              <li className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                <span className="font-semibold text-slate-800">
                  3. Sales Visibility
                </span>
                <span
                  className={`font-semibold ${
                    level2Done ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {level2Done ? 'Unlocked' : 'Locked'}
                </span>
              </li>
            </ol>
          </section>

          {/* Level 1 Decision Summary (Highlighted for Level 2 Upper Manager) */}
          {latestCycleL1 && (
            <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-900">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  Level 1 Approved
                </h3>
              </div>
              <p className="text-xs text-emerald-950">
                Approved by <strong>{latestCycleL1.approverName}</strong> on{' '}
                <span className="tabular-nums">
                  {formatDate(latestCycleL1.decidedAt || latestCycleL1.createdAt)}{' '}
                  at{' '}
                  {formatTime12h(
                    latestCycleL1.decidedAt || latestCycleL1.createdAt
                  )}
                </span>
                .
              </p>
              <div className="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-slate-800">
                <span className="font-semibold text-slate-700">
                  Level 1 Remarks:{' '}
                </span>
                <span className="whitespace-pre-line">
                  {latestCycleL1.remarks || 'No additional remarks provided.'}
                </span>
              </div>
            </section>
          )}

          {/* Decision Action Panel OR Read-Only Notice */}
          {eligibility.allowed && eligibility.level ? (
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {getApprovalLevelLabel(eligibility.level)} Action
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Enter remarks (optional for Approve; required for Request
                  Changes or Reject).
                </p>
              </div>

              <FormTextarea
                label="Remarks / Rejection Reason"
                name="approvalRemarks"
                rows={4}
                value={remarksText}
                onChange={(e) => {
                  setRemarksText(e.target.value);
                  if (remarksError) setRemarksError('');
                }}
                placeholder="Add commercial review remarks, requested changes, or rejection reason..."
                error={remarksError}
              />

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleRequestDecision('Approved')}
                  disabled={isSubmittingDecision}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Approve</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRequestDecision('Changes Requested')}
                  disabled={isSubmittingDecision}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2 disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Request Changes</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRequestDecision('Rejected')}
                  disabled={isSubmittingDecision}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800 transition-colors hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Reject</span>
                </button>
              </div>
            </section>
          ) : (
            <section
              role="status"
              className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-2"
            >
              <div className="flex items-center gap-2 text-slate-800">
                <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <h2 className="text-sm font-semibold">
                  {user?.role === 'SUPER_ADMIN'
                    ? 'Read-Only Approval View'
                    : 'No Action Available'}
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {eligibility.reason ||
                  'This quotation is not currently awaiting your approval.'}
              </p>
            </section>
          )}
        </aside>
      </div>

      {/* PDF Preview Modal */}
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

      {/* Confirm Decision Dialog */}
      {confirmDialogMeta && (
        <ConfirmDialog
          isOpen={Boolean(pendingDecision)}
          onClose={() => setPendingDecision(null)}
          onConfirm={() => void handleConfirmDecision()}
          title={confirmDialogMeta.title}
          message={confirmDialogMeta.message}
          confirmLabel={confirmDialogMeta.confirmLabel}
          variant={confirmDialogMeta.variant}
          isLoading={isSubmittingDecision}
        />
      )}
    </div>
  );
}
