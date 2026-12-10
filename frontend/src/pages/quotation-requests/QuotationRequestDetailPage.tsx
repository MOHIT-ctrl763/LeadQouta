import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  FilePlus2,
  HelpCircle,
  MessageSquare,
  Pencil,
  PlayCircle,
  Send,
} from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  FormTextarea,
  Modal,
  PageHeader,
  StatusBadge,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type { AuthUser, Lead, QuotationRequest } from '../../types';
import { formatDate, formatDateTime, formatIndianMobile } from '../../utils/formatters';
import { getRoleLabel, usePermission } from '../../utils/permissions';
import { canEditQuotationRequest } from '../../utils/validators';
import { UnauthorizedPage } from '../common/UnauthorizedPage';
import { QuotationRequestFormModal } from './QuotationRequestFormModal';

const WORKFLOW_STEPS = [
  'Draft',
  'Submitted',
  'Under Review',
  'In Progress',
  'Quotation Prepared',
] as const;

export function QuotationRequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user: currentUser } = useAuth();
  const { can } = usePermission();
  const { success, error: showError } = useToast();

  const [request, setRequest] = useState<QuotationRequest | null>(null);
  const [linkedLead, setLinkedLead] = useState<Lead | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Modals & Action state
  const [editOpen, setEditOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [askClarificationOpen, setAskClarificationOpen] = useState(false);
  const [replyResubmitOpen, setReplyResubmitOpen] = useState(false);
  const [confirmAcceptOpen, setConfirmAcceptOpen] = useState(false);

  const [clarificationQuestion, setClarificationQuestion] = useState('');
  const [clarificationReply, setClarificationReply] = useState('');
  const [modalError, setModalError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const canViewLeads = can('leads', 'view');
  const isSalesRole =
    currentUser?.role === 'SALES_EXECUTIVE' ||
    currentUser?.role === 'SALES_MANAGER' ||
    currentUser?.role === 'SUPER_ADMIN';
  const isQuotationReviewer =
    currentUser?.role === 'QUOTATION_EXECUTIVE' ||
    currentUser?.role === 'SUPER_ADMIN';

  const loadData = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    try {
      const [foundRequest, userList] = await Promise.all([
        api.getQuotationRequest(id),
        api.getUsers(),
      ]);
      setRequest(foundRequest);
      if (!foundRequest) {
        const access = await api.checkRecordAccess('QuotationRequest', id);
        setAccessDenied(access === 'denied');
      } else {
        setAccessDenied(false);
      }
      setUsers(userList);

      if (foundRequest && canViewLeads) {
        const lead = await api.getLead(foundRequest.leadId);
        setLinkedLead(lead);
      } else {
        setLinkedLead(null);
      }
    } catch (err) {
      showError(
        'Failed to load quotation request',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [id, canViewLeads, showError]);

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

  const handleSubmitDraft = async () => {
    if (!request) return;
    setIsProcessing(true);
    try {
      const updated = await api.submitQuotationRequest(request.id);
      setRequest(updated);
      setConfirmSubmitOpen(false);
      success(
        'Request submitted',
        `${updated.requestCode} submitted for review. Lead status updated to Quotation Requested.`
      );
      await loadData();
    } catch (err) {
      showError(
        'Unable to submit request',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStartReview = async () => {
    if (!request) return;
    setIsProcessing(true);
    try {
      const updated = await api.startQuotationRequestReview(request.id);
      setRequest(updated);
      success(
        'Review started',
        `${updated.requestCode} is now Under Review.`
      );
      await loadData();
    } catch (err) {
      showError(
        'Unable to start review',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAskClarification = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!request) return;
    setModalError('');

    if (!clarificationQuestion.trim()) {
      setModalError('Please enter your clarification question before sending.');
      return;
    }

    setIsProcessing(true);
    try {
      const updated = await api.askQuotationRequestClarification(
        request.id,
        clarificationQuestion
      );
      setRequest(updated);
      setClarificationQuestion('');
      setAskClarificationOpen(false);
      success(
        'Clarification requested',
        `Sent question to sales team and moved ${updated.requestCode} to Clarification Required.`
      );
      await loadData();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : 'Unable to send clarification.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReplyAndResubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!request) return;
    setModalError('');

    if (!clarificationReply.trim()) {
      setModalError('Please enter your reply to the clarification question.');
      return;
    }

    setIsProcessing(true);
    try {
      const updated = await api.submitQuotationRequest(
        request.id,
        clarificationReply
      );
      setRequest(updated);
      setClarificationReply('');
      setReplyResubmitOpen(false);
      success(
        'Re-submitted for review',
        `Reply added and ${updated.requestCode} returned to Submitted.`
      );
      await loadData();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : 'Unable to re-submit request.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAcceptForQuotation = async () => {
    if (!request) return;
    setIsProcessing(true);
    try {
      const updated = await api.acceptQuotationRequest(request.id);
      setRequest(updated);
      setConfirmAcceptOpen(false);
      success(
        'Accepted for quotation',
        `${updated.requestCode} moved to In Progress.`
      );
      await loadData();
    } catch (err) {
      showError(
        'Unable to accept request',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-16 w-80 rounded-lg bg-slate-200 animate-pulse" />
        <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (accessDenied) {
    return (
      <UnauthorizedPage
        description="You do not have permission to view this quotation request. Draft requests are hidden from Quotation Executives, and sales users can only view requests belonging to their visible leads."
        backTo="/quotation-requests"
        backLabel="Return to Quotation Requests"
      />
    );
  }

  if (!request) {
    return (
      <div className="space-y-4">
        <Link
          to="/quotation-requests"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Quotation Requests</span>
        </Link>
        <EmptyState
          icon={ClipboardList}
          title="Quotation request not found"
          description="This quotation request does not exist or is outside your role visibility."
          action={
            <Link
              to="/quotation-requests"
              className="inline-flex items-center rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
            >
              Return to Quotation Requests
            </Link>
          }
        />
      </div>
    );
  }

  const requester = userMap.get(request.requestedBy);
  const reviewer = request.assignedTo ? userMap.get(request.assignedTo) : null;
  const canEditThisRequest = isSalesRole && canEditQuotationRequest(request.status);
  const latestQuestion = [...request.clarifications]
    .reverse()
    .find((c) => c.kind === 'question');

  const leadStub = linkedLead ?? {
    id: request.leadId,
    leadCode: request.leadCode,
    title: request.items[0]?.productName ?? request.leadCode,
    clientId: request.clientId,
    clientName: request.clientName,
    requirements: request.clientRequirements,
  };

  const activeStepIndex = WORKFLOW_STEPS.indexOf(
    request.status === 'Clarification Required'
      ? 'Under Review'
      : (request.status as (typeof WORKFLOW_STEPS)[number])
  );

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <PageHeader
          title={`${request.requestCode} — ${request.clientName}`}
          breadcrumbs={[
            { label: 'LeadQuote', to: '/dashboard' },
            { label: 'Quotation Requests', to: '/quotation-requests' },
            { label: request.requestCode },
          ]}
          actions={
            <>
              <Link
                to="/quotation-requests"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>All Requests</span>
              </Link>

              {canEditThisRequest && (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}

              {isSalesRole && request.status === 'Draft' && (
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(true)}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Submit Request</span>
                </button>
              )}

              {isSalesRole && request.status === 'Clarification Required' && (
                <button
                  type="button"
                  onClick={() => {
                    setClarificationReply('');
                    setModalError('');
                    setReplyResubmitOpen(true);
                  }}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Reply &amp; Re-submit</span>
                </button>
              )}

              {isQuotationReviewer && request.status === 'Submitted' && (
                <button
                  type="button"
                  onClick={() => void handleStartReview()}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Start Review</span>
                </button>
              )}

              {isQuotationReviewer && request.status === 'Under Review' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setClarificationQuestion('');
                      setModalError('');
                      setAskClarificationOpen(true);
                    }}
                    disabled={isProcessing}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Ask Clarification</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAcceptOpen(true)}
                    disabled={isProcessing}
                    className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Accept for Quotation</span>
                  </button>
                </>
              )}

              {isQuotationReviewer && request.status === 'In Progress' && (
                <Link
                  to={`/quotations/new?requestId=${request.id}`}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap shrink-0"
                >
                  <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                  <span>Create Quotation</span>
                </Link>
              )}
            </>
          }
        />

        {/* Key Metadata Strip */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-500">Status</span>
            <StatusBadge status={request.status} size="md" />
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Lead:</span>
            {canViewLeads ? (
              <Link
                to={`/leads/${request.leadId}`}
                className="font-mono font-semibold text-brand-700 hover:underline"
              >
                {request.leadCode}
              </Link>
            ) : (
              <span className="font-mono font-semibold text-slate-900">
                {request.leadCode}
              </span>
            )}
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Requested By:</span>
            <span className="font-semibold text-slate-900">
              {requester?.fullName ?? 'Unknown'}
            </span>
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Request Date:</span>
            <span className="text-slate-800 tabular-nums">
              {formatDate(request.createdAt)}
            </span>
          </div>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Required By:</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {request.requiredByDate ? formatDate(request.requiredByDate) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Clarification Banner for Sales when Clarification Required */}
      {isSalesRole && request.status === 'Clarification Required' && latestQuestion && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <HelpCircle className="h-4 w-4 text-amber-700" aria-hidden="true" />
              <span>Clarification Requested by {latestQuestion.senderName}</span>
            </div>
            <p className="text-sm text-amber-900/90">
              &ldquo;{latestQuestion.message}&rdquo;
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setClarificationReply('');
              setModalError('');
              setReplyResubmitOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reply &amp; Re-submit</span>
          </button>
        </div>
      )}

      {/* Main 12-Col Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Cols: Details, Items, Clarification Thread */}
        <div className="space-y-6 lg:col-span-8">
          {/* Request Details Card */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Request Details &amp; Scope
                </h2>
                <p className="text-xs text-slate-500">
                  Client inquiry details, technical requirements, and commercial instructions.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-brand-700">
                {request.requestCode}
              </span>
            </div>

            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 p-6 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Client Company</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">
                  {request.clientName}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Linked Lead</dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {canViewLeads ? (
                    <Link
                      to={`/leads/${request.leadId}`}
                      className="font-mono font-semibold text-brand-700 hover:underline"
                    >
                      {request.leadCode}
                      {linkedLead ? ` — ${linkedLead.title}` : ''}
                    </Link>
                  ) : (
                    <span className="font-mono font-semibold">{request.leadCode}</span>
                  )}
                </dd>
              </div>

              {linkedLead && (
                <>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Contact Person
                    </dt>
                    <dd className="mt-1 text-sm text-slate-900">
                      {linkedLead.contactPerson}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Mobile</dt>
                    <dd className="mt-1 text-sm text-slate-900 tabular-nums">
                      {formatIndianMobile(linkedLead.contactPhone)}
                    </dd>
                  </div>
                </>
              )}

              <div className="sm:col-span-2 border-t border-slate-100 pt-4">
                <dt className="text-xs font-medium text-slate-500">
                  Client Requirements
                </dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-800 whitespace-pre-line">
                  {request.clientRequirements}
                </dd>
              </div>

              {request.specialInstructions && (
                <div className="sm:col-span-2 rounded-lg border border-slate-100 bg-slate-50/80 p-3.5">
                  <dt className="text-xs font-medium text-slate-500">
                    Special Instructions
                  </dt>
                  <dd className="mt-1 text-sm text-slate-700 whitespace-pre-line">
                    {request.specialInstructions}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Items Table Card */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Requested Items
                </h2>
                <p className="text-xs text-slate-500">
                  Line items, specifications, and quantities for quotation costing.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {request.items.length}{' '}
                {request.items.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5 w-10">#</th>
                    <th className="px-4 py-2.5">Product / Service</th>
                    <th className="px-4 py-2.5">Specification</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">
                      Qty / Unit
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {request.items.map((item, idx) => (
                    <tr key={item.id} className="align-top">
                      <td className="px-4 py-3 text-xs font-medium text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {item.productName}
                        </div>
                        {item.description && (
                          <p className="mt-0.5 text-xs text-slate-600">
                            {item.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {item.specification || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {item.quantity} {item.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Clarification Thread Card */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <MessageSquare
                  className="h-4 w-4 text-brand-700"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Clarification Thread
                  </h2>
                  <p className="text-xs text-slate-500">
                    Questions raised by estimation and replies from sales.
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {request.clarifications.length}{' '}
                {request.clarifications.length === 1 ? 'message' : 'messages'}
              </span>
            </div>

            <div className="p-6">
              {request.clarifications.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
                  No clarification questions have been raised for this request.
                </p>
              ) : (
                <ol className="space-y-3">
                  {request.clarifications.map((entry) => {
                    const isQuestion = entry.kind === 'question';
                    return (
                      <li
                        key={entry.id}
                        className={`rounded-lg border p-4 ${
                          isQuestion
                            ? 'border-amber-200 bg-amber-50/50'
                            : 'border-brand-200 bg-brand-50/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-none ${
                                isQuestion
                                  ? 'border-amber-200 bg-amber-100 text-amber-900'
                                  : 'border-brand-200 bg-brand-100 text-brand-800'
                              }`}
                            >
                              {isQuestion ? 'Clarification Question' : 'Sales Reply'}
                            </span>
                            <span className="text-xs font-semibold text-slate-900">
                              {entry.senderName}
                            </span>
                            <span className="text-xs text-slate-500">
                              · {getRoleLabel(entry.senderRole)}
                            </span>
                          </div>
                          <time
                            dateTime={entry.createdAt}
                            className="inline-flex items-center gap-1 text-xs text-slate-500 tabular-nums"
                          >
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            <span>{formatDateTime(entry.createdAt)}</span>
                          </time>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-800 whitespace-pre-line">
                          {entry.message}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>
        </div>

        {/* Right 4 Cols: Workflow Progress & Status History */}
        <aside className="space-y-6 lg:col-span-4">
          {/* Workflow Summary Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Workflow Status
            </h3>
            <ol className="mt-4 space-y-2.5">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isDone = idx < activeStepIndex;
                const isCurrent =
                  step === request.status ||
                  (request.status === 'Clarification Required' &&
                    step === 'Under Review');
                return (
                  <li key={step} className="flex items-center gap-2.5 text-xs">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        isDone
                          ? 'bg-emerald-600 text-white'
                          : isCurrent
                            ? request.status === 'Clarification Required'
                              ? 'bg-amber-600 text-white'
                              : 'bg-brand-700 text-white'
                            : 'border border-slate-300 bg-white text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span
                      className={
                        isCurrent
                          ? 'font-semibold text-slate-900'
                          : isDone
                            ? 'font-medium text-slate-700'
                            : 'text-slate-400'
                      }
                    >
                      {step}
                      {request.status === 'Clarification Required' &&
                        step === 'Under Review' && (
                          <span className="ml-1.5 text-amber-700">
                            (Clarification Required)
                          </span>
                        )}
                    </span>
                  </li>
                );
              })}
            </ol>

            <dl className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Requested By</dt>
                <dd className="font-medium text-slate-900">
                  {requester?.fullName ?? 'Unknown'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Quotation Executive</dt>
                <dd className="font-medium text-slate-900">
                  {reviewer?.fullName ?? 'Unassigned'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Required By</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {request.requiredByDate
                    ? formatDate(request.requiredByDate)
                    : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Last Updated</dt>
                <dd className="text-slate-700 tabular-nums">
                  {formatDateTime(request.updatedAt)}
                </dd>
              </div>
            </dl>
          </section>

          {/* Status History Timeline */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Status History
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {request.statusHistory.length}{' '}
                {request.statusHistory.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <ol className="relative mt-4 space-y-4 border-l border-slate-200 pl-5">
              {[...request.statusHistory].reverse().map((item) => (
                <li key={item.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-700"
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.fromStatus && (
                        <>
                          <span className="text-[11px] text-slate-500">
                            {item.fromStatus}
                          </span>
                          <span className="text-[11px] text-slate-400">→</span>
                        </>
                      )}
                      <StatusBadge status={item.toStatus} />
                    </div>
                    <p className="text-xs font-medium text-slate-800">
                      {item.changedByName}{' '}
                      <span className="font-normal text-slate-500">
                        · {getRoleLabel(item.changedByRole)}
                      </span>
                    </p>
                    {item.remarks && (
                      <p className="text-xs text-slate-600">{item.remarks}</p>
                    )}
                    <time
                      dateTime={item.timestamp}
                      className="block text-[11px] text-slate-400 tabular-nums"
                    >
                      {formatDateTime(item.timestamp)}
                    </time>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      {/* Edit Request Modal (Draft or Clarification Required only) */}
      <QuotationRequestFormModal
        isOpen={editOpen}
        mode="edit"
        lead={leadStub}
        initialRequest={request}
        onClose={() => setEditOpen(false)}
        onSaved={async (updated, action) => {
          setRequest(updated);
          success(
            action === 'submit' ? 'Request submitted' : 'Request updated',
            action === 'submit'
              ? `${updated.requestCode} submitted. Lead status updated to Quotation Requested.`
              : `Saved changes to ${updated.requestCode}.`
          );
          await loadData();
        }}
      />

      {/* Confirm Submit Draft Dialog */}
      <ConfirmDialog
        isOpen={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        onConfirm={() => void handleSubmitDraft()}
        title={`Submit ${request.requestCode}?`}
        message="Submitting sends this request to the Quotation Executive and automatically sets the lead status to Quotation Requested. It can no longer be edited unless clarification is requested."
        confirmLabel="Submit Request"
        isLoading={isProcessing}
      />

      {/* Confirm Accept for Quotation Dialog */}
      <ConfirmDialog
        isOpen={confirmAcceptOpen}
        onClose={() => setConfirmAcceptOpen(false)}
        onConfirm={() => void handleAcceptForQuotation()}
        title={`Accept ${request.requestCode} for Quotation?`}
        message="This moves the request to In Progress and assigns it to you for BOM costing and quotation preparation."
        confirmLabel="Accept for Quotation"
        isLoading={isProcessing}
      />

      {/* Ask Clarification Modal */}
      <Modal
        isOpen={askClarificationOpen}
        onClose={isProcessing ? () => {} : () => setAskClarificationOpen(false)}
        title={`Ask Clarification — ${request.requestCode}`}
        description="Send a specific technical or commercial question back to the sales team."
        size="md"
        closeOnBackdrop={!isProcessing}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAskClarificationOpen(false)}
              disabled={isProcessing}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="ask-clarification-form"
              disabled={isProcessing}
              className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {isProcessing ? 'Sending...' : 'Send Question'}
            </button>
          </>
        }
      >
        <form
          id="ask-clarification-form"
          onSubmit={handleAskClarification}
          className="space-y-4"
          noValidate
        >
          {modalError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              {modalError}
            </div>
          )}
          <FormTextarea
            label="Clarification Question"
            required
            rows={4}
            placeholder="Specify missing ratings, dimensions, delivery terms, or technical details needed..."
            value={clarificationQuestion}
            onChange={(e) => {
              setClarificationQuestion(e.target.value);
              if (modalError) setModalError('');
            }}
          />
        </form>
      </Modal>

      {/* Reply & Re-submit Modal (Sales) */}
      <Modal
        isOpen={replyResubmitOpen}
        onClose={isProcessing ? () => {} : () => setReplyResubmitOpen(false)}
        title={`Reply & Re-submit — ${request.requestCode}`}
        description="Respond to the estimation team's clarification question and re-submit this request."
        size="md"
        closeOnBackdrop={!isProcessing}
        footer={
          <>
            <button
              type="button"
              onClick={() => setReplyResubmitOpen(false)}
              disabled={isProcessing}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reply-resubmit-form"
              disabled={isProcessing}
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
            >
              {isProcessing ? 'Re-submitting...' : 'Reply & Re-submit'}
            </button>
          </>
        }
      >
        <form
          id="reply-resubmit-form"
          onSubmit={handleReplyAndResubmit}
          className="space-y-4"
          noValidate
        >
          {modalError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              {modalError}
            </div>
          )}

          {latestQuestion && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-semibold">
                Question from {latestQuestion.senderName}:
              </p>
              <p className="mt-1 text-sm">{latestQuestion.message}</p>
            </div>
          )}

          <FormTextarea
            label="Your Clarification Reply"
            required
            rows={4}
            placeholder="Provide the requested clarification or confirm updated specifications..."
            value={clarificationReply}
            onChange={(e) => {
              setClarificationReply(e.target.value);
              if (modalError) setModalError('');
            }}
          />
        </form>
      </Modal>
    </div>
  );
}
