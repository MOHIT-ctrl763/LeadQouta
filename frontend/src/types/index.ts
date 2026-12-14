/**
 * LeadQuote — Core Domain Types & Interfaces
 *
 * All entities extend BaseEntity (id, createdAt, updatedAt, createdBy).
 * All statuses and roles use strict string-union types.
 */

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

// ---------------------------------------------------------------------------
// Roles, Modules & Actions
// ---------------------------------------------------------------------------

export type UserRole =
  | 'SUPER_ADMIN'
  | 'SALES_MANAGER'
  | 'SALES_EXECUTIVE'
  | 'QUOTATION_EXECUTIVE'
  | 'SENIOR_MANAGER'
  | 'UPPER_MANAGER';

export type AppModule =
  | 'dashboard'
  | 'users'
  | 'clients'
  | 'leads'
  | 'follow-ups'
  | 'quotation-requests'
  | 'quotations'
  | 'approvals'
  | 'negotiations'
  | 'reports'
  | 'settings'
  | 'profile';

export type ModuleAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'export'
  | 'assign';

export type CodePrefix = 'LEAD' | 'QR' | 'QT' | 'CLT';

// ---------------------------------------------------------------------------
// Entity Status String Unions
// ---------------------------------------------------------------------------

export type UserStatus = 'Active' | 'Inactive';

export type ClientStatus = 'Active' | 'Inactive' | 'Prospect';

export type LeadStatus =
  | 'New'
  | 'Contacted'
  | 'Interested'
  | 'Follow-up Required'
  | 'Quotation Requested'
  | 'Quotation Sent'
  | 'Negotiation'
  | 'Won'
  | 'Lost';

export type LeadPriority = 'Low' | 'Medium' | 'High';

export type LeadSource =
  | 'Website'
  | 'Phone Call'
  | 'Walk-in'
  | 'Reference'
  | 'Social Media'
  | 'Exhibition'
  | 'Other';

export type FollowUpType = 'Call' | 'Meeting' | 'WhatsApp' | 'Email' | 'Visit';

export type FollowUpStatus = 'Pending' | 'Completed' | 'Cancelled';

export type QuotationRequestStatus =
  | 'Draft'
  | 'Submitted'
  | 'Under Review'
  | 'Clarification Required'
  | 'In Progress'
  | 'Quotation Prepared';

export type QuotationStatus =
  | 'Draft'
  | 'Pending Level 1 Approval'
  | 'Pending Level 2 Approval'
  | 'Rejected'
  | 'Changes Requested'
  | 'Approved'
  | 'Shared with Client'
  | 'Negotiation'
  | 'Accepted'
  | 'Rejected by Client'
  | 'Superseded';

export type ApprovalStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Changes Requested';

export type ApprovalAction =
  | 'Submitted'
  | 'Approved'
  | 'Rejected'
  | 'Changes Requested';

export type ApprovalLevelNumber = 1 | 2;

export type ApprovalLevel =
  | 'SALES_MANAGER'
  | 'SENIOR_MANAGER'
  | 'UPPER_MANAGER';

export type SharingChannel =
  | 'Email'
  | 'WhatsApp'
  | 'Hand Delivery'
  | 'Courier'
  | 'Other';

export type DiscountInputType = 'percent' | 'amount';

export type NegotiationStatus =
  | 'Ongoing'
  | 'Awaiting Client'
  | 'Revision Needed'
  | 'Agreed'
  | 'Closed';

export type ActivityEntityType =
  | 'User'
  | 'CompanySettings'
  | 'Client'
  | 'Lead'
  | 'FollowUp'
  | 'QuotationRequest'
  | 'Quotation'
  | 'QuotationItem'
  | 'ApprovalRecord'
  | 'NegotiationRecord'
  | 'Auth';

export type AnyEntityStatus =
  | UserStatus
  | ClientStatus
  | LeadStatus
  | LeadPriority
  | FollowUpStatus
  | QuotationRequestStatus
  | QuotationStatus
  | ApprovalStatus
  | NegotiationStatus;

// ---------------------------------------------------------------------------
// Core Entities
// ---------------------------------------------------------------------------

export interface User extends BaseEntity {
  fullName: string;
  email: string;
  mobile: string;
  department: string;
  designation: string;
  role: UserRole;
  managerId?: string | null;
  status: UserStatus;
  password: string;
}

export type AuthUser = Omit<User, 'password'>;

export interface CompanySettings extends BaseEntity {
  companyName: string;
  legalName: string;
  gstin: string;
  pan: string;
  cin?: string;
  address: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  website?: string;
  defaultGstPercent: number;
  quotationValidityDays: number;
  defaultPaymentTerms: string;
  defaultDeliveryTerms: string;
  defaultTermsAndConditions: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  logoUrl?: string;
}

export interface Client extends BaseEntity {
  clientCode: string;
  companyName: string;
  contactPerson: string;
  designation?: string;
  email: string;
  mobile: string;
  alternatePhone?: string;
  gstin?: string;
  pan?: string;
  industry?: string;
  address: string;
  city: string;
  state: string;
  pincode?: string;
  creditLimit?: number;
  paymentTerms?: string;
  remarks?: string;
  status: ClientStatus;
  assignedTo?: string;
}

export interface Lead extends BaseEntity {
  leadCode: string;
  title: string;
  clientId: string;
  clientName: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
  source: LeadSource;
  status: LeadStatus;
  priority: LeadPriority;
  estimatedValue: number;
  expectedCloseDate: string;
  assignedTo: string;
  managerId?: string;
  requirements: string;
  remarks?: string;
  lostReason?: string;
}

export interface FollowUp extends BaseEntity {
  leadId: string;
  leadCode: string;
  clientId: string;
  type: FollowUpType;
  status: FollowUpStatus;
  scheduledAt: string;
  completedAt?: string | null;
  assignedTo: string;
  notes: string;
  meetingRemarks?: string;
  clientResponse?: string;
  outcome?: string;
  nextFollowUpDate?: string | null;
}

export interface QuotationRequestItem {
  id: string;
  productName: string;
  specification: string;
  quantity: number;
  unit: string;
  description: string;
}

export interface QuotationRequestClarification {
  id: string;
  message: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  kind: 'question' | 'reply';
  createdAt: string;
}

export interface QuotationRequestStatusEntry {
  id: string;
  fromStatus: QuotationRequestStatus | null;
  toStatus: QuotationRequestStatus;
  changedBy: string;
  changedByName: string;
  changedByRole: UserRole;
  remarks?: string;
  timestamp: string;
}

export interface QuotationRequest extends BaseEntity {
  requestCode: string;
  leadId: string;
  leadCode: string;
  clientId: string;
  clientName: string;
  requestedBy: string;
  assignedTo?: string;
  priority?: LeadPriority;
  status: QuotationRequestStatus;
  clientRequirements: string;
  items: QuotationRequestItem[];
  specialInstructions?: string;
  requiredByDate: string;
  clarifications: QuotationRequestClarification[];
  statusHistory: QuotationRequestStatusEntry[];
  // Legacy optional fields retained for backward compatibility
  technicalSpecifications?: string;
  deliveryLocation?: string;
  estimatedBudget?: number;
}

export interface QuotationItem extends BaseEntity {
  quotationId: string;
  srNo: number;
  itemCode?: string;
  productName: string;
  description: string;
  hsnSacCode: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  grossAmount: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
}

export interface Quotation extends BaseEntity {
  quotationCode: string;
  revision: string;
  version: number;
  parentQuotationId?: string | null;
  leadId: string;
  leadCode: string;
  quotationRequestId?: string;
  requestCode?: string;
  clientId: string;
  clientName: string;
  preparedBy: string;
  salesExecutiveId: string;
  status: QuotationStatus;
  quotationDate: string;
  validityDays: number;
  validUntil: string;
  items: QuotationItem[];
  taxType: 'INTRA_STATE' | 'INTER_STATE';
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
  amountInWords: string;
  paymentTerms: string;
  deliveryTerms: string;
  termsAndConditions: string;
  internalNotes?: string;
  notes?: string;
  attachmentPdfName?: string;
  attachmentPdfDataUrl?: string;
  approvalLevelRequired?: ApprovalLevel;
  approvedAt?: string | null;
  // Stage 9: Sharing metadata
  sharedDate?: string | null;
  sharedAt?: string | null;
  sharedVia?: SharingChannel | null;
  sharingRemarks?: string;
  sharedBy?: string | null;
  sharedByName?: string | null;
  // Stage 9: Revision request from Negotiation
  revisionRequested?: boolean;
  revisionRequestedAt?: string | null;
  revisionRequestedBy?: string | null;
  revisionRequestedByName?: string | null;
  revisionRequestNotes?: string;
  revisionRequestedFromNegotiationId?: string | null;
  // Stage 9: Closure metadata (Client Accepted / Client Rejected)
  finalAgreedAmount?: number | null;
  closedDate?: string | null;
  closureRemarks?: string;
  clientRejectionReason?: string;
  closedBy?: string | null;
  closedByName?: string | null;
}

export interface ApprovalRecord extends BaseEntity {
  quotationId: string;
  quotationCode: string;
  revision: string;
  requestedBy: string;
  approverId: string;
  approverName: string;
  approverRole: ApprovalLevel | UserRole;
  level: ApprovalLevel;
  approvalLevel: ApprovalLevelNumber;
  action: ApprovalAction;
  status: ApprovalStatus;
  quotationAmount: number;
  discountPercent: number;
  requestedAt: string;
  decidedAt?: string | null;
  remarks?: string;
  rejectionReason?: string;
}

export interface NegotiationRecord extends BaseEntity {
  quotationId: string;
  quotationCode: string;
  quotationRevision?: string;
  leadId: string;
  clientId: string;
  roundNumber: number;
  entryDate: string;
  status: NegotiationStatus;
  originalAmount: number;
  requestedDiscountType?: DiscountInputType;
  requestedDiscountValue?: number;
  discountRequestedPercent: number;
  clientProposedAmount?: number;
  companyRevisedAmount?: number;
  initiatedBy: string;
  handledBy: string;
  addedByName?: string;
  addedByRole?: UserRole;
  clientFeedback: string;
  remarks?: string;
  internalNotes?: string;
  nextActionDate?: string;
}

export interface ActivityLog extends BaseEntity {
  entityType: ActivityEntityType;
  entityId: string;
  action: string;
  description: string;
  performedBy: string;
  performedByName: string;
  performedByRole: UserRole;
  timestamp: string;
  metadata?: Record<string, string | number | boolean | null>;
}

// ---------------------------------------------------------------------------
// Query Filter Types
// ---------------------------------------------------------------------------

export interface UserFilters {
  search?: string;
  role?: UserRole;
  status?: UserStatus;
  managerId?: string;
}

export interface ClientFilters {
  search?: string;
  status?: ClientStatus;
  state?: string;
  assignedTo?: string;
}

export interface LeadFilters {
  search?: string;
  status?: LeadStatus;
  priority?: LeadPriority;
  source?: LeadSource;
  assignedTo?: string;
  managerId?: string;
  clientId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface FollowUpFilters {
  leadId?: string;
  clientId?: string;
  assignedTo?: string;
  status?: FollowUpStatus;
  type?: FollowUpType;
}

export interface QuotationRequestFilters {
  search?: string;
  status?: QuotationRequestStatus;
  priority?: LeadPriority;
  requestedBy?: string;
  assignedTo?: string;
  leadId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface QuotationFilters {
  search?: string;
  status?: QuotationStatus;
  clientId?: string;
  leadId?: string;
  preparedBy?: string;
  salesExecutiveId?: string;
}

export interface ApprovalFilters {
  quotationId?: string;
  quotationCode?: string;
  approverId?: string;
  status?: ApprovalStatus;
  action?: ApprovalAction;
  level?: ApprovalLevel;
  approvalLevel?: ApprovalLevelNumber;
}

export interface NegotiationFilters {
  quotationId?: string;
  leadId?: string;
  clientId?: string;
  status?: NegotiationStatus;
  handledBy?: string;
}

export interface ActivityLogFilters {
  entityType?: ActivityEntityType;
  entityId?: string;
  performedBy?: string;
  limit?: number;
}

export type CreatePayload<T extends BaseEntity> = Omit<
  T,
  'id' | 'createdAt' | 'updatedAt' | 'createdBy'
>;

export type UpdatePayload<T extends BaseEntity> = Partial<
  Omit<T, 'id' | 'createdAt' | 'createdBy'>
>;
