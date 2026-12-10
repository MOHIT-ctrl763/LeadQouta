import { useEffect, useState, type FormEvent } from 'react';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  Modal,
  type SelectOption,
} from '../../components';
import * as api from '../../services/api';
import type {
  DiscountInputType,
  NegotiationRecord,
  NegotiationStatus,
  Quotation,
  SharingChannel,
} from '../../types';
import { formatINR } from '../../utils/formatters';
import {
  computeRequestedDiscountPercent,
  NEGOTIATION_STATUSES,
  SHARING_CHANNELS,
  validateClientAcceptanceInput,
  validateClientRejectionInput,
  validateNegotiationEntryInput,
  validateShareQuotationInput,
} from '../../utils/negotiationRules';

function todayIsoDate(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

const SHARING_CHANNEL_OPTIONS: SelectOption[] = SHARING_CHANNELS.map((ch) => ({
  value: ch,
  label: ch,
}));

const NEGOTIATION_STATUS_OPTIONS: SelectOption[] = NEGOTIATION_STATUSES.map(
  (st) => ({
    value: st,
    label: st,
  })
);

// ---------------------------------------------------------------------------
// 1. Mark as Shared Modal
// ---------------------------------------------------------------------------

export interface MarkAsSharedModalProps {
  isOpen: boolean;
  quotation: Quotation | null;
  onClose: () => void;
  onShared: (updated: Quotation) => void;
}

export function MarkAsSharedModal({
  isOpen,
  quotation,
  onClose,
  onShared,
}: MarkAsSharedModalProps) {
  const [sharedDate, setSharedDate] = useState(todayIsoDate());
  const [sharedVia, setSharedVia] = useState<SharingChannel>('Email');
  const [sharingRemarks, setSharingRemarks] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSharedDate(todayIsoDate());
      setSharedVia('Email');
      setSharingRemarks('');
      setError('');
    }
  }, [isOpen]);

  if (!quotation) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateShareQuotationInput({
      sharedDate,
      sharedVia,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError('');
    try {
      const result = await api.shareQuotationWithClient(quotation.id, {
        sharedDate,
        sharedVia,
        sharingRemarks,
      });
      onShared(result.quotation);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark quotation as shared.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={`Mark ${quotation.quotationCode} (${quotation.revision || 'R0'}) as Shared`}
      description="This updates the quotation to Shared with Client and automatically moves the linked lead to Quotation Sent."
      size="md"
      closeOnBackdrop={!isSaving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="mark-as-shared-form"
            disabled={isSaving}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Confirm Mark as Shared'}
          </button>
        </>
      }
    >
      <form
        id="mark-as-shared-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
          <span className="font-medium text-slate-600">
            Client: <strong className="text-slate-900">{quotation.clientName}</strong>
          </span>
          <span className="font-semibold text-brand-800 tabular-nums">
            {formatINR(quotation.grandTotal)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Shared Date"
            type="date"
            required
            value={sharedDate}
            onChange={(e) => {
              setSharedDate(e.target.value);
              setError('');
            }}
          />

          <FormSelect
            label="Shared Via"
            required
            options={SHARING_CHANNEL_OPTIONS}
            value={sharedVia}
            onChange={(e) => {
              setSharedVia(e.target.value as SharingChannel);
              setError('');
            }}
          />
        </div>

        <FormTextarea
          label="Sharing Remarks"
          rows={3}
          placeholder="Optional details (e.g., sent to procurement head via email with technical datasheet)..."
          value={sharingRemarks}
          onChange={(e) => setSharingRemarks(e.target.value)}
        />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 2. Add Negotiation Entry Modal
// ---------------------------------------------------------------------------

export interface AddNegotiationEntryModalProps {
  isOpen: boolean;
  quotation: Quotation | null;
  onClose: () => void;
  onSaved: (result: { entry: NegotiationRecord; quotation: Quotation }) => void;
}

export function AddNegotiationEntryModal({
  isOpen,
  quotation,
  onClose,
  onSaved,
}: AddNegotiationEntryModalProps) {
  const [entryDate, setEntryDate] = useState(todayIsoDate());
  const [clientFeedback, setClientFeedback] = useState('');
  const [discountType, setDiscountType] = useState<DiscountInputType>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [clientExpected, setClientExpected] = useState('');
  const [ourCounteroffer, setOurCounteroffer] = useState('');
  const [remarks, setRemarks] = useState('');
  const [status, setStatus] = useState<NegotiationStatus>('Ongoing');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setEntryDate(todayIsoDate());
      setClientFeedback('');
      setDiscountType('percent');
      setDiscountValue('');
      setClientExpected('');
      setOurCounteroffer('');
      setRemarks('');
      setStatus('Ongoing');
      setError('');
    }
  }, [isOpen]);

  if (!quotation) return null;

  const parsedDiscount =
    discountValue.trim() !== '' ? Number(discountValue) : null;
  const computedPct =
    parsedDiscount !== null && Number.isFinite(parsedDiscount) && parsedDiscount > 0
      ? computeRequestedDiscountPercent(
          quotation.grandTotal,
          discountType,
          parsedDiscount
        )
      : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const parsedExpected =
      clientExpected.trim() !== '' ? Number(clientExpected) : null;
    const parsedCounter =
      ourCounteroffer.trim() !== '' ? Number(ourCounteroffer) : null;

    const validationError = validateNegotiationEntryInput({
      entryDate,
      clientFeedback,
      status,
      requestedDiscountType: discountType,
      requestedDiscountValue: parsedDiscount,
      clientExpectedAmount: parsedExpected,
      ourCounteroffer: parsedCounter,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError('');
    try {
      const result = await api.addNegotiationEntry(quotation.id, {
        entryDate,
        clientFeedback,
        requestedDiscountType: discountType,
        requestedDiscountValue: parsedDiscount,
        clientExpectedAmount: parsedExpected,
        ourCounteroffer: parsedCounter,
        remarks,
        status,
      });
      onSaved({ entry: result.entry, quotation: result.quotation });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save negotiation entry.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={`Add Negotiation Entry — ${quotation.quotationCode} (${quotation.revision || 'R0'})`}
      description={
        quotation.status === 'Shared with Client'
          ? 'Logging the first entry automatically moves this quotation and linked lead into Negotiation status.'
          : 'Record client feedback, requested discount, counteroffer, and current negotiation status.'
      }
      size="lg"
      closeOnBackdrop={!isSaving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="add-negotiation-entry-form"
            disabled={isSaving}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save Negotiation Entry'}
          </button>
        </>
      }
    >
      <form
        id="add-negotiation-entry-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
          <span className="font-medium text-slate-600">
            Client: <strong className="text-slate-900">{quotation.clientName}</strong>
          </span>
          <span className="font-semibold text-brand-800 tabular-nums">
            Quoted Total: {formatINR(quotation.grandTotal)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Negotiation Date"
            type="date"
            required
            value={entryDate}
            onChange={(e) => {
              setEntryDate(e.target.value);
              setError('');
            }}
          />

          <FormSelect
            label="Negotiation Status"
            required
            options={NEGOTIATION_STATUS_OPTIONS}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as NegotiationStatus);
              setError('');
            }}
          />
        </div>

        <FormTextarea
          label="Client Feedback"
          required
          rows={3}
          placeholder="Summarize client commercial feedback, price expectations, or delivery/payment requests..."
          value={clientFeedback}
          onChange={(e) => {
            setClientFeedback(e.target.value);
            setError('');
          }}
        />

        {/* Requested Discount (% or ₹) + Expected + Counteroffer */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="requested-discount-input"
                className="text-xs font-medium text-slate-700"
              >
                Requested Discount
              </label>
              <div
                role="group"
                aria-label="Discount input unit"
                className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => setDiscountType('percent')}
                  className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                    discountType === 'percent'
                      ? 'bg-brand-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  %
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('amount')}
                  className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                    discountType === 'amount'
                      ? 'bg-brand-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ₹
                </button>
              </div>
            </div>
            <input
              id="requested-discount-input"
              type="number"
              min="0"
              max={discountType === 'percent' ? 100 : undefined}
              step="any"
              placeholder={discountType === 'percent' ? 'e.g. 5' : 'e.g. 50000'}
              value={discountValue}
              onChange={(e) => {
                setDiscountValue(e.target.value);
                setError('');
              }}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
            />
            {discountType === 'amount' && computedPct > 0 && (
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                ≈ {computedPct}% of quoted total
              </p>
            )}
          </div>

          <FormInput
            label="Client Expected Amount (₹)"
            type="number"
            min="0"
            step="any"
            placeholder="e.g. 1750000"
            value={clientExpected}
            onChange={(e) => {
              setClientExpected(e.target.value);
              setError('');
            }}
          />

          <FormInput
            label="Our Counteroffer (₹)"
            type="number"
            min="0"
            step="any"
            placeholder="e.g. 1785000"
            value={ourCounteroffer}
            onChange={(e) => {
              setOurCounteroffer(e.target.value);
              setError('');
            }}
          />
        </div>

        <FormTextarea
          label="Remarks"
          rows={2}
          placeholder="Optional internal or follow-up notes..."
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
        />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 3. Request Revised Quotation Modal
// ---------------------------------------------------------------------------

export interface RequestRevisedQuotationModalProps {
  isOpen: boolean;
  quotation: Quotation | null;
  sourceEntry?: NegotiationRecord | null;
  onClose: () => void;
  onRequested: (updated: Quotation) => void;
}

export function RequestRevisedQuotationModal({
  isOpen,
  quotation,
  sourceEntry,
  onClose,
  onRequested,
}: RequestRevisedQuotationModalProps) {
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const defaultNote = sourceEntry
        ? [
            sourceEntry.clientFeedback,
            sourceEntry.companyRevisedAmount
              ? `Target counteroffer: ${formatINR(sourceEntry.companyRevisedAmount)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        : '';
      setNotes(defaultNote);
      setError('');
    }
  }, [isOpen, sourceEntry]);

  if (!quotation) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const updated = await api.requestRevisedQuotation(quotation.id, {
        notes,
        negotiationId: sourceEntry?.id,
      });
      onRequested(updated);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to request revised quotation.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={`Request Revised Quotation — ${quotation.quotationCode} (${quotation.revision || 'R0'})`}
      description="This places the quotation in the Quotation Executive's Revision Requests queue. The new revision will require both Level 1 and Level 2 approval again."
      size="md"
      closeOnBackdrop={!isSaving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="request-revision-form"
            disabled={isSaving}
            className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
          >
            {isSaving ? 'Submitting...' : 'Send Revision Request'}
          </button>
        </>
      }
    >
      <form
        id="request-revision-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <FormTextarea
          label="Revision Instructions for Quotation Executive"
          rows={4}
          placeholder="Specify pricing adjustments, revised discounts, or commercial terms requested by the client..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 4. Client Accepted Modal
// ---------------------------------------------------------------------------

export interface ClientAcceptedModalProps {
  isOpen: boolean;
  quotation: Quotation | null;
  suggestedAmount?: number | null;
  onClose: () => void;
  onAccepted: (updated: Quotation) => void;
}

export function ClientAcceptedModal({
  isOpen,
  quotation,
  suggestedAmount,
  onClose,
  onAccepted,
}: ClientAcceptedModalProps) {
  const [finalAgreedAmount, setFinalAgreedAmount] = useState('');
  const [acceptedDate, setAcceptedDate] = useState(todayIsoDate());
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen && quotation) {
      const initialAmount =
        suggestedAmount && suggestedAmount > 0
          ? suggestedAmount
          : quotation.grandTotal;
      setFinalAgreedAmount(String(initialAmount));
      setAcceptedDate(todayIsoDate());
      setRemarks('');
      setError('');
    }
  }, [isOpen, quotation, suggestedAmount]);

  if (!quotation) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(finalAgreedAmount);
    const validationError = validateClientAcceptanceInput({
      finalAgreedAmount: numericAmount,
      acceptedDate,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError('');
    try {
      const result = await api.markQuotationAcceptedByClient(quotation.id, {
        finalAgreedAmount: numericAmount,
        acceptedDate,
        remarks,
      });
      onAccepted(result.quotation);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to record client acceptance.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={`Mark Client Accepted — ${quotation.quotationCode} (${quotation.revision || 'R0'})`}
      description="This marks the quotation as Accepted and automatically closes the linked lead as Won."
      size="md"
      closeOnBackdrop={!isSaving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="client-accepted-form"
            disabled={isSaving}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Confirm Client Accepted'}
          </button>
        </>
      }
    >
      <form
        id="client-accepted-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Final Agreed Amount (₹)"
            type="number"
            min="1"
            step="any"
            required
            value={finalAgreedAmount}
            onChange={(e) => {
              setFinalAgreedAmount(e.target.value);
              setError('');
            }}
          />

          <FormInput
            label="Acceptance Date"
            type="date"
            required
            value={acceptedDate}
            onChange={(e) => {
              setAcceptedDate(e.target.value);
              setError('');
            }}
          />
        </div>

        <FormTextarea
          label="Closure Remarks"
          rows={3}
          placeholder="Optional PO reference, advance payment schedule, or confirmation notes..."
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
        />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 5. Client Rejected Modal
// ---------------------------------------------------------------------------

export interface ClientRejectedModalProps {
  isOpen: boolean;
  quotation: Quotation | null;
  onClose: () => void;
  onRejected: (updated: Quotation) => void;
}

export function ClientRejectedModal({
  isOpen,
  quotation,
  onClose,
  onRejected,
}: ClientRejectedModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setError('');
    }
  }, [isOpen]);

  if (!quotation) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateClientRejectionInput({ reason });
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError('');
    try {
      const result = await api.markQuotationRejectedByClient(quotation.id, {
        reason,
      });
      onRejected(result.quotation);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to record client rejection.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={`Mark Client Rejected — ${quotation.quotationCode} (${quotation.revision || 'R0'})`}
      description="This marks the quotation as Rejected by Client and automatically moves the linked lead to Lost with this reason."
      size="md"
      closeOnBackdrop={!isSaving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="client-rejected-form"
            disabled={isSaving}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Confirm Client Rejected'}
          </button>
        </>
      }
    >
      <form
        id="client-rejected-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <FormTextarea
          label="Client Rejection Reason"
          required
          rows={4}
          placeholder="Explain why the client declined this quotation (e.g., pricing above budget, selected competitor, project shelved)..."
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setError('');
          }}
        />
      </form>
    </Modal>
  );
}
