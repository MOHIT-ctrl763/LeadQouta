import type {
  FollowUpStatus,
  FollowUpType,
  LeadPriority,
  LeadSource,
  LeadStatus,
  QuotationRequestStatus,
  UserRole,
  UserStatus,
} from '../types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

/**
 * Validates a 10-digit Indian mobile number (starts with 6, 7, 8, or 9).
 */
export function isValidIndianMobile(mobile: string): boolean {
  const cleaned = mobile.trim();
  return INDIAN_MOBILE_REGEX.test(cleaned);
}

export function isValidGstin(gstin: string): boolean {
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
}

export function isValidIfsc(ifsc: string): boolean {
  return IFSC_REGEX.test(ifsc.trim().toUpperCase());
}

export interface UserFormValues {
  fullName: string;
  email: string;
  mobile: string;
  department: string;
  designation: string;
  role: UserRole;
  managerId: string;
  status: UserStatus;
  password: string;
}

export type UserFormErrors = Partial<Record<keyof UserFormValues, string>>;

export interface ValidateUserOptions {
  mode: 'create' | 'edit';
  existingEmails: string[];
  originalEmail?: string;
}

export function validateUserForm(
  values: UserFormValues,
  options: ValidateUserOptions
): UserFormErrors {
  const errors: UserFormErrors = {};

  if (!values.fullName.trim()) {
    errors.fullName = 'Full name is required.';
  } else if (values.fullName.trim().length < 2) {
    errors.fullName = 'Full name must be at least 2 characters.';
  }

  const normalizedEmail = values.email.trim().toLowerCase();
  if (!normalizedEmail) {
    errors.email = 'Email address is required.';
  } else if (!isValidEmail(normalizedEmail)) {
    errors.email = 'Please enter a valid email address.';
  } else {
    const originalLower = options.originalEmail?.trim().toLowerCase();
    const isDuplicate = options.existingEmails.some(
      (e) =>
        e.trim().toLowerCase() === normalizedEmail &&
        normalizedEmail !== originalLower
    );
    if (isDuplicate) {
      errors.email = 'A user with this email address already exists.';
    }
  }

  if (!values.mobile.trim()) {
    errors.mobile = 'Mobile number is required.';
  } else if (!isValidIndianMobile(values.mobile)) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number (starts with 6–9).';
  }

  if (!values.department.trim()) {
    errors.department = 'Department is required.';
  }

  if (!values.designation.trim()) {
    errors.designation = 'Designation is required.';
  }

  if (!values.role) {
    errors.role = 'Role is required.';
  }

  if (values.role === 'SALES_EXECUTIVE' && !values.managerId) {
    errors.managerId = 'Please select a Reporting Manager for Sales Executive.';
  }

  if (options.mode === 'create') {
    if (!values.password) {
      errors.password = 'Password is required.';
    } else if (values.password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }
  }

  return errors;
}

export interface PasswordChangeErrors {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

export function validatePasswordChange(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): PasswordChangeErrors {
  const errors: PasswordChangeErrors = {};

  if (!currentPassword) {
    errors.currentPassword = 'Current password is required.';
  }

  if (!newPassword) {
    errors.newPassword = 'New password is required.';
  } else if (newPassword.length < 8) {
    errors.newPassword = 'New password must be at least 8 characters.';
  } else if (currentPassword && newPassword === currentPassword) {
    errors.newPassword = 'New password must be different from your current password.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Please confirm your new password.';
  } else if (newPassword !== confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}

export interface ResetPasswordErrors {
  newPassword?: string;
  confirmPassword?: string;
}

export function validateAdminResetPassword(
  newPassword: string,
  confirmPassword: string
): ResetPasswordErrors {
  const errors: ResetPasswordErrors = {};

  if (!newPassword) {
    errors.newPassword = 'New password is required.';
  } else if (newPassword.length < 8) {
    errors.newPassword = 'Password must be at least 8 characters.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Please confirm the new password.';
  } else if (newPassword !== confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return errors;
}

export interface ProfileEditErrors {
  fullName?: string;
  mobile?: string;
}

export function validateProfileEdit(
  fullName: string,
  mobile: string
): ProfileEditErrors {
  const errors: ProfileEditErrors = {};

  if (!fullName.trim()) {
    errors.fullName = 'Full name is required.';
  } else if (fullName.trim().length < 2) {
    errors.fullName = 'Full name must be at least 2 characters.';
  }

  if (!mobile.trim()) {
    errors.mobile = 'Mobile number is required.';
  } else if (!isValidIndianMobile(mobile)) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number (starts with 6–9).';
  }

  return errors;
}

export interface ClientFormValues {
  companyName: string;
  contactPerson: string;
  mobile: string;
  email: string;
  address: string;
  city: string;
  state: string;
  gstin: string;
  remarks: string;
}

export type ClientFormErrors = Partial<Record<keyof ClientFormValues, string>>;

export function validateClientForm(values: ClientFormValues): ClientFormErrors {
  const errors: ClientFormErrors = {};

  if (!values.companyName.trim()) {
    errors.companyName = 'Company name is required.';
  } else if (values.companyName.trim().length < 2) {
    errors.companyName = 'Company name must be at least 2 characters.';
  }

  if (!values.contactPerson.trim()) {
    errors.contactPerson = 'Contact person is required.';
  } else if (values.contactPerson.trim().length < 2) {
    errors.contactPerson = 'Contact person must be at least 2 characters.';
  }

  if (!values.mobile.trim()) {
    errors.mobile = 'Mobile number is required.';
  } else if (!isValidIndianMobile(values.mobile)) {
    errors.mobile = 'Enter a valid 10-digit Indian mobile number (starts with 6–9).';
  }

  if (values.email.trim() && !isValidEmail(values.email)) {
    errors.email = 'Please enter a valid email address.';
  }

  if (values.gstin.trim() && !isValidGstin(values.gstin)) {
    errors.gstin = 'Enter a valid 15-character GSTIN (e.g., 27AAACK7123M1Z9).';
  }

  return errors;
}

export interface ClientDuplicateMatch {
  id: string;
  companyName: string;
  mobile: string;
  gstin?: string;
}

export interface ClientDuplicateWarnings {
  mobileMatch?: ClientDuplicateMatch;
  gstinMatch?: ClientDuplicateMatch;
}

export function findClientDuplicates(
  values: Pick<ClientFormValues, 'mobile' | 'gstin'>,
  existingClients: ClientDuplicateMatch[],
  excludeClientId?: string
): ClientDuplicateWarnings {
  const warnings: ClientDuplicateWarnings = {};
  const cleanedMobile = values.mobile.trim();
  const cleanedGstin = values.gstin.trim().toUpperCase();

  if (cleanedMobile.length === 10) {
    warnings.mobileMatch = existingClients.find(
      (c) => c.id !== excludeClientId && c.mobile.trim() === cleanedMobile
    );
  }

  if (cleanedGstin.length === 15) {
    warnings.gstinMatch = existingClients.find(
      (c) =>
        c.id !== excludeClientId &&
        (c.gstin ?? '').trim().toUpperCase() === cleanedGstin
    );
  }

  return warnings;
}

export const LEAD_STATUSES: readonly LeadStatus[] = [
  'New',
  'Contacted',
  'Interested',
  'Follow-up Required',
  'Quotation Requested',
  'Quotation Sent',
  'Negotiation',
  'Won',
  'Lost',
] as const;

export const LEAD_PRIORITIES: readonly LeadPriority[] = [
  'Low',
  'Medium',
  'High',
] as const;

export const LEAD_SOURCES: readonly LeadSource[] = [
  'Website',
  'Phone Call',
  'Walk-in',
  'Reference',
  'Social Media',
  'Exhibition',
  'Other',
] as const;

export interface LeadFormValues {
  clientId: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  source: LeadSource;
  title: string;
  requirements: string;
  assignedTo: string;
  estimatedValue: string;
  priority: LeadPriority;
  status: LeadStatus;
  lostReason: string;
}

export type LeadFormErrors = Partial<Record<keyof LeadFormValues, string>>;

export function validateLeadForm(values: LeadFormValues): LeadFormErrors {
  const errors: LeadFormErrors = {};

  if (!values.clientId) {
    errors.clientId = 'Please select a client or create a new one.';
  }

  if (!values.contactPerson.trim()) {
    errors.contactPerson = 'Contact person is required.';
  } else if (values.contactPerson.trim().length < 2) {
    errors.contactPerson = 'Contact person must be at least 2 characters.';
  }

  if (!values.contactPhone.trim()) {
    errors.contactPhone = 'Mobile number is required.';
  } else if (!isValidIndianMobile(values.contactPhone)) {
    errors.contactPhone =
      'Enter a valid 10-digit Indian mobile number (starts with 6–9).';
  }

  if (values.contactEmail.trim() && !isValidEmail(values.contactEmail)) {
    errors.contactEmail = 'Please enter a valid email address.';
  }

  if (!values.source) {
    errors.source = 'Lead source is required.';
  }

  if (!values.title.trim()) {
    errors.title = 'Product or service requirement is required.';
  } else if (values.title.trim().length < 3) {
    errors.title = 'Requirement must be at least 3 characters.';
  }

  if (!values.assignedTo) {
    errors.assignedTo = 'Please assign a sales executive.';
  }

  const numericValue = Number(values.estimatedValue);
  if (values.estimatedValue.trim() === '' || Number.isNaN(numericValue)) {
    errors.estimatedValue = 'Enter a valid expected deal value.';
  } else if (numericValue < 0) {
    errors.estimatedValue = 'Expected deal value cannot be negative.';
  }

  if (!values.priority) {
    errors.priority = 'Priority is required.';
  }

  if (!values.status) {
    errors.status = 'Status is required.';
  }

  if (values.status === 'Lost' && !values.lostReason.trim()) {
    errors.lostReason = 'Please provide a reason for marking this lead as Lost.';
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Follow-up Constants, Buckets & Validators
// ---------------------------------------------------------------------------

export const FOLLOW_UP_TYPES: readonly FollowUpType[] = [
  'Call',
  'Meeting',
  'WhatsApp',
  'Email',
  'Visit',
] as const;

export const FOLLOW_UP_STATUSES: readonly FollowUpStatus[] = [
  'Pending',
  'Completed',
  'Cancelled',
] as const;

export type FollowUpBucket =
  | 'today'
  | 'overdue'
  | 'upcoming'
  | 'completed'
  | 'cancelled';

/**
 * Returns local calendar date formatted as YYYY-MM-DD for deterministic day comparisons.
 */
export function toLocalDateKey(input: string | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats an ISO string or Date for <input type="datetime-local" /> (YYYY-MM-DDTHH:mm).
 */
export function toDateTimeLocalInput(input: string | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const dayKey = toLocalDateKey(date);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${dayKey}T${hours}:${minutes}`;
}

export function isFollowUpOverdue(
  followUp: { status: FollowUpStatus; scheduledAt: string },
  todayKey: string = toLocalDateKey(new Date())
): boolean {
  if (followUp.status !== 'Pending') return false;
  const scheduledKey = toLocalDateKey(followUp.scheduledAt);
  if (!scheduledKey || !todayKey) return false;
  return scheduledKey < todayKey;
}

export function classifyFollowUpBucket(
  followUp: { status: FollowUpStatus; scheduledAt: string },
  todayKey: string = toLocalDateKey(new Date())
): FollowUpBucket {
  if (followUp.status === 'Completed') return 'completed';
  if (followUp.status === 'Cancelled') return 'cancelled';
  const scheduledKey = toLocalDateKey(followUp.scheduledAt);
  if (!scheduledKey) return 'upcoming';
  if (scheduledKey < todayKey) return 'overdue';
  if (scheduledKey === todayKey) return 'today';
  return 'upcoming';
}

export interface FollowUpFormValues {
  leadId: string;
  scheduledAt: string;
  type: FollowUpType;
  notes: string;
  meetingRemarks: string;
  clientResponse: string;
  nextFollowUpDate: string;
  status: FollowUpStatus;
  alsoUpdateLeadStatus: boolean;
  newLeadStatus: LeadStatus | '';
  lostReason: string;
}

export type FollowUpFormErrors = Partial<Record<keyof FollowUpFormValues, string>>;

export function validateFollowUpForm(
  values: FollowUpFormValues
): FollowUpFormErrors {
  const errors: FollowUpFormErrors = {};

  if (!values.leadId) {
    errors.leadId = 'Please select a lead.';
  }

  if (!values.scheduledAt.trim()) {
    errors.scheduledAt = 'Follow-up date and time are required.';
  } else if (Number.isNaN(new Date(values.scheduledAt).getTime())) {
    errors.scheduledAt = 'Enter a valid follow-up date and time.';
  }

  if (!values.type) {
    errors.type = 'Follow-up type is required.';
  }

  if (!values.notes.trim()) {
    errors.notes = 'Conversation or call notes are required.';
  }

  if (
    values.nextFollowUpDate.trim() &&
    Number.isNaN(new Date(values.nextFollowUpDate).getTime())
  ) {
    errors.nextFollowUpDate = 'Enter a valid next follow-up date.';
  }

  if (values.alsoUpdateLeadStatus) {
    if (!values.newLeadStatus) {
      errors.newLeadStatus = 'Select the new lead status.';
    } else if (values.newLeadStatus === 'Lost' && !values.lostReason.trim()) {
      errors.lostReason = 'Provide a Lost Reason when marking the lead as Lost.';
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Quotation Request Constants, Workflow & Validators
// ---------------------------------------------------------------------------

export const QUOTATION_REQUEST_STATUSES: readonly QuotationRequestStatus[] = [
  'Draft',
  'Submitted',
  'Under Review',
  'Clarification Required',
  'In Progress',
  'Quotation Prepared',
] as const;

export const QUOTATION_REQUEST_UNITS: readonly string[] = [
  'Nos',
  'Set',
  'Lot',
  'Unit',
  'Bay',
  'Panel',
  'Kg',
  'Mtr',
  'Pair',
  'Box',
  'Job',
] as const;

export interface QuotationRequestItemFormRow {
  id: string;
  productName: string;
  specification: string;
  quantity: string;
  unit: string;
  description: string;
}

export interface QuotationRequestFormValues {
  clientRequirements: string;
  items: QuotationRequestItemFormRow[];
  specialInstructions: string;
  requiredByDate: string;
}

export interface QuotationRequestItemError {
  productName?: string;
  quantity?: string;
}

export interface QuotationRequestFormErrors {
  clientRequirements?: string;
  requiredByDate?: string;
  items?: string;
  itemErrors?: Record<string, QuotationRequestItemError>;
}

export function canEditQuotationRequest(status: QuotationRequestStatus): boolean {
  return status === 'Draft' || status === 'Clarification Required';
}

export function isQuotationRequestTransitionAllowed(
  fromStatus: QuotationRequestStatus,
  toStatus: QuotationRequestStatus,
  role: UserRole
): boolean {
  const isSales =
    role === 'SALES_EXECUTIVE' ||
    role === 'SALES_MANAGER' ||
    role === 'SUPER_ADMIN';
  const isQuotationTeam =
    role === 'QUOTATION_EXECUTIVE' || role === 'SUPER_ADMIN';

  if (fromStatus === 'Draft' && toStatus === 'Submitted') {
    return isSales;
  }
  if (fromStatus === 'Clarification Required' && toStatus === 'Submitted') {
    return isSales;
  }
  if (fromStatus === 'Submitted' && toStatus === 'Under Review') {
    return isQuotationTeam;
  }
  if (fromStatus === 'Under Review' && toStatus === 'Clarification Required') {
    return isQuotationTeam;
  }
  if (fromStatus === 'Under Review' && toStatus === 'In Progress') {
    return isQuotationTeam;
  }
  if (fromStatus === 'In Progress' && toStatus === 'Quotation Prepared') {
    return isQuotationTeam;
  }
  return false;
}

export function validateQuotationRequestForm(
  values: QuotationRequestFormValues
): QuotationRequestFormErrors {
  const errors: QuotationRequestFormErrors = {};

  if (!values.clientRequirements.trim()) {
    errors.clientRequirements = 'Client requirements are required.';
  } else if (values.clientRequirements.trim().length < 5) {
    errors.clientRequirements =
      'Please provide at least 5 characters describing the client requirements.';
  }

  if (!values.items || values.items.length === 0) {
    errors.items = 'Add at least one product or service item.';
  } else {
    const itemErrors: Record<string, QuotationRequestItemError> = {};
    for (const row of values.items) {
      const rowErr: QuotationRequestItemError = {};
      if (!row.productName.trim()) {
        rowErr.productName = 'Product / Service name is required.';
      }
      const qty = Number(row.quantity);
      if (row.quantity.trim() === '' || Number.isNaN(qty) || qty <= 0) {
        rowErr.quantity = 'Enter a quantity greater than 0.';
      }
      if (Object.keys(rowErr).length > 0) {
        itemErrors[row.id] = rowErr;
      }
    }
    if (Object.keys(itemErrors).length > 0) {
      errors.itemErrors = itemErrors;
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Quotation Form Validators (Stage 7)
// ---------------------------------------------------------------------------

export interface QuotationItemFormRow {
  id: string;
  productName: string;
  description: string;
  hsnSacCode: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountPercent: string;
  gstPercent: string;
}

export interface QuotationFormValues {
  quotationDate: string;
  validityDays: string;
  items: QuotationItemFormRow[];
  paymentTerms: string;
  deliveryTerms: string;
  termsAndConditions: string;
  internalNotes: string;
}

export interface QuotationItemError {
  productName?: string;
  quantity?: string;
  unitPrice?: string;
  discountPercent?: string;
}

export interface QuotationFormErrors {
  quotationDate?: string;
  validityDays?: string;
  items?: string;
  itemErrors?: Record<string, QuotationItemError>;
}

export function validateQuotationForm(
  values: QuotationFormValues
): QuotationFormErrors {
  const errors: QuotationFormErrors = {};

  if (!values.quotationDate.trim()) {
    errors.quotationDate = 'Quotation date is required.';
  }

  const validityNum = Number(values.validityDays);
  if (
    values.validityDays.trim() === '' ||
    Number.isNaN(validityNum) ||
    !Number.isInteger(validityNum) ||
    validityNum < 1 ||
    validityNum > 365
  ) {
    errors.validityDays = 'Enter validity between 1 and 365 days.';
  }

  if (!values.items || values.items.length === 0) {
    errors.items = 'Add at least one line item.';
  } else {
    const itemErrors: Record<string, QuotationItemError> = {};
    for (const row of values.items) {
      const rowErr: QuotationItemError = {};
      if (!row.productName.trim()) {
        rowErr.productName = 'Product / Service name is required.';
      }
      const qty = Number(row.quantity);
      if (row.quantity.trim() === '' || Number.isNaN(qty) || qty <= 0) {
        rowErr.quantity = 'Qty > 0 required.';
      }
      const price = Number(row.unitPrice);
      if (row.unitPrice.trim() === '' || Number.isNaN(price) || price <= 0) {
        rowErr.unitPrice = 'Unit price > 0 required.';
      }
      const disc = row.discountPercent.trim() === '' ? 0 : Number(row.discountPercent);
      if (Number.isNaN(disc) || disc < 0 || disc > 100) {
        rowErr.discountPercent = '0–100% only.';
      }
      if (Object.keys(rowErr).length > 0) {
        itemErrors[row.id] = rowErr;
      }
    }
    if (Object.keys(itemErrors).length > 0) {
      errors.itemErrors = itemErrors;
    }
  }

  return errors;
}

