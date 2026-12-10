import { useEffect, useState, type FormEvent } from 'react';
import { CalendarPlus } from 'lucide-react';
import {
  FormInput,
  FormSelect,
  FormTextarea,
  Modal,
  type SelectOption,
} from '../../components';
import * as api from '../../services/api';
import type { FollowUp, FollowUpType, Lead, LeadStatus } from '../../types';
import { formatDateTime } from '../../utils/formatters';
import {
  FOLLOW_UP_TYPES,
  LEAD_STATUSES,
  toDateTimeLocalInput,
} from '../../utils/validators';

const TYPE_OPTIONS: SelectOption[] = FOLLOW_UP_TYPES.map((type) => ({
  value: type,
  label: type,
}));

const LEAD_STATUS_OPTIONS: SelectOption[] = LEAD_STATUSES.map((status) => ({
  value: status,
  label: status,
}));

// ---------------------------------------------------------------------------
// Mark Completed Modal
// ---------------------------------------------------------------------------

export interface CompleteFollowUpModalProps {
  followUp: FollowUp | null;
  lead?: Lead | null;
  onClose: () => void;
  onCompleted: (meta: { autoCreatedNext: boolean }) => Promise<void> | void;
}

export function CompleteFollowUpModal({
  followUp,
  lead,
  onClose,
  onCompleted,
}: CompleteFollowUpModalProps) {
  const [notes, setNotes] = useState('');
  const [meetingRemarks, setMeetingRemarks] = useState('');
  const [clientResponse, setClientResponse] = useState('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [alsoUpdateLeadStatus, setAlsoUpdateLeadStatus] = useState(false);
  const [newLeadStatus, setNewLeadStatus] = useState<LeadStatus>('Contacted');
  const [lostReason, setLostReason] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!followUp) return;
    setNotes(followUp.notes ?? '');
    setMeetingRemarks(followUp.meetingRemarks ?? '');
    setClientResponse(followUp.clientResponse ?? '');
    setNextFollowUpDate('');
    setAlsoUpdateLeadStatus(false);
    setNewLeadStatus(lead?.status ?? 'Follow-up Required');
    setLostReason('');
    setError('');
  }, [followUp, lead]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!followUp) return;
    setError('');

    if (!notes.trim()) {
      setError('Please enter conversation or call notes before marking completed.');
      return;
    }
    if (alsoUpdateLeadStatus && newLeadStatus === 'Lost' && !lostReason.trim()) {
      setError('Please enter a Lost Reason when marking the lead as Lost.');
      return;
    }

    setIsSaving(true);
    try {
      await api.completeFollowUp(followUp.id, {
        notes,
        meetingRemarks,
        clientResponse,
        nextFollowUpDate: nextFollowUpDate || null,
        updateLeadStatusTo: alsoUpdateLeadStatus ? newLeadStatus : undefined,
        lostReason:
          alsoUpdateLeadStatus && newLeadStatus === 'Lost'
            ? lostReason
            : undefined,
      });
      await onCompleted({ autoCreatedNext: Boolean(nextFollowUpDate.trim()) });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to mark follow-up completed.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(followUp)}
      onClose={isSaving ? () => {} : onClose}
      title={`Mark Follow-up Completed — ${followUp?.leadCode ?? ''}`}
      description="Record the conversation outcome. Optionally schedule the next follow-up or update lead status."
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
            form="complete-followup-form"
            disabled={isSaving}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Mark Completed'}
          </button>
        </>
      }
    >
      <form
        id="complete-followup-form"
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

        {followUp && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <span>
              <strong className="font-semibold text-slate-900">
                {followUp.type}
              </strong>{' '}
              for{' '}
              <span className="font-mono font-semibold text-brand-700">
                {followUp.leadCode}
              </span>
              {lead ? ` — ${lead.clientName}` : ''}
            </span>
            <span className="tabular-nums">
              Scheduled: {formatDateTime(followUp.scheduledAt)}
            </span>
          </div>
        )}

        <FormTextarea
          label="Conversation / Call Notes"
          required
          rows={3}
          placeholder="Document the conversation outcome and key decisions..."
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            if (error) setError('');
          }}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormTextarea
            label="Meeting Remarks"
            rows={2}
            placeholder="Internal notes or technical observations (optional)"
            value={meetingRemarks}
            onChange={(e) => setMeetingRemarks(e.target.value)}
          />

          <FormTextarea
            label="Client Response"
            rows={2}
            placeholder="Client reaction, questions, or commitment (optional)"
            value={clientResponse}
            onChange={(e) => setClientResponse(e.target.value)}
          />
        </div>

        <FormInput
          label="Next Follow-up Date (Optional)"
          type="datetime-local"
          value={nextFollowUpDate}
          onChange={(e) => setNextFollowUpDate(e.target.value)}
          className="tabular-nums"
          helperText="If set, a new Pending follow-up will be created automatically for this date"
        />

        {nextFollowUpDate.trim() && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs text-brand-900"
          >
            <CalendarPlus
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700"
              aria-hidden="true"
            />
            <span>
              A new Pending follow-up will be automatically scheduled for the
              chosen Next Follow-up Date.
            </span>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={alsoUpdateLeadStatus}
              onChange={(e) => setAlsoUpdateLeadStatus(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-700"
            />
            <span>Also update lead status</span>
            {lead && (
              <span className="text-xs font-normal text-slate-500">
                (Current: {lead.status})
              </span>
            )}
          </label>

          {alsoUpdateLeadStatus && (
            <div className="space-y-3 pt-1">
              <FormSelect
                label="New Lead Status"
                required
                options={LEAD_STATUS_OPTIONS}
                value={newLeadStatus}
                onChange={(e) => {
                  const val = e.target.value as LeadStatus;
                  setNewLeadStatus(val);
                  if (val !== 'Lost') setLostReason('');
                }}
              />
              {newLeadStatus === 'Lost' && (
                <FormTextarea
                  label="Lost Reason"
                  required
                  rows={2}
                  placeholder="Provide the reason for marking this lead as Lost..."
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                />
              )}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Reschedule Follow-up Modal
// ---------------------------------------------------------------------------

export interface RescheduleFollowUpModalProps {
  followUp: FollowUp | null;
  lead?: Lead | null;
  onClose: () => void;
  onRescheduled: () => Promise<void> | void;
}

export function RescheduleFollowUpModal({
  followUp,
  lead,
  onClose,
  onRescheduled,
}: RescheduleFollowUpModalProps) {
  const [newScheduledAt, setNewScheduledAt] = useState('');
  const [type, setType] = useState<FollowUpType>('Call');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!followUp) return;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(11, 0, 0, 0);
    setNewScheduledAt(toDateTimeLocalInput(tomorrow));
    setType(followUp.type);
    setNotes(followUp.notes ?? '');
    setError('');
  }, [followUp]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!followUp) return;
    setError('');

    if (!newScheduledAt.trim()) {
      setError('Please select a new follow-up date and time.');
      return;
    }

    setIsSaving(true);
    try {
      await api.rescheduleFollowUp(followUp.id, newScheduledAt, {
        type,
        notes,
      });
      await onRescheduled();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reschedule follow-up.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(followUp)}
      onClose={isSaving ? () => {} : onClose}
      title={`Reschedule Follow-up — ${followUp?.leadCode ?? ''}`}
      description="Choose a new scheduled date and time for this follow-up."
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
            form="reschedule-followup-form"
            disabled={isSaving}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
          >
            {isSaving ? 'Rescheduling...' : 'Save New Schedule'}
          </button>
        </>
      }
    >
      <form
        id="reschedule-followup-form"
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

        {followUp && (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <span>
              <span className="font-mono font-semibold text-brand-700">
                {followUp.leadCode}
              </span>
              {lead ? ` — ${lead.clientName}` : ''}
            </span>
            <span className="tabular-nums">
              Current: {formatDateTime(followUp.scheduledAt)}
            </span>
          </div>
        )}

        <FormInput
          label="New Follow-up Date & Time"
          type="datetime-local"
          required
          value={newScheduledAt}
          onChange={(e) => {
            setNewScheduledAt(e.target.value);
            if (error) setError('');
          }}
          className="tabular-nums"
        />

        <FormSelect
          label="Type"
          options={TYPE_OPTIONS}
          value={type}
          onChange={(e) => setType(e.target.value as FollowUpType)}
        />

        <FormTextarea
          label="Notes"
          rows={3}
          placeholder="Optional note or reason for rescheduling..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </form>
    </Modal>
  );
}
