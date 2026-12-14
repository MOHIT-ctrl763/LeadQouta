import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import {
  ConfirmDialog,
  EmptyState,
  FormInput,
  FormTextarea,
  PageHeader,
  StatusBadge,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import * as api from '../../services/api';
import type {
  Client,
  CompanySettings,
  Quotation,
  QuotationItem,
  QuotationRequest,
} from '../../types';
import { formatDate, formatINR } from '../../utils/formatters';
import { usePermission } from '../../utils/permissions';
import {
  ALLOWED_GST_RATES,
  calculateLineItem,
  calculateQuotationSummary,
  canEditQuotationStatus,
  computeValidUntilDate,
} from '../../utils/quotationCalc';
import { downloadQuotationPdf } from '../../utils/quotationPdf';
import {
  QUOTATION_REQUEST_UNITS,
  toLocalDateKey,
  validateQuotationForm,
  type QuotationFormErrors,
  type QuotationFormValues,
  type QuotationItemFormRow,
} from '../../utils/validators';
import { UnauthorizedPage } from '../common/UnauthorizedPage';
import { QuotationPreviewModal } from './QuotationPreviewModal';

function makeRowId(): string {
  return `qrow_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function createEmptyItemRow(defaultGst: number): QuotationItemFormRow {
  return {
    id: makeRowId(),
    productName: '',
    description: '',
    hsnSacCode: '',
    quantity: '1',
    unit: 'Nos',
    unitPrice: '',
    discountPercent: '0',
    gstPercent: String(defaultGst || 18),
  };
}

export function QuotationFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isQuotationExecutive = user?.role === 'QUOTATION_EXECUTIVE';
  const { can } = usePermission();
  const { success, error: toastError } = useToast();

  const isEditMode = Boolean(id);
  const requestIdParam = searchParams.get('requestId') ?? '';

  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [linkedRequest, setLinkedRequest] = useState<QuotationRequest | null>(null);
  const [existingQuotation, setExistingQuotation] = useState<Quotation | null>(null);
  const [displayCode, setDisplayCode] = useState('QT-0001');
  const [attachmentPdfName, setAttachmentPdfName] = useState<string>('');
  const [attachmentPdfDataUrl, setAttachmentPdfDataUrl] = useState<string>('');

  const [values, setValues] = useState<QuotationFormValues>({
    quotationDate: toLocalDateKey(new Date()),
    validityDays: '30',
    items: [createEmptyItemRow(18)],
    paymentTerms: '',
    deliveryTerms: '',
    termsAndConditions: '',
    internalNotes: '',
  });
  const [errors, setErrors] = useState<QuotationFormErrors>({});
  const [formError, setFormError] = useState('');
  const [savingAction, setSavingAction] = useState<'draft' | 'submit' | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const canCreateOrEdit = can('quotations', isEditMode ? 'edit' : 'create');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const settings = await api.getSettings();
      setCompany(settings);
      const defaultGst = settings.defaultGstPercent || 18;
      const defaultValidity = settings.quotationValidityDays || 30;

      if (isEditMode && id) {
        const qt = await api.getQuotation(id);
        if (!qt) {
          const access = await api.checkRecordAccess('Quotation', id);
          if (access === 'denied') {
            setAccessDenied(true);
          } else {
            setLoadError('Quotation not found.');
          }
          return;
        }
        setAccessDenied(false);
        if (!canEditQuotationStatus(qt.status)) {
          setLoadError(
            `Quotation ${qt.quotationCode} (${qt.revision}) is currently "${qt.status}" and can only be edited while in Draft or Changes Requested status.`
          );
          setExistingQuotation(qt);
          return;
        }

        const [clt, req] = await Promise.all([
          api.getClient(qt.clientId),
          qt.quotationRequestId
            ? api.getQuotationRequest(qt.quotationRequestId)
            : Promise.resolve(null),
        ]);

        setExistingQuotation(qt);
        setClient(clt);
        setLinkedRequest(req);
        setDisplayCode(qt.quotationCode);
        setValues({
          quotationDate: qt.quotationDate,
          validityDays: String(qt.validityDays || defaultValidity),
          items: qt.items.map((item) => ({
            id: item.id || makeRowId(),
            productName: item.productName,
            description: item.description ?? '',
            hsnSacCode: item.hsnSacCode ?? '',
            quantity: String(item.quantity),
            unit: item.unit || 'Nos',
            unitPrice: String(item.unitPrice),
            discountPercent: String(item.discountPercent ?? 0),
            gstPercent: String(item.gstPercent ?? defaultGst),
          })),
          paymentTerms: qt.paymentTerms ?? '',
          deliveryTerms: qt.deliveryTerms ?? '',
          termsAndConditions: qt.termsAndConditions ?? '',
          internalNotes: qt.internalNotes ?? qt.notes ?? '',
        });
      } else {
        if (!requestIdParam) {
          setLoadError(
            'Open an "In Progress" Quotation Request and click "Create Quotation" to start a new quotation.'
          );
          return;
        }
        const [req, nextCode] = await Promise.all([
          api.getQuotationRequest(requestIdParam),
          api.previewNextQuotationCode(),
        ]);
        if (!req) {
          const access = await api.checkRecordAccess(
            'QuotationRequest',
            requestIdParam
          );
          if (access === 'denied') {
            setAccessDenied(true);
          } else {
            setLoadError('Linked quotation request could not be found.');
          }
          return;
        }
        setAccessDenied(false);
        if (req.status !== 'In Progress') {
          setLoadError(
            `Request ${req.requestCode} is currently "${req.status}". Accept the request into "In Progress" before creating a quotation.`
          );
          setLinkedRequest(req);
          return;
        }

        const clt = await api.getClient(req.clientId);
        setLinkedRequest(req);
        setClient(clt);
        setDisplayCode(nextCode);

        const prefilledItems: QuotationItemFormRow[] =
          req.items && req.items.length > 0
            ? req.items.map((item) => ({
                id: makeRowId(),
                productName: item.productName,
                description: [item.specification, item.description]
                  .filter(Boolean)
                  .join(' â€” '),
                hsnSacCode: '',
                quantity: String(item.quantity),
                unit: item.unit || 'Nos',
                unitPrice: '',
                discountPercent: '0',
                gstPercent: String(defaultGst),
              }))
            : [createEmptyItemRow(defaultGst)];

        setValues({
          quotationDate: toLocalDateKey(new Date()),
          validityDays: String(defaultValidity),
          items: prefilledItems,
          paymentTerms: settings.defaultPaymentTerms ?? '',
          deliveryTerms: settings.defaultDeliveryTerms ?? '',
          termsAndConditions: settings.defaultTermsAndConditions ?? '',
          internalNotes: '',
        });
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load quotation form.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isEditMode, id, requestIdParam]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const validUntilDate = useMemo(() => {
    const days = Number(values.validityDays);
    if (!values.quotationDate || Number.isNaN(days) || days < 1) {
      return values.quotationDate;
    }
    return computeValidUntilDate(values.quotationDate, days);
  }, [values.quotationDate, values.validityDays]);

  const lineCalculations = useMemo(() => {
    return values.items.map((row) =>
      calculateLineItem({
        quantity: Number(row.quantity) || 0,
        unitPrice: Number(row.unitPrice) || 0,
        discountPercent: Number(row.discountPercent) || 0,
        gstPercent: Number(row.gstPercent) || 0,
      })
    );
  }, [values.items]);

  const summary = useMemo(() => {
    return calculateQuotationSummary(
      values.items.map((row) => ({
        quantity: Number(row.quantity) || 0,
        unitPrice: Number(row.unitPrice) || 0,
        discountPercent: Number(row.discountPercent) || 0,
        gstPercent: Number(row.gstPercent) || 0,
      })),
      client?.state,
      company?.state
    );
  }, [values.items, client?.state, company?.state]);

  // Build an in-memory Quotation snapshot for live Preview and PDF download
  const previewQuotation = useMemo<Quotation | null>(() => {
    const leadId = existingQuotation?.leadId ?? linkedRequest?.leadId;
    const leadCode = existingQuotation?.leadCode ?? linkedRequest?.leadCode;
    const clientId = existingQuotation?.clientId ?? linkedRequest?.clientId;
    const clientName =
      client?.companyName ??
      existingQuotation?.clientName ??
      linkedRequest?.clientName ??
      '';
    if (!leadId || !leadCode || !clientId) return null;

    const now = new Date().toISOString();
    const mappedItems: QuotationItem[] = values.items.map((row, idx) => {
      const calc = lineCalculations[idx];
      return {
        id: row.id,
        quotationId: existingQuotation?.id ?? 'draft_preview',
        srNo: idx + 1,
        productName: row.productName.trim() || `Item #${idx + 1}`,
        description: row.description.trim(),
        hsnSacCode: row.hsnSacCode.trim(),
        unit: row.unit || 'Nos',
        quantity: Number(row.quantity) || 0,
        unitPrice: Number(row.unitPrice) || 0,
        grossAmount: calc.grossAmount,
        discountPercent: Number(row.discountPercent) || 0,
        discountAmount: calc.discountAmount,
        taxableAmount: calc.taxableAmount,
        gstPercent: Number(row.gstPercent) || 0,
        gstAmount: calc.gstAmount,
        totalAmount: calc.totalAmount,
        createdAt: now,
        updatedAt: now,
        createdBy: user?.id ?? 'system',
      };
    });

    return {
      id: existingQuotation?.id ?? 'draft_preview',
      quotationCode: displayCode,
      revision: existingQuotation?.revision ?? 'R0',
      version: existingQuotation?.version ?? 0,
      parentQuotationId: existingQuotation?.parentQuotationId ?? null,
      leadId,
      leadCode,
      quotationRequestId:
        existingQuotation?.quotationRequestId ?? linkedRequest?.id,
      requestCode: existingQuotation?.requestCode ?? linkedRequest?.requestCode,
      clientId,
      clientName,
      preparedBy: existingQuotation?.preparedBy ?? user?.id ?? '',
      salesExecutiveId:
        existingQuotation?.salesExecutiveId ?? linkedRequest?.requestedBy ?? '',
      status: existingQuotation?.status ?? 'Draft',
      quotationDate: values.quotationDate,
      validityDays: Number(values.validityDays) || 30,
      validUntil: validUntilDate,
      items: mappedItems,
      taxType: summary.taxType,
      subtotal: summary.subtotal,
      discountTotal: summary.discountTotal,
      taxableValue: summary.taxableValue,
      cgstAmount: summary.cgstAmount,
      sgstAmount: summary.sgstAmount,
      igstAmount: summary.igstAmount,
      taxTotal: summary.taxTotal,
      roundOff: summary.roundOff,
      grandTotal: summary.grandTotal,
      amountInWords: summary.amountInWords,
      paymentTerms: values.paymentTerms,
      deliveryTerms: values.deliveryTerms,
      termsAndConditions: values.termsAndConditions,
      internalNotes: values.internalNotes,
      createdAt: existingQuotation?.createdAt ?? now,
      updatedAt: now,
      createdBy: existingQuotation?.createdBy ?? user?.id ?? '',
    };
  }, [
    existingQuotation,
    linkedRequest,
    client,
    values,
    lineCalculations,
    displayCode,
    validUntilDate,
    summary,
    user?.id,
  ]);

  const handleHeaderFieldChange = (
    field: keyof Omit<QuotationFormValues, 'items'>,
    value: string
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (field === 'quotationDate' && errors.quotationDate) {
      setErrors((prev) => ({ ...prev, quotationDate: undefined }));
    } else if (field === 'validityDays' && errors.validityDays) {
      setErrors((prev) => ({ ...prev, validityDays: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleItemChange = (
    rowId: string,
    field: keyof Omit<QuotationItemFormRow, 'id'>,
    value: string
  ) => {
    setValues((prev) => ({
      ...prev,
      items: prev.items.map((row) =>
        row.id === rowId ? { ...row, [field]: value } : row
      ),
    }));
    if (errors.itemErrors?.[rowId]) {
      setErrors((prev) => {
        if (!prev.itemErrors) return prev;
        const nextItemErrors = { ...prev.itemErrors };
        const rowErr = { ...nextItemErrors[rowId] };
        if (field === 'productName') delete rowErr.productName;
        if (field === 'quantity') delete rowErr.quantity;
        if (field === 'unitPrice') delete rowErr.unitPrice;
        if (field === 'discountPercent') delete rowErr.discountPercent;
        if (Object.keys(rowErr).length === 0) {
          delete nextItemErrors[rowId];
        } else {
          nextItemErrors[rowId] = rowErr;
        }
        return {
          ...prev,
          itemErrors:
            Object.keys(nextItemErrors).length > 0 ? nextItemErrors : undefined,
        };
      });
    }
    if (formError) setFormError('');
  };

  const handleAddItem = () => {
    setValues((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        createEmptyItemRow(company?.defaultGstPercent || 18),
      ],
    }));
  };

  const handleRemoveItem = (rowId: string) => {
    setValues((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((row) => row.id !== rowId),
      };
    });
  };

  const validateAndReturnOk = (): boolean => {
    if (!attachmentPdfDataUrl) {
      setFormError('Please upload a Quotation PDF before continuing.');
      return false;
    }
    const validationErrors = validateQuotationForm(values);
    // Ignore item/unitPrice errors since pricing is provided in the uploaded PDF
    delete validationErrors.items;
    delete validationErrors.itemErrors;
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      setFormError('Please fix the highlighted fields before continuing.');
      return false;
    }
    setFormError('');
    return true;
  };

  const persistQuotation = async (action: 'draft' | 'submit') => {
    if (!validateAndReturnOk()) return;

    setSavingAction(action);
    setFormError('');
    try {
      const payloadItems = values.items.map((row) => ({
        id: row.id,
        productName: row.productName.trim(),
        description: row.description.trim(),
        hsnSacCode: row.hsnSacCode.trim(),
        quantity: Number(row.quantity),
        unit: row.unit || 'Nos',
        unitPrice: Number(row.unitPrice),
        discountPercent: Number(row.discountPercent) || 0,
        gstPercent: Number(row.gstPercent) || 0,
      }));

      let saved: Quotation;
      if (isEditMode && existingQuotation) {
        saved = await api.updateQuotationDetails(existingQuotation.id, {
          quotationDate: values.quotationDate,
          validityDays: Number(values.validityDays),
          items: payloadItems,
          paymentTerms: values.paymentTerms,
          deliveryTerms: values.deliveryTerms,
          termsAndConditions: values.termsAndConditions,
          internalNotes: values.internalNotes,
          attachmentPdfName: attachmentPdfName || undefined,
          attachmentPdfDataUrl: attachmentPdfDataUrl || undefined,
          action,
        });
      } else if (linkedRequest) {
        saved = await api.createQuotationFromRequest({
          quotationRequestId: linkedRequest.id,
          quotationDate: values.quotationDate,
          validityDays: Number(values.validityDays),
          items: payloadItems,
          paymentTerms: values.paymentTerms,
          deliveryTerms: values.deliveryTerms,
          termsAndConditions: values.termsAndConditions,
          internalNotes: values.internalNotes,
          attachmentPdfName: attachmentPdfName || undefined,
          attachmentPdfDataUrl: attachmentPdfDataUrl || undefined,
          action,
        });
      } else {
        throw new Error('Linked quotation request is missing.');
      }

      setConfirmSubmitOpen(false);
      success(
        action === 'submit'
          ? 'Submitted for Level 1 Approval'
          : isEditMode
            ? 'Quotation updated'
            : 'Quotation draft saved',
        action === 'submit'
          ? `${saved.quotationCode} (${saved.revision}) submitted. Linked request marked Quotation Prepared.`
          : `${saved.quotationCode} (${saved.revision}) saved as ${saved.status}.`
      );
      navigate(`/quotations/${saved.id}`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save quotation.';
      setFormError(msg);
      toastError('Save failed', msg);
    } finally {
      setSavingAction(null);
    }
  };

  const handleOpenSubmitConfirm = () => {
    if (!validateAndReturnOk()) return;
    setConfirmSubmitOpen(true);
  };

  const handleDownloadDraftPdf = () => {
    if (!previewQuotation || !company) return;
    const fileName = downloadQuotationPdf({
      quotation: previewQuotation,
      company,
      client,
      preparedByName: user?.fullName,
    });
    success('PDF downloaded', `Downloaded ${fileName}`);
  };

  if (!canCreateOrEdit || accessDenied) {
    return (
      <UnauthorizedPage
        description="You do not have permission to open this quotation editor. Only Quotation Executives and Super Admins can create or edit quotations."
        backTo="/quotations"
        backLabel="Return to Quotations"
      />
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
        <div className="h-72 animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={isEditMode ? 'Edit Quotation' : 'Create Quotation'}
          breadcrumbs={[
            { label: 'LeadQuote', to: '/dashboard' },
            { label: 'Quotations', to: '/quotations' },
            { label: isEditMode ? 'Edit' : 'Create' },
          ]}
        />
        <EmptyState
          icon={FileSpreadsheet}
          title="Cannot open quotation editor"
          description={loadError}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {linkedRequest && (
                <Link
                  to={`/quotation-requests/${linkedRequest.id}`}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Open {linkedRequest.requestCode}
                </Link>
              )}
              <Link
                to="/quotations"
                className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800"
              >
                Back to Quotations
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const isSaving = savingAction !== null;
  const revisionLabel = existingQuotation?.revision ?? 'R0';
  const linkedRequestCode =
    existingQuotation?.requestCode ?? linkedRequest?.requestCode ?? 'â€”';
  const linkedLeadCode =
    existingQuotation?.leadCode ?? linkedRequest?.leadCode ?? 'â€”';
  const linkedClientName =
    client?.companyName ??
    existingQuotation?.clientName ??
    linkedRequest?.clientName ??
    'â€”';

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title={
          isEditMode
            ? `Edit ${displayCode} (${revisionLabel})`
            : `Create Quotation â€” ${displayCode} (${revisionLabel})`
        }
        description="Configure line-item pricing, discounts, Indian GST calculation, and commercial terms."
        breadcrumbs={[
          { label: 'LeadQuote', to: '/dashboard' },
          { label: 'Quotations', to: '/quotations' },
          { label: isEditMode ? `${displayCode} (Edit)` : 'New Quotation' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={
                isEditMode && existingQuotation
                  ? `/quotations/${existingQuotation.id}`
                  : linkedRequest
                    ? `/quotation-requests/${linkedRequest.id}`
                    : '/quotations'
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </Link>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap disabled:opacity-50"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadDraftPdf}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void persistQuotation('draft')}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3.5 py-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100 whitespace-nowrap disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>
                {savingAction === 'draft' ? 'Saving...' : 'Save Draft'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleOpenSubmitConfirm}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 whitespace-nowrap disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>
                {savingAction === 'submit'
                  ? 'Submitting...'
                  : 'Submit for Approval'}
              </span>
            </button>
          </div>
        }
      />

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {formError}
        </div>
      )}

      {/* Linked Reference Strip + Header Metadata */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Quotation Header &amp; Linked Inquiry
            </h2>
            <p className="text-xs text-slate-500">
              Pre-linked to the request, lead, and client record (read-only).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              status={existingQuotation?.status ?? 'Draft'}
              size="md"
            />
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
              {revisionLabel}
            </span>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Read-only Linked Context */}
          <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Linked Request
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {linkedRequestCode}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Linked Lead</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {linkedLeadCode}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Client</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {linkedClientName}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Client State &amp; GSTIN
              </p>
              <p className="mt-1 text-sm text-slate-800">
                {client?.state || 'Not set'}
                {client?.gstin ? (
                  <span className="ml-1.5 font-mono text-xs text-slate-600">
                    ({client.gstin})
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          {/* Editable Header Fields */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <FormInput
              label="Quotation Number"
              value={displayCode}
              disabled
              readOnly
              className="font-mono font-semibold"
            />
            <FormInput
              label="Revision"
              value={revisionLabel}
              disabled
              readOnly
              className="font-mono font-semibold"
            />
            <FormInput
              label="Quotation Date"
              type="date"
              required
              value={values.quotationDate}
              onChange={(e) =>
                handleHeaderFieldChange('quotationDate', e.target.value)
              }
              error={errors.quotationDate}
            />
            <FormInput
              label="Validity (Days)"
              type="number"
              min="1"
              max="365"
              required
              value={values.validityDays}
              onChange={(e) =>
                handleHeaderFieldChange('validityDays', e.target.value)
              }
              error={errors.validityDays}
            />
            <FormInput
              label="Valid Until"
              value={validUntilDate ? formatDate(validUntilDate) : 'â€”'}
              disabled
              readOnly
              className="tabular-nums font-medium"
            />
          </div>

          {values.items.length > 0 && (
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Requested Products (from Inquiry)
              </p>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">Product / Service</th>
                      <th className="px-4 py-2.5">Unit</th>
                      <th className="px-4 py-2.5 text-right">Quantity</th>
                      <th className="px-4 py-2.5">Unit Price (₹)</th>
                      <th className="px-4 py-2.5">GST %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {values.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5 text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {item.productName || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {item.unit || 'Nos'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-slate-900 tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={item.unitPrice}
                            onChange={(e) =>
                              handleItemChange(
                                item.id,
                                'unitPrice',
                                e.target.value
                              )
                            }
                            className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 tabular-nums focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <select
                            value={item.gstPercent}
                            onChange={(e) =>
                              handleItemChange(
                                item.id,
                                'gstPercent',
                                e.target.value
                              )
                            }
                            className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                          >
                            <option value="0">0%</option>
                            <option value="5">5%</option>
                            <option value="12">12%</option>
                            <option value="18">18%</option>
                            <option value="28">28%</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Upload Quotation PDF Section */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Upload Quotation PDF <span className="text-rose-600">*</span>
          </h2>
          <p className="text-xs text-slate-500">
            Upload the quotation PDF containing items and pricing. Senior
            Managers will review this PDF during approval.
          </p>
        </div>
        <div className="p-6">
          {attachmentPdfDataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-6 w-6 shrink-0 text-emerald-700" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {attachmentPdfName || 'Quotation.pdf'}
                  </p>
                  <p className="text-xs text-emerald-700">
                    PDF attached and ready to submit
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={attachmentPdfDataUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  View PDF
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentPdfName('');
                    setAttachmentPdfDataUrl('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center transition hover:border-brand-400 hover:bg-brand-50/30">
              <FileText className="mb-2 h-8 w-8 text-slate-400" />
              <span className="text-sm font-medium text-slate-800">
                Click to upload Quotation PDF
              </span>
              <span className="mt-1 text-xs text-slate-500">
                PDF files only (.pdf)
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (
                    file.type !== 'application/pdf' &&
                    !file.name.toLowerCase().endsWith('.pdf')
                  ) {
                    setFormError('Please select a valid PDF file.');
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      setAttachmentPdfName(file.name);
                      setAttachmentPdfDataUrl(reader.result);
                      setFormError('');
                    }
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
          )}
        </div>
      </section>


      {/* Commercial Terms (Left 7 cols) & Live Indian GST Tax Summary (Right 5 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {false && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-7">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Commercial Terms &amp; Notes
            </h2>
            <p className="text-xs text-slate-500">
              Pre-filled from Company Settings. Customize for this inquiry if
              needed.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormTextarea
              label="Payment Terms"
              rows={3}
              value={values.paymentTerms}
              onChange={(e) =>
                handleHeaderFieldChange('paymentTerms', e.target.value)
              }
            />
            <FormTextarea
              label="Delivery Terms"
              rows={3}
              value={values.deliveryTerms}
              onChange={(e) =>
                handleHeaderFieldChange('deliveryTerms', e.target.value)
              }
            />
          </div>

          <FormTextarea
            label="Terms & Conditions"
            rows={4}
            value={values.termsAndConditions}
            onChange={(e) =>
              handleHeaderFieldChange('termsAndConditions', e.target.value)
            }
          />

          <FormTextarea
            label="Internal Notes (Not Printed on PDF)"
            rows={2}
            placeholder="Costing assumptions, margin notes, or approval context for internal reviewers only..."
            value={values.internalNotes}
            onChange={(e) =>
              handleHeaderFieldChange('internalNotes', e.target.value)
            }
            helperText="Visible internally only. Excluded from client preview and PDF."
          />
        </section>
        )}

        <aside className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-5 lg:col-span-12">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Tax &amp; Grand Total Summary
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {company?.state || 'Company'} â†’ {client?.state || 'Client'}
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                  summary.taxType === 'INTRA_STATE'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-indigo-200 bg-indigo-50 text-indigo-800'
                }`}
              >
                {summary.taxType === 'INTRA_STATE'
                  ? 'Intra-State (CGST + SGST)'
                  : 'Inter-State (IGST)'}
              </span>
            </div>

            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {formatINR(summary.subtotal)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Total Discount</dt>
                <dd className="font-medium text-rose-700 tabular-nums">
                  {summary.discountTotal > 0
                    ? `- ${formatINR(summary.discountTotal)}`
                    : formatINR(0)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                <dt className="font-semibold text-slate-800">Taxable Value</dt>
                <dd className="font-semibold text-slate-900 tabular-nums">
                  {formatINR(summary.taxableValue)}
                </dd>
              </div>

              {summary.taxType === 'INTRA_STATE' ? (
                <>
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-600">CGST (50% of GST)</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {formatINR(summary.cgstAmount)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-600">SGST (50% of GST)</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {formatINR(summary.sgstAmount)}
                    </dd>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-600">IGST (100% of GST)</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {formatINR(summary.igstAmount)}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Round Off</dt>
                <dd className="font-medium text-slate-700 tabular-nums">
                  {summary.roundOff > 0
                    ? `+ ${formatINR(summary.roundOff)}`
                    : summary.roundOff < 0
                      ? `- ${formatINR(Math.abs(summary.roundOff))}`
                      : formatINR(0)}
                </dd>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50/70 px-4 py-3 mt-2">
                <dt className="text-base font-bold text-brand-900">
                  Grand Total
                </dt>
                <dd className="text-lg font-bold text-brand-900 tabular-nums">
                  {formatINR(summary.grandTotal)}
                </dd>
              </div>
            </dl>

            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Amount in Words
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900">
                {summary.amountInWords}
              </p>
            </div>
          </div>

          {/* Bottom Action Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => void persistQuotation('draft')}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              onClick={handleOpenSubmitConfirm}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Submit for Approval</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Preview Modal */}
      <QuotationPreviewModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        quotation={previewQuotation}
        company={company}
        client={client}
        preparedByName={user?.fullName}
        onDownloaded={(fileName) =>
          success('PDF downloaded', `Downloaded ${fileName}`)
        }
      />

      {/* Submit for Approval Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        onConfirm={() => void persistQuotation('submit')}
        title={`Submit ${displayCode} (${revisionLabel}) for Approval?`}
        message={`This moves the quotation to Pending Level 1 Approval and marks request ${linkedRequestCode} as Quotation Prepared. Editing will be locked until approval feedback is received.`}
        confirmLabel="Submit for Approval"
        isLoading={savingAction === 'submit'}
      />
    </div>
  );
}
