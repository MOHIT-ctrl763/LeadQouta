import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Plus, X } from 'lucide-react';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  Modal,
  type SelectOption,
} from '../../components';
import * as api from '../../services/api';
import type {
  AuthUser,
  Client,
  Lead,
  LeadPriority,
  LeadSource,
  LeadStatus,
} from '../../types';
import { formatDate, formatINR } from '../../utils/formatters';
import { INDIAN_STATES } from '../../utils/indianStates';
import {
  findClientDuplicates,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  validateClientForm,
  validateLeadForm,
  type ClientFormErrors,
  type ClientFormValues,
  type LeadFormErrors,
  type LeadFormValues,
} from '../../utils/validators';

export interface LeadFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialLead: Lead | null;
  clients: Client[];
  executives: AuthUser[];
  nextLeadCode: string;
  canAssign: boolean;
  currentUser: AuthUser | null;
  onClientCreated: (client: Client) => void;
  onClose: () => void;
  onSubmit: (values: LeadFormValues) => Promise<void>;
}

const SOURCE_OPTIONS: SelectOption[] = LEAD_SOURCES.map((source) => ({
  value: source,
  label: source,
}));

const PRIORITY_OPTIONS: SelectOption[] = LEAD_PRIORITIES.map((priority) => ({
  value: priority,
  label: priority,
}));

const STATUS_OPTIONS: SelectOption[] = LEAD_STATUSES.map((status) => ({
  value: status,
  label: status,
}));

const STATE_OPTIONS: SelectOption[] = INDIAN_STATES.map((s) => ({
  value: s.name,
  label: `${s.name} (${s.gstCode})`,
}));

const EMPTY_INLINE_CLIENT: ClientFormValues = {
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

export function LeadFormModal({
  isOpen,
  mode,
  initialLead,
  clients,
  executives,
  nextLeadCode,
  canAssign,
  currentUser,
  onClientCreated,
  onClose,
  onSubmit,
}: LeadFormModalProps) {
  const defaultAssignee = useMemo(() => {
    if (!canAssign && currentUser) return currentUser.id;
    return executives[0]?.id ?? currentUser?.id ?? '';
  }, [canAssign, currentUser, executives]);

  const [values, setValues] = useState<LeadFormValues>({
    clientId: '',
    contactPerson: '',
    contactPhone: '',
    contactEmail: '',
    source: 'Website',
    title: '',
    requirements: '',
    assignedTo: defaultAssignee,
    estimatedValue: '',
    priority: 'Medium',
    status: 'New',
    lostReason: '',
  });
  const [errors, setErrors] = useState<LeadFormErrors>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Inline "+ New Client" state
  const [showNewClient, setShowNewClient] = useState(false);
  const [newClientValues, setNewClientValues] =
    useState<ClientFormValues>(EMPTY_INLINE_CLIENT);
  const [newClientErrors, setNewClientErrors] = useState<ClientFormErrors>({});
  const [newClientError, setNewClientError] = useState('');
  const [isCreatingClient, setIsCreatingClient] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialLead) {
      setValues({
        clientId: initialLead.clientId,
        contactPerson: initialLead.contactPerson,
        contactPhone: initialLead.contactPhone,
        contactEmail: initialLead.contactEmail ?? '',
        source: initialLead.source,
        title: initialLead.title,
        requirements: initialLead.requirements ?? '',
        assignedTo: initialLead.assignedTo,
        estimatedValue: String(initialLead.estimatedValue ?? 0),
        priority: initialLead.priority,
        status: initialLead.status,
        lostReason: initialLead.lostReason ?? '',
      });
    } else {
      setValues({
        clientId: '',
        contactPerson: '',
        contactPhone: '',
        contactEmail: '',
        source: 'Website',
        title: '',
        requirements: '',
        assignedTo: defaultAssignee,
        estimatedValue: '',
        priority: 'Medium',
        status: 'New',
        lostReason: '',
      });
    }
    setErrors({});
    setFormError('');
    setShowNewClient(false);
    setNewClientValues(EMPTY_INLINE_CLIENT);
    setNewClientErrors({});
    setNewClientError('');
  }, [isOpen, mode, initialLead, defaultAssignee]);

  const clientOptions: SelectOption[] = useMemo(
    () =>
      clients.map((c) => ({
        value: c.id,
        label: c.city ? `${c.companyName} — ${c.city}` : c.companyName,
      })),
    [clients]
  );

  const executiveOptions: SelectOption[] = useMemo(
    () =>
      executives.map((exec) => ({
        value: exec.id,
        label: `${exec.fullName} (${exec.designation})`,
      })),
    [executives]
  );

  const inlineClientDuplicates = useMemo(
    () =>
      findClientDuplicates(
        { mobile: newClientValues.mobile, gstin: newClientValues.gstin },
        clients
      ),
    [newClientValues.mobile, newClientValues.gstin, clients]
  );

  const hasInlineDuplicates = Boolean(
    inlineClientDuplicates.mobileMatch || inlineClientDuplicates.gstinMatch
  );

  const handleChange = <K extends keyof LeadFormValues>(
    field: K,
    value: LeadFormValues[K]
  ) => {
    setValues((prev) => ({
      ...prev,
      [field]: value,
      ...(field === 'status' && value !== 'Lost' ? { lostReason: '' } : {}),
    }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (field === 'status' && value !== 'Lost' && errors.lostReason) {
      setErrors((prev) => ({ ...prev, lostReason: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleClientSelect = (clientId: string) => {
    const selected = clients.find((c) => c.id === clientId);
    setValues((prev) => ({
      ...prev,
      clientId,
      ...(selected
        ? {
            contactPerson: selected.contactPerson,
            contactPhone: selected.mobile,
            contactEmail: selected.email ?? '',
          }
        : {}),
    }));
    setErrors((prev) => ({
      ...prev,
      clientId: undefined,
      ...(selected
        ? {
            contactPerson: undefined,
            contactPhone: undefined,
            contactEmail: undefined,
          }
        : {}),
    }));
    if (formError) setFormError('');
  };

  const handleInlineClientField = <K extends keyof ClientFormValues>(
    field: K,
    value: ClientFormValues[K]
  ) => {
    setNewClientValues((prev) => ({ ...prev, [field]: value }));
    if (newClientErrors[field]) {
      setNewClientErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (newClientError) setNewClientError('');
  };

  const handleCreateInlineClient = async () => {
    setNewClientError('');
    const validation = validateClientForm(newClientValues);
    if (Object.keys(validation).length > 0) {
      setNewClientErrors(validation);
      return;
    }

    setIsCreatingClient(true);
    try {
      const created = await api.createClient({
        companyName: newClientValues.companyName,
        contactPerson: newClientValues.contactPerson,
        mobile: newClientValues.mobile,
        email: newClientValues.email,
        address: newClientValues.address,
        city: newClientValues.city,
        state: newClientValues.state,
        gstin: newClientValues.gstin,
        remarks: newClientValues.remarks,
        status: 'Active',
        assignedTo: currentUser?.id,
      });
      onClientCreated(created);
      setValues((prev) => ({
        ...prev,
        clientId: created.id,
        contactPerson: created.contactPerson,
        contactPhone: created.mobile,
        contactEmail: created.email ?? '',
      }));
      setErrors((prev) => ({
        ...prev,
        clientId: undefined,
        contactPerson: undefined,
        contactPhone: undefined,
        contactEmail: undefined,
      }));
      setShowNewClient(false);
      setNewClientValues(EMPTY_INLINE_CLIENT);
      setNewClientErrors({});
    } catch (err) {
      setNewClientError(
        err instanceof Error ? err.message : 'Unable to create client.'
      );
    } finally {
      setIsCreatingClient(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');

    const payload: LeadFormValues = {
      ...values,
      assignedTo: !canAssign && currentUser ? currentUser.id : values.assignedTo,
    };

    const validationErrors = validateLeadForm(payload);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save project record.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const parsedValue = Number(values.estimatedValue);
  const valuePreview =
    values.estimatedValue.trim() !== '' &&
    !Number.isNaN(parsedValue) &&
    parsedValue >= 0
      ? formatINR(parsedValue)
      : 'Enter expected deal amount in INR';

  const displayLeadCode =
    mode === 'edit' && initialLead ? initialLead.leadCode : nextLeadCode;
  const displayCreatedDate = formatDate(
    mode === 'edit' && initialLead
      ? initialLead.createdAt
      : new Date().toISOString()
  );

  const assignedExecName = useMemo(() => {
    if (!canAssign && currentUser) return currentUser.fullName;
    return (
      executives.find((e) => e.id === values.assignedTo)?.fullName ??
      currentUser?.fullName ??
      ''
    );
  }, [canAssign, currentUser, executives, values.assignedTo]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving || isCreatingClient ? () => {} : onClose}
      title={
        mode === 'create'
          ? 'Create New Project'
          : `Edit Project — ${initialLead?.leadCode ?? ''}`
      }
      description={
        mode === 'create'
          ? 'Capture a new B2B sales inquiry, link or create a client, and assign ownership.'
          : 'Update project contact details, commercial value, priority, status, or assignment.'
      }
      size="xl"
      closeOnBackdrop={!isSaving && !isCreatingClient}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving || isCreatingClient}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="lead-form"
            disabled={isSaving || isCreatingClient}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {isSaving
              ? 'Saving...'
              : mode === 'create'
                ? 'Create Project'
                : 'Save Changes'}
          </button>
        </>
      }
    >
      <form id="lead-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {formError}
          </div>
        )}

        {/* Read-only Lead ID & Created Date */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Project ID"
            value={displayLeadCode}
            disabled
            readOnly
            className="font-mono font-semibold"
            helperText={
              mode === 'create' ? 'Auto-assigned on save' : 'System identifier'
            }
          />
          <FormInput
            label="Created Date"
            value={displayCreatedDate}
            disabled
            readOnly
            className="tabular-nums"
          />
        </div>

        {/* Client selector + inline "+ New Client" */}
        <div className="space-y-3">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <FormSelect
                label="Client"
                required
                placeholder="Select an existing client"
                options={clientOptions}
                value={values.clientId}
                onChange={(e) => handleClientSelect(e.target.value)}
                error={errors.clientId}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setShowNewClient((prev) => !prev);
                setNewClientError('');
                setNewClientErrors({});
              }}
              className="mb-0.5 inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100 whitespace-nowrap shrink-0"
            >
              {showNewClient ? (
                <>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New Client</span>
                </>
              )}
            </button>
          </div>

          {showNewClient && (
            <div
              aria-label="New client inline form"
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    Quick Add Client
                  </h4>
                  <p className="text-xs text-slate-500">
                    Creates a client record and auto-fills contact details below.
                  </p>
                </div>
              </div>

              {newClientError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  {newClientError}
                </div>
              )}

              {hasInlineDuplicates && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <div>
                    {inlineClientDuplicates.mobileMatch && (
                      <p>
                        Mobile{' '}
                        <span className="font-mono font-medium">
                          {newClientValues.mobile}
                        </span>{' '}
                        already belongs to{' '}
                        <span className="font-semibold">
                          {inlineClientDuplicates.mobileMatch.companyName}
                        </span>
                      </p>
                    )}
                    {inlineClientDuplicates.gstinMatch && (
                      <p>
                        GSTIN{' '}
                        <span className="font-mono font-medium">
                          {newClientValues.gstin.toUpperCase()}
                        </span>{' '}
                        already belongs to{' '}
                        <span className="font-semibold">
                          {inlineClientDuplicates.gstinMatch.companyName}
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormInput
                  label="New Client Company Name"
                  required
                  placeholder="e.g., Bharat Hydraulics Pvt. Ltd."
                  value={newClientValues.companyName}
                  onChange={(e) =>
                    handleInlineClientField('companyName', e.target.value)
                  }
                  error={newClientErrors.companyName}
                />
                <FormInput
                  label="New Client Contact Person"
                  required
                  placeholder="e.g., Manoj Joshi"
                  value={newClientValues.contactPerson}
                  onChange={(e) =>
                    handleInlineClientField('contactPerson', e.target.value)
                  }
                  error={newClientErrors.contactPerson}
                />
                <FormInput
                  label="New Client Mobile"
                  type="tel"
                  required
                  maxLength={10}
                  placeholder="10-digit Indian mobile"
                  value={newClientValues.mobile}
                  onChange={(e) =>
                    handleInlineClientField(
                      'mobile',
                      e.target.value.replace(/\D/g, '').slice(0, 10)
                    )
                  }
                  error={newClientErrors.mobile}
                />
                <FormInput
                  label="New Client Email"
                  type="email"
                  placeholder="contact@company.in (optional)"
                  value={newClientValues.email}
                  onChange={(e) =>
                    handleInlineClientField('email', e.target.value)
                  }
                  error={newClientErrors.email}
                />
                <FormInput
                  label="City"
                  placeholder="e.g., Pune"
                  value={newClientValues.city}
                  onChange={(e) =>
                    handleInlineClientField('city', e.target.value)
                  }
                />
                <FormSelect
                  label="State"
                  placeholder="Select Indian state"
                  options={STATE_OPTIONS}
                  value={newClientValues.state}
                  onChange={(e) =>
                    handleInlineClientField('state', e.target.value)
                  }
                />
                <FormInput
                  label="GST Number"
                  maxLength={15}
                  placeholder="15-character GSTIN (optional)"
                  value={newClientValues.gstin}
                  onChange={(e) =>
                    handleInlineClientField('gstin', e.target.value.toUpperCase())
                  }
                  error={newClientErrors.gstin}
                  className="font-mono uppercase"
                  containerClassName="sm:col-span-2"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewClient(false);
                    setNewClientErrors({});
                    setNewClientError('');
                  }}
                  disabled={isCreatingClient}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateInlineClient}
                  disabled={isCreatingClient}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isCreatingClient
                      ? 'Creating Client...'
                      : 'Save & Select Client'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Contact details (auto-filled from client, editable) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormInput
            label="Contact Person"
            required
            placeholder="Auto-filled from client"
            value={values.contactPerson}
            onChange={(e) => handleChange('contactPerson', e.target.value)}
            error={errors.contactPerson}
          />
          <FormInput
            label="Mobile"
            type="tel"
            required
            maxLength={10}
            placeholder="10-digit mobile"
            value={values.contactPhone}
            onChange={(e) =>
              handleChange(
                'contactPhone',
                e.target.value.replace(/\D/g, '').slice(0, 10)
              )
            }
            error={errors.contactPhone}
          />
          <FormInput
            label="Email"
            type="email"
            placeholder="contact@company.in"
            value={values.contactEmail}
            onChange={(e) => handleChange('contactEmail', e.target.value)}
            error={errors.contactEmail}
          />
        </div>

        {/* Requirement & Description */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Product / Service Requirement"
            required
            placeholder="e.g., 11kV VCB Switchgear Panels (4 Bays)"
            value={values.title}
            onChange={(e) => handleChange('title', e.target.value)}
            error={errors.title}
            containerClassName="sm:col-span-2"
          />

          <FormTextarea
            label="Project Description"
            rows={3}
            placeholder="Technical specifications, plant location, delivery timeline, commercial expectations..."
            value={values.requirements}
            onChange={(e) => handleChange('requirements', e.target.value)}
            error={errors.requirements}
            containerClassName="sm:col-span-2"
          />
        </div>

        {/* Commercials, Source, Ownership, Priority & Status */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormSelect
            label="Project Source"
            required
            options={SOURCE_OPTIONS}
            value={values.source}
            onChange={(e) => handleChange('source', e.target.value as LeadSource)}
            error={errors.source}
          />

          <FormInput
            label="Expected Deal Value (₹)"
            type="number"
            min={0}
            step="any"
            required
            placeholder="e.g., 1250000"
            value={values.estimatedValue}
            onChange={(e) => handleChange('estimatedValue', e.target.value)}
            error={errors.estimatedValue}
            className="tabular-nums"
            helperText={valuePreview}
          />

          {canAssign ? (
            <FormSelect
              label="Assigned Sales Executive"
              required
              placeholder="Select executive"
              options={executiveOptions}
              value={values.assignedTo}
              onChange={(e) => handleChange('assignedTo', e.target.value)}
              error={errors.assignedTo}
            />
          ) : (
            <FormInput
              label="Assigned Sales Executive"
              value={assignedExecName}
              disabled
              readOnly
              helperText="Projects you create are automatically assigned to you"
            />
          )}

          <FormSelect
            label="Priority"
            required
            options={PRIORITY_OPTIONS}
            value={values.priority}
            onChange={(e) =>
              handleChange('priority', e.target.value as LeadPriority)
            }
            error={errors.priority}
          />

          <FormSelect
            label="Status"
            required
            options={STATUS_OPTIONS}
            value={values.status}
            onChange={(e) => handleChange('status', e.target.value as LeadStatus)}
            error={errors.status}
            containerClassName={values.status === 'Lost' ? '' : 'sm:col-span-2'}
          />

          {values.status === 'Lost' && (
            <FormTextarea
              label="Lost Reason"
              required
              rows={2}
              placeholder="Specify why this project was lost (e.g., pricing, competitor, project cancelled)..."
              value={values.lostReason}
              onChange={(e) => handleChange('lostReason', e.target.value)}
              error={errors.lostReason}
              containerClassName="sm:col-span-2"
            />
          )}
        </div>
      </form>
    </Modal>
  );
}
