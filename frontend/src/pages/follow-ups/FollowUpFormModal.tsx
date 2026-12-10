import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarPlus } from 'lucide-react';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  Modal,
  type SelectOption,
} from '../../components';
import * as api from '../../services/api';
import type {
  FollowUpStatus,
  FollowUpType,
  Lead,
  LeadStatus,
} from '../../types';
import {
  FOLLOW_UP_STATUSES,
  FOLLOW_UP_TYPES,
  LEAD_STATUSES,
  toDateTimeLocalInput,
  validateFollowUpForm,
  type FollowUpFormErrors,
  type FollowUpFormValues,
} from '../../utils/validators';

export interface FollowUpFormModalProps {
  isOpen: boolean;
  leads: Lead[];
  lockedLead?: Lead | null;
  currentUserName: string;
  onClose: () => void;
  onSaved: (meta: { leadCode: string; autoCreatedNext: boolean }) => Promise<void> | void;
}

const TYPE_OPTIONS: SelectOption[] = FOLLOW_UP_TYPES.map((type) => ({
  value: type,
  label: type,
}));

const STATUS_OPTIONS: SelectOption[] = FOLLOW_UP_STATUSES.map((status) => ({
  value: status,
  label: status,
}));

const LEAD_STATUS_OPTIONS: SelectOption[] = LEAD_STATUSES.map((status) => ({
  value: status,
  label: status,
}));

export function FollowUpFormModal({
  isOpen,
  leads,
  lockedLead = null,
  currentUserName,
  onClose,
  onSaved,
}: FollowUpFormModalProps) {
  const [values, setValues] = useState<FollowUpFormValues>({
    leadId: '',
    scheduledAt: '',
    type: 'Call',
    notes: '',
    meetingRemarks: '',
    clientResponse: '',
    nextFollowUpDate: '',
    status: 'Pending',
    alsoUpdateLeadStatus: false,
    newLeadStatus: '',
    lostReason: '',
  });
  const [errors, setErrors] = useState<FollowUpFormErrors>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initialLead = lockedLead ?? leads[0] ?? null;
    setValues({
      leadId: lockedLead ? lockedLead.id : '',
      scheduledAt: toDateTimeLocalInput(new Date()),
      type: 'Call',
      notes: '',
      meetingRemarks: '',
      clientResponse: '',
      nextFollowUpDate: '',
      status: 'Pending',
      alsoUpdateLeadStatus: false,
      newLeadStatus: initialLead?.status ?? 'Follow-up Required',
      lostReason: '',
    });
    setErrors({});
    setFormError('');
  }, [isOpen, lockedLead, leads]);

  const leadOptions: SelectOption[] = useMemo(
    () =>
      leads.map((l) => ({
        value: l.id,
        label: `${l.leadCode} — ${l.clientName} (${l.contactPerson})`,
      })),
    [leads]
  );

  const selectedLead = useMemo(() => {
    if (lockedLead) return lockedLead;
    return leads.find((l) => l.id === values.leadId) ?? null;
  }, [lockedLead, leads, values.leadId]);

  const handleChange = <K extends keyof FollowUpFormValues>(
    field: K,
    value: FollowUpFormValues[K]
  ) => {
    setValues((prev) => ({
      ...prev,
      [field]: value,
      ...(field === 'newLeadStatus' && value !== 'Lost' ? { lostReason: '' } : {}),
    }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleLeadSelect = (leadId: string) => {
    const found = leads.find((l) => l.id === leadId);
    setValues((prev) => ({
      ...prev,
      leadId,
      newLeadStatus: found?.status ?? prev.newLeadStatus,
    }));
    if (errors.leadId) {
      setErrors((prev) => ({ ...prev, leadId: undefined }));
    }
    if (formError) setFormError('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');

    const validation = validateFollowUpForm(values);
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setIsSaving(true);
    try {
      const created = await api.createFollowUp({
        leadId: values.leadId,
        scheduledAt: values.scheduledAt,
        type: values.type,
        notes: values.notes,
        meetingRemarks: values.meetingRemarks || undefined,
        clientResponse: values.clientResponse || undefined,
        nextFollowUpDate: values.nextFollowUpDate || null,
        status: values.status,
        updateLeadStatusTo:
          values.alsoUpdateLeadStatus && values.newLeadStatus
            ? values.newLeadStatus
            : undefined,
        lostReason:
          values.alsoUpdateLeadStatus && values.newLeadStatus === 'Lost'
            ? values.lostReason
            : undefined,
      });
      await onSaved({
        leadCode: created.leadCode,
        autoCreatedNext: Boolean(values.nextFollowUpDate.trim()),
      });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save follow-up.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const hasNextDate = Boolean(values.nextFollowUpDate.trim());

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title="Add Follow-up"
      description="Log a call, meeting, WhatsApp, email, or site visit and optionally schedule the next follow-up."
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
            form="add-followup-form"
            disabled={isSaving}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save Follow-up'}
          </button>
        </>
      }
    >
      <form
        id="add-followup-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {lockedLead ? (
            <FormInput
              label="Lead"
              required
              value={`${lockedLead.leadCode} — ${lockedLead.clientName}`}
              disabled
              readOnly
              containerClassName="sm:col-span-2"
            />
          ) : (
            <FormSelect
              label="Lead"
              required
              placeholder="Select a lead"
              options={leadOptions}
              value={values.leadId}
              onChange={(e) => handleLeadSelect(e.target.value)}
              error={errors.leadId}
              containerClassName="sm:col-span-2"
            />
          )}

          <FormInput
            label="Follow-up Date & Time"
            type="datetime-local"
            required
            value={values.scheduledAt}
            onChange={(e) => handleChange('scheduledAt', e.target.value)}
            error={errors.scheduledAt}
            className="tabular-nums"
          />

          <FormSelect
            label="Type"
            required
            options={TYPE_OPTIONS}
            value={values.type}
            onChange={(e) => handleChange('type', e.target.value as FollowUpType)}
            error={errors.type}
          />

          <FormTextarea
            label="Conversation / Call Notes"
            required
            rows={3}
            placeholder="Summarize discussion points, pricing queries, or action items..."
            value={values.notes}
            onChange={(e) => handleChange('notes', e.target.value)}
            error={errors.notes}
            containerClassName="sm:col-span-2"
          />

          <FormTextarea
            label="Meeting Remarks"
            rows={2}
            placeholder="Internal observations, attendees, or technical clarifications (optional)"
            value={values.meetingRemarks}
            onChange={(e) => handleChange('meetingRemarks', e.target.value)}
            error={errors.meetingRemarks}
          />

          <FormTextarea
            label="Client Response"
            rows={2}
            placeholder="Client feedback, objections, or next commitment (optional)"
            value={values.clientResponse}
            onChange={(e) => handleChange('clientResponse', e.target.value)}
            error={errors.clientResponse}
          />

          <FormInput
            label="Next Follow-up Date"
            type="datetime-local"
            value={values.nextFollowUpDate}
            onChange={(e) => handleChange('nextFollowUpDate', e.target.value)}
            error={errors.nextFollowUpDate}
            className="tabular-nums"
            helperText="Optional — auto-completes this entry & schedules a new Pending follow-up"
          />

          <FormSelect
            label="Status"
            options={STATUS_OPTIONS}
            value={hasNextDate ? 'Completed' : values.status}
            disabled={hasNextDate}
            onChange={(e) =>
              handleChange('status', e.target.value as FollowUpStatus)
            }
            helperText={
              hasNextDate
                ? 'Automatically marked Completed because a Next Follow-up Date is set'
                : undefined
            }
          />
        </div>

        {hasNextDate && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-xs text-brand-900"
          >
            <CalendarPlus
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-700"
              aria-hidden="true"
            />
            <p>
              Saving will mark this follow-up as{' '}
              <span className="font-semibold">Completed</span> and automatically
              create a new <span className="font-semibold">Pending</span>{' '}
              follow-up for the selected Next Follow-up Date.
            </p>
          </div>
        )}

        {/* Optional: Also update lead status */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={values.alsoUpdateLeadStatus}
              onChange={(e) => {
                const checked = e.target.checked;
                setValues((prev) => ({
                  ...prev,
                  alsoUpdateLeadStatus: checked,
                  newLeadStatus:
                    prev.newLeadStatus || selectedLead?.status || 'Follow-up Required',
                }));
              }}
              className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-700"
            />
            <span>Also update lead status</span>
            {selectedLead && (
              <span className="text-xs font-normal text-slate-500">
                (Current: {selectedLead.status})
              </span>
            )}
          </label>

          {values.alsoUpdateLeadStatus && (
            <div className="grid grid-cols-1 gap-3 pt-1">
              <FormSelect
                label="New Lead Status"
                required
                options={LEAD_STATUS_OPTIONS}
                value={values.newLeadStatus}
                onChange={(e) =>
                  handleChange('newLeadStatus', e.target.value as LeadStatus)
                }
                error={errors.newLeadStatus}
              />

              {values.newLeadStatus === 'Lost' && (
                <FormTextarea
                  label="Lost Reason"
                  required
                  rows={2}
                  placeholder="Provide the reason for marking this lead as Lost..."
                  value={values.lostReason}
                  onChange={(e) => handleChange('lostReason', e.target.value)}
                  error={errors.lostReason}
                />
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-500">
          <span>
            Created By:{' '}
            <strong className="font-medium text-slate-700">
              {currentUserName}
            </strong>
          </span>
          {selectedLead && (
            <span className="font-mono text-slate-600">
              {selectedLead.leadCode}
            </span>
          )}
        </div>
      </form>
    </Modal>
  );
}
