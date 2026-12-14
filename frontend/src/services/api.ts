import type {
  ActivityEntityType,
  ActivityLog,
  ActivityLogFilters,
  ApprovalAction,
  ApprovalFilters,
  ApprovalLevelNumber,
  ApprovalRecord,
  AuthUser,
  Client,
  ClientFilters,
  CompanySettings,
  CreatePayload,
  DiscountInputType,
  FollowUp,
  FollowUpFilters,
  FollowUpStatus,
  FollowUpType,
  Lead,
  LeadFilters,
  LeadPriority,
  LeadSource,
  LeadStatus,
  NegotiationFilters,
  NegotiationRecord,
  NegotiationStatus,
  Quotation,
  QuotationFilters,
  QuotationItem,
  QuotationRequest,
  QuotationRequestClarification,
  QuotationRequestFilters,
  QuotationRequestItem,
  QuotationRequestStatus,
  QuotationRequestStatusEntry,
  QuotationStatus,
  SharingChannel,
  UpdatePayload,
  User,
  UserFilters,
  UserRole,
  UserStatus,
} from '../types';
import {
  type ApprovalDecisionAction,
  canCreateRevisionFromStatus,
  canUserActOnApproval,
  computeNextRevision,
  getLatestCycleLevel1Approval,
  getNextStatusAfterApprovalDecision,
  validateApprovalDecision,
} from '../utils/approvalRules';
import { formatCode, formatDateTime, formatINR } from '../utils/formatters';
import { getGstStateCode } from '../utils/indianStates';
import {
  calculateDaysSinceShared,
  canDownloadCleanPdf,
  canNegotiateOrCloseStatus,
  canShareQuotationStatus,
  computeRequestedDiscountPercent,
  getLatestNegotiationEntry,
  isSalesOrAdminActor,
  sortNegotiationsChronological,
  validateClientAcceptanceInput,
  validateClientRejectionInput,
  validateNegotiationEntryInput,
  validateShareQuotationInput,
} from '../utils/negotiationRules';
import {
  calculateLineItem,
  calculateQuotationSummary,
  canEditQuotationStatus,
  computeValidUntilDate,
  isQuotationVisibleToSales,
} from '../utils/quotationCalc';
import {
  aggregateLeadsByStatus,
  buildFollowUpReportRows,
  computeExecutivePerformance,
  type DateRangeFilter,
  type ExecutivePerformanceRow,
  extractApprovalDates,
  type FollowUpReportExecutiveRow,
  groupLeadsByKey,
  isDateInRange,
  type KeyCountItem,
  type LeadsByStatusPoint,
} from '../utils/dashboardReports';
import {
  classifyFollowUpBucket,
  isValidEmail,
  isValidGstin,
  isValidIndianMobile,
  toLocalDateKey,
} from '../utils/validators';
import { createInitialSeedData, DB_VERSION, type DatabaseState } from './seedData';

const DB_STORAGE_KEY = 'leadquote_db_v1';
const SESSION_STORAGE_KEY = 'leadquote_session_v1';

// In-memory fallback so api.ts runs cleanly in Node unit tests as well as browsers.
const memoryStorage = new Map<string, string>();

function getStorageAdapter(): {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
} {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memoryStorage.set(key, value);
    },
    removeItem: (key: string) => {
      memoryStorage.delete(key);
    },
  };
}

function createId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36);
  return `${prefix}_${timePart}_${randomPart}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function stripPassword(user: User): AuthUser {
  const { password: _password, ...safeUser } = user;
  return safeUser;
}

function readDb(): DatabaseState {
  const storage = getStorageAdapter();
  const raw = storage.getItem(DB_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && parsed.version === DB_VERSION && Array.isArray(parsed.users)) {
        // Ensure newly introduced CompanySettings fields default cleanly for pre-existing sessions
        const seedDefaults = createInitialSeedData().companySettings;
        parsed.companySettings = {
          ...seedDefaults,
          ...parsed.companySettings,
        };
        // Normalize any legacy Stage 1 lead/follow-up fields seamlessly
        if (Array.isArray(parsed.leads)) {
          parsed.leads = parsed.leads.map((lead) => normalizeLegacyLead(lead));
        }
        if (Array.isArray(parsed.followUps)) {
          parsed.followUps = parsed.followUps.map((fu) =>
            normalizeLegacyFollowUp(fu)
          );
        }
        if (Array.isArray(parsed.quotationRequests)) {
          parsed.quotationRequests = parsed.quotationRequests.map((qr) =>
            normalizeLegacyQuotationRequest(qr, parsed.leads ?? [])
          );
        }
        if (Array.isArray(parsed.quotations)) {
          parsed.quotations = parsed.quotations.map((qt) =>
            normalizeLegacyQuotation(
              qt,
              parsed.clients ?? [],
              parsed.quotationRequests ?? [],
              parsed.companySettings
            )
          );
        }
        if (Array.isArray(parsed.approvals)) {
          parsed.approvals = parsed.approvals.map((apr) =>
            normalizeLegacyApprovalRecord(
              apr,
              parsed.quotations ?? [],
              parsed.users ?? []
            )
          );
        }
        if (Array.isArray(parsed.negotiations)) {
          parsed.negotiations = parsed.negotiations.map((neg) =>
            normalizeLegacyNegotiationRecord(
              neg,
              parsed.quotations ?? [],
              parsed.users ?? []
            )
          );
        }
        return parsed;
      }
    } catch {
      // Re-seed corrupted storage below.
    }
  }
  const seeded = createInitialSeedData();
  storage.setItem(DB_STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function writeDb(state: DatabaseState): void {
  const storage = getStorageAdapter();
  storage.setItem(DB_STORAGE_KEY, JSON.stringify(state));
}

function getSessionUserId(): string | null {
  const storage = getStorageAdapter();
  return storage.getItem(SESSION_STORAGE_KEY);
}

function setSessionUserId(userId: string | null): void {
  const storage = getStorageAdapter();
  if (userId) {
    storage.setItem(SESSION_STORAGE_KEY, userId);
  } else {
    storage.removeItem(SESSION_STORAGE_KEY);
  }
}

function getActiveActorSync(db: DatabaseState): {
  id: string;
  fullName: string;
  role: UserRole;
} {
  const sessionId = getSessionUserId();
  if (sessionId) {
    const found = db.users.find((u) => u.id === sessionId);
    if (found) {
      return { id: found.id, fullName: found.fullName, role: found.role };
    }
  }
  return { id: 'system', fullName: 'System', role: 'SUPER_ADMIN' };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeLegacyLead(lead: Lead): Lead {
  const statusMap: Record<string, LeadStatus> = {
    Qualified: 'Interested',
    'Proposal Requested': 'Quotation Requested',
    'On Hold': 'Follow-up Required',
  };
  const sourceMap: Record<string, LeadSource> = {
    Referral: 'Reference',
    IndiaMART: 'Website',
    'Trade Show': 'Exhibition',
    'Cold Call': 'Phone Call',
    'Email Campaign': 'Other',
    'Direct Inquiry': 'Walk-in',
  };
  const nextStatus = statusMap[lead.status] ?? lead.status;
  const nextSource = sourceMap[lead.source] ?? lead.source;
  const nextPriority: LeadPriority =
    (lead.priority as string) === 'Urgent' ? 'High' : lead.priority;

  if (
    nextStatus === lead.status &&
    nextSource === lead.source &&
    nextPriority === lead.priority
  ) {
    return lead;
  }
  return {
    ...lead,
    status: nextStatus,
    source: nextSource,
    priority: nextPriority,
  };
}

function normalizeLegacyFollowUp(followUp: FollowUp): FollowUp {
  const statusMap: Record<string, FollowUpStatus> = {
    Scheduled: 'Pending',
    Missed: 'Pending',
    Rescheduled: 'Pending',
  };
  const nextStatus = statusMap[followUp.status] ?? followUp.status;
  const nextType: FollowUpType =
    (followUp.type as string) === 'Site Visit' ? 'Visit' : followUp.type;
  const nextClientResponse =
    followUp.clientResponse !== undefined
      ? followUp.clientResponse
      : followUp.outcome;

  if (
    nextStatus === followUp.status &&
    nextType === followUp.type &&
    nextClientResponse === followUp.clientResponse
  ) {
    return followUp;
  }
  return {
    ...followUp,
    status: nextStatus,
    type: nextType,
    clientResponse: nextClientResponse,
  };
}

function getSessionUserSync(db: DatabaseState): User | null {
  const sessionId = getSessionUserId();
  if (!sessionId) return null;
  const found = db.users.find((u) => u.id === sessionId);
  if (!found || found.status !== 'Active') return null;
  return found;
}

function canUserViewLead(user: User | null, lead: Lead, allUsers: User[]): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role === 'SALES_MANAGER') {
    if (lead.createdBy === user.id || lead.assignedTo === user.id) {
      return true;
    }
    const teamExecIds = new Set(
      allUsers
        .filter((u) => u.role === 'SALES_EXECUTIVE' && u.managerId === user.id)
        .map((u) => u.id)
    );
    return teamExecIds.has(lead.assignedTo);
  }
  if (user.role === 'SALES_EXECUTIVE') {
    return lead.assignedTo === user.id;
  }
  return false;
}

export const QUOTATION_REQUESTS_CHANGED_EVENT = 'leadquote:qr-updated';
export const APPROVALS_CHANGED_EVENT = 'leadquote:approvals-updated';

function notifyQuotationRequestsChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(QUOTATION_REQUESTS_CHANGED_EVENT));
  }
}

function notifyApprovalsChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(APPROVALS_CHANGED_EVENT));
  }
}

function normalizeLegacyQuotationRequest(
  qr: QuotationRequest,
  leads: Lead[]
): QuotationRequest {
  const statusMap: Record<string, QuotationRequestStatus> = {
    Pending: 'Submitted',
    Assigned: 'Under Review',
    'Quotation Created': 'Quotation Prepared',
    'Clarification Needed': 'Clarification Required',
    Rejected: 'Clarification Required',
  };
  const nextStatus = statusMap[qr.status] ?? qr.status;
  const linkedLead = leads.find((l) => l.id === qr.leadId);
  const nextClientName = qr.clientName || linkedLead?.clientName || 'Unknown Client';
  const nextRequirements =
    qr.clientRequirements ?? qr.technicalSpecifications ?? '';
  const nextItems: QuotationRequestItem[] = Array.isArray(qr.items)
    ? qr.items
    : nextRequirements
      ? [
          {
            id: `${qr.id}_item_1`,
            productName: linkedLead?.title ?? 'Requested Scope',
            specification: nextRequirements,
            quantity: 1,
            unit: 'Lot',
            description: '',
          },
        ]
      : [];
  const nextClarifications: QuotationRequestClarification[] = Array.isArray(
    qr.clarifications
  )
    ? qr.clarifications
    : [];
  const nextHistory: QuotationRequestStatusEntry[] =
    Array.isArray(qr.statusHistory) && qr.statusHistory.length > 0
      ? qr.statusHistory
      : [
          {
            id: `${qr.id}_sh_1`,
            fromStatus: null,
            toStatus: nextStatus,
            changedBy: qr.requestedBy || qr.createdBy,
            changedByName: 'System',
            changedByRole: 'SALES_EXECUTIVE',
            timestamp: qr.createdAt,
          },
        ];

  if (
    nextStatus === qr.status &&
    qr.clientName === nextClientName &&
    qr.clientRequirements === nextRequirements &&
    Array.isArray(qr.items) &&
    Array.isArray(qr.clarifications) &&
    Array.isArray(qr.statusHistory) &&
    qr.statusHistory.length > 0
  ) {
    return qr;
  }

  return {
    ...qr,
    status: nextStatus,
    clientName: nextClientName,
    clientRequirements: nextRequirements,
    items: nextItems,
    clarifications: nextClarifications,
    statusHistory: nextHistory,
  };
}

function canUserViewQuotationRequest(
  user: User | null,
  qr: QuotationRequest,
  leads: Lead[],
  allUsers: User[]
): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role === 'QUOTATION_EXECUTIVE' || user.role === 'SENIOR_MANAGER') {
    return qr.status !== 'Draft';
  }
  if (user.role === 'SALES_MANAGER' || user.role === 'SALES_EXECUTIVE') {
    const linkedLead = leads.find((l) => l.id === qr.leadId);
    if (!linkedLead) return false;
    return canUserViewLead(user, linkedLead, allUsers);
  }
  return false;
}

function matchesSearch(fields: Array<string | undefined | null>, query?: string): boolean {
  if (!query || !query.trim()) return true;
  const q = query.trim().toLowerCase();
  return fields.some((field) => (field ?? '').toLowerCase().includes(q));
}

// ---------------------------------------------------------------------------
// Core Helpers: generateCode & logActivity
// ---------------------------------------------------------------------------

/**
 * Generates a readable sequential ID with an auto-incremented running counter
 * per prefix (e.g. LEAD-0001, QR-0001, QT-0001).
 */
export async function generateCode(prefix: string): Promise<string> {
  const cleanPrefix = prefix.trim().toUpperCase();
  if (!cleanPrefix) {
    throw new Error('Code prefix cannot be empty.');
  }
  const db = readDb();
  const nextCount = (db.counters[cleanPrefix] ?? 0) + 1;
  db.counters[cleanPrefix] = nextCount;
  writeDb(db);
  return formatCode(cleanPrefix, nextCount, 4);
}

/**
 * Records an immutable audit trail entry in ActivityLog with the current user
 * and current timestamp. Designed to be called by all future modules.
 */
export async function logActivity(
  entityType: ActivityEntityType,
  entityId: string,
  action: string,
  description: string,
  metadata?: Record<string, string | number | boolean | null>
): Promise<ActivityLog> {
  const db = readDb();
  const actor = getActiveActorSync(db);
  const timestamp = nowIso();

  const entry: ActivityLog = {
    id: createId('act'),
    entityType,
    entityId,
    action,
    description,
    performedBy: actor.id,
    performedByName: actor.fullName,
    performedByRole: actor.role,
    timestamp,
    metadata,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };

  db.activityLogs.unshift(entry);
  writeDb(db);
  return clone(entry);
}

// ---------------------------------------------------------------------------
// Authentication API
// ---------------------------------------------------------------------------

export interface DemoAccountInfo {
  fullName: string;
  email: string;
  role: UserRole;
  status: User['status'];
  managerName?: string;
}

export async function getDemoAccounts(): Promise<DemoAccountInfo[]> {
  const db = readDb();
  const usersById = new Map(db.users.map((u) => [u.id, u]));
  return db.users.map((u) => ({
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    status: u.status,
    managerName: u.managerId ? usersById.get(u.managerId)?.fullName : undefined,
  }));
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new Error('Please enter both email address and password.');
  }

  const db = readDb();
  const user = db.users.find(
    (u) => u.email.trim().toLowerCase() === normalizedEmail
  );

  if (!user || user.password !== password) {
    throw new Error('Invalid email address or password.');
  }

  if (user.status !== 'Active') {
    throw new Error(
      'Your account is inactive. Please contact your administrator to reactivate access.'
    );
  }

  setSessionUserId(user.id);
  await logActivity('Auth', user.id, 'LOGIN', `${user.fullName} signed in.`);
  return clone(stripPassword(user));
}

export async function logout(): Promise<void> {
  const db = readDb();
  const currentId = getSessionUserId();
  if (currentId) {
    const user = db.users.find((u) => u.id === currentId);
    if (user) {
      await logActivity('Auth', user.id, 'LOGOUT', `${user.fullName} signed out.`);
    }
  }
  setSessionUserId(null);
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const db = readDb();
  const sessionId = getSessionUserId();
  if (!sessionId) return null;

  const user = db.users.find((u) => u.id === sessionId);
  if (!user || user.status !== 'Active') {
    setSessionUserId(null);
    return null;
  }
  return clone(stripPassword(user));
}

// ---------------------------------------------------------------------------
// Users API
// ---------------------------------------------------------------------------

export async function getUsers(filters: UserFilters = {}): Promise<AuthUser[]> {
  const db = readDb();
  const filtered = db.users.filter((u) => {
    if (filters.role && u.role !== filters.role) return false;
    if (filters.status && u.status !== filters.status) return false;
    if (filters.managerId && u.managerId !== filters.managerId) return false;
    return matchesSearch(
      [u.fullName, u.email, u.mobile, u.department, u.designation],
      filters.search
    );
  });
  return clone(filtered.map(stripPassword));
}

export async function getUser(id: string): Promise<AuthUser | null> {
  const db = readDb();
  const found = db.users.find((u) => u.id === id);
  return found ? clone(stripPassword(found)) : null;
}

export async function createUser(data: CreatePayload<User>): Promise<AuthUser> {
  const db = readDb();
  const normalizedEmail = data.email.trim().toLowerCase();
  if (!data.fullName?.trim()) {
    throw new Error('Full name is required.');
  }
  if (!isValidEmail(normalizedEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (!isValidIndianMobile(data.mobile)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  if (db.users.some((u) => u.email.trim().toLowerCase() === normalizedEmail)) {
    throw new Error('A user with this email address already exists.');
  }
  if (!data.password || data.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const actor = getActiveActorSync(db);
  const timestamp = nowIso();
  const newUser: User = {
    ...data,
    fullName: data.fullName.trim(),
    email: normalizedEmail,
    mobile: data.mobile.trim(),
    department: data.department.trim(),
    designation: data.designation.trim(),
    managerId: data.role === 'SALES_EXECUTIVE' ? data.managerId ?? null : null,
    id: createId('usr'),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };
  db.users.push(newUser);
  writeDb(db);
  await logActivity(
    'User',
    newUser.id,
    'CREATED',
    `Created user ${newUser.fullName} (${newUser.role}).`
  );
  return clone(stripPassword(newUser));
}

export async function updateUser(
  id: string,
  data: UpdatePayload<User>
): Promise<AuthUser> {
  const db = readDb();
  const idx = db.users.findIndex((u) => u.id === id);
  if (idx === -1) throw new Error('User not found.');

  const existing = db.users[idx];

  if (data.fullName !== undefined && !data.fullName.trim()) {
    throw new Error('Full name is required.');
  }

  let normalizedEmail = existing.email;
  if (data.email !== undefined) {
    normalizedEmail = data.email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    const emailTaken = db.users.some(
      (u) => u.id !== id && u.email.trim().toLowerCase() === normalizedEmail
    );
    if (emailTaken) {
      throw new Error('A user with this email address already exists.');
    }
  }

  if (data.mobile !== undefined && !isValidIndianMobile(data.mobile)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }

  const sessionId = getSessionUserId();
  if (data.status === 'Inactive' && sessionId === id) {
    throw new Error('You cannot deactivate your own account.');
  }

  const nextRole = data.role ?? existing.role;
  const nextManagerId =
    nextRole === 'SALES_EXECUTIVE'
      ? data.managerId !== undefined
        ? data.managerId
        : existing.managerId ?? null
      : null;

  const updated: User = {
    ...existing,
    ...data,
    fullName: data.fullName !== undefined ? data.fullName.trim() : existing.fullName,
    email: normalizedEmail,
    mobile: data.mobile !== undefined ? data.mobile.trim() : existing.mobile,
    department:
      data.department !== undefined ? data.department.trim() : existing.department,
    designation:
      data.designation !== undefined ? data.designation.trim() : existing.designation,
    role: nextRole,
    managerId: nextManagerId,
    password: data.password ? data.password : existing.password,
    updatedAt: nowIso(),
  };

  db.users[idx] = updated;
  writeDb(db);
  await logActivity(
    'User',
    updated.id,
    'UPDATED',
    `Updated user details for ${updated.fullName}.`
  );
  return clone(stripPassword(updated));
}

export async function setUserStatus(
  id: string,
  status: UserStatus
): Promise<AuthUser> {
  const db = readDb();
  const idx = db.users.findIndex((u) => u.id === id);
  if (idx === -1) throw new Error('User not found.');

  const sessionId = getSessionUserId();
  if (status === 'Inactive' && sessionId === id) {
    throw new Error('You cannot deactivate your own account.');
  }

  const existing = db.users[idx];
  const updated: User = {
    ...existing,
    status,
    updatedAt: nowIso(),
  };
  db.users[idx] = updated;
  writeDb(db);

  await logActivity(
    'User',
    updated.id,
    status === 'Active' ? 'ACTIVATED' : 'DEACTIVATED',
    `${status === 'Active' ? 'Activated' : 'Deactivated'} user account for ${updated.fullName}.`
  );
  return clone(stripPassword(updated));
}

export async function resetPassword(
  id: string,
  newPassword: string
): Promise<void> {
  if (!newPassword || newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }

  const db = readDb();
  const idx = db.users.findIndex((u) => u.id === id);
  if (idx === -1) throw new Error('User not found.');

  const existing = db.users[idx];
  db.users[idx] = {
    ...existing,
    password: newPassword,
    updatedAt: nowIso(),
  };
  writeDb(db);

  await logActivity(
    'User',
    existing.id,
    'PASSWORD_RESET',
    `Reset password for ${existing.fullName}.`
  );
}

export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const sessionId = getSessionUserId();
  if (!sessionId) {
    throw new Error('You must be signed in to change your password.');
  }
  if (!currentPassword) {
    throw new Error('Current password is required.');
  }
  if (!newPassword || newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }
  if (currentPassword === newPassword) {
    throw new Error('New password must be different from your current password.');
  }

  const db = readDb();
  const idx = db.users.findIndex((u) => u.id === sessionId);
  if (idx === -1) {
    throw new Error('Authenticated user account not found.');
  }

  const user = db.users[idx];
  if (user.password !== currentPassword) {
    throw new Error('Current password is incorrect.');
  }

  db.users[idx] = {
    ...user,
    password: newPassword,
    updatedAt: nowIso(),
  };
  writeDb(db);

  await logActivity(
    'User',
    user.id,
    'PASSWORD_CHANGED',
    `${user.fullName} changed their account password.`
  );
}

export async function deleteUser(id: string): Promise<void> {
  const db = readDb();
  const existing = db.users.find((u) => u.id === id);
  if (!existing) throw new Error('User not found.');
  db.users = db.users.filter((u) => u.id !== id);
  writeDb(db);
  await logActivity('User', id, 'DELETED', `Deleted user ${existing.fullName}.`);
}

// ---------------------------------------------------------------------------
// Company Settings API
// ---------------------------------------------------------------------------

export async function getSettings(): Promise<CompanySettings> {
  const db = readDb();
  return clone(db.companySettings);
}

export async function updateSettings(
  data: UpdatePayload<CompanySettings>
): Promise<CompanySettings> {
  const db = readDb();
  const nextState = data.state ?? db.companySettings.state;
  const derivedStateCode =
    data.stateCode !== undefined
      ? data.stateCode
      : getGstStateCode(nextState) || db.companySettings.stateCode;

  db.companySettings = {
    ...db.companySettings,
    ...data,
    state: nextState,
    stateCode: derivedStateCode,
    updatedAt: nowIso(),
  };
  writeDb(db);
  await logActivity(
    'CompanySettings',
    db.companySettings.id,
    'UPDATED',
    'Updated company settings.'
  );
  return clone(db.companySettings);
}

export async function getCompanySettings(): Promise<CompanySettings> {
  return getSettings();
}

export async function updateCompanySettings(
  data: UpdatePayload<CompanySettings>
): Promise<CompanySettings> {
  return updateSettings(data);
}

// ---------------------------------------------------------------------------
// Clients API
// ---------------------------------------------------------------------------

export async function getClients(filters: ClientFilters = {}): Promise<Client[]> {
  const db = readDb();
  const filtered = db.clients.filter((c) => {
    if (filters.status && c.status !== filters.status) return false;
    if (filters.state && c.state !== filters.state) return false;
    if (filters.assignedTo && c.assignedTo !== filters.assignedTo) return false;
    return matchesSearch(
      [c.clientCode, c.companyName, c.contactPerson, c.email, c.mobile, c.gstin, c.city],
      filters.search
    );
  });
  return clone(filtered);
}

export async function getClient(id: string): Promise<Client | null> {
  const db = readDb();
  const found = db.clients.find((c) => c.id === id);
  return found ? clone(found) : null;
}

export async function createClient(
  data: Omit<CreatePayload<Client>, 'clientCode'> & { clientCode?: string }
): Promise<Client> {
  if (!data.companyName?.trim()) {
    throw new Error('Company name is required.');
  }
  if (!data.contactPerson?.trim()) {
    throw new Error('Contact person is required.');
  }
  if (!isValidIndianMobile(data.mobile)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  if (data.email?.trim() && !isValidEmail(data.email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (data.gstin?.trim() && !isValidGstin(data.gstin)) {
    throw new Error('Please enter a valid 15-character GSTIN.');
  }

  const clientCode = data.clientCode || (await generateCode('CLT'));
  const db = readDb();
  const actor = getActiveActorSync(db);
  const timestamp = nowIso();
  const newClient: Client = {
    ...data,
    companyName: data.companyName.trim(),
    contactPerson: data.contactPerson.trim(),
    mobile: data.mobile.trim(),
    email: data.email?.trim().toLowerCase() ?? '',
    address: data.address?.trim() ?? '',
    city: data.city?.trim() ?? '',
    state: data.state?.trim() ?? '',
    gstin: data.gstin?.trim() ? data.gstin.trim().toUpperCase() : '',
    remarks: data.remarks?.trim() ?? '',
    status: data.status ?? 'Active',
    clientCode,
    id: createId('clt'),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };
  db.clients.unshift(newClient);
  writeDb(db);
  await logActivity(
    'Client',
    newClient.id,
    'CREATED',
    `Created client ${newClient.clientCode} — ${newClient.companyName}.`
  );
  return clone(newClient);
}

export async function updateClient(
  id: string,
  data: UpdatePayload<Client>
): Promise<Client> {
  const db = readDb();
  const idx = db.clients.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error('Client not found.');

  if (data.companyName !== undefined && !data.companyName.trim()) {
    throw new Error('Company name is required.');
  }
  if (data.contactPerson !== undefined && !data.contactPerson.trim()) {
    throw new Error('Contact person is required.');
  }
  if (data.mobile !== undefined && !isValidIndianMobile(data.mobile)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  if (data.email !== undefined && data.email.trim() && !isValidEmail(data.email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (data.gstin !== undefined && data.gstin.trim() && !isValidGstin(data.gstin)) {
    throw new Error('Please enter a valid 15-character GSTIN.');
  }

  const existing = db.clients[idx];
  const updated: Client = {
    ...existing,
    ...data,
    companyName:
      data.companyName !== undefined ? data.companyName.trim() : existing.companyName,
    contactPerson:
      data.contactPerson !== undefined
        ? data.contactPerson.trim()
        : existing.contactPerson,
    mobile: data.mobile !== undefined ? data.mobile.trim() : existing.mobile,
    email:
      data.email !== undefined ? data.email.trim().toLowerCase() : existing.email,
    address: data.address !== undefined ? data.address.trim() : existing.address,
    city: data.city !== undefined ? data.city.trim() : existing.city,
    state: data.state !== undefined ? data.state.trim() : existing.state,
    gstin:
      data.gstin !== undefined
        ? data.gstin.trim()
          ? data.gstin.trim().toUpperCase()
          : ''
        : existing.gstin,
    remarks: data.remarks !== undefined ? data.remarks.trim() : existing.remarks,
    updatedAt: nowIso(),
  };

  db.clients[idx] = updated;
  writeDb(db);
  await logActivity(
    'Client',
    updated.id,
    'UPDATED',
    `Updated client ${updated.clientCode} — ${updated.companyName}.`
  );
  return clone(updated);
}

export async function getClientLeadCounts(): Promise<Record<string, number>> {
  const db = readDb();
  const counts: Record<string, number> = {};
  for (const lead of db.leads) {
    counts[lead.clientId] = (counts[lead.clientId] ?? 0) + 1;
  }
  return counts;
}

export async function getLeadsByClient(clientId: string): Promise<Lead[]> {
  const db = readDb();
  const filtered = db.leads.filter((l) => l.clientId === clientId);
  return clone(filtered);
}

export async function getQuotationsByClient(
  clientId: string
): Promise<Quotation[]> {
  return getQuotations({ clientId });
}

export async function deleteClient(id: string): Promise<void> {
  const db = readDb();
  const existing = db.clients.find((c) => c.id === id);
  if (!existing) throw new Error('Client not found.');
  db.clients = db.clients.filter((c) => c.id !== id);
  writeDb(db);
  await logActivity(
    'Client',
    id,
    'DELETED',
    `Deleted client ${existing.companyName}.`
  );
}

// ---------------------------------------------------------------------------
// Leads API
// ---------------------------------------------------------------------------

export async function getNextLeadCodePreview(): Promise<string> {
  const db = readDb();
  const nextCount = (db.counters['LEAD'] ?? 0) + 1;
  return formatCode('PROJECT', nextCount, 4);
}

export async function getAssignableExecutives(): Promise<AuthUser[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  if (sessionUser.role === 'SUPER_ADMIN') {
    return clone(
      db.users
        .filter(
          (u) =>
            u.status === 'Active' &&
            (u.role === 'SALES_EXECUTIVE' || u.role === 'SALES_MANAGER')
        )
        .map(stripPassword)
    );
  }

  if (sessionUser.role === 'SALES_MANAGER') {
    return clone(
      db.users
        .filter(
          (u) =>
            u.status === 'Active' &&
            (u.id === sessionUser.id ||
              (u.role === 'SALES_EXECUTIVE' && u.managerId === sessionUser.id))
        )
        .map(stripPassword)
    );
  }

  if (sessionUser.role === 'SALES_EXECUTIVE') {
    return [clone(stripPassword(sessionUser))];
  }

  return [];
}

export async function getLeads(filters: LeadFilters = {}): Promise<Lead[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const filtered = db.leads.filter((l) => {
    if (!canUserViewLead(sessionUser, l, db.users)) return false;
    if (filters.status && l.status !== filters.status) return false;
    if (filters.priority && l.priority !== filters.priority) return false;
    if (filters.source && l.source !== filters.source) return false;
    if (filters.assignedTo && l.assignedTo !== filters.assignedTo) return false;
    if (filters.managerId && l.managerId !== filters.managerId) return false;
    if (filters.clientId && l.clientId !== filters.clientId) return false;

    const createdDay = l.createdAt.slice(0, 10);
    if (filters.dateFrom && createdDay < filters.dateFrom) return false;
    if (filters.dateTo && createdDay > filters.dateTo) return false;

    return matchesSearch(
      [
        l.leadCode,
        l.title,
        l.clientName,
        l.contactPerson,
        l.contactEmail,
        l.contactPhone,
      ],
      filters.search
    );
  });
  return clone(filtered);
}

export async function getLead(id: string): Promise<Lead | null> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const found = db.leads.find((l) => l.id === id);
  if (!found) return null;
  if (!canUserViewLead(sessionUser, found, db.users)) return null;
  return clone(found);
}

export async function createLead(
  data: Omit<CreatePayload<Lead>, 'leadCode'> & { leadCode?: string }
): Promise<Lead> {
  if (!data.clientId) {
    throw new Error('Please select a client.');
  }
  if (!data.title?.trim()) {
    throw new Error('Product or service requirement is required.');
  }
  if (!data.contactPerson?.trim()) {
    throw new Error('Contact person is required.');
  }
  if (!isValidIndianMobile(data.contactPhone)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  if (data.contactEmail?.trim() && !isValidEmail(data.contactEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (data.status === 'Lost' && !data.lostReason?.trim()) {
    throw new Error('Lost reason is required when marking a lead as Lost.');
  }

  const leadCode =
    data.leadCode || (await generateCode('LEAD')).replace(/^LEAD-/, 'PROJECT-');
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  const client = db.clients.find((c) => c.id === data.clientId);
  const resolvedClientName = client?.companyName ?? data.clientName;

  // Sales Executive leads are always auto-assigned to themselves
  const assignedToId =
    sessionUser?.role === 'SALES_EXECUTIVE'
      ? sessionUser.id
      : data.assignedTo || actor.id;

  const assignedUser = db.users.find((u) => u.id === assignedToId);
  const resolvedManagerId =
    assignedUser?.role === 'SALES_EXECUTIVE'
      ? assignedUser.managerId ?? undefined
      : assignedUser?.role === 'SALES_MANAGER'
        ? assignedUser.id
        : data.managerId;

  const timestamp = nowIso();
  const newLead: Lead = {
    ...data,
    leadCode,
    title: data.title.trim(),
    clientName: resolvedClientName,
    contactPerson: data.contactPerson.trim(),
    contactPhone: data.contactPhone.trim(),
    contactEmail: data.contactEmail?.trim().toLowerCase() ?? '',
    requirements: data.requirements?.trim() ?? '',
    estimatedValue: Number(data.estimatedValue) || 0,
    expectedCloseDate: data.expectedCloseDate || '',
    assignedTo: assignedToId,
    managerId: resolvedManagerId,
    lostReason: data.status === 'Lost' ? data.lostReason?.trim() : undefined,
    id: createId('lead'),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };
  db.leads.unshift(newLead);
  writeDb(db);

  const assigneeLabel = assignedUser?.fullName ?? 'Unassigned';
  await logActivity(
    'Lead',
    newLead.id,
    'CREATED',
    `Created lead ${newLead.leadCode} for ${newLead.clientName} and assigned to ${assigneeLabel}.`
  );
  return clone(newLead);
}

export async function updateLead(
  id: string,
  data: UpdatePayload<Lead>
): Promise<Lead> {
  const db = readDb();
  const idx = db.leads.findIndex((l) => l.id === id);
  if (idx === -1) throw new Error('Lead not found.');

  const existing = db.leads[idx];
  const sessionUser = getSessionUserSync(db);
  if (!canUserViewLead(sessionUser, existing, db.users)) {
    throw new Error('You do not have permission to update this lead.');
  }

  if (data.title !== undefined && !data.title.trim()) {
    throw new Error('Product or service requirement is required.');
  }
  if (data.contactPerson !== undefined && !data.contactPerson.trim()) {
    throw new Error('Contact person is required.');
  }
  if (data.contactPhone !== undefined && !isValidIndianMobile(data.contactPhone)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  if (
    data.contactEmail !== undefined &&
    data.contactEmail.trim() &&
    !isValidEmail(data.contactEmail)
  ) {
    throw new Error('Please enter a valid email address.');
  }

  const nextStatus = data.status ?? existing.status;
  const nextLostReason =
    nextStatus === 'Lost'
      ? (data.lostReason !== undefined ? data.lostReason : existing.lostReason)?.trim()
      : undefined;

  if (nextStatus === 'Lost' && !nextLostReason) {
    throw new Error('Lost reason is required when marking a lead as Lost.');
  }

  // Only SUPER_ADMIN / SALES_MANAGER can reassign a lead
  const canReassign =
    sessionUser?.role === 'SUPER_ADMIN' || sessionUser?.role === 'SALES_MANAGER';
  const nextAssignedTo =
    canReassign && data.assignedTo ? data.assignedTo : existing.assignedTo;

  const nextAssignedUser = db.users.find((u) => u.id === nextAssignedTo);
  const nextManagerId =
    nextAssignedUser?.role === 'SALES_EXECUTIVE'
      ? nextAssignedUser.managerId ?? undefined
      : nextAssignedUser?.role === 'SALES_MANAGER'
        ? nextAssignedUser.id
        : existing.managerId;

  const nextClientId = data.clientId ?? existing.clientId;
  const matchedClient = db.clients.find((c) => c.id === nextClientId);

  const updated: Lead = {
    ...existing,
    ...data,
    clientId: nextClientId,
    clientName: matchedClient?.companyName ?? data.clientName ?? existing.clientName,
    title: data.title !== undefined ? data.title.trim() : existing.title,
    contactPerson:
      data.contactPerson !== undefined
        ? data.contactPerson.trim()
        : existing.contactPerson,
    contactPhone:
      data.contactPhone !== undefined
        ? data.contactPhone.trim()
        : existing.contactPhone,
    contactEmail:
      data.contactEmail !== undefined
        ? data.contactEmail.trim().toLowerCase()
        : existing.contactEmail,
    requirements:
      data.requirements !== undefined
        ? data.requirements.trim()
        : existing.requirements,
    estimatedValue:
      data.estimatedValue !== undefined
        ? Number(data.estimatedValue) || 0
        : existing.estimatedValue,
    status: nextStatus,
    lostReason: nextLostReason,
    assignedTo: nextAssignedTo,
    managerId: nextManagerId,
    updatedAt: nowIso(),
  };

  db.leads[idx] = updated;
  writeDb(db);

  const statusChanged = existing.status !== updated.status;
  const assigneeChanged = existing.assignedTo !== updated.assignedTo;
  const otherDetailsChanged =
    existing.title !== updated.title ||
    existing.clientId !== updated.clientId ||
    existing.contactPerson !== updated.contactPerson ||
    existing.contactPhone !== updated.contactPhone ||
    existing.contactEmail !== updated.contactEmail ||
    existing.source !== updated.source ||
    existing.priority !== updated.priority ||
    existing.estimatedValue !== updated.estimatedValue ||
    existing.requirements !== updated.requirements;

  if (otherDetailsChanged || (!statusChanged && !assigneeChanged)) {
    await logActivity(
      'Lead',
      updated.id,
      'UPDATED',
      `Updated lead details for ${updated.leadCode}.`
    );
  }

  if (assigneeChanged) {
    const prevName =
      db.users.find((u) => u.id === existing.assignedTo)?.fullName ?? 'Unassigned';
    const nextName = nextAssignedUser?.fullName ?? 'Unassigned';
    await logActivity(
      'Lead',
      updated.id,
      'ASSIGNED',
      `Reassigned lead from ${prevName} to ${nextName}.`
    );
  }

  if (statusChanged) {
    const lostNote =
      updated.status === 'Lost' && updated.lostReason
        ? ` Reason: ${updated.lostReason}`
        : '';
    await logActivity(
      'Lead',
      updated.id,
      'STATUS_CHANGED',
      `Status changed from ${existing.status} to ${updated.status}.${lostNote}`
    );
  }

  return clone(updated);
}

export async function updateLeadStatus(
  id: string,
  status: LeadStatus,
  lostReason?: string
): Promise<Lead> {
  if (status === 'Lost' && !lostReason?.trim()) {
    throw new Error('Please provide a Lost Reason before marking this lead as Lost.');
  }
  return updateLead(id, {
    status,
    lostReason: status === 'Lost' ? lostReason?.trim() : undefined,
  });
}

export async function assignLead(
  id: string,
  assignedToUserId: string
): Promise<Lead> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (
    !sessionUser ||
    (sessionUser.role !== 'SUPER_ADMIN' && sessionUser.role !== 'SALES_MANAGER')
  ) {
    throw new Error('Only Super Admin or Sales Manager can assign leads.');
  }
  const targetUser = db.users.find(
    (u) => u.id === assignedToUserId && u.status === 'Active'
  );
  if (!targetUser) {
    throw new Error('Selected executive is not active or could not be found.');
  }
  if (
    sessionUser.role === 'SALES_MANAGER' &&
    targetUser.id !== sessionUser.id &&
    targetUser.managerId !== sessionUser.id
  ) {
    throw new Error('You can only assign leads to executives on your team.');
  }
  return updateLead(id, { assignedTo: assignedToUserId });
}

export async function getLeadActivityLogs(leadId: string): Promise<ActivityLog[]> {
  return getActivityLogs({ entityType: 'Lead', entityId: leadId });
}

export async function deleteLead(id: string): Promise<void> {
  const db = readDb();
  const existing = db.leads.find((l) => l.id === id);
  if (!existing) throw new Error('Lead not found.');
  db.leads = db.leads.filter((l) => l.id !== id);
  writeDb(db);
  await logActivity(
    'Lead',
    id,
    'DELETED',
    `Deleted lead ${existing.leadCode}.`
  );
}

// ---------------------------------------------------------------------------
// Follow-ups API
// ---------------------------------------------------------------------------

export interface CreateFollowUpInput {
  leadId: string;
  scheduledAt: string;
  type: FollowUpType;
  notes: string;
  meetingRemarks?: string;
  clientResponse?: string;
  nextFollowUpDate?: string | null;
  status?: FollowUpStatus;
  updateLeadStatusTo?: LeadStatus;
  lostReason?: string;
}

export interface CompleteFollowUpInput {
  notes: string;
  meetingRemarks?: string;
  clientResponse?: string;
  nextFollowUpDate?: string | null;
  updateLeadStatusTo?: LeadStatus;
  lostReason?: string;
}

function normalizeDateTimeIso(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Please enter a valid date and time.');
  }
  return date.toISOString();
}

export async function getFollowUps(
  filters: FollowUpFilters = {}
): Promise<FollowUp[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const leadsById = new Map(db.leads.map((l) => [l.id, l]));

  const filtered = db.followUps.filter((f) => {
    const linkedLead = leadsById.get(f.leadId);
    if (!linkedLead || !canUserViewLead(sessionUser, linkedLead, db.users)) {
      return false;
    }
    if (filters.leadId && f.leadId !== filters.leadId) return false;
    if (filters.clientId && f.clientId !== filters.clientId) return false;
    if (filters.assignedTo && f.assignedTo !== filters.assignedTo) return false;
    if (filters.status && f.status !== filters.status) return false;
    if (filters.type && f.type !== filters.type) return false;
    return true;
  });

  filtered.sort((a, b) => {
    const timeDiff =
      new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return clone(filtered);
}

export async function getFollowUpsByLead(leadId: string): Promise<FollowUp[]> {
  return getFollowUps({ leadId });
}

export async function getFollowUp(id: string): Promise<FollowUp | null> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const found = db.followUps.find((f) => f.id === id);
  if (!found) return null;
  const linkedLead = db.leads.find((l) => l.id === found.leadId);
  if (!linkedLead || !canUserViewLead(sessionUser, linkedLead, db.users)) {
    return null;
  }
  return clone(found);
}

export async function createFollowUp(
  data: CreateFollowUpInput
): Promise<FollowUp> {
  if (!data.leadId) {
    throw new Error('Please select a lead for this follow-up.');
  }
  if (!data.scheduledAt?.trim()) {
    throw new Error('Follow-up date and time are required.');
  }
  if (!data.notes?.trim()) {
    throw new Error('Conversation or call notes are required.');
  }
  if (data.updateLeadStatusTo === 'Lost' && !data.lostReason?.trim()) {
    throw new Error('Please enter a Lost Reason when marking the lead as Lost.');
  }

  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);
  const lead = db.leads.find((l) => l.id === data.leadId);
  if (!lead) {
    throw new Error('Selected lead could not be found.');
  }
  if (!canUserViewLead(sessionUser, lead, db.users)) {
    throw new Error('You do not have permission to add follow-ups to this lead.');
  }

  const scheduledIso = normalizeDateTimeIso(data.scheduledAt);
  const nextFollowUpIso = data.nextFollowUpDate?.trim()
    ? normalizeDateTimeIso(data.nextFollowUpDate)
    : null;

  const timestamp = nowIso();
  // Saving with a Next Follow-up Date marks the current one Completed and auto-creates a Pending follow-up
  const effectiveStatus: FollowUpStatus = nextFollowUpIso
    ? 'Completed'
    : data.status ?? 'Pending';

  const created: FollowUp = {
    id: createId('fu'),
    leadId: lead.id,
    leadCode: lead.leadCode,
    clientId: lead.clientId,
    type: data.type,
    status: effectiveStatus,
    scheduledAt: scheduledIso,
    completedAt: effectiveStatus === 'Completed' ? timestamp : null,
    assignedTo: lead.assignedTo,
    notes: data.notes.trim(),
    meetingRemarks: data.meetingRemarks?.trim() || undefined,
    clientResponse: data.clientResponse?.trim() || undefined,
    nextFollowUpDate: nextFollowUpIso,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };

  db.followUps.unshift(created);

  if (nextFollowUpIso) {
    const nextEntry: FollowUp = {
      id: createId('fu'),
      leadId: lead.id,
      leadCode: lead.leadCode,
      clientId: lead.clientId,
      type: data.type,
      status: 'Pending',
      scheduledAt: nextFollowUpIso,
      completedAt: null,
      assignedTo: lead.assignedTo,
      notes: `Scheduled next ${data.type.toLowerCase()} follow-up (continuation from ${formatDateTime(scheduledIso)}).`,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actor.id,
    };
    db.followUps.unshift(nextEntry);
  }

  writeDb(db);

  const nextNote = nextFollowUpIso
    ? ` Marked Completed and auto-scheduled next follow-up for ${formatDateTime(nextFollowUpIso)}.`
    : '';

  await logActivity(
    'Lead',
    lead.id,
    'FOLLOWUP_ADDED',
    `Logged ${created.type} follow-up (${created.status}) for ${formatDateTime(created.scheduledAt)} — ${created.notes}${nextNote}`
  );

  if (data.updateLeadStatusTo && data.updateLeadStatusTo !== lead.status) {
    await updateLeadStatus(lead.id, data.updateLeadStatusTo, data.lostReason);
  }

  return clone(created);
}

export async function completeFollowUp(
  id: string,
  data: CompleteFollowUpInput
): Promise<FollowUp> {
  if (!data.notes?.trim()) {
    throw new Error('Conversation or call notes are required to mark completed.');
  }
  if (data.updateLeadStatusTo === 'Lost' && !data.lostReason?.trim()) {
    throw new Error('Please enter a Lost Reason when marking the lead as Lost.');
  }

  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);
  const idx = db.followUps.findIndex((f) => f.id === id);
  if (idx === -1) throw new Error('Follow-up not found.');

  const existing = db.followUps[idx];
  const lead = db.leads.find((l) => l.id === existing.leadId);
  if (!lead || !canUserViewLead(sessionUser, lead, db.users)) {
    throw new Error('You do not have permission to update this follow-up.');
  }

  const nextFollowUpIso = data.nextFollowUpDate?.trim()
    ? normalizeDateTimeIso(data.nextFollowUpDate)
    : null;
  const timestamp = nowIso();

  const updated: FollowUp = {
    ...existing,
    status: 'Completed',
    completedAt: timestamp,
    notes: data.notes.trim(),
    meetingRemarks:
      data.meetingRemarks !== undefined
        ? data.meetingRemarks.trim() || undefined
        : existing.meetingRemarks,
    clientResponse:
      data.clientResponse !== undefined
        ? data.clientResponse.trim() || undefined
        : existing.clientResponse,
    nextFollowUpDate: nextFollowUpIso ?? existing.nextFollowUpDate ?? null,
    updatedAt: timestamp,
  };

  db.followUps[idx] = updated;

  if (nextFollowUpIso) {
    const nextEntry: FollowUp = {
      id: createId('fu'),
      leadId: lead.id,
      leadCode: lead.leadCode,
      clientId: lead.clientId,
      type: existing.type,
      status: 'Pending',
      scheduledAt: nextFollowUpIso,
      completedAt: null,
      assignedTo: lead.assignedTo,
      notes: `Scheduled next ${existing.type.toLowerCase()} follow-up (after completing follow-up on ${formatDateTime(timestamp)}).`,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actor.id,
    };
    db.followUps.unshift(nextEntry);
  }

  writeDb(db);

  const nextNote = nextFollowUpIso
    ? ` Auto-scheduled next follow-up for ${formatDateTime(nextFollowUpIso)}.`
    : '';

  await logActivity(
    'Lead',
    lead.id,
    'FOLLOWUP_COMPLETED',
    `Completed ${updated.type} follow-up — ${updated.notes}${nextNote}`
  );

  if (data.updateLeadStatusTo && data.updateLeadStatusTo !== lead.status) {
    await updateLeadStatus(lead.id, data.updateLeadStatusTo, data.lostReason);
  }

  return clone(updated);
}

export async function rescheduleFollowUp(
  id: string,
  newScheduledAt: string,
  options: { type?: FollowUpType; notes?: string } = {}
): Promise<FollowUp> {
  if (!newScheduledAt?.trim()) {
    throw new Error('Please choose a new follow-up date and time.');
  }
  const newIso = normalizeDateTimeIso(newScheduledAt);

  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const idx = db.followUps.findIndex((f) => f.id === id);
  if (idx === -1) throw new Error('Follow-up not found.');

  const existing = db.followUps[idx];
  const lead = db.leads.find((l) => l.id === existing.leadId);
  if (!lead || !canUserViewLead(sessionUser, lead, db.users)) {
    throw new Error('You do not have permission to reschedule this follow-up.');
  }

  const previousScheduled = existing.scheduledAt;
  const updated: FollowUp = {
    ...existing,
    scheduledAt: newIso,
    type: options.type ?? existing.type,
    notes: options.notes?.trim() ? options.notes.trim() : existing.notes,
    status: 'Pending',
    completedAt: null,
    updatedAt: nowIso(),
  };

  db.followUps[idx] = updated;
  writeDb(db);

  await logActivity(
    'Lead',
    lead.id,
    'FOLLOWUP_RESCHEDULED',
    `Rescheduled ${updated.type} follow-up from ${formatDateTime(previousScheduled)} to ${formatDateTime(newIso)}.`
  );

  return clone(updated);
}

export async function updateFollowUp(
  id: string,
  data: UpdatePayload<FollowUp>
): Promise<FollowUp> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const idx = db.followUps.findIndex((f) => f.id === id);
  if (idx === -1) throw new Error('Follow-up not found.');
  const existing = db.followUps[idx];
  const lead = db.leads.find((l) => l.id === existing.leadId);
  if (!lead || !canUserViewLead(sessionUser, lead, db.users)) {
    throw new Error('You do not have permission to update this follow-up.');
  }
  const updated: FollowUp = { ...existing, ...data, updatedAt: nowIso() };
  db.followUps[idx] = updated;
  writeDb(db);
  await logActivity(
    'Lead',
    lead.id,
    'FOLLOWUP_UPDATED',
    `Updated ${updated.type} follow-up for ${updated.leadCode} (${updated.status}).`
  );
  return clone(updated);
}

export async function deleteFollowUp(id: string): Promise<void> {
  const db = readDb();
  const existing = db.followUps.find((f) => f.id === id);
  if (!existing) throw new Error('Follow-up not found.');
  db.followUps = db.followUps.filter((f) => f.id !== id);
  writeDb(db);
  await logActivity(
    'Lead',
    existing.leadId,
    'FOLLOWUP_DELETED',
    `Deleted ${existing.type} follow-up for ${existing.leadCode}.`
  );
}

// ---------------------------------------------------------------------------
// Quotation Requests API
// ---------------------------------------------------------------------------

export interface QuotationRequestItemPayload {
  id?: string;
  productName: string;
  specification?: string;
  quantity: number;
  unit?: string;
  description?: string;
}

export interface CreateQuotationRequestInput {
  leadId: string;
  clientRequirements: string;
  items: QuotationRequestItemPayload[];
  specialInstructions?: string;
  requiredByDate?: string;
  action?: 'draft' | 'submit';
}

export interface UpdateQuotationRequestInput {
  clientRequirements?: string;
  items?: QuotationRequestItemPayload[];
  specialInstructions?: string;
  requiredByDate?: string;
  submitAfterSave?: boolean;
  clarificationReply?: string;
}

function sanitizeQuotationRequestItems(
  items: QuotationRequestItemPayload[]
): QuotationRequestItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Add at least one product or service item.');
  }
  return items.map((item, idx) => {
    const productName = item.productName?.trim() ?? '';
    if (!productName) {
      throw new Error(`Item #${idx + 1}: Product / Service name is required.`);
    }
    const quantity = Number(item.quantity);
    if (Number.isNaN(quantity) || quantity <= 0) {
      throw new Error(`Item #${idx + 1}: Quantity must be greater than 0.`);
    }
    return {
      id: item.id || createId('qri'),
      productName,
      specification: item.specification?.trim() ?? '',
      quantity,
      unit: item.unit?.trim() || 'Nos',
      description: item.description?.trim() ?? '',
    };
  });
}

function isSalesActor(role: UserRole | undefined): boolean {
  return (
    role === 'SALES_EXECUTIVE' ||
    role === 'SALES_MANAGER' ||
    role === 'SUPER_ADMIN'
  );
}

function isQuotationReviewer(role: UserRole | undefined): boolean {
  return role === 'QUOTATION_EXECUTIVE' || role === 'SUPER_ADMIN';
}

export async function previewNextQuotationRequestCode(): Promise<string> {
  const db = readDb();
  const nextVal = (db.counters.QR ?? 0) + 1;
  return formatCode('QR', nextVal);
}

export async function getQuotationRequests(
  filters: QuotationRequestFilters = {}
): Promise<QuotationRequest[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const filtered = db.quotationRequests.filter((qr) => {
    if (!canUserViewQuotationRequest(sessionUser, qr, db.leads, db.users)) {
      return false;
    }
    if (filters.status && qr.status !== filters.status) return false;
    if (filters.priority && qr.priority !== filters.priority) return false;
    if (filters.requestedBy && qr.requestedBy !== filters.requestedBy) return false;
    if (filters.assignedTo && qr.assignedTo !== filters.assignedTo) return false;
    if (filters.leadId && qr.leadId !== filters.leadId) return false;
    if (filters.dateFrom) {
      const createdDay = qr.createdAt.slice(0, 10);
      if (createdDay < filters.dateFrom) return false;
    }
    if (filters.dateTo) {
      const createdDay = qr.createdAt.slice(0, 10);
      if (createdDay > filters.dateTo) return false;
    }
    const itemText = qr.items.map((i) => `${i.productName} ${i.specification}`).join(' ');
    return matchesSearch(
      [
        qr.requestCode,
        qr.leadCode,
        qr.clientName,
        qr.clientRequirements,
        qr.specialInstructions,
        itemText,
      ],
      filters.search
    );
  });

  filtered.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return clone(filtered);
}

export async function getQuotationRequestsByLead(
  leadId: string
): Promise<QuotationRequest[]> {
  return getQuotationRequests({ leadId });
}

export async function getSubmittedQuotationRequestCount(): Promise<number> {
  const submitted = await getQuotationRequests({ status: 'Submitted' });
  return submitted.length;
}

export async function getQuotationRequest(
  id: string
): Promise<QuotationRequest | null> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const found = db.quotationRequests.find((qr) => qr.id === id);
  if (!found) return null;
  if (!canUserViewQuotationRequest(sessionUser, found, db.leads, db.users)) {
    return null;
  }
  return clone(found);
}

export async function createQuotationRequest(
  data: CreateQuotationRequestInput
): Promise<QuotationRequest> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isSalesActor(sessionUser.role)) {
    throw new Error(
      'Only Sales Executives, Sales Managers, or Super Admins can create quotation requests.'
    );
  }
  const lead = db.leads.find((l) => l.id === data.leadId);
  if (!lead) {
    throw new Error('Selected lead could not be found.');
  }
  if (!canUserViewLead(sessionUser, lead, db.users)) {
    throw new Error('You do not have permission to request a quotation for this lead.');
  }
  if (!data.clientRequirements?.trim()) {
    throw new Error('Client requirements are required.');
  }

  const sanitizedItems = sanitizeQuotationRequestItems(data.items);
  const requestCode = await generateCode('QR');
  const freshDb = readDb();
  const timestamp = nowIso();
  const isSubmit = data.action === 'submit';
  const initialStatus: QuotationRequestStatus = isSubmit ? 'Submitted' : 'Draft';

  const statusEntry: QuotationRequestStatusEntry = {
    id: createId('qrsh'),
    fromStatus: null,
    toStatus: initialStatus,
    changedBy: actor.id,
    changedByName: actor.fullName,
    changedByRole: actor.role,
    remarks: isSubmit
      ? 'Created and submitted quotation request.'
      : 'Saved quotation request as draft.',
    timestamp,
  };

  const created: QuotationRequest = {
    id: createId('qr'),
    requestCode,
    leadId: lead.id,
    leadCode: lead.leadCode,
    clientId: lead.clientId,
    clientName: lead.clientName,
    requestedBy: actor.id,
    priority: lead.priority,
    status: initialStatus,
    clientRequirements: data.clientRequirements.trim(),
    items: sanitizedItems,
    specialInstructions: data.specialInstructions?.trim() || undefined,
    requiredByDate: data.requiredByDate?.trim() ?? '',
    clarifications: [],
    statusHistory: [statusEntry],
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };

  freshDb.quotationRequests.unshift(created);
  writeDb(freshDb);

  await logActivity(
    'QuotationRequest',
    created.id,
    isSubmit ? 'SUBMITTED' : 'CREATED',
    isSubmit
      ? `Submitted quotation request ${created.requestCode} for ${created.leadCode}.`
      : `Saved draft quotation request ${created.requestCode} for ${created.leadCode}.`
  );
  await logActivity(
    'Lead',
    lead.id,
    isSubmit ? 'QR_SUBMITTED' : 'QR_CREATED',
    isSubmit
      ? `Submitted quotation request ${created.requestCode} (${sanitizedItems.length} item${sanitizedItems.length === 1 ? '' : 's'}).`
      : `Created draft quotation request ${created.requestCode}.`
  );

  // On Submit, automatically move lead status to "Quotation Requested" (logged!)
  if (isSubmit && lead.status !== 'Quotation Requested') {
    await updateLeadStatus(lead.id, 'Quotation Requested');
  }

  notifyQuotationRequestsChanged();
  return clone(created);
}

export async function updateQuotationRequest(
  id: string,
  data: UpdateQuotationRequestInput
): Promise<QuotationRequest> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isSalesActor(sessionUser.role)) {
    throw new Error('Only sales users can edit quotation request details.');
  }

  const idx = db.quotationRequests.findIndex((qr) => qr.id === id);
  if (idx === -1) throw new Error('Quotation request not found.');

  const existing = db.quotationRequests[idx];
  if (!canUserViewQuotationRequest(sessionUser, existing, db.leads, db.users)) {
    throw new Error('You do not have permission to edit this quotation request.');
  }

  if (existing.status !== 'Draft' && existing.status !== 'Clarification Required') {
    throw new Error(
      `Quotation requests can only be edited in Draft or Clarification Required status (current: ${existing.status}).`
    );
  }

  const nextRequirements =
    data.clientRequirements !== undefined
      ? data.clientRequirements.trim()
      : existing.clientRequirements;
  if (!nextRequirements) {
    throw new Error('Client requirements are required.');
  }

  const nextItems =
    data.items !== undefined
      ? sanitizeQuotationRequestItems(data.items)
      : existing.items;

  const timestamp = nowIso();
  const updated: QuotationRequest = {
    ...existing,
    clientRequirements: nextRequirements,
    items: nextItems,
    specialInstructions:
      data.specialInstructions !== undefined
        ? data.specialInstructions.trim() || undefined
        : existing.specialInstructions,
    requiredByDate:
      data.requiredByDate !== undefined
        ? data.requiredByDate.trim()
        : existing.requiredByDate,
    updatedAt: timestamp,
  };

  db.quotationRequests[idx] = updated;
  writeDb(db);

  await logActivity(
    'QuotationRequest',
    updated.id,
    'UPDATED',
    `Updated quotation request ${updated.requestCode}.`
  );

  if (data.submitAfterSave) {
    return submitQuotationRequest(updated.id, data.clarificationReply);
  }

  notifyQuotationRequestsChanged();
  return clone(updated);
}

export async function submitQuotationRequest(
  id: string,
  clarificationReply?: string
): Promise<QuotationRequest> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isSalesActor(sessionUser.role)) {
    throw new Error('Only sales users can submit quotation requests.');
  }

  const idx = db.quotationRequests.findIndex((qr) => qr.id === id);
  if (idx === -1) throw new Error('Quotation request not found.');

  const existing = db.quotationRequests[idx];
  if (!canUserViewQuotationRequest(sessionUser, existing, db.leads, db.users)) {
    throw new Error('You do not have permission to submit this quotation request.');
  }

  if (existing.status !== 'Draft' && existing.status !== 'Clarification Required') {
    throw new Error(
      `Cannot submit request from "${existing.status}" status.`
    );
  }

  const isResubmit = existing.status === 'Clarification Required';
  const trimmedReply = clarificationReply?.trim() ?? '';
  if (isResubmit && !trimmedReply) {
    throw new Error(
      'Please provide a reply to the clarification question before re-submitting.'
    );
  }

  const timestamp = nowIso();
  const nextClarifications = [...existing.clarifications];
  if (trimmedReply) {
    nextClarifications.push({
      id: createId('qrc'),
      message: trimmedReply,
      senderId: actor.id,
      senderName: actor.fullName,
      senderRole: actor.role,
      kind: 'reply',
      createdAt: timestamp,
    });
  }

  const statusEntry: QuotationRequestStatusEntry = {
    id: createId('qrsh'),
    fromStatus: existing.status,
    toStatus: 'Submitted',
    changedBy: actor.id,
    changedByName: actor.fullName,
    changedByRole: actor.role,
    remarks: isResubmit
      ? `Replied to clarification and re-submitted: ${trimmedReply}`
      : 'Submitted quotation request to estimation team.',
    timestamp,
  };

  const updated: QuotationRequest = {
    ...existing,
    status: 'Submitted',
    clarifications: nextClarifications,
    statusHistory: [...existing.statusHistory, statusEntry],
    updatedAt: timestamp,
  };

  db.quotationRequests[idx] = updated;
  writeDb(db);

  await logActivity(
    'QuotationRequest',
    updated.id,
    'SUBMITTED',
    isResubmit
      ? `Re-submitted ${updated.requestCode} with clarification reply.`
      : `Submitted ${updated.requestCode} for quotation review.`
  );
  await logActivity(
    'Lead',
    updated.leadId,
    'QR_SUBMITTED',
    isResubmit
      ? `Re-submitted quotation request ${updated.requestCode} after clarification.`
      : `Submitted quotation request ${updated.requestCode} for ${updated.leadCode}.`
  );

  // Automatically set linked Lead status to "Quotation Requested" (logged!)
  const freshLead = readDb().leads.find((l) => l.id === updated.leadId);
  if (freshLead && freshLead.status !== 'Quotation Requested') {
    await updateLeadStatus(freshLead.id, 'Quotation Requested');
  }

  notifyQuotationRequestsChanged();
  return clone(updated);
}

export async function startQuotationRequestReview(
  id: string
): Promise<QuotationRequest> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isQuotationReviewer(sessionUser.role)) {
    throw new Error('Only Quotation Executive or Super Admin can start review.');
  }

  const idx = db.quotationRequests.findIndex((qr) => qr.id === id);
  if (idx === -1) throw new Error('Quotation request not found.');

  const existing = db.quotationRequests[idx];
  if (existing.status !== 'Submitted') {
    throw new Error('Only Submitted requests can move to Under Review.');
  }

  const timestamp = nowIso();
  const statusEntry: QuotationRequestStatusEntry = {
    id: createId('qrsh'),
    fromStatus: existing.status,
    toStatus: 'Under Review',
    changedBy: actor.id,
    changedByName: actor.fullName,
    changedByRole: actor.role,
    remarks: 'Started reviewing quotation request requirements and items.',
    timestamp,
  };

  const updated: QuotationRequest = {
    ...existing,
    status: 'Under Review',
    assignedTo: actor.id,
    statusHistory: [...existing.statusHistory, statusEntry],
    updatedAt: timestamp,
  };

  db.quotationRequests[idx] = updated;
  writeDb(db);

  await logActivity(
    'QuotationRequest',
    updated.id,
    'UNDER_REVIEW',
    `${actor.fullName} started reviewing ${updated.requestCode}.`
  );
  await logActivity(
    'Lead',
    updated.leadId,
    'QR_UNDER_REVIEW',
    `Quotation request ${updated.requestCode} is now Under Review by ${actor.fullName}.`
  );

  notifyQuotationRequestsChanged();
  return clone(updated);
}

export async function askQuotationRequestClarification(
  id: string,
  question: string
): Promise<QuotationRequest> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isQuotationReviewer(sessionUser.role)) {
    throw new Error('Only Quotation Executive or Super Admin can ask for clarification.');
  }

  const trimmedQuestion = question?.trim() ?? '';
  if (!trimmedQuestion) {
    throw new Error('Please enter your clarification question.');
  }

  const idx = db.quotationRequests.findIndex((qr) => qr.id === id);
  if (idx === -1) throw new Error('Quotation request not found.');

  const existing = db.quotationRequests[idx];
  if (existing.status !== 'Under Review') {
    throw new Error(
      'Clarification can only be requested while the request is Under Review.'
    );
  }

  const timestamp = nowIso();
  const clarification: QuotationRequestClarification = {
    id: createId('qrc'),
    message: trimmedQuestion,
    senderId: actor.id,
    senderName: actor.fullName,
    senderRole: actor.role,
    kind: 'question',
    createdAt: timestamp,
  };

  const statusEntry: QuotationRequestStatusEntry = {
    id: createId('qrsh'),
    fromStatus: existing.status,
    toStatus: 'Clarification Required',
    changedBy: actor.id,
    changedByName: actor.fullName,
    changedByRole: actor.role,
    remarks: `Clarification asked: ${trimmedQuestion}`,
    timestamp,
  };

  const updated: QuotationRequest = {
    ...existing,
    status: 'Clarification Required',
    assignedTo: existing.assignedTo ?? actor.id,
    clarifications: [...existing.clarifications, clarification],
    statusHistory: [...existing.statusHistory, statusEntry],
    updatedAt: timestamp,
  };

  db.quotationRequests[idx] = updated;
  writeDb(db);

  await logActivity(
    'QuotationRequest',
    updated.id,
    'CLARIFICATION_ASKED',
    `${actor.fullName} requested clarification on ${updated.requestCode}: ${trimmedQuestion}`
  );
  await logActivity(
    'Lead',
    updated.leadId,
    'QR_CLARIFICATION_ASKED',
    `Clarification requested on ${updated.requestCode} by ${actor.fullName}: ${trimmedQuestion}`
  );

  notifyQuotationRequestsChanged();
  return clone(updated);
}

export async function acceptQuotationRequest(
  id: string,
  remarks?: string
): Promise<QuotationRequest> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isQuotationReviewer(sessionUser.role)) {
    throw new Error('Only Quotation Executive or Super Admin can accept requests.');
  }

  const idx = db.quotationRequests.findIndex((qr) => qr.id === id);
  if (idx === -1) throw new Error('Quotation request not found.');

  const existing = db.quotationRequests[idx];
  if (existing.status !== 'Under Review') {
    throw new Error('Only requests Under Review can be accepted for quotation.');
  }

  const timestamp = nowIso();
  const statusEntry: QuotationRequestStatusEntry = {
    id: createId('qrsh'),
    fromStatus: existing.status,
    toStatus: 'In Progress',
    changedBy: actor.id,
    changedByName: actor.fullName,
    changedByRole: actor.role,
    remarks: remarks?.trim() || 'Accepted for quotation preparation.',
    timestamp,
  };

  const updated: QuotationRequest = {
    ...existing,
    status: 'In Progress',
    assignedTo: actor.id,
    statusHistory: [...existing.statusHistory, statusEntry],
    updatedAt: timestamp,
  };

  db.quotationRequests[idx] = updated;
  writeDb(db);

  await logActivity(
    'QuotationRequest',
    updated.id,
    'ACCEPTED',
    `${actor.fullName} accepted ${updated.requestCode} for quotation preparation.`
  );
  await logActivity(
    'Lead',
    updated.leadId,
    'QR_ACCEPTED',
    `Quotation request ${updated.requestCode} accepted for quotation (In Progress) by ${actor.fullName}.`
  );

  notifyQuotationRequestsChanged();
  return clone(updated);
}

export async function markQuotationRequestPrepared(
  id: string,
  quotationCode?: string
): Promise<QuotationRequest> {
  const db = readDb();
  const actor = getActiveActorSync(db);
  const idx = db.quotationRequests.findIndex((qr) => qr.id === id);
  if (idx === -1) throw new Error('Quotation request not found.');

  const existing = db.quotationRequests[idx];
  const timestamp = nowIso();
  const statusEntry: QuotationRequestStatusEntry = {
    id: createId('qrsh'),
    fromStatus: existing.status,
    toStatus: 'Quotation Prepared',
    changedBy: actor.id,
    changedByName: actor.fullName,
    changedByRole: actor.role,
    remarks: quotationCode
      ? `Quotation ${quotationCode} submitted for approval.`
      : 'Quotation prepared and submitted for approval.',
    timestamp,
  };

  const updated: QuotationRequest = {
    ...existing,
    status: 'Quotation Prepared',
    statusHistory: [...existing.statusHistory, statusEntry],
    updatedAt: timestamp,
  };

  db.quotationRequests[idx] = updated;
  writeDb(db);

  await logActivity(
    'QuotationRequest',
    updated.id,
    'QUOTATION_PREPARED',
    `Marked ${updated.requestCode} as Quotation Prepared${quotationCode ? ` (${quotationCode})` : ''}.`
  );

  notifyQuotationRequestsChanged();
  return clone(updated);
}

export async function deleteQuotationRequest(id: string): Promise<void> {
  const db = readDb();
  const existing = db.quotationRequests.find((qr) => qr.id === id);
  if (!existing) throw new Error('Quotation request not found.');
  db.quotationRequests = db.quotationRequests.filter((qr) => qr.id !== id);
  writeDb(db);
  await logActivity(
    'QuotationRequest',
    id,
    'DELETED',
    `Deleted quotation request ${existing.requestCode}.`
  );
  notifyQuotationRequestsChanged();
}

// ---------------------------------------------------------------------------
// Quotations API (Stage 7)
// ---------------------------------------------------------------------------

export interface QuotationLineItemInput {
  id?: string;
  productName: string;
  description?: string;
  hsnSacCode?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
}

export interface CreateQuotationFromRequestInput {
  quotationRequestId: string;
  quotationDate: string;
  validityDays: number;
  items: QuotationLineItemInput[];
  paymentTerms: string;
  deliveryTerms: string;
  termsAndConditions: string;
  internalNotes?: string;
  attachmentPdfName?: string;
  attachmentPdfDataUrl?: string;
  action?: 'draft' | 'submit';
}

export interface UpdateQuotationDetailsInput {
  quotationDate: string;
  validityDays: number;
  items: QuotationLineItemInput[];
  paymentTerms: string;
  deliveryTerms: string;
  termsAndConditions: string;
  internalNotes?: string;
  attachmentPdfName?: string;
  attachmentPdfDataUrl?: string;
  action?: 'draft' | 'submit';
}

function normalizeLegacyQuotation(
  qt: Quotation,
  clients: Client[],
  requests: QuotationRequest[],
  companySettings: CompanySettings
): Quotation {
  const statusMap: Record<string, QuotationStatus> = {
    'Pending Approval': 'Pending Level 1 Approval',
    'Sent to Client': 'Shared with Client',
    'Under Negotiation': 'Negotiation',
    Lost: 'Rejected by Client',
    Revised: 'Superseded',
    Expired: 'Superseded',
  };
  const nextStatus = statusMap[qt.status] ?? qt.status;
  const matchedClient = clients.find((c) => c.id === qt.clientId);
  const matchedRequest = qt.quotationRequestId
    ? requests.find((r) => r.id === qt.quotationRequestId)
    : undefined;

  const normalizedItems: QuotationItem[] = (qt.items ?? []).map((item, idx) => {
    const calc = calculateLineItem({
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountPercent: item.discountPercent ?? 0,
      gstPercent: item.gstPercent ?? 18,
    });
    return {
      ...item,
      srNo: item.srNo ?? idx + 1,
      productName: item.productName?.trim() || item.description?.trim() || `Item ${idx + 1}`,
      description: item.productName ? item.description ?? '' : '',
      hsnSacCode: item.hsnSacCode ?? '',
      unit: item.unit || 'Nos',
      grossAmount: item.grossAmount ?? calc.grossAmount,
      discountAmount: item.discountAmount ?? calc.discountAmount,
      taxableAmount: item.taxableAmount ?? calc.taxableAmount,
      gstAmount: item.gstAmount ?? calc.gstAmount,
      totalAmount: item.totalAmount ?? calc.totalAmount,
    };
  });

  const summary = calculateQuotationSummary(
    normalizedItems,
    matchedClient?.state,
    companySettings?.state
  );

  const versionNum = typeof qt.version === 'number' ? qt.version : 0;
  const revision = qt.revision?.trim() || `R${versionNum === 1 && qt.id === 'qt_1' ? 0 : versionNum}`;
  const validityDays =
    typeof qt.validityDays === 'number' && qt.validityDays > 0
      ? qt.validityDays
      : companySettings?.quotationValidityDays || 30;

  return {
    ...qt,
    status: nextStatus,
    revision,
    version: revision === 'R0' ? 0 : versionNum,
    clientName: qt.clientName || matchedClient?.companyName || 'Unknown Client',
    requestCode: qt.requestCode || matchedRequest?.requestCode,
    validityDays,
    validUntil:
      qt.validUntil || computeValidUntilDate(qt.quotationDate, validityDays),
    items: normalizedItems,
    taxType: qt.taxType || summary.taxType,
    subtotal: qt.subtotal ?? summary.subtotal,
    discountTotal: qt.discountTotal ?? summary.discountTotal,
    taxableValue: qt.taxableValue ?? summary.taxableValue,
    cgstAmount: qt.cgstAmount ?? summary.cgstAmount,
    sgstAmount: qt.sgstAmount ?? summary.sgstAmount,
    igstAmount: qt.igstAmount ?? summary.igstAmount,
    taxTotal: qt.taxTotal ?? summary.taxTotal,
    roundOff: qt.roundOff ?? summary.roundOff,
    grandTotal: qt.grandTotal ?? summary.grandTotal,
    amountInWords: qt.amountInWords || summary.amountInWords,
    internalNotes: qt.internalNotes ?? qt.notes ?? '',
  };
}

function normalizeLegacyApprovalRecord(
  record: ApprovalRecord,
  quotations: Quotation[],
  users: User[]
): ApprovalRecord {
  const matchedQt = quotations.find((q) => q.id === record.quotationId);
  const matchedUser = users.find((u) => u.id === record.approverId);
  const approvalLevel: ApprovalLevelNumber =
    record.approvalLevel === 1 || record.approvalLevel === 2
      ? record.approvalLevel
      : record.level === 'UPPER_MANAGER' || record.approverRole === 'UPPER_MANAGER'
        ? 2
        : 1;
  const action: ApprovalAction =
    record.action ??
    (record.status === 'Pending' ? 'Submitted' : record.status);
  const approverName =
    record.approverName?.trim() || matchedUser?.fullName || 'Unknown User';
  const revision = record.revision?.trim() || matchedQt?.revision || 'R0';

  if (
    record.approvalLevel === approvalLevel &&
    record.action === action &&
    record.approverName === approverName &&
    record.revision === revision
  ) {
    return record;
  }

  return {
    ...record,
    approvalLevel,
    action,
    approverName,
    revision,
  };
}

function wasQuotationApproved(
  quotation: Quotation,
  approvals: ApprovalRecord[]
): boolean {
  if (quotation.approvedAt) return true;
  if (
    quotation.status === 'Approved' ||
    quotation.status === 'Shared with Client' ||
    quotation.status === 'Negotiation' ||
    quotation.status === 'Accepted' ||
    quotation.status === 'Rejected by Client'
  ) {
    return true;
  }
  return approvals.some(
    (a) =>
      a.quotationId === quotation.id &&
      a.approvalLevel === 2 &&
      a.action === 'Approved'
  );
}

function canUserViewQuotation(
  sessionUser: User | null,
  quotation: Quotation,
  leads: Lead[],
  users: User[],
  approvals: ApprovalRecord[] = []
): boolean {
  if (!sessionUser) return false;
  if (
    sessionUser.role === 'SUPER_ADMIN' ||
    sessionUser.role === 'QUOTATION_EXECUTIVE'
  ) {
    return true;
  }
  if (
    sessionUser.role === 'SENIOR_MANAGER' ||
    sessionUser.role === 'UPPER_MANAGER'
  ) {
    return quotation.status !== 'Draft';
  }
  if (
    sessionUser.role === 'SALES_MANAGER' ||
    sessionUser.role === 'SALES_EXECUTIVE'
  ) {
    // Sales roles NEVER see Draft, Pending Level 1/2 Approval, Rejected, Changes Requested,
    // or a Superseded revision that was never approved at Level 2.
    if (!isQuotationVisibleToSales(quotation.status)) {
      return false;
    }
    if (
      quotation.status === 'Superseded' &&
      !wasQuotationApproved(quotation, approvals)
    ) {
      return false;
    }
    const linkedLead = leads.find((l) => l.id === quotation.leadId);
    if (!linkedLead) return false;
    return canUserViewLead(sessionUser, linkedLead, users);
  }
  return false;
}

function computeDiscountPercent(quotation: Pick<Quotation, 'subtotal' | 'discountTotal'>): number {
  if (!quotation.subtotal || quotation.subtotal <= 0) return 0;
  return Number(((quotation.discountTotal / quotation.subtotal) * 100).toFixed(2));
}

function recordSubmissionApprovalEntry(
  db: DatabaseState,
  quotation: Quotation,
  actor: { id: string; fullName: string; role: UserRole },
  timestamp: string,
  wasResubmission: boolean
): ApprovalRecord {
  const entry: ApprovalRecord = {
    id: createId('apr'),
    quotationId: quotation.id,
    quotationCode: quotation.quotationCode,
    revision: quotation.revision || 'R0',
    requestedBy: actor.id,
    approverId: actor.id,
    approverName: actor.fullName,
    approverRole: actor.role,
    level: 'SENIOR_MANAGER',
    approvalLevel: 1,
    action: 'Submitted',
    status: 'Pending',
    quotationAmount: quotation.grandTotal,
    discountPercent: computeDiscountPercent(quotation),
    requestedAt: timestamp,
    decidedAt: timestamp,
    remarks: wasResubmission
      ? `Re-submitted ${quotation.quotationCode} (${quotation.revision || 'R0'}) for Level 1 Approval after requested changes.`
      : `Submitted ${quotation.quotationCode} (${quotation.revision || 'R0'}) for Level 1 Approval.`,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };
  db.approvals.unshift(entry);
  return entry;
}

function isQuotationAuthor(role: UserRole): boolean {
  return role === 'QUOTATION_EXECUTIVE' || role === 'SUPER_ADMIN';
}

function buildComputedQuotationItems(
  quotationId: string,
  itemsInput: QuotationLineItemInput[],
  actorId: string,
  timestamp: string
): QuotationItem[] {
  if (!itemsInput || itemsInput.length === 0) {
    throw new Error('Add at least one line item to the quotation.');
  }
  return itemsInput.map((row, idx) => {
    const productName = row.productName?.trim() ?? '';
    if (!productName) {
      throw new Error(`Item #${idx + 1}: Product / Service name is required.`);
    }
    const quantity = Number(row.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(`Item #${idx + 1}: Quantity must be greater than 0.`);
    }
    const unitPrice = Number(row.unitPrice ?? 0);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error(`Item #${idx + 1}: Unit price must be 0 or greater.`);
    }
    const discountPercent = Number(row.discountPercent ?? 0);
    if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
      throw new Error(`Item #${idx + 1}: Discount % must be between 0 and 100.`);
    }
    const gstPercent = Number(row.gstPercent ?? 18);
    if (!Number.isFinite(gstPercent) || gstPercent < 0 || gstPercent > 28) {
      throw new Error(`Item #${idx + 1}: Select a valid GST rate.`);
    }

    const calc = calculateLineItem({
      quantity,
      unitPrice,
      discountPercent,
      gstPercent,
    });

    return {
      id: row.id || createId('qi'),
      quotationId,
      srNo: idx + 1,
      productName,
      description: row.description?.trim() ?? '',
      hsnSacCode: row.hsnSacCode?.trim() ?? '',
      unit: row.unit?.trim() || 'Nos',
      quantity,
      unitPrice,
      grossAmount: calc.grossAmount,
      discountPercent,
      discountAmount: calc.discountAmount,
      taxableAmount: calc.taxableAmount,
      gstPercent,
      gstAmount: calc.gstAmount,
      totalAmount: calc.totalAmount,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actorId,
    };
  });
}

export async function previewNextQuotationCode(): Promise<string> {
  const db = readDb();
  const next = (db.counters.QT ?? 0) + 1;
  return formatCode('QT', next);
}

export async function getQuotations(
  filters: QuotationFilters = {}
): Promise<Quotation[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const filtered = db.quotations.filter((qt) => {
    if (!canUserViewQuotation(sessionUser, qt, db.leads, db.users, db.approvals)) {
      return false;
    }
    if (filters.status && qt.status !== filters.status) return false;
    if (filters.clientId && qt.clientId !== filters.clientId) return false;
    if (filters.leadId && qt.leadId !== filters.leadId) return false;
    if (filters.preparedBy && qt.preparedBy !== filters.preparedBy) return false;
    if (filters.salesExecutiveId && qt.salesExecutiveId !== filters.salesExecutiveId) {
      return false;
    }
    return matchesSearch(
      [
        qt.quotationCode,
        qt.revision,
        qt.leadCode,
        qt.requestCode,
        qt.clientName,
        qt.notes,
      ],
      filters.search
    );
  });

  filtered.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  return clone(filtered);
}

export async function getQuotationsByLead(leadId: string): Promise<Quotation[]> {
  return getQuotations({ leadId });
}

export async function getQuotationsByRequest(
  quotationRequestId: string
): Promise<Quotation[]> {
  const visible = await getQuotations();
  return visible.filter((q) => q.quotationRequestId === quotationRequestId);
}

export async function getQuotation(id: string): Promise<Quotation | null> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const found = db.quotations.find((qt) => qt.id === id);
  if (!found) return null;
  if (!canUserViewQuotation(sessionUser, found, db.leads, db.users, db.approvals)) {
    return null;
  }
  return clone(found);
}

export async function createQuotationFromRequest(
  data: CreateQuotationFromRequestInput
): Promise<Quotation> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isQuotationAuthor(sessionUser.role)) {
    throw new Error(
      'Only Quotation Executive or Super Admin can create quotations.'
    );
  }

  const request = db.quotationRequests.find(
    (qr) => qr.id === data.quotationRequestId
  );
  if (!request) {
    throw new Error('Linked quotation request could not be found.');
  }
  if (request.status !== 'In Progress') {
    throw new Error(
      'Quotations can only be created from requests with status "In Progress".'
    );
  }

  const lead = db.leads.find((l) => l.id === request.leadId);
  const client = db.clients.find((c) => c.id === request.clientId);

  if (!data.quotationDate?.trim()) {
    throw new Error('Quotation date is required.');
  }
  const validityDays = Number(data.validityDays);
  if (!Number.isFinite(validityDays) || validityDays < 1 || validityDays > 365) {
    throw new Error('Validity days must be between 1 and 365.');
  }

  const timestamp = nowIso();
  const quotationId = createId('qt');
  const computedItems = buildComputedQuotationItems(
    quotationId,
    data.items,
    actor.id,
    timestamp
  );
  const summary = calculateQuotationSummary(
    computedItems,
    client?.state,
    db.companySettings.state
  );
  const validUntil = computeValidUntilDate(data.quotationDate.trim(), validityDays);

  const quotationCode = await generateCode('QT');
  const freshDb = readDb();
  const action = data.action ?? 'draft';
  const status: QuotationStatus =
    action === 'submit' ? 'Pending Level 1 Approval' : 'Draft';

  const created: Quotation = {
    id: quotationId,
    quotationCode,
    revision: 'R0',
    version: 0,
    parentQuotationId: null,
    leadId: request.leadId,
    leadCode: request.leadCode,
    quotationRequestId: request.id,
    requestCode: request.requestCode,
    clientId: request.clientId,
    clientName: client?.companyName ?? request.clientName,
    preparedBy: actor.id,
    salesExecutiveId: lead?.assignedTo ?? request.requestedBy,
    status,
    quotationDate: data.quotationDate.trim(),
    validityDays,
    validUntil,
    items: computedItems,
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
    paymentTerms: data.paymentTerms?.trim() ?? '',
    deliveryTerms: data.deliveryTerms?.trim() ?? '',
    termsAndConditions: data.termsAndConditions?.trim() ?? '',
    internalNotes: data.internalNotes?.trim() || '',
    attachmentPdfName: data.attachmentPdfName,
    attachmentPdfDataUrl: data.attachmentPdfDataUrl,
    notes: data.internalNotes?.trim() || '',
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };

  freshDb.quotations.unshift(created);
  if (action === 'submit') {
    recordSubmissionApprovalEntry(freshDb, created, actor, timestamp, false);
  }
  writeDb(freshDb);
  if (action === 'submit') {
    notifyApprovalsChanged();
  }

  await logActivity(
    'Quotation',
    created.id,
    action === 'submit' ? 'SUBMITTED_FOR_APPROVAL' : 'CREATED',
    action === 'submit'
      ? `Created ${created.quotationCode} (${created.revision}) and submitted for Level 1 Approval.`
      : `Created draft quotation ${created.quotationCode} (${created.revision}) for ${created.clientName}.`
  );

  if (action === 'submit') {
    await markQuotationRequestPrepared(request.id, created.quotationCode);
    await logActivity(
      'Lead',
      created.leadId,
      'QUOTATION_SUBMITTED',
      `Quotation ${created.quotationCode} (${created.revision}) submitted for Level 1 Approval by ${actor.fullName}.`
    );
  }

  return clone(created);
}

export async function updateQuotationDetails(
  id: string,
  data: UpdateQuotationDetailsInput
): Promise<Quotation> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isQuotationAuthor(sessionUser.role)) {
    throw new Error(
      'Only Quotation Executive or Super Admin can edit quotations.'
    );
  }

  const idx = db.quotations.findIndex((qt) => qt.id === id);
  if (idx === -1) throw new Error('Quotation not found.');

  const existing = db.quotations[idx];
  if (!canEditQuotationStatus(existing.status)) {
    throw new Error(
      'Quotations can only be edited while in Draft or Changes Requested status.'
    );
  }

  if (!data.quotationDate?.trim()) {
    throw new Error('Quotation date is required.');
  }
  const validityDays = Number(data.validityDays);
  if (!Number.isFinite(validityDays) || validityDays < 1 || validityDays > 365) {
    throw new Error('Validity days must be between 1 and 365.');
  }

  const client = db.clients.find((c) => c.id === existing.clientId);
  const timestamp = nowIso();
  const computedItems = buildComputedQuotationItems(
    existing.id,
    data.items,
    actor.id,
    timestamp
  );
  const summary = calculateQuotationSummary(
    computedItems,
    client?.state,
    db.companySettings.state
  );
  const validUntil = computeValidUntilDate(data.quotationDate.trim(), validityDays);

  const action = data.action ?? 'draft';
  const nextStatus: QuotationStatus =
    action === 'submit' ? 'Pending Level 1 Approval' : existing.status;

  const updated: Quotation = {
    ...existing,
    status: nextStatus,
    quotationDate: data.quotationDate.trim(),
    validityDays,
    validUntil,
    items: computedItems,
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
    paymentTerms: data.paymentTerms?.trim() ?? '',
    deliveryTerms: data.deliveryTerms?.trim() ?? '',
    termsAndConditions: data.termsAndConditions?.trim() ?? '',
    internalNotes: data.internalNotes?.trim() || '',
    attachmentPdfName: data.attachmentPdfName,
    attachmentPdfDataUrl: data.attachmentPdfDataUrl,
    notes: data.internalNotes?.trim() || '',
    updatedAt: timestamp,
  };

  db.quotations[idx] = updated;
  if (action === 'submit') {
    recordSubmissionApprovalEntry(
      db,
      updated,
      actor,
      timestamp,
      existing.status === 'Changes Requested'
    );
  }
  writeDb(db);
  if (action === 'submit') {
    notifyApprovalsChanged();
  }

  await logActivity(
    'Quotation',
    updated.id,
    action === 'submit' ? 'SUBMITTED_FOR_APPROVAL' : 'UPDATED',
    action === 'submit'
      ? `Updated ${updated.quotationCode} (${updated.revision}) and submitted for Level 1 Approval.`
      : `Updated quotation ${updated.quotationCode} (${updated.revision}).`
  );

  if (action === 'submit') {
    if (updated.quotationRequestId) {
      const linkedReq = db.quotationRequests.find(
        (r) => r.id === updated.quotationRequestId
      );
      if (linkedReq && linkedReq.status !== 'Quotation Prepared') {
        await markQuotationRequestPrepared(linkedReq.id, updated.quotationCode);
      }
    }
    await logActivity(
      'Lead',
      updated.leadId,
      'QUOTATION_SUBMITTED',
      `Quotation ${updated.quotationCode} (${updated.revision}) submitted for Level 1 Approval by ${actor.fullName}.`
    );
  }

  return clone(updated);
}

export async function submitQuotationForApproval(id: string): Promise<Quotation> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isQuotationAuthor(sessionUser.role)) {
    throw new Error(
      'Only Quotation Executive or Super Admin can submit quotations for approval.'
    );
  }

  const idx = db.quotations.findIndex((qt) => qt.id === id);
  if (idx === -1) throw new Error('Quotation not found.');

  const existing = db.quotations[idx];
  if (!canEditQuotationStatus(existing.status)) {
    throw new Error(
      'Only quotations in Draft or Changes Requested status can be submitted for approval.'
    );
  }
  if (!existing.items || existing.items.length === 0) {
    throw new Error('Add at least one line item before submitting for approval.');
  }

  const timestamp = nowIso();
  const updated: Quotation = {
    ...existing,
    status: 'Pending Level 1 Approval',
    updatedAt: timestamp,
  };

  db.quotations[idx] = updated;
  recordSubmissionApprovalEntry(
    db,
    updated,
    actor,
    timestamp,
    existing.status === 'Changes Requested'
  );
  writeDb(db);
  notifyApprovalsChanged();

  if (updated.quotationRequestId) {
    const linkedReq = db.quotationRequests.find(
      (r) => r.id === updated.quotationRequestId
    );
    if (linkedReq && linkedReq.status !== 'Quotation Prepared') {
      await markQuotationRequestPrepared(linkedReq.id, updated.quotationCode);
    }
  }

  await logActivity(
    'Quotation',
    updated.id,
    'SUBMITTED_FOR_APPROVAL',
    `Submitted ${updated.quotationCode} (${updated.revision}) for Level 1 Approval.`
  );
  await logActivity(
    'Lead',
    updated.leadId,
    'QUOTATION_SUBMITTED',
    `Quotation ${updated.quotationCode} (${updated.revision}) submitted for Level 1 Approval by ${actor.fullName}.`
  );

  return clone(updated);
}

export async function getQuotationRevisions(
  quotationIdOrCode: string
): Promise<Quotation[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const target = db.quotations.find(
    (q) => q.id === quotationIdOrCode || q.quotationCode === quotationIdOrCode
  );
  const code = target ? target.quotationCode : quotationIdOrCode;

  const revisions = db.quotations
    .filter(
      (q) =>
        q.quotationCode === code &&
        canUserViewQuotation(sessionUser, q, db.leads, db.users, db.approvals)
    )
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0));

  return clone(revisions);
}

export async function createQuotationRevision(
  quotationId: string
): Promise<Quotation> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const actor = getActiveActorSync(db);

  if (!sessionUser || !isQuotationAuthor(sessionUser.role)) {
    throw new Error(
      'Only Quotation Executive or Super Admin can create a quotation revision.'
    );
  }

  const idx = db.quotations.findIndex((qt) => qt.id === quotationId);
  if (idx === -1) throw new Error('Quotation not found.');

  const existing = db.quotations[idx];
  if (!canCreateRevisionFromStatus(existing.status)) {
    throw new Error(
      'Revisions can only be created from Rejected, Changes Requested, or Negotiation quotations.'
    );
  }

  const siblings = db.quotations.filter(
    (qt) => qt.quotationCode === existing.quotationCode
  );
  const hasNewerRevision = siblings.some(
    (qt) => qt.id !== existing.id && (qt.version ?? 0) > (existing.version ?? 0)
  );
  if (hasNewerRevision) {
    throw new Error(
      `A newer revision already exists for ${existing.quotationCode}. Create revisions from the latest version only.`
    );
  }

  const { revision, version } = computeNextRevision(
    siblings.map((qt) => qt.revision || `R${qt.version ?? 0}`)
  );

  const timestamp = nowIso();
  const today = timestamp.slice(0, 10);
  const newId = createId('qt');

  // Mark old version as Superseded (read-only)
  const supersededOld: Quotation = {
    ...existing,
    status: 'Superseded',
    updatedAt: timestamp,
  };
  db.quotations[idx] = supersededOld;

  const copiedItems: QuotationItem[] = existing.items.map((item, i) => ({
    ...item,
    id: createId('qi'),
    quotationId: newId,
    srNo: i + 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  }));

  const newRevision: Quotation = {
    ...existing,
    id: newId,
    quotationCode: existing.quotationCode,
    revision,
    version,
    parentQuotationId: existing.id,
    preparedBy: actor.id,
    status: 'Draft',
    approvedAt: null,
    sharedDate: null,
    sharedAt: null,
    sharedVia: null,
    sharingRemarks: undefined,
    sharedBy: null,
    sharedByName: null,
    revisionRequested: false,
    revisionRequestedAt: null,
    revisionRequestedBy: null,
    revisionRequestedByName: null,
    revisionRequestNotes: undefined,
    revisionRequestedFromNegotiationId: null,
    finalAgreedAmount: null,
    closedDate: null,
    closureRemarks: undefined,
    clientRejectionReason: undefined,
    closedBy: null,
    closedByName: null,
    quotationDate: today,
    validUntil: computeValidUntilDate(today, existing.validityDays || 30),
    items: copiedItems,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };

  db.quotations.unshift(newRevision);
  writeDb(db);
  notifyApprovalsChanged();

  await logActivity(
    'Quotation',
    supersededOld.id,
    'SUPERSEDED',
    `Marked ${supersededOld.quotationCode} (${supersededOld.revision}) as Superseded upon creating ${revision}.`
  );
  await logActivity(
    'Quotation',
    newRevision.id,
    'REVISION_CREATED',
    `Created revision ${newRevision.quotationCode} (${newRevision.revision}) in Draft status from ${supersededOld.revision}.`
  );
  await logActivity(
    'Lead',
    newRevision.leadId,
    'QUOTATION_REVISION_CREATED',
    `Created quotation revision ${newRevision.quotationCode} (${newRevision.revision}) replacing ${supersededOld.revision}.`
  );

  return clone(newRevision);
}

export async function createQuotation(
  data: Omit<CreatePayload<Quotation>, 'quotationCode'> & { quotationCode?: string }
): Promise<Quotation> {
  const quotationCode = data.quotationCode || (await generateCode('QT'));
  const db = readDb();
  const actor = getActiveActorSync(db);
  const timestamp = nowIso();
  const created: Quotation = {
    ...data,
    quotationCode,
    id: createId('qt'),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };
  db.quotations.unshift(created);
  writeDb(db);
  await logActivity(
    'Quotation',
    created.id,
    'CREATED',
    `Created quotation ${created.quotationCode} (${created.revision || 'R0'}).`
  );
  return clone(created);
}

export async function updateQuotation(
  id: string,
  data: UpdatePayload<Quotation>
): Promise<Quotation> {
  const db = readDb();
  const idx = db.quotations.findIndex((qt) => qt.id === id);
  if (idx === -1) throw new Error('Quotation not found.');
  const updated: Quotation = { ...db.quotations[idx], ...data, updatedAt: nowIso() };
  db.quotations[idx] = updated;
  writeDb(db);
  await logActivity(
    'Quotation',
    updated.id,
    'UPDATED',
    `Updated quotation ${updated.quotationCode}.`
  );
  return clone(updated);
}

export async function deleteQuotation(id: string): Promise<void> {
  const db = readDb();
  const existing = db.quotations.find((qt) => qt.id === id);
  if (!existing) throw new Error('Quotation not found.');
  db.quotations = db.quotations.filter((qt) => qt.id !== id);
  writeDb(db);
  await logActivity('Quotation', id, 'DELETED', `Deleted quotation ${existing.quotationCode}.`);
}

// ---------------------------------------------------------------------------
// Approvals API (Stage 8 Two-Level Mandatory Approval Workflow)
// ---------------------------------------------------------------------------

export type ApprovalQueueTab = 'pending' | 'approved' | 'rejected_returned' | 'all';

export interface QuotationApprovalDecisionInput {
  decision: ApprovalDecisionAction;
  remarks?: string;
  rejectionReason?: string;
}

export async function getApprovals(filters: ApprovalFilters = {}): Promise<ApprovalRecord[]> {
  const db = readDb();
  const filtered = db.approvals.filter((a) => {
    if (filters.quotationId && a.quotationId !== filters.quotationId) return false;
    if (filters.quotationCode && a.quotationCode !== filters.quotationCode) return false;
    if (filters.approverId && a.approverId !== filters.approverId) return false;
    if (filters.status && a.status !== filters.status) return false;
    if (filters.action && a.action !== filters.action) return false;
    if (filters.level && a.level !== filters.level) return false;
    if (filters.approvalLevel && a.approvalLevel !== filters.approvalLevel) return false;
    return true;
  });
  filtered.sort((a, b) => {
    const tA = new Date(a.decidedAt || a.createdAt).getTime();
    const tB = new Date(b.decidedAt || b.createdAt).getTime();
    return tB - tA;
  });
  return clone(filtered);
}

export async function getApprovalHistoryByQuotation(
  quotationId: string,
  includeAllRevisions = false
): Promise<ApprovalRecord[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const qt = db.quotations.find((q) => q.id === quotationId);
  if (!qt || !canUserViewQuotation(sessionUser, qt, db.leads, db.users, db.approvals)) {
    return [];
  }

  if (includeAllRevisions) {
    return getApprovals({ quotationCode: qt.quotationCode });
  }
  return getApprovals({ quotationId: qt.id });
}

export async function getPendingApprovalCount(): Promise<number> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return 0;

  if (sessionUser.role === 'SENIOR_MANAGER') {
    return db.quotations.filter(
      (q) => q.status === 'Pending Level 1 Approval'
    ).length;
  }
  if (sessionUser.role === 'UPPER_MANAGER') {
    return db.quotations.filter(
      (q) => q.status === 'Pending Level 2 Approval'
    ).length;
  }
  if (sessionUser.role === 'SUPER_ADMIN') {
    return db.quotations.filter(
      (q) =>
        q.status === 'Pending Level 1 Approval' ||
        q.status === 'Pending Level 2 Approval'
    ).length;
  }
  return 0;
}

export async function getApprovalQueue(
  tab: ApprovalQueueTab = 'pending'
): Promise<Quotation[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  let matched: Quotation[] = [];

  if (sessionUser.role === 'SENIOR_MANAGER') {
    if (tab === 'pending') {
      matched = db.quotations.filter(
        (q) => q.status === 'Pending Level 1 Approval'
      );
    } else if (tab === 'approved') {
      const approvedIds = new Set(
        db.approvals
          .filter(
            (a) =>
              a.approvalLevel === 1 &&
              a.action === 'Approved' &&
              a.approverId === sessionUser.id
          )
          .map((a) => a.quotationId)
      );
      matched = db.quotations.filter((q) => approvedIds.has(q.id));
    } else if (tab === 'rejected_returned') {
      const returnedIds = new Set(
        db.approvals
          .filter(
            (a) =>
              a.approvalLevel === 1 &&
              (a.action === 'Rejected' || a.action === 'Changes Requested') &&
              a.approverId === sessionUser.id
          )
          .map((a) => a.quotationId)
      );
      matched = db.quotations.filter((q) => returnedIds.has(q.id));
    } else {
      matched = db.quotations.filter((q) => q.status !== 'Draft');
    }
  } else if (sessionUser.role === 'UPPER_MANAGER') {
    if (tab === 'pending') {
      matched = db.quotations.filter(
        (q) => q.status === 'Pending Level 2 Approval'
      );
    } else if (tab === 'approved') {
      const approvedIds = new Set(
        db.approvals
          .filter(
            (a) =>
              a.approvalLevel === 2 &&
              a.action === 'Approved' &&
              a.approverId === sessionUser.id
          )
          .map((a) => a.quotationId)
      );
      matched = db.quotations.filter((q) => approvedIds.has(q.id));
    } else if (tab === 'rejected_returned') {
      const returnedIds = new Set(
        db.approvals
          .filter(
            (a) =>
              a.approvalLevel === 2 &&
              (a.action === 'Rejected' || a.action === 'Changes Requested') &&
              a.approverId === sessionUser.id
          )
          .map((a) => a.quotationId)
      );
      matched = db.quotations.filter((q) => returnedIds.has(q.id));
    } else {
      matched = db.quotations.filter((q) => q.status !== 'Draft');
    }
  } else if (sessionUser.role === 'SUPER_ADMIN') {
    const nonDrafts = db.quotations.filter((q) => q.status !== 'Draft');
    if (tab === 'pending') {
      matched = nonDrafts.filter(
        (q) =>
          q.status === 'Pending Level 1 Approval' ||
          q.status === 'Pending Level 2 Approval'
      );
    } else if (tab === 'approved') {
      matched = nonDrafts.filter((q) =>
        wasQuotationApproved(q, db.approvals)
      );
    } else if (tab === 'rejected_returned') {
      matched = nonDrafts.filter(
        (q) => q.status === 'Rejected' || q.status === 'Changes Requested'
      );
    } else {
      matched = nonDrafts;
    }
  } else {
    return [];
  }

  matched.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  return clone(matched);
}

export async function decideQuotationApproval(
  quotationId: string,
  input: QuotationApprovalDecisionInput
): Promise<{ quotation: Quotation; record: ApprovalRecord }> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) {
    throw new Error('You must be signed in to act on approvals.');
  }

  const idx = db.quotations.findIndex((qt) => qt.id === quotationId);
  if (idx === -1) {
    throw new Error('Quotation not found.');
  }

  const existing = db.quotations[idx];
  const latestCycleL1 = getLatestCycleLevel1Approval(db.approvals, existing.id);

  const eligibility = canUserActOnApproval({
    userRole: sessionUser.role,
    userId: sessionUser.id,
    quotationStatus: existing.status,
    latestCycleLevel1Approval: latestCycleL1,
  });

  if (!eligibility.allowed || !eligibility.level) {
    throw new Error(
      eligibility.reason ?? 'You are not permitted to act on this quotation.'
    );
  }

  const validationError = validateApprovalDecision(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const level = eligibility.level;
  const nextStatus = getNextStatusAfterApprovalDecision(level, input.decision);
  const timestamp = nowIso();

  const updatedQuotation: Quotation = {
    ...existing,
    status: nextStatus,
    approvedAt: nextStatus === 'Approved' ? timestamp : existing.approvedAt ?? null,
    updatedAt: timestamp,
  };

  const record: ApprovalRecord = {
    id: createId('apr'),
    quotationId: existing.id,
    quotationCode: existing.quotationCode,
    revision: existing.revision || 'R0',
    requestedBy: existing.preparedBy,
    approverId: sessionUser.id,
    approverName: sessionUser.fullName,
    approverRole: sessionUser.role,
    level: level === 1 ? 'SENIOR_MANAGER' : 'UPPER_MANAGER',
    approvalLevel: level,
    action: input.decision,
    status: input.decision,
    quotationAmount: existing.grandTotal,
    discountPercent: computeDiscountPercent(existing),
    requestedAt: existing.updatedAt,
    decidedAt: timestamp,
    remarks: input.remarks?.trim() || undefined,
    rejectionReason:
      input.decision === 'Rejected' ? input.rejectionReason?.trim() : undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: sessionUser.id,
  };

  db.quotations[idx] = updatedQuotation;
  db.approvals.unshift(record);
  writeDb(db);
  notifyApprovalsChanged();

  const levelTag = level === 1 ? 'Level 1' : 'Level 2';
  const detailText =
    input.decision === 'Rejected'
      ? ` Reason: ${record.rejectionReason}`
      : record.remarks
        ? ` Remarks: ${record.remarks}`
        : '';

  const actionKey =
    input.decision === 'Approved'
      ? `LEVEL_${level}_APPROVED`
      : input.decision === 'Rejected'
        ? `LEVEL_${level}_REJECTED`
        : `LEVEL_${level}_CHANGES_REQUESTED`;

  const description = `${sessionUser.fullName} (${levelTag}) marked ${updatedQuotation.quotationCode} (${updatedQuotation.revision}) as ${input.decision} -> ${nextStatus}.${detailText}`;

  await logActivity('ApprovalRecord', record.id, actionKey, description);
  await logActivity('Quotation', updatedQuotation.id, actionKey, description);
  await logActivity('Lead', updatedQuotation.leadId, actionKey, description);

  return {
    quotation: clone(updatedQuotation),
    record: clone(record),
  };
}

export async function getApproval(id: string): Promise<ApprovalRecord | null> {
  const db = readDb();
  const found = db.approvals.find((a) => a.id === id);
  return found ? clone(found) : null;
}

export async function createApproval(
  data: CreatePayload<ApprovalRecord>
): Promise<ApprovalRecord> {
  const db = readDb();
  const actor = getActiveActorSync(db);
  const timestamp = nowIso();
  const created: ApprovalRecord = {
    ...data,
    id: createId('apr'),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };
  db.approvals.unshift(created);
  writeDb(db);
  notifyApprovalsChanged();
  await logActivity(
    'ApprovalRecord',
    created.id,
    'CREATED',
    `Submitted ${created.quotationCode} for ${created.level} approval.`
  );
  return clone(created);
}

export async function updateApproval(
  id: string,
  data: UpdatePayload<ApprovalRecord>
): Promise<ApprovalRecord> {
  const db = readDb();
  const idx = db.approvals.findIndex((a) => a.id === id);
  if (idx === -1) throw new Error('Approval record not found.');
  const updated: ApprovalRecord = { ...db.approvals[idx], ...data, updatedAt: nowIso() };
  db.approvals[idx] = updated;
  writeDb(db);
  notifyApprovalsChanged();
  await logActivity(
    'ApprovalRecord',
    updated.id,
    updated.status.toUpperCase(),
    `Approval ${updated.status} for ${updated.quotationCode}.`
  );
  return clone(updated);
}

// ---------------------------------------------------------------------------
// Sharing, Negotiations, Revision Requests & Closure API (Stage 9)
// ---------------------------------------------------------------------------

export interface ShareQuotationInput {
  sharedDate: string;
  sharedVia: SharingChannel;
  sharingRemarks?: string;
}

export interface AddNegotiationEntryInput {
  entryDate: string;
  clientFeedback: string;
  requestedDiscountType?: DiscountInputType;
  requestedDiscountValue?: number | null;
  clientExpectedAmount?: number | null;
  ourCounteroffer?: number | null;
  remarks?: string;
  status: NegotiationStatus;
}

export interface RequestRevisedQuotationInput {
  notes?: string;
  negotiationId?: string;
}

export interface ClientAcceptanceInput {
  finalAgreedAmount: number;
  acceptedDate: string;
  remarks?: string;
}

export interface ClientRejectionInput {
  reason: string;
}

export interface NegotiationPipelineFilters {
  search?: string;
  status?: 'Shared with Client' | 'Negotiation';
  salesExecutiveId?: string;
}

export interface NegotiationPipelineItem {
  id: string;
  quotation: Quotation;
  salesExecutiveName: string;
  lastFeedback: string;
  lastCounteroffer: number | null;
  lastNegotiationStatus: NegotiationStatus | null;
  entryCount: number;
  daysSinceShared: number | null;
  revisionRequested: boolean;
}

export interface RevisionRequestItem {
  id: string;
  quotation: Quotation;
  salesExecutiveName: string;
  requestedByName: string;
  requestedAt: string;
  notes: string;
  lastFeedback: string;
  lastCounteroffer: number | null;
}

function normalizeLegacyNegotiationRecord(
  record: NegotiationRecord,
  quotations: Quotation[],
  users: User[]
): NegotiationRecord {
  const legacyStatusMap: Record<string, NegotiationStatus> = {
    Open: 'Ongoing',
    'Counter Offered': 'Awaiting Client',
    'Awaiting Approval': 'Revision Needed',
    'Closed Lost': 'Closed',
  };
  const mappedStatus: NegotiationStatus =
    legacyStatusMap[record.status] ?? record.status;
  const matchedQt = quotations.find((q) => q.id === record.quotationId);
  const authorId = record.createdBy || record.initiatedBy || record.handledBy;
  const matchedUser = users.find((u) => u.id === authorId);

  const entryDate = record.entryDate?.trim() || record.createdAt.slice(0, 10);
  const quotationRevision =
    record.quotationRevision?.trim() || matchedQt?.revision || 'R0';
  const addedByName =
    record.addedByName?.trim() || matchedUser?.fullName || 'Unknown User';
  const addedByRole = record.addedByRole ?? matchedUser?.role ?? 'SALES_EXECUTIVE';
  const remarks = record.remarks ?? record.internalNotes;
  const requestedDiscountType =
    record.requestedDiscountType ??
    (record.discountRequestedPercent > 0 ? 'percent' : undefined);
  const requestedDiscountValue =
    record.requestedDiscountValue ??
    (record.discountRequestedPercent > 0
      ? record.discountRequestedPercent
      : undefined);

  if (
    record.status === mappedStatus &&
    record.entryDate === entryDate &&
    record.quotationRevision === quotationRevision &&
    record.addedByName === addedByName &&
    record.addedByRole === addedByRole &&
    record.remarks === remarks
  ) {
    return record;
  }

  return {
    ...record,
    status: mappedStatus,
    entryDate,
    quotationRevision,
    addedByName,
    addedByRole,
    remarks,
    requestedDiscountType,
    requestedDiscountValue,
  };
}

function canUserManageSharingAndNegotiation(
  sessionUser: User | null,
  quotation: Quotation,
  leads: Lead[],
  users: User[]
): boolean {
  if (!sessionUser || !isSalesOrAdminActor(sessionUser.role)) {
    return false;
  }
  if (sessionUser.role === 'SUPER_ADMIN') {
    return true;
  }
  const linkedLead = leads.find((l) => l.id === quotation.leadId);
  if (!linkedLead) return false;
  return canUserViewLead(sessionUser, linkedLead, users);
}

/**
 * Enforces Stage 9 clean PDF guardrail in api.ts:
 * Blocks clean (non-watermarked) PDF access for any quotation status before Approved.
 */
export async function getQuotationForCleanPdf(
  quotationId: string
): Promise<Quotation> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) {
    throw new Error('You must be signed in to download a quotation PDF.');
  }
  const found = db.quotations.find((qt) => qt.id === quotationId);
  if (!found) {
    throw new Error('Quotation not found.');
  }
  if (
    !canUserViewQuotation(sessionUser, found, db.leads, db.users, db.approvals)
  ) {
    throw new Error('You do not have permission to access this quotation.');
  }
  if (!canDownloadCleanPdf(found.status)) {
    throw new Error(
      `Clean PDF download is blocked while quotation status is "${found.status}". Both Level 1 and Level 2 approvals are required.`
    );
  }
  return clone(found);
}

/**
 * Marks an Approved quotation as Shared with Client and updates linked Lead status to Quotation Sent.
 * Allowed ONLY for the lead's Sales Executive, his Sales Manager, or Super Admin.
 */
export async function shareQuotationWithClient(
  quotationId: string,
  input: ShareQuotationInput
): Promise<{ quotation: Quotation; lead: Lead | null }> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) {
    throw new Error('You must be signed in to share a quotation.');
  }

  const qtIdx = db.quotations.findIndex((qt) => qt.id === quotationId);
  if (qtIdx === -1) {
    throw new Error('Quotation not found.');
  }
  const existing = db.quotations[qtIdx];

  if (
    !canUserManageSharingAndNegotiation(
      sessionUser,
      existing,
      db.leads,
      db.users
    )
  ) {
    throw new Error(
      'Only the lead’s Sales Executive, Sales Manager, or Super Admin can share this quotation with the client.'
    );
  }

  if (!canShareQuotationStatus(existing.status)) {
    if (!canDownloadCleanPdf(existing.status)) {
      throw new Error(
        `Sharing is blocked while quotation status is "${existing.status}". Quotation must be Approved first.`
      );
    }
    throw new Error(
      `Only quotations in "Approved" status can be marked as shared (current: "${existing.status}").`
    );
  }

  const validationError = validateShareQuotationInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const timestamp = nowIso();
  const updatedQuotation: Quotation = {
    ...existing,
    status: 'Shared with Client',
    sharedDate: input.sharedDate.trim(),
    sharedAt: timestamp,
    sharedVia: input.sharedVia,
    sharingRemarks: input.sharingRemarks?.trim() || '',
    sharedBy: sessionUser.id,
    sharedByName: sessionUser.fullName,
    updatedAt: timestamp,
  };
  db.quotations[qtIdx] = updatedQuotation;

  let updatedLead: Lead | null = null;
  let previousLeadStatus: LeadStatus | null = null;
  const leadIdx = db.leads.findIndex((l) => l.id === existing.leadId);
  if (leadIdx !== -1) {
    const existingLead = db.leads[leadIdx];
    previousLeadStatus = existingLead.status;
    updatedLead = {
      ...existingLead,
      status: 'Quotation Sent',
      updatedAt: timestamp,
    };
    db.leads[leadIdx] = updatedLead;
  }

  writeDb(db);

  const remarksSuffix = updatedQuotation.sharingRemarks
    ? ` Remarks: ${updatedQuotation.sharingRemarks}`
    : '';
  await logActivity(
    'Quotation',
    updatedQuotation.id,
    'SHARED_WITH_CLIENT',
    `Shared ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}) with client via ${updatedQuotation.sharedVia} on ${updatedQuotation.sharedDate}.${remarksSuffix}`
  );
  if (updatedLead) {
    await logActivity(
      'Lead',
      updatedLead.id,
      'QUOTATION_SHARED',
      `Shared quotation ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}) via ${updatedQuotation.sharedVia}.${remarksSuffix}`
    );
    if (previousLeadStatus && previousLeadStatus !== 'Quotation Sent') {
      await logActivity(
        'Lead',
        updatedLead.id,
        'STATUS_CHANGED',
        `Status changed from ${previousLeadStatus} to Quotation Sent upon sharing ${updatedQuotation.quotationCode}.`
      );
    }
  }

  return {
    quotation: clone(updatedQuotation),
    lead: updatedLead ? clone(updatedLead) : null,
  };
}

/**
 * Adds a negotiation entry linked to both quotation and lead.
 * The first entry automatically moves the quotation and linked lead to "Negotiation".
 */
export async function addNegotiationEntry(
  quotationId: string,
  input: AddNegotiationEntryInput
): Promise<{ entry: NegotiationRecord; quotation: Quotation; lead: Lead | null }> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) {
    throw new Error('You must be signed in to log a negotiation entry.');
  }

  const qtIdx = db.quotations.findIndex((qt) => qt.id === quotationId);
  if (qtIdx === -1) {
    throw new Error('Quotation not found.');
  }
  const existing = db.quotations[qtIdx];

  if (
    !canUserManageSharingAndNegotiation(
      sessionUser,
      existing,
      db.leads,
      db.users
    )
  ) {
    throw new Error(
      'Only the lead’s Sales Executive, Sales Manager, or Super Admin can log negotiation entries.'
    );
  }

  if (!canNegotiateOrCloseStatus(existing.status)) {
    throw new Error(
      `Negotiation entries can only be added once a quotation is Shared with Client or in Negotiation (current: "${existing.status}").`
    );
  }

  const validationError = validateNegotiationEntryInput({
    entryDate: input.entryDate,
    clientFeedback: input.clientFeedback,
    status: input.status,
    requestedDiscountType: input.requestedDiscountType,
    requestedDiscountValue: input.requestedDiscountValue,
    clientExpectedAmount: input.clientExpectedAmount,
    ourCounteroffer: input.ourCounteroffer,
  });
  if (validationError) {
    throw new Error(validationError);
  }

  const existingEntriesForQuote = db.negotiations.filter(
    (n) => n.quotationId === existing.id
  );
  const roundNumber = existingEntriesForQuote.length + 1;
  const discountType: DiscountInputType =
    input.requestedDiscountType ?? 'percent';
  const discountVal =
    input.requestedDiscountValue !== undefined &&
    input.requestedDiscountValue !== null &&
    Number.isFinite(input.requestedDiscountValue) &&
    input.requestedDiscountValue > 0
      ? Number(input.requestedDiscountValue)
      : undefined;
  const discountPct = computeRequestedDiscountPercent(
    existing.grandTotal,
    discountType,
    discountVal ?? 0
  );

  const clientExpected =
    input.clientExpectedAmount !== undefined &&
    input.clientExpectedAmount !== null &&
    Number.isFinite(input.clientExpectedAmount) &&
    input.clientExpectedAmount > 0
      ? Number(input.clientExpectedAmount)
      : undefined;
  const counteroffer =
    input.ourCounteroffer !== undefined &&
    input.ourCounteroffer !== null &&
    Number.isFinite(input.ourCounteroffer) &&
    input.ourCounteroffer > 0
      ? Number(input.ourCounteroffer)
      : undefined;

  const timestamp = nowIso();
  const createdEntry: NegotiationRecord = {
    id: createId('neg'),
    quotationId: existing.id,
    quotationCode: existing.quotationCode,
    quotationRevision: existing.revision || 'R0',
    leadId: existing.leadId,
    clientId: existing.clientId,
    roundNumber,
    entryDate: input.entryDate.trim(),
    status: input.status,
    originalAmount: existing.grandTotal,
    requestedDiscountType: discountVal !== undefined ? discountType : undefined,
    requestedDiscountValue: discountVal,
    discountRequestedPercent: discountPct,
    clientProposedAmount: clientExpected,
    companyRevisedAmount: counteroffer,
    initiatedBy: sessionUser.id,
    handledBy: sessionUser.id,
    addedByName: sessionUser.fullName,
    addedByRole: sessionUser.role,
    clientFeedback: input.clientFeedback.trim(),
    remarks: input.remarks?.trim() || undefined,
    internalNotes: input.remarks?.trim() || undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: sessionUser.id,
  };

  db.negotiations.push(createdEntry);

  const movedToNegotiation = existing.status === 'Shared with Client';
  const updatedQuotation: Quotation = {
    ...existing,
    status: 'Negotiation',
    updatedAt: timestamp,
  };
  db.quotations[qtIdx] = updatedQuotation;

  let updatedLead: Lead | null = null;
  let previousLeadStatus: LeadStatus | null = null;
  const leadIdx = db.leads.findIndex((l) => l.id === existing.leadId);
  if (leadIdx !== -1) {
    const existingLead = db.leads[leadIdx];
    previousLeadStatus = existingLead.status;
    if (existingLead.status !== 'Negotiation') {
      updatedLead = {
        ...existingLead,
        status: 'Negotiation',
        updatedAt: timestamp,
      };
      db.leads[leadIdx] = updatedLead;
    } else {
      updatedLead = existingLead;
    }
  }

  writeDb(db);

  const counterText = counteroffer
    ? ` Our counteroffer: ${formatINR(counteroffer)}.`
    : '';
  await logActivity(
    'NegotiationRecord',
    createdEntry.id,
    'CREATED',
    `Logged negotiation round #${roundNumber} (${createdEntry.status}) for ${existing.quotationCode} (${existing.revision || 'R0'}).${counterText}`
  );
  await logActivity(
    'Quotation',
    updatedQuotation.id,
    movedToNegotiation ? 'NEGOTIATION_STARTED' : 'NEGOTIATION_LOGGED',
    `Negotiation round #${roundNumber} (${createdEntry.status}): ${createdEntry.clientFeedback}${counterText}`
  );
  if (updatedLead) {
    await logActivity(
      'Lead',
      updatedLead.id,
      'NEGOTIATION_LOGGED',
      `Negotiation round #${roundNumber} on ${existing.quotationCode} (${createdEntry.status}): ${createdEntry.clientFeedback}`
    );
    if (previousLeadStatus && previousLeadStatus !== 'Negotiation') {
      await logActivity(
        'Lead',
        updatedLead.id,
        'STATUS_CHANGED',
        `Status changed from ${previousLeadStatus} to Negotiation.`
      );
    }
  }

  return {
    entry: clone(createdEntry),
    quotation: clone(updatedQuotation),
    lead: updatedLead ? clone(updatedLead) : null,
  };
}

/**
 * Flags a quotation in Negotiation (with a Revision Needed entry) for the Quotation Executive's
 * Revision Requests queue so they can create a new revision (Stage 8 workflow).
 */
export async function requestRevisedQuotation(
  quotationId: string,
  input: RequestRevisedQuotationInput = {}
): Promise<Quotation> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) {
    throw new Error('You must be signed in to request a revised quotation.');
  }

  const qtIdx = db.quotations.findIndex((qt) => qt.id === quotationId);
  if (qtIdx === -1) {
    throw new Error('Quotation not found.');
  }
  const existing = db.quotations[qtIdx];

  if (
    !canUserManageSharingAndNegotiation(
      sessionUser,
      existing,
      db.leads,
      db.users
    )
  ) {
    throw new Error(
      'Only the lead’s Sales Executive, Sales Manager, or Super Admin can request a revised quotation.'
    );
  }

  if (existing.status !== 'Negotiation') {
    throw new Error(
      'A revised quotation can only be requested while the quotation is in Negotiation status.'
    );
  }

  const siblings = db.quotations.filter(
    (q) => q.quotationCode === existing.quotationCode
  );
  const hasNewerRevision = siblings.some(
    (q) => q.id !== existing.id && (q.version ?? 0) > (existing.version ?? 0)
  );
  if (hasNewerRevision) {
    throw new Error(
      `A newer revision already exists for ${existing.quotationCode}.`
    );
  }

  const entries = sortNegotiationsChronological(
    db.negotiations.filter((n) => n.quotationId === existing.id)
  );
  const targetEntry = input.negotiationId
    ? entries.find(
        (n) => n.id === input.negotiationId && n.status === 'Revision Needed'
      )
    : [...entries].reverse().find((n) => n.status === 'Revision Needed');

  if (!targetEntry) {
    throw new Error(
      'Log a negotiation entry with status "Revision Needed" before requesting a revised quotation.'
    );
  }

  const timestamp = nowIso();
  const notes =
    input.notes?.trim() ||
    targetEntry.remarks?.trim() ||
    targetEntry.clientFeedback;

  const updatedQuotation: Quotation = {
    ...existing,
    revisionRequested: true,
    revisionRequestedAt: timestamp,
    revisionRequestedBy: sessionUser.id,
    revisionRequestedByName: sessionUser.fullName,
    revisionRequestNotes: notes,
    revisionRequestedFromNegotiationId: targetEntry.id,
    updatedAt: timestamp,
  };

  db.quotations[qtIdx] = updatedQuotation;
  writeDb(db);

  await logActivity(
    'Quotation',
    updatedQuotation.id,
    'REVISION_REQUESTED',
    `${sessionUser.fullName} requested a revised quotation for ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}). Notes: ${notes}`
  );
  await logActivity(
    'Lead',
    updatedQuotation.leadId,
    'QUOTATION_REVISION_REQUESTED',
    `Requested revised quotation for ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}) during negotiation.`
  );

  return clone(updatedQuotation);
}

/**
 * Returns quotations where Sales requested a revision during Negotiation and Quotation Executive
 * has not yet created the next revision (i.e. status is still Negotiation and revisionRequested is true).
 */
export async function getRevisionRequests(): Promise<RevisionRequestItem[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const userNameMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const matching = db.quotations
    .filter(
      (qt) =>
        qt.revisionRequested === true &&
        qt.status === 'Negotiation' &&
        canUserViewQuotation(sessionUser, qt, db.leads, db.users, db.approvals)
    )
    .map<RevisionRequestItem>((qt) => {
      const entries = db.negotiations.filter((n) => n.quotationId === qt.id);
      const latest = getLatestNegotiationEntry(entries);
      return {
        id: qt.id,
        quotation: clone(qt),
        salesExecutiveName: userNameMap.get(qt.salesExecutiveId) ?? 'Unassigned',
        requestedByName:
          qt.revisionRequestedByName ||
          (qt.revisionRequestedBy
            ? userNameMap.get(qt.revisionRequestedBy) ?? 'Unknown'
            : 'Unknown'),
        requestedAt: qt.revisionRequestedAt || qt.updatedAt,
        notes: qt.revisionRequestNotes || latest?.clientFeedback || '',
        lastFeedback: latest?.clientFeedback ?? '',
        lastCounteroffer: latest?.companyRevisedAmount ?? null,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()
    );

  return matching;
}

/**
 * Marks a Shared / Negotiation quotation as Accepted by Client -> Quotation Accepted, Lead Won.
 */
export async function markQuotationAcceptedByClient(
  quotationId: string,
  input: ClientAcceptanceInput
): Promise<{ quotation: Quotation; lead: Lead | null }> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) {
    throw new Error('You must be signed in to close a quotation.');
  }

  const qtIdx = db.quotations.findIndex((qt) => qt.id === quotationId);
  if (qtIdx === -1) {
    throw new Error('Quotation not found.');
  }
  const existing = db.quotations[qtIdx];

  if (
    !canUserManageSharingAndNegotiation(
      sessionUser,
      existing,
      db.leads,
      db.users
    )
  ) {
    throw new Error(
      'Only the lead’s Sales Executive, Sales Manager, or Super Admin can mark client acceptance.'
    );
  }

  if (!canNegotiateOrCloseStatus(existing.status)) {
    throw new Error(
      `Only Shared with Client or Negotiation quotations can be marked as Client Accepted (current: "${existing.status}").`
    );
  }

  const validationError = validateClientAcceptanceInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const timestamp = nowIso();
  const finalAmount = Number(input.finalAgreedAmount);
  const remarks = input.remarks?.trim() || '';

  const updatedQuotation: Quotation = {
    ...existing,
    status: 'Accepted',
    finalAgreedAmount: finalAmount,
    closedDate: input.acceptedDate.trim(),
    closureRemarks: remarks,
    closedBy: sessionUser.id,
    closedByName: sessionUser.fullName,
    revisionRequested: false,
    updatedAt: timestamp,
  };
  db.quotations[qtIdx] = updatedQuotation;

  let updatedLead: Lead | null = null;
  let previousLeadStatus: LeadStatus | null = null;
  const leadIdx = db.leads.findIndex((l) => l.id === existing.leadId);
  if (leadIdx !== -1) {
    const existingLead = db.leads[leadIdx];
    previousLeadStatus = existingLead.status;
    updatedLead = {
      ...existingLead,
      status: 'Won',
      lostReason: undefined,
      updatedAt: timestamp,
    };
    db.leads[leadIdx] = updatedLead;
  }

  writeDb(db);

  const remarksText = remarks ? ` Remarks: ${remarks}` : '';
  await logActivity(
    'Quotation',
    updatedQuotation.id,
    'CLIENT_ACCEPTED',
    `Client accepted ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}) at ${formatINR(finalAmount)} on ${updatedQuotation.closedDate}.${remarksText}`
  );
  if (updatedLead) {
    await logActivity(
      'Lead',
      updatedLead.id,
      'CLIENT_ACCEPTED',
      `Deal closed Won on ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}) for ${formatINR(finalAmount)}.${remarksText}`
    );
    if (previousLeadStatus && previousLeadStatus !== 'Won') {
      await logActivity(
        'Lead',
        updatedLead.id,
        'STATUS_CHANGED',
        `Status changed from ${previousLeadStatus} to Won.`
      );
    }
  }

  return {
    quotation: clone(updatedQuotation),
    lead: updatedLead ? clone(updatedLead) : null,
  };
}

/**
 * Marks a Shared / Negotiation quotation as Rejected by Client -> Quotation Rejected by Client, Lead Lost.
 */
export async function markQuotationRejectedByClient(
  quotationId: string,
  input: ClientRejectionInput
): Promise<{ quotation: Quotation; lead: Lead | null }> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) {
    throw new Error('You must be signed in to close a quotation.');
  }

  const qtIdx = db.quotations.findIndex((qt) => qt.id === quotationId);
  if (qtIdx === -1) {
    throw new Error('Quotation not found.');
  }
  const existing = db.quotations[qtIdx];

  if (
    !canUserManageSharingAndNegotiation(
      sessionUser,
      existing,
      db.leads,
      db.users
    )
  ) {
    throw new Error(
      'Only the lead’s Sales Executive, Sales Manager, or Super Admin can mark client rejection.'
    );
  }

  if (!canNegotiateOrCloseStatus(existing.status)) {
    throw new Error(
      `Only Shared with Client or Negotiation quotations can be marked as Client Rejected (current: "${existing.status}").`
    );
  }

  const validationError = validateClientRejectionInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const timestamp = nowIso();
  const reason = input.reason.trim();

  const updatedQuotation: Quotation = {
    ...existing,
    status: 'Rejected by Client',
    clientRejectionReason: reason,
    closedDate: timestamp.slice(0, 10),
    closedBy: sessionUser.id,
    closedByName: sessionUser.fullName,
    revisionRequested: false,
    updatedAt: timestamp,
  };
  db.quotations[qtIdx] = updatedQuotation;

  let updatedLead: Lead | null = null;
  let previousLeadStatus: LeadStatus | null = null;
  const leadIdx = db.leads.findIndex((l) => l.id === existing.leadId);
  if (leadIdx !== -1) {
    const existingLead = db.leads[leadIdx];
    previousLeadStatus = existingLead.status;
    updatedLead = {
      ...existingLead,
      status: 'Lost',
      lostReason: reason,
      updatedAt: timestamp,
    };
    db.leads[leadIdx] = updatedLead;
  }

  writeDb(db);

  await logActivity(
    'Quotation',
    updatedQuotation.id,
    'CLIENT_REJECTED',
    `Client rejected ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}). Reason: ${reason}`
  );
  if (updatedLead) {
    await logActivity(
      'Lead',
      updatedLead.id,
      'CLIENT_REJECTED',
      `Quotation ${updatedQuotation.quotationCode} (${updatedQuotation.revision || 'R0'}) rejected by client. Reason: ${reason}`
    );
    if (previousLeadStatus && previousLeadStatus !== 'Lost') {
      await logActivity(
        'Lead',
        updatedLead.id,
        'STATUS_CHANGED',
        `Status changed from ${previousLeadStatus} to Lost. Reason: ${reason}`
      );
    }
  }

  return {
    quotation: clone(updatedQuotation),
    lead: updatedLead ? clone(updatedLead) : null,
  };
}

/**
 * Returns chronological (oldest -> newest) negotiation entries for a quotation (or all revisions).
 */
export async function getNegotiationsByQuotation(
  quotationId: string,
  includeAllRevisions = false
): Promise<NegotiationRecord[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  const qt = db.quotations.find((q) => q.id === quotationId);
  if (
    !qt ||
    !canUserViewQuotation(sessionUser, qt, db.leads, db.users, db.approvals)
  ) {
    return [];
  }

  const matched = db.negotiations.filter((n) =>
    includeAllRevisions
      ? n.quotationCode === qt.quotationCode
      : n.quotationId === qt.id
  );
  return clone(sortNegotiationsChronological(matched));
}

/**
 * Returns chronological (oldest -> newest) negotiation entries across all quotations for a lead.
 */
export async function getNegotiationsByLead(
  leadId: string
): Promise<NegotiationRecord[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const lead = db.leads.find((l) => l.id === leadId);
  if (!lead) return [];

  const canSeeLead =
    sessionUser.role === 'SUPER_ADMIN' ||
    sessionUser.role === 'SENIOR_MANAGER' ||
    sessionUser.role === 'UPPER_MANAGER' ||
    sessionUser.role === 'QUOTATION_EXECUTIVE' ||
    canUserViewLead(sessionUser, lead, db.users);
  if (!canSeeLead) return [];

  const matched = db.negotiations.filter((n) => n.leadId === leadId);
  return clone(sortNegotiationsChronological(matched));
}

/**
 * Returns all visible quotations in "Shared with Client" or "Negotiation" status,
 * enriched with last feedback, last counteroffer, and days since shared.
 */
export async function getNegotiationPipeline(
  filters: NegotiationPipelineFilters = {}
): Promise<NegotiationPipelineItem[]> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return [];

  const userNameMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const items: NegotiationPipelineItem[] = [];
  for (const qt of db.quotations) {
    if (qt.status !== 'Shared with Client' && qt.status !== 'Negotiation') {
      continue;
    }
    if (
      !canUserViewQuotation(sessionUser, qt, db.leads, db.users, db.approvals)
    ) {
      continue;
    }
    if (filters.status && qt.status !== filters.status) {
      continue;
    }
    if (
      filters.salesExecutiveId &&
      qt.salesExecutiveId !== filters.salesExecutiveId
    ) {
      continue;
    }

    const entries = db.negotiations.filter((n) => n.quotationId === qt.id);
    const latest = getLatestNegotiationEntry(entries);
    const salesExecutiveName =
      userNameMap.get(qt.salesExecutiveId) ?? 'Unassigned';
    const lastFeedback =
      latest?.clientFeedback ??
      (qt.sharingRemarks?.trim()
        ? `Shared via ${qt.sharedVia ?? 'Client channel'}: ${qt.sharingRemarks.trim()}`
        : qt.sharedVia
          ? `Shared via ${qt.sharedVia} — awaiting client feedback`
          : 'Awaiting client feedback');

    const matches = matchesSearch(
      [
        qt.quotationCode,
        qt.revision,
        qt.clientName,
        qt.leadCode,
        salesExecutiveName,
        lastFeedback,
      ],
      filters.search
    );
    if (!matches) continue;

    items.push({
      id: qt.id,
      quotation: clone(qt),
      salesExecutiveName,
      lastFeedback,
      lastCounteroffer: latest?.companyRevisedAmount ?? null,
      lastNegotiationStatus: latest?.status ?? null,
      entryCount: entries.length,
      daysSinceShared: calculateDaysSinceShared(
        qt.sharedDate || qt.sharedAt || qt.approvedAt || qt.updatedAt
      ),
      revisionRequested: Boolean(qt.revisionRequested),
    });
  }

  items.sort(
    (a, b) =>
      new Date(b.quotation.updatedAt).getTime() -
      new Date(a.quotation.updatedAt).getTime()
  );
  return items;
}

export async function getNegotiations(
  filters: NegotiationFilters = {}
): Promise<NegotiationRecord[]> {
  const db = readDb();
  const filtered = db.negotiations.filter((n) => {
    if (filters.quotationId && n.quotationId !== filters.quotationId) return false;
    if (filters.leadId && n.leadId !== filters.leadId) return false;
    if (filters.clientId && n.clientId !== filters.clientId) return false;
    if (filters.status && n.status !== filters.status) return false;
    if (filters.handledBy && n.handledBy !== filters.handledBy) return false;
    return true;
  });
  return clone(sortNegotiationsChronological(filtered));
}

export async function getNegotiation(id: string): Promise<NegotiationRecord | null> {
  const db = readDb();
  const found = db.negotiations.find((n) => n.id === id);
  return found ? clone(found) : null;
}

export async function createNegotiation(
  data: CreatePayload<NegotiationRecord>
): Promise<NegotiationRecord> {
  const db = readDb();
  const actor = getActiveActorSync(db);
  const timestamp = nowIso();
  const created: NegotiationRecord = {
    ...data,
    id: createId('neg'),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: actor.id,
  };
  db.negotiations.push(created);
  writeDb(db);
  await logActivity(
    'NegotiationRecord',
    created.id,
    'CREATED',
    `Logged negotiation round #${created.roundNumber} for ${created.quotationCode}.`
  );
  return clone(created);
}

export async function updateNegotiation(
  id: string,
  data: UpdatePayload<NegotiationRecord>
): Promise<NegotiationRecord> {
  const db = readDb();
  const idx = db.negotiations.findIndex((n) => n.id === id);
  if (idx === -1) throw new Error('Negotiation record not found.');
  const updated: NegotiationRecord = { ...db.negotiations[idx], ...data, updatedAt: nowIso() };
  db.negotiations[idx] = updated;
  writeDb(db);
  await logActivity(
    'NegotiationRecord',
    updated.id,
    'UPDATED',
    `Updated negotiation round #${updated.roundNumber} for ${updated.quotationCode}.`
  );
  return clone(updated);
}

// ---------------------------------------------------------------------------
// Activity Logs & Maintenance API
// ---------------------------------------------------------------------------

export async function getActivityLogs(
  filters: ActivityLogFilters = {}
): Promise<ActivityLog[]> {
  const db = readDb();
  let items = db.activityLogs.filter((log) => {
    if (filters.entityType && log.entityType !== filters.entityType) return false;
    if (filters.entityId && log.entityId !== filters.entityId) return false;
    if (filters.performedBy && log.performedBy !== filters.performedBy) return false;
    return true;
  });
  if (filters.limit && filters.limit > 0) {
    items = items.slice(0, filters.limit);
  }
  return clone(items);
}

// ---------------------------------------------------------------------------
// Stage 10: Role-Based Dashboards & Basic Reports API
// ---------------------------------------------------------------------------

export interface TodayFollowUpItem {
  id: string;
  leadId: string;
  leadCode: string;
  clientName: string;
  contactPerson: string;
  contactPhone: string;
  type: FollowUpType;
  scheduledAt: string;
  notes: string;
  status: FollowUpStatus;
}

export interface PendingApprovalListItem {
  id: string;
  quotationCode: string;
  revision: string;
  clientName: string;
  leadCode: string;
  grandTotal: number;
  status: QuotationStatus;
  approvalLevel: ApprovalLevelNumber;
  submittedAt: string;
  preparedByName: string;
  isOwnLevel: boolean;
}

export interface DashboardStats {
  role: UserRole;
  // Counts (strictly scoped to user's visibility)
  totalClients: number;
  totalLeads: number;
  activeLeads: number;
  pendingFollowUps: number;
  overdueFollowUps: number;
  todayFollowUpsCount: number;
  totalQuotationRequests: number;
  newQuotationRequests: number;
  pendingQuotationRequests: number;
  pendingQuotations: number;
  quotationsInProgress: number;
  pendingLevel1Approvals: number;
  pendingLevel2Approvals: number;
  pendingApprovalsTotal: number;
  approvedQuotations: number;
  approvedToShareQuotations: number;
  rejectedQuotations: number;
  negotiationsInProgress: number;
  revisionRequests: number;
  wonLeads: number;
  lostLeads: number;
  // Role-specific widgets
  leadsByStatus: LeadsByStatusPoint[];
  recentActivity: ActivityLog[];
  executivePerformance: ExecutivePerformanceRow[];
  todayFollowUps: TodayFollowUpItem[];
  oldestPendingApprovals: PendingApprovalListItem[];
}

/**
 * Returns role-scoped Dashboard metrics and widgets strictly respecting the given user's
 * (or currently logged-in user's) visibility rules.
 */
export async function getDashboardStats(
  userOverride?: AuthUser | null
): Promise<DashboardStats> {
  const db = readDb();
  const sessionUser = userOverride
    ? db.users.find((u) => u.id === userOverride.id) ??
      ({ ...userOverride, password: '' } as User)
    : getSessionUserSync(db);

  if (!sessionUser) {
    throw new Error('You must be signed in to view dashboard statistics.');
  }

  const now = new Date();
  const userMap = new Map(db.users.map((u) => [u.id, u]));

  // 1. Visible Leads
  const visibleLeads = db.leads.filter((lead) =>
    canUserViewLead(sessionUser, lead, db.users)
  );
  const visibleLeadIds = new Set(visibleLeads.map((l) => l.id));
  const leadMap = new Map(db.leads.map((l) => [l.id, l]));

  // 2. Visible Clients
  const visibleClients =
    sessionUser.role === 'SUPER_ADMIN' ||
    sessionUser.role === 'SALES_MANAGER' ||
    sessionUser.role === 'SALES_EXECUTIVE'
      ? db.clients
      : [];

  // 3. Visible Follow-ups (strictly scoped to visible leads)
  const visibleFollowUps = db.followUps.filter((fu) =>
    visibleLeadIds.has(fu.leadId)
  );

  let pendingFollowUps = 0;
  let overdueFollowUps = 0;
  const todayFollowUps: TodayFollowUpItem[] = [];

  const todayKey = toLocalDateKey(now);
  for (const fu of visibleFollowUps) {
    const bucket = classifyFollowUpBucket(fu, todayKey);
    if (fu.status === 'Pending') {
      pendingFollowUps += 1;
      if (bucket === 'overdue') {
        overdueFollowUps += 1;
      }
      if (bucket === 'today') {
        const lead = leadMap.get(fu.leadId);
        todayFollowUps.push({
          id: fu.id,
          leadId: fu.leadId,
          leadCode: fu.leadCode || lead?.leadCode || '',
          clientName: lead?.clientName || '',
          contactPerson: lead?.contactPerson ?? '',
          contactPhone: lead?.contactPhone ?? '',
          type: fu.type,
          scheduledAt: fu.scheduledAt,
          notes: fu.notes,
          status: fu.status,
        });
      }
    }
  }
  todayFollowUps.sort(
    (a, b) =>
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
  );

  // 4. Visible Quotation Requests
  const visibleRequests = db.quotationRequests.filter((qr) =>
    canUserViewQuotationRequest(sessionUser, qr, db.leads, db.users)
  );

  // 5. Visible Quotations
  const visibleQuotations = db.quotations.filter((qt) =>
    canUserViewQuotation(sessionUser, qt, db.leads, db.users, db.approvals)
  );

  const activeLeads = visibleLeads.filter(
    (l) => l.status !== 'Won' && l.status !== 'Lost'
  ).length;
  const wonLeads = visibleLeads.filter((l) => l.status === 'Won').length;
  const lostLeads = visibleLeads.filter((l) => l.status === 'Lost').length;

  const newQuotationRequests = visibleRequests.filter(
    (r) => r.status === 'Submitted'
  ).length;
  const pendingQuotationRequests = visibleRequests.filter(
    (r) => r.status === 'Under Review' || r.status === 'Clarification Required'
  ).length;

  const pendingQuotations = visibleQuotations.filter(
    (q) => q.status === 'Draft' || q.status === 'Changes Requested'
  ).length;

  const pendingLevel1Approvals = visibleQuotations.filter(
    (q) => q.status === 'Pending Level 1 Approval'
  ).length;
  const pendingLevel2Approvals = visibleQuotations.filter(
    (q) => q.status === 'Pending Level 2 Approval'
  ).length;
  const pendingApprovalsTotal = pendingLevel1Approvals + pendingLevel2Approvals;

  const approvedToShareQuotations = visibleQuotations.filter(
    (q) => q.status === 'Approved'
  ).length;

  const approvedStatuses: readonly QuotationStatus[] = [
    'Approved',
    'Shared with Client',
    'Negotiation',
    'Accepted',
    'Rejected by Client',
  ];
  const approvedQuotations = visibleQuotations.filter((q) =>
    approvedStatuses.includes(q.status)
  ).length;

  const rejectedQuotations = visibleQuotations.filter(
    (q) => q.status === 'Rejected'
  ).length;

  const negotiationsInProgress = visibleQuotations.filter(
    (q) => q.status === 'Negotiation'
  ).length;

  const revisionRequests = visibleQuotations.filter(
    (q) => q.status === 'Negotiation' && q.revisionRequested === true
  ).length;

  // Role-specific: Super Admin chart & recent activity
  const leadsByStatus = aggregateLeadsByStatus(visibleLeads);
  const recentActivity =
    sessionUser.role === 'SUPER_ADMIN'
      ? clone(db.activityLogs.slice(0, 10))
      : [];

  // Role-specific: Sales Manager team performance
  let executivePerformance: ExecutivePerformanceRow[] = [];
  if (sessionUser.role === 'SALES_MANAGER') {
    const teamExecs = db.users.filter(
      (u) =>
        u.role === 'SALES_EXECUTIVE' &&
        u.managerId === sessionUser.id &&
        u.status === 'Active'
    );
    executivePerformance = computeExecutivePerformance(
      teamExecs,
      visibleLeads,
      visibleFollowUps,
      visibleQuotations,
      now
    );
  }

  // Role-specific: Senior Manager / Upper Manager oldest pending approvals
  let oldestPendingApprovals: PendingApprovalListItem[] = [];
  if (
    sessionUser.role === 'SENIOR_MANAGER' ||
    sessionUser.role === 'UPPER_MANAGER'
  ) {
    const ownLevel: ApprovalLevelNumber =
      sessionUser.role === 'SENIOR_MANAGER' ? 1 : 2;
    oldestPendingApprovals = visibleQuotations
      .filter(
        (qt) =>
          qt.status === 'Pending Level 1 Approval' ||
          qt.status === 'Pending Level 2 Approval'
      )
      .map<PendingApprovalListItem>((qt) => {
        const level: ApprovalLevelNumber =
          qt.status === 'Pending Level 1 Approval' ? 1 : 2;
        return {
          id: qt.id,
          quotationCode: qt.quotationCode,
          revision: qt.revision || 'R0',
          clientName: qt.clientName,
          leadCode: qt.leadCode,
          grandTotal: qt.grandTotal,
          status: qt.status,
          approvalLevel: level,
          submittedAt: qt.updatedAt || qt.createdAt,
          preparedByName: userMap.get(qt.preparedBy)?.fullName ?? 'Unknown',
          isOwnLevel: level === ownLevel,
        };
      })
      .sort((a, b) => {
        // Own level first, then oldest submitted first
        if (a.isOwnLevel !== b.isOwnLevel) return a.isOwnLevel ? -1 : 1;
        return (
          new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime()
        );
      })
      .slice(0, 8);
  }

  return {
    role: sessionUser.role,
    totalClients: visibleClients.length,
    totalLeads: visibleLeads.length,
    activeLeads,
    pendingFollowUps,
    overdueFollowUps,
    todayFollowUpsCount: todayFollowUps.length,
    totalQuotationRequests: visibleRequests.length,
    newQuotationRequests,
    pendingQuotationRequests,
    pendingQuotations,
    quotationsInProgress: pendingQuotations,
    pendingLevel1Approvals,
    pendingLevel2Approvals,
    pendingApprovalsTotal,
    approvedQuotations,
    approvedToShareQuotations,
    rejectedQuotations,
    negotiationsInProgress,
    revisionRequests,
    wonLeads,
    lostLeads,
    leadsByStatus,
    recentActivity,
    executivePerformance,
    todayFollowUps,
    oldestPendingApprovals,
  };
}

function assertCanAccessReports(user: User | null): User {
  if (!user) {
    throw new Error('You must be signed in to access reports.');
  }
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'SALES_MANAGER') {
    throw new Error('Only Super Admin and Sales Manager can access reports.');
  }
  return user;
}

export interface LeadReportRow {
  id: string;
  leadCode: string;
  createdAt: string;
  clientName: string;
  title: string;
  source: LeadSource;
  status: LeadStatus;
  executiveName: string;
  estimatedValue: number;
}

export interface LeadReportResult {
  rows: LeadReportRow[];
  byStatus: KeyCountItem[];
  bySource: KeyCountItem[];
  byExecutive: KeyCountItem[];
  totalCount: number;
  totalEstimatedValue: number;
}

export async function getLeadReport(
  filters: DateRangeFilter = {}
): Promise<LeadReportResult> {
  const db = readDb();
  const actor = assertCanAccessReports(getSessionUserSync(db));
  const userMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const visibleLeads = db.leads.filter(
    (lead) =>
      canUserViewLead(actor, lead, db.users) &&
      isDateInRange(lead.createdAt, filters)
  );

  const rows: LeadReportRow[] = visibleLeads
    .map((lead) => ({
      id: lead.id,
      leadCode: lead.leadCode,
      createdAt: lead.createdAt,
      clientName: lead.clientName,
      title: lead.title,
      source: lead.source,
      status: lead.status,
      executiveName: userMap.get(lead.assignedTo) ?? 'Unassigned',
      estimatedValue: lead.estimatedValue || 0,
    }))
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  return {
    rows,
    byStatus: groupLeadsByKey(visibleLeads, (l) => l.status),
    bySource: groupLeadsByKey(visibleLeads, (l) => l.source),
    byExecutive: groupLeadsByKey(
      visibleLeads,
      (l) => userMap.get(l.assignedTo) ?? 'Unassigned'
    ),
    totalCount: rows.length,
    totalEstimatedValue: rows.reduce((s, r) => s + r.estimatedValue, 0),
  };
}

export interface FollowUpReportResult {
  byExecutive: FollowUpReportExecutiveRow[];
  totalCompleted: number;
  totalPending: number;
  totalOverdue: number;
  totalCount: number;
}

export async function getFollowUpReport(
  filters: DateRangeFilter = {}
): Promise<FollowUpReportResult> {
  const db = readDb();
  const actor = assertCanAccessReports(getSessionUserSync(db));

  const visibleLeads = db.leads.filter((lead) =>
    canUserViewLead(actor, lead, db.users)
  );
  const visibleLeadIds = new Set(visibleLeads.map((l) => l.id));

  const visibleFollowUps = db.followUps.filter(
    (fu) =>
      visibleLeadIds.has(fu.leadId) && isDateInRange(fu.scheduledAt, filters)
  );

  const byExecutive = buildFollowUpReportRows(
    visibleFollowUps,
    visibleLeads,
    db.users
  );

  return {
    byExecutive,
    totalCompleted: byExecutive.reduce((s, r) => s + r.completed, 0),
    totalPending: byExecutive.reduce((s, r) => s + r.pending, 0),
    totalOverdue: byExecutive.reduce((s, r) => s + r.overdue, 0),
    totalCount: byExecutive.reduce((s, r) => s + r.total, 0),
  };
}

export interface QuotationReportRow {
  id: string;
  quotationCode: string;
  revision: string;
  quotationDate: string;
  clientName: string;
  leadCode: string;
  grandTotal: number;
  status: QuotationStatus;
  level1ApprovedAt: string | null;
  level2ApprovedAt: string | null;
  salesExecutiveName: string;
}

export interface QuotationReportResult {
  rows: QuotationReportRow[];
  totalCount: number;
  totalValue: number;
}

export async function getQuotationReport(
  filters: DateRangeFilter = {}
): Promise<QuotationReportResult> {
  const db = readDb();
  const actor = assertCanAccessReports(getSessionUserSync(db));
  const userMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const visibleQuotations = db.quotations.filter((qt) => {
    if (!canUserViewQuotation(actor, qt, db.leads, db.users, db.approvals)) {
      return false;
    }
    return isDateInRange(qt.quotationDate || qt.createdAt, filters);
  });

  const rows: QuotationReportRow[] = visibleQuotations
    .map((qt) => {
      const { level1ApprovedAt, level2ApprovedAt } = extractApprovalDates(
        qt.id,
        db.approvals
      );
      return {
        id: qt.id,
        quotationCode: qt.quotationCode,
        revision: qt.revision || 'R0',
        quotationDate: qt.quotationDate || qt.createdAt,
        clientName: qt.clientName,
        leadCode: qt.leadCode,
        grandTotal: qt.grandTotal,
        status: qt.status,
        level1ApprovedAt,
        level2ApprovedAt,
        salesExecutiveName: userMap.get(qt.salesExecutiveId) ?? 'Unassigned',
      };
    })
    .sort(
      (a, b) =>
        new Date(b.quotationDate).getTime() -
        new Date(a.quotationDate).getTime()
    );

  return {
    rows,
    totalCount: rows.length,
    totalValue: rows.reduce((s, r) => s + r.grandTotal, 0),
  };
}

export interface WonLostReportRow {
  id: string;
  leadCode: string;
  clientName: string;
  title: string;
  outcome: 'Won' | 'Lost';
  executiveName: string;
  closedDate: string;
  quotationCode: string;
  finalAgreedAmount: number | null;
  lostReason: string;
}

export interface WonLostReportResult {
  rows: WonLostReportRow[];
  wonCount: number;
  lostCount: number;
  totalWonValue: number;
  winRatePercent: number;
}

export async function getWonLostReport(
  filters: DateRangeFilter = {}
): Promise<WonLostReportResult> {
  const db = readDb();
  const actor = assertCanAccessReports(getSessionUserSync(db));
  const userMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const closedLeads = db.leads.filter(
    (lead) =>
      canUserViewLead(actor, lead, db.users) &&
      (lead.status === 'Won' || lead.status === 'Lost')
  );

  const rows: WonLostReportRow[] = [];
  for (const lead of closedLeads) {
    const relatedQuotes = db.quotations
      .filter((qt) => qt.leadId === lead.id)
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );

    const acceptedQt = relatedQuotes.find((q) => q.status === 'Accepted');
    const rejectedQt = relatedQuotes.find(
      (q) => q.status === 'Rejected by Client'
    );
    const closedDate =
      (lead.status === 'Won' ? acceptedQt?.closedDate : rejectedQt?.closedDate) ||
      lead.updatedAt;

    if (!isDateInRange(closedDate, filters)) {
      continue;
    }

    const finalAgreedAmount =
      lead.status === 'Won'
        ? acceptedQt?.finalAgreedAmount ??
          acceptedQt?.grandTotal ??
          lead.estimatedValue ??
          0
        : null;

    rows.push({
      id: lead.id,
      leadCode: lead.leadCode,
      clientName: lead.clientName,
      title: lead.title,
      outcome: lead.status as 'Won' | 'Lost',
      executiveName: userMap.get(lead.assignedTo) ?? 'Unassigned',
      closedDate,
      quotationCode:
        (lead.status === 'Won'
          ? acceptedQt?.quotationCode
          : rejectedQt?.quotationCode) ||
        relatedQuotes[0]?.quotationCode ||
        '—',
      finalAgreedAmount,
      lostReason:
        lead.status === 'Lost'
          ? lead.lostReason || rejectedQt?.clientRejectionReason || 'Not specified'
          : '',
    });
  }

  rows.sort(
    (a, b) =>
      new Date(b.closedDate).getTime() - new Date(a.closedDate).getTime()
  );

  const wonRows = rows.filter((r) => r.outcome === 'Won');
  const lostRows = rows.filter((r) => r.outcome === 'Lost');
  const totalWonValue = wonRows.reduce(
    (s, r) => s + (r.finalAgreedAmount ?? 0),
    0
  );
  const winRatePercent =
    rows.length > 0 ? Math.round((wonRows.length / rows.length) * 100) : 0;

  return {
    rows,
    wonCount: wonRows.length,
    lostCount: lostRows.length,
    totalWonValue,
    winRatePercent,
  };
}

// ---------------------------------------------------------------------------
// Stage 11: Record-Level Access Check & Data Backup / Reset API
// ---------------------------------------------------------------------------

export type RecordAccessStatus = 'allowed' | 'denied' | 'not_found';

/**
 * Distinguishes whether a record genuinely does not exist vs exists in storage
 * but is restricted from the currently logged-in user (so detail pages render Access Denied).
 */
export async function checkRecordAccess(
  entityType: 'Lead' | 'QuotationRequest' | 'Quotation' | 'Client',
  id: string
): Promise<RecordAccessStatus> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser) return 'denied';

  if (entityType === 'Client') {
    const found = db.clients.find((c) => c.id === id);
    if (!found) return 'not_found';
    const allowed =
      sessionUser.role === 'SUPER_ADMIN' ||
      sessionUser.role === 'SALES_MANAGER' ||
      sessionUser.role === 'SALES_EXECUTIVE';
    return allowed ? 'allowed' : 'denied';
  }

  if (entityType === 'Lead') {
    const found = db.leads.find((l) => l.id === id);
    if (!found) return 'not_found';
    return canUserViewLead(sessionUser, found, db.users) ? 'allowed' : 'denied';
  }

  if (entityType === 'QuotationRequest') {
    const found = db.quotationRequests.find((qr) => qr.id === id);
    if (!found) return 'not_found';
    return canUserViewQuotationRequest(sessionUser, found, db.leads, db.users)
      ? 'allowed'
      : 'denied';
  }

  const found = db.quotations.find((qt) => qt.id === id);
  if (!found) return 'not_found';
  return canUserViewQuotation(
    sessionUser,
    found,
    db.leads,
    db.users,
    db.approvals
  )
    ? 'allowed'
    : 'denied';
}

/**
 * Exports all LeadQuote data as a formatted JSON string (Super Admin only).
 * User password fields are omitted from the exported backup for safety.
 */
export async function exportAllDataJson(): Promise<string> {
  const db = readDb();
  const sessionUser = getSessionUserSync(db);
  if (!sessionUser || sessionUser.role !== 'SUPER_ADMIN') {
    throw new Error('Only Super Admin can export application data.');
  }

  const payload = {
    exportedAt: nowIso(),
    exportedBy: sessionUser.fullName,
    version: db.version,
    companySettings: db.companySettings,
    counters: db.counters,
    users: db.users.map(stripPassword),
    clients: db.clients,
    leads: db.leads,
    followUps: db.followUps,
    quotationRequests: db.quotationRequests,
    quotations: db.quotations,
    approvals: db.approvals,
    negotiations: db.negotiations,
    activityLogs: db.activityLogs,
  };

  await logActivity(
    'CompanySettings',
    db.companySettings.id,
    'DATA_EXPORTED',
    `${sessionUser.fullName} exported full LeadQuote JSON backup.`
  );

  return JSON.stringify(payload, null, 2);
}

/**
 * Resets the localStorage database back to its initial demo seed state.
 * Pass `{ preserveAdminSession: true }` from Settings -> Data to keep the Super Admin signed in.
 */
export async function resetDemoData(options?: {
  preserveAdminSession?: boolean;
}): Promise<void> {
  const storage = getStorageAdapter();
  const seeded = createInitialSeedData();
  storage.setItem(DB_STORAGE_KEY, JSON.stringify(seeded));

  if (options?.preserveAdminSession) {
    const adminUser = seeded.users.find((u) => u.role === 'SUPER_ADMIN');
    if (adminUser) {
      storage.setItem(SESSION_STORAGE_KEY, adminUser.id);
    }
  } else {
    storage.removeItem(SESSION_STORAGE_KEY);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUOTATION_REQUESTS_CHANGED_EVENT));
    window.dispatchEvent(new CustomEvent(APPROVALS_CHANGED_EVENT));
  }
}

