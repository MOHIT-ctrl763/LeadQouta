import { useEffect, useState } from 'react';
import { Plus, Send, Trash2 } from 'lucide-react';
import { FormInput, FormTextarea, Modal } from '../../components';
import * as api from '../../services/api';
import type { Lead, QuotationRequest } from '../../types';
import {
  QUOTATION_REQUEST_UNITS,
  validateQuotationRequestForm,
  type QuotationRequestFormErrors,
  type QuotationRequestFormValues,
  type QuotationRequestItemFormRow,
} from '../../utils/validators';

export interface QuotationRequestFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  lead: Pick<Lead, 'id' | 'leadCode' | 'title' | 'clientId' | 'clientName' | 'requirements'>;
  initialRequest?: QuotationRequest | null;
  nextRequestCode?: string;
  onClose: () => void;
  onSaved: (request: QuotationRequest, action: 'draft' | 'submit' | 'save') => Promise<void> | void;
}

function createEmptyItemRow(seedProduct = ''): QuotationRequestItemFormRow {
  return {
    id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    productName: seedProduct,
    specification: '',
    quantity: '1',
    unit: 'Nos',
    description: '',
  };
}

function defaultRequiredByDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 5);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function QuotationRequestFormModal({
  isOpen,
  mode,
  lead,
  initialRequest = null,
  nextRequestCode = 'QR-0001',
  onClose,
  onSaved,
}: QuotationRequestFormModalProps) {
  const [values, setValues] = useState<QuotationRequestFormValues>({
    clientRequirements: '',
    items: [createEmptyItemRow()],
    specialInstructions: '',
    requiredByDate: defaultRequiredByDate(),
  });
  const [errors, setErrors] = useState<QuotationRequestFormErrors>({});
  const [formError, setFormError] = useState('');
  const [savingAction, setSavingAction] = useState<'draft' | 'submit' | 'save' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialRequest) {
      setValues({
        clientRequirements: initialRequest.clientRequirements ?? '',
        items:
          initialRequest.items.length > 0
            ? initialRequest.items.map((item) => ({
                id: item.id,
                productName: item.productName,
                specification: item.specification,
                quantity: String(item.quantity),
                unit: item.unit || 'Nos',
                description: item.description,
              }))
            : [createEmptyItemRow()],
        specialInstructions: initialRequest.specialInstructions ?? '',
        requiredByDate: initialRequest.requiredByDate ?? '',
      });
    } else {
      setValues({
        clientRequirements: lead.requirements ?? '',
        items: [createEmptyItemRow(lead.title ?? '')],
        specialInstructions: '',
        requiredByDate: defaultRequiredByDate(),
      });
    }
    setErrors({});
    setFormError('');
    setSavingAction(null);
  }, [isOpen, mode, initialRequest, lead]);

  const isSaving = savingAction !== null;

  const handleFieldChange = <K extends keyof Omit<QuotationRequestFormValues, 'items'>>(
    field: K,
    value: QuotationRequestFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (field === 'clientRequirements' && errors.clientRequirements) {
      setErrors((prev) => ({ ...prev, clientRequirements: undefined }));
    } else if (field === 'requiredByDate' && errors.requiredByDate) {
      setErrors((prev) => ({ ...prev, requiredByDate: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleItemChange = (
    rowId: string,
    field: keyof Omit<QuotationRequestItemFormRow, 'id'>,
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
        const current = { ...nextItemErrors[rowId] };
        if (field === 'productName') delete current.productName;
        if (field === 'quantity') delete current.quantity;
        if (Object.keys(current).length === 0) {
          delete nextItemErrors[rowId];
        } else {
          nextItemErrors[rowId] = current;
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
      items: [...prev.items, createEmptyItemRow()],
    }));
    if (errors.items) {
      setErrors((prev) => ({ ...prev, items: undefined }));
    }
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

  const handleSave = async (intent: 'draft' | 'submit' | 'save') => {
    setFormError('');
    const validation = validateQuotationRequestForm(values);
    if (
      validation.clientRequirements ||
      validation.requiredByDate ||
      validation.items ||
      (validation.itemErrors && Object.keys(validation.itemErrors).length > 0)
    ) {
      setErrors(validation);
      return;
    }

    const itemPayloads = values.items.map((row) => ({
      id: row.id.startsWith('row_') ? undefined : row.id,
      productName: row.productName.trim(),
      specification: row.specification.trim(),
      quantity: Number(row.quantity),
      unit: row.unit.trim() || 'Nos',
      description: row.description.trim(),
    }));

    setSavingAction(intent);
    try {
      let saved: QuotationRequest;
      if (mode === 'create') {
        saved = await api.createQuotationRequest({
          leadId: lead.id,
          clientRequirements: values.clientRequirements,
          items: itemPayloads,
          specialInstructions: values.specialInstructions,
          requiredByDate: values.requiredByDate,
          action: intent === 'submit' ? 'submit' : 'draft',
        });
      } else {
        if (!initialRequest) {
          throw new Error('Missing quotation request to edit.');
        }
        saved = await api.updateQuotationRequest(initialRequest.id, {
          clientRequirements: values.clientRequirements,
          items: itemPayloads,
          specialInstructions: values.specialInstructions,
          requiredByDate: values.requiredByDate,
          submitAfterSave:
            intent === 'submit' && initialRequest.status === 'Draft',
        });
      }
      await onSaved(saved, intent);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save quotation request.'
      );
    } finally {
      setSavingAction(null);
    }
  };

  const displayRequestCode =
    mode === 'edit' && initialRequest
      ? initialRequest.requestCode
      : nextRequestCode;

  const isClarificationEdit =
    mode === 'edit' && initialRequest?.status === 'Clarification Required';

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={
        mode === 'edit'
          ? `Edit Quotation Request — ${displayRequestCode}`
          : 'Request Quotation'
      }
      description={
        mode === 'edit'
          ? 'Update technical scope, requested items, or special instructions.'
          : 'Create a quotation request linked to this lead. Save as Draft or Submit directly to the estimation team.'
      }
      size="xl"
      closeOnBackdrop={!isSaving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>

          {isClarificationEdit ? (
            <button
              type="button"
              onClick={() => void handleSave('save')}
              disabled={isSaving}
              className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-50"
            >
              {savingAction === 'save' ? 'Saving...' : 'Save Changes'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleSave('draft')}
                disabled={isSaving}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50"
              >
                {savingAction === 'draft'
                  ? 'Saving Draft...'
                  : mode === 'create'
                    ? 'Save as Draft'
                    : 'Save Draft'}
              </button>
              <button
                type="button"
                onClick={() => void handleSave('submit')}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {savingAction === 'submit'
                    ? 'Submitting...'
                    : mode === 'create'
                      ? 'Submit Request'
                      : 'Save & Submit'}
                </span>
              </button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-5">
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {formError}
          </div>
        )}

        {/* Pre-linked Read-only Header Fields */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormInput
            label="Request ID"
            value={displayRequestCode}
            disabled
            readOnly
            className="font-mono font-semibold"
          />
          <FormInput
            label="Lead"
            value={`${lead.leadCode} — ${lead.title}`}
            disabled
            readOnly
          />
          <FormInput
            label="Client"
            value={lead.clientName}
            disabled
            readOnly
          />
        </div>

        <FormTextarea
          label="Client Requirements"
          required
          rows={3}
          placeholder="Describe technical specifications, operating conditions, compliance standards, and scope of supply..."
          value={values.clientRequirements}
          onChange={(e) =>
            handleFieldChange('clientRequirements', e.target.value)
          }
          error={errors.clientRequirements}
        />

        {/* Repeatable Items Section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Requested Items <span className="text-rose-600">*</span>
              </h3>
              <p className="text-xs text-slate-500">
                Add each product or service line item with specifications and quantity.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddItem}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Item</span>
            </button>
          </div>

          {errors.items && (
            <p role="alert" className="text-xs text-rose-600">
              {errors.items}
            </p>
          )}

          <div className="space-y-3">
            {values.items.map((row, index) => {
              const rowErr = errors.itemErrors?.[row.id];
              const rowNo = index + 1;
              return (
                <div
                  key={row.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Item #{rowNo}
                    </span>
                    {values.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(row.id)}
                        aria-label={`Remove item ${rowNo}`}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label
                        htmlFor={`qr-item-product-${row.id}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Product / Service <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id={`qr-item-product-${row.id}`}
                        type="text"
                        aria-label={`Item ${rowNo} Product or Service`}
                        placeholder="e.g., 11kV VCB Switchgear Panel"
                        value={row.productName}
                        onChange={(e) =>
                          handleItemChange(row.id, 'productName', e.target.value)
                        }
                        className={`w-full rounded-lg border bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                          rowErr?.productName
                            ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                            : 'border-slate-300 focus:border-brand-700 focus:ring-brand-700/20'
                        }`}
                      />
                      {rowErr?.productName && (
                        <p className="mt-1 text-xs text-rose-600">
                          {rowErr.productName}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`qr-item-spec-${row.id}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Specification
                      </label>
                      <input
                        id={`qr-item-spec-${row.id}`}
                        type="text"
                        aria-label={`Item ${rowNo} Specification`}
                        placeholder="Rating, IP grade, make..."
                        value={row.specification}
                        onChange={(e) =>
                          handleItemChange(row.id, 'specification', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`qr-item-qty-${row.id}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Quantity <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id={`qr-item-qty-${row.id}`}
                        type="number"
                        min="0.01"
                        step="any"
                        aria-label={`Item ${rowNo} Quantity`}
                        value={row.quantity}
                        onChange={(e) =>
                          handleItemChange(row.id, 'quantity', e.target.value)
                        }
                        className={`w-full rounded-lg border bg-white px-3 py-1.5 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 ${
                          rowErr?.quantity
                            ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                            : 'border-slate-300 focus:border-brand-700 focus:ring-brand-700/20'
                        }`}
                      />
                      {rowErr?.quantity && (
                        <p className="mt-1 text-xs text-rose-600">
                          {rowErr.quantity}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`qr-item-unit-${row.id}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Unit
                      </label>
                      <select
                        id={`qr-item-unit-${row.id}`}
                        aria-label={`Item ${rowNo} Unit`}
                        value={row.unit}
                        onChange={(e) =>
                          handleItemChange(row.id, 'unit', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
                      >
                        {QUOTATION_REQUEST_UNITS.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-12">
                      <label
                        htmlFor={`qr-item-desc-${row.id}`}
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Description
                      </label>
                      <input
                        id={`qr-item-desc-${row.id}`}
                        type="text"
                        aria-label={`Item ${rowNo} Description`}
                        placeholder="Additional scope notes, accessories, or testing requirements (optional)"
                        value={row.description}
                        onChange={(e) =>
                          handleItemChange(row.id, 'description', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Special Instructions & Required By Date */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormTextarea
            label="Special Instructions"
            rows={2}
            placeholder="Delivery schedule preferences, AMC options, test certificates, packing..."
            value={values.specialInstructions}
            onChange={(e) =>
              handleFieldChange('specialInstructions', e.target.value)
            }
            containerClassName="sm:col-span-2"
          />

          <FormInput
            label="Required By Date"
            type="date"
            value={values.requiredByDate}
            onChange={(e) =>
              handleFieldChange('requiredByDate', e.target.value)
            }
            error={errors.requiredByDate}
            className="tabular-nums"
          />
        </div>
      </div>
    </Modal>
  );
}
