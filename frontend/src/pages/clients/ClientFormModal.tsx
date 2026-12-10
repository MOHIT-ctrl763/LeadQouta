import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  Modal,
  type SelectOption,
} from '../../components';
import type { Client } from '../../types';
import { INDIAN_STATES } from '../../utils/indianStates';
import {
  findClientDuplicates,
  validateClientForm,
  type ClientFormErrors,
  type ClientFormValues,
} from '../../utils/validators';

export interface ClientFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialClient: Client | null;
  existingClients: Client[];
  onClose: () => void;
  onSubmit: (values: ClientFormValues) => Promise<void>;
}

const STATE_OPTIONS: SelectOption[] = INDIAN_STATES.map((s) => ({
  value: s.name,
  label: `${s.name} (${s.gstCode})`,
}));

const EMPTY_FORM: ClientFormValues = {
  companyName: '',
  contactPerson: '',
  mobile: '',
  email: '',
  address: '',
  city: '',
  state: '',
  gstin: '',
  remarks: '',
};

export function ClientFormModal({
  isOpen,
  mode,
  initialClient,
  existingClients,
  onClose,
  onSubmit,
}: ClientFormModalProps) {
  const [values, setValues] = useState<ClientFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<ClientFormErrors>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialClient) {
      setValues({
        companyName: initialClient.companyName ?? '',
        contactPerson: initialClient.contactPerson ?? '',
        mobile: initialClient.mobile ?? '',
        email: initialClient.email ?? '',
        address: initialClient.address ?? '',
        city: initialClient.city ?? '',
        state: initialClient.state ?? '',
        gstin: initialClient.gstin ?? '',
        remarks: initialClient.remarks ?? '',
      });
    } else {
      setValues(EMPTY_FORM);
    }
    setErrors({});
    setFormError('');
  }, [isOpen, mode, initialClient]);

  const duplicates = useMemo(
    () =>
      findClientDuplicates(
        { mobile: values.mobile, gstin: values.gstin },
        existingClients,
        mode === 'edit' ? initialClient?.id : undefined
      ),
    [values.mobile, values.gstin, existingClients, mode, initialClient?.id]
  );

  const hasDuplicateWarning = Boolean(
    duplicates.mobileMatch || duplicates.gstinMatch
  );

  const handleChange = <K extends keyof ClientFormValues>(
    field: K,
    value: ClientFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');

    const validationErrors = validateClientForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save client record.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const title =
    mode === 'create'
      ? 'Add New Client'
      : `Edit Client — ${initialClient?.companyName ?? ''}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={title}
      description={
        mode === 'create'
          ? 'Register a B2B client account for leads and GST quotations.'
          : 'Update client contact details, billing location, GSTIN, or remarks.'
      }
      size="lg"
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
          <button
            type="submit"
            form="client-form"
            disabled={isSaving}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {isSaving
              ? 'Saving...'
              : mode === 'create'
                ? 'Save Client'
                : 'Save Changes'}
          </button>
        </>
      }
    >
      <form id="client-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {formError}
          </div>
        )}

        {hasDuplicateWarning && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div className="space-y-1 text-xs leading-relaxed">
              <p className="font-semibold text-amber-900">
                Possible duplicate client detected
              </p>
              {duplicates.mobileMatch && (
                <p>
                  Mobile <span className="font-mono font-medium">{values.mobile}</span>{' '}
                  is already linked to{' '}
                  <span className="font-semibold">
                    {duplicates.mobileMatch.companyName}
                  </span>
                  {duplicates.mobileMatch.companyName.endsWith('.') ? '' : '.'}
                </p>
              )}
              {duplicates.gstinMatch && (
                <p>
                  GST Number{' '}
                  <span className="font-mono font-medium">
                    {values.gstin.toUpperCase()}
                  </span>{' '}
                  is already linked to{' '}
                  <span className="font-semibold">
                    {duplicates.gstinMatch.companyName}
                  </span>
                  {duplicates.gstinMatch.companyName.endsWith('.') ? '' : '.'}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Company Name"
            required
            placeholder="e.g., Kalyani Auto Components Ltd."
            value={values.companyName}
            onChange={(e) => handleChange('companyName', e.target.value)}
            error={errors.companyName}
          />

          <FormInput
            label="Contact Person"
            required
            placeholder="e.g., Suresh Deshpande"
            value={values.contactPerson}
            onChange={(e) => handleChange('contactPerson', e.target.value)}
            error={errors.contactPerson}
          />

          <FormInput
            label="Mobile"
            type="tel"
            required
            maxLength={10}
            placeholder="10-digit Indian mobile (e.g., 9823012345)"
            value={values.mobile}
            onChange={(e) =>
              handleChange('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))
            }
            error={errors.mobile}
            helperText="10-digit Indian mobile starting with 6–9"
          />

          <FormInput
            label="Email"
            type="email"
            placeholder="contact@company.in (optional)"
            value={values.email}
            onChange={(e) => handleChange('email', e.target.value)}
            error={errors.email}
          />

          <FormTextarea
            label="Company Address"
            rows={2}
            placeholder="Plot/Building, Street, Industrial Area, Pincode"
            value={values.address}
            onChange={(e) => handleChange('address', e.target.value)}
            error={errors.address}
            containerClassName="sm:col-span-2"
          />

          <FormInput
            label="City"
            placeholder="e.g., Pune"
            value={values.city}
            onChange={(e) => handleChange('city', e.target.value)}
            error={errors.city}
          />

          <FormSelect
            label="State"
            placeholder="Select Indian state / union territory"
            options={STATE_OPTIONS}
            value={values.state}
            onChange={(e) => handleChange('state', e.target.value)}
            error={errors.state}
          />

          <FormInput
            label="GST Number"
            maxLength={15}
            placeholder="15-character GSTIN (optional)"
            value={values.gstin}
            onChange={(e) => handleChange('gstin', e.target.value.toUpperCase())}
            error={errors.gstin}
            className="font-mono uppercase"
            helperText="Optional — e.g., 27AAACK7123M1Z9"
            containerClassName="sm:col-span-2"
          />

          <FormTextarea
            label="Remarks"
            rows={3}
            placeholder="Commercial notes, billing preferences, key plant locations..."
            value={values.remarks}
            onChange={(e) => handleChange('remarks', e.target.value)}
            error={errors.remarks}
            containerClassName="sm:col-span-2"
          />
        </div>
      </form>
    </Modal>
  );
}
