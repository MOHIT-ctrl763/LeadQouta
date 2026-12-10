import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptQuotationRequest,
  addNegotiationEntry,
  askQuotationRequestClarification,
  assignLead,
  changePassword,
  checkRecordAccess,
  completeFollowUp,
  createClient,
  createFollowUp,
  createLead,
  createQuotationFromRequest,
  createQuotationRequest,
  createQuotationRevision,
  createUser,
  decideQuotationApproval,
  exportAllDataJson,
  generateCode,
  getActivityLogs,
  getApprovalHistoryByQuotation,
  getApprovalQueue,
  getClient,
  getClientLeadCounts,
  getCurrentUser,
  getDashboardStats,
  getDemoAccounts,
  getFollowUpReport,
  getFollowUps,
  getFollowUpsByLead,
  getLead,
  getLeadActivityLogs,
  getLeadReport,
  getLeads,
  getLeadsByClient,
  getNegotiationPipeline,
  getNegotiationsByLead,
  getNegotiationsByQuotation,
  getPendingApprovalCount,
  getQuotation,
  getQuotationForCleanPdf,
  getQuotationReport,
  getQuotationRequest,
  getQuotationRequests,
  getQuotationRequestsByLead,
  getQuotationRevisions,
  getQuotations,
  getQuotationsByClient,
  getRevisionRequests,
  getSettings,
  getSubmittedQuotationRequestCount,
  getUsers,
  getWonLostReport,
  logActivity,
  login,
  logout,
  markQuotationAcceptedByClient,
  markQuotationRejectedByClient,
  markQuotationRequestPrepared,
  previewNextQuotationCode,
  requestRevisedQuotation,
  rescheduleFollowUp,
  resetDemoData,
  resetPassword,
  setUserStatus,
  shareQuotationWithClient,
  startQuotationRequestReview,
  submitQuotationForApproval,
  submitQuotationRequest,
  updateClient,
  updateLead,
  updateLeadStatus,
  updateQuotationDetails,
  updateQuotationRequest,
  updateSettings,
  updateUser,
} from './api';
import {
  buildQuotationPdfDoc,
  getQuotationPdfFileName,
} from '../utils/quotationPdf';

test('seed data contains all 6 roles plus at least 2 sales executives under sales manager', async () => {
  await resetDemoData();
  const users = await getUsers();
  const roles = new Set(users.map((u) => u.role));
  assert.equal(roles.size, 6);

  const salesManager = users.find((u) => u.role === 'SALES_MANAGER');
  assert.ok(salesManager, 'Sales manager must exist');

  const activeExecsUnderManager = users.filter(
    (u) =>
      u.role === 'SALES_EXECUTIVE' &&
      u.status === 'Active' &&
      u.managerId === salesManager.id
  );
  assert.ok(
    activeExecsUnderManager.length >= 2,
    'At least 2 active sales executives must report to the sales manager'
  );

  const demoAccounts = await getDemoAccounts();
  assert.ok(demoAccounts.length >= 8);
});

test('authentication blocks inactive users and wrong passwords', async () => {
  await resetDemoData();

  await assert.rejects(
    () => login('inactive@leadquote.in', 'demo123'),
    /inactive/i
  );

  await assert.rejects(
    () => login('admin@leadquote.in', 'wrongpass'),
    /invalid/i
  );

  const user = await login('admin@leadquote.in', 'demo123');
  assert.equal(user.role, 'SUPER_ADMIN');
  assert.equal('password' in user, false);

  const restored = await getCurrentUser();
  assert.equal(restored?.id, user.id);

  await logout();
  assert.equal(await getCurrentUser(), null);
});

test('generateCode maintains independent running counters per prefix', async () => {
  await resetDemoData();

  const lead4 = await generateCode('LEAD');
  const lead5 = await generateCode('LEAD');
  const qr3 = await generateCode('QR');
  const qt2 = await generateCode('QT');
  const custom1 = await generateCode('INV');

  assert.equal(lead4, 'LEAD-0004');
  assert.equal(lead5, 'LEAD-0005');
  assert.equal(qr3, 'QR-0003');
  assert.equal(qt2, 'QT-0002');
  assert.equal(custom1, 'INV-0001');
});

test('logActivity records current authenticated user and timestamp', async () => {
  await resetDemoData();
  const user = await login('sales.manager@leadquote.in', 'demo123');

  const log = await logActivity(
    'Lead',
    'lead_1',
    'REVIEWED',
    'Reviewed pricing notes for LEAD-0001.'
  );

  assert.equal(log.performedBy, user.id);
  assert.equal(log.performedByName, user.fullName);
  assert.equal(log.performedByRole, 'SALES_MANAGER');
  assert.ok(log.timestamp);

  const logs = await getActivityLogs({ entityId: 'lead_1' });
  assert.equal(logs[0]?.id, log.id);
});

test('getLeads enforces role-based visibility inside api.ts and auto-assigns executive leads', async () => {
  await resetDemoData();

  // SALES_EXECUTIVE sees only leads assigned to him (LEAD-0001)
  const exec = await login('sales.exec@leadquote.in', 'demo123');
  const execInitial = await getLeads();
  assert.equal(execInitial.length, 1);
  assert.equal(execInitial[0]?.leadCode, 'LEAD-0001');
  assert.equal(await getLead('lead_2'), null);

  // Lead created by SALES_EXECUTIVE is auto-assigned to him even if another assignedTo is passed
  const created = await createLead({
    title: 'Solar Inverter Panel Supply',
    clientId: 'clt_1',
    clientName: 'Kalyani Auto Components Ltd.',
    contactPerson: 'Suresh Deshpande',
    contactPhone: '9823012345',
    contactEmail: 's.deshpande@kalyaniauto.in',
    source: 'Walk-in',
    status: 'New',
    priority: 'High',
    estimatedValue: 1250000,
    expectedCloseDate: '2026-12-30',
    assignedTo: 'usr_sales_exec_2',
    requirements: '3x 100kW solar string inverter distribution panels.',
  });

  assert.equal(created.leadCode, 'LEAD-0004');
  assert.equal(created.assignedTo, exec.id);
  const fetched = await getLead(created.id);
  assert.equal(fetched?.title, 'Solar Inverter Panel Supply');

  // Marking Lost requires Lost Reason; changing status logs "Status changed from X to Y"
  await assert.rejects(
    () => updateLeadStatus(created.id, 'Lost', ''),
    /Lost Reason/i
  );
  const updated = await updateLeadStatus(created.id, 'Interested');
  assert.equal(updated.status, 'Interested');

  const interestedLeads = await getLeads({ status: 'Interested' });
  assert.ok(interestedLeads.some((l) => l.id === created.id));

  // SALES_EXECUTIVE cannot reassign leads
  await assert.rejects(
    () => assignLead(created.id, 'usr_sales_exec_2'),
    /Only Super Admin or Sales Manager/i
  );

  // SUPER_ADMIN sees all leads; create an outside-team lead assigned to Super Admin
  await logout();
  const admin = await login('admin@leadquote.in', 'demo123');
  assert.equal((await getLeads()).length, 4);
  const adminOnlyLead = await createLead({
    title: 'Direct MD Strategic Account Inquiry',
    clientId: 'clt_1',
    clientName: 'Kalyani Auto Components Ltd.',
    contactPerson: 'Suresh Deshpande',
    contactPhone: '9823012345',
    contactEmail: 's.deshpande@kalyaniauto.in',
    source: 'Reference',
    status: 'New',
    priority: 'Medium',
    estimatedValue: 5000000,
    expectedCloseDate: '',
    assignedTo: admin.id,
    requirements: 'Direct MD account.',
  });
  assert.equal((await getLeads()).length, 5);

  // SALES_MANAGER sees team leads + leads she created, NOT adminOnlyLead
  await logout();
  await login('sales.manager@leadquote.in', 'demo123');
  const mgrLeads = await getLeads();
  assert.equal(mgrLeads.length, 4);
  assert.equal(mgrLeads.some((l) => l.id === adminOnlyLead.id), false);

  // SALES_MANAGER can reassign a team lead and logs ASSIGNED in ActivityLog
  const reassigned = await assignLead(created.id, 'usr_sales_exec_2');
  assert.equal(reassigned.assignedTo, 'usr_sales_exec_2');
  const leadLogs = await getLeadActivityLogs(created.id);
  assert.ok(leadLogs.some((log) => log.action === 'ASSIGNED'));
  assert.ok(
    leadLogs.some(
      (log) =>
        log.action === 'STATUS_CHANGED' &&
        log.description.includes('Status changed from New to Interested')
    )
  );

  // Date range filter works
  const novLeads = await getLeads({
    dateFrom: '2026-11-01',
    dateTo: '2026-11-30',
  });
  assert.equal(novLeads.length, 3);

  // Other roles (e.g. QUOTATION_EXECUTIVE) get [] from getLeads()
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  assert.equal((await getLeads()).length, 0);
});

test('setUserStatus prevents self-deactivation and logs status changes', async () => {
  await resetDemoData();
  const admin = await login('admin@leadquote.in', 'demo123');

  await assert.rejects(
    () => setUserStatus(admin.id, 'Inactive'),
    /cannot deactivate your own account/i
  );

  const deactivated = await setUserStatus('usr_sales_exec_1', 'Inactive');
  assert.equal(deactivated.status, 'Inactive');

  const logs = await getActivityLogs({ entityId: 'usr_sales_exec_1' });
  assert.equal(logs[0]?.action, 'DEACTIVATED');

  const reactivated = await setUserStatus('usr_sales_exec_1', 'Active');
  assert.equal(reactivated.status, 'Active');
});

test('createUser validates unique email and Indian mobile; resetPassword and changePassword work end-to-end', async () => {
  await resetDemoData();
  await login('admin@leadquote.in', 'demo123');

  await assert.rejects(
    () =>
      createUser({
        fullName: 'Duplicate Email User',
        email: 'admin@leadquote.in',
        mobile: '9820112299',
        department: 'Sales',
        designation: 'Executive',
        role: 'SALES_EXECUTIVE',
        managerId: 'usr_sales_mgr',
        status: 'Active',
        password: 'password123',
      }),
    /already exists/i
  );

  const created = await createUser({
    fullName: 'Nikhil Patil',
    email: 'nikhil.patil@leadquote.in',
    mobile: '9820554433',
    department: 'Enterprise Sales',
    designation: 'Sales Executive',
    role: 'SALES_EXECUTIVE',
    managerId: 'usr_sales_mgr',
    status: 'Active',
    password: 'initial123',
  });
  assert.equal(created.managerId, 'usr_sales_mgr');

  await resetPassword(created.id, 'ResetPass99');
  await logout();

  const signedIn = await login('nikhil.patil@leadquote.in', 'ResetPass99');
  assert.equal(signedIn.id, created.id);

  await assert.rejects(
    () => changePassword('WrongCurrent', 'NewStrongPass99'),
    /incorrect/i
  );

  await changePassword('ResetPass99', 'NewStrongPass99');
  await logout();

  const relogin = await login('nikhil.patil@leadquote.in', 'NewStrongPass99');
  assert.equal(relogin.email, 'nikhil.patil@leadquote.in');
});

test('getSettings and updateSettings persist company fields, base64 logo, and GST state code', async () => {
  await resetDemoData();
  await login('admin@leadquote.in', 'demo123');

  const initial = await getSettings();
  assert.ok(initial.companyName);
  assert.ok(initial.bankAccountName);

  const updated = await updateSettings({
    companyName: 'Apex Industrial Works Pvt. Ltd.',
    state: 'Gujarat',
    logoUrl: 'data:image/png;base64,iVBORw0KGgo=',
    quotationValidityDays: 45,
    defaultPaymentTerms: '50% advance, 50% on delivery',
  });

  assert.equal(updated.companyName, 'Apex Industrial Works Pvt. Ltd.');
  assert.equal(updated.state, 'Gujarat');
  assert.equal(updated.stateCode, '24');
  assert.equal(updated.logoUrl, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(updated.quotationValidityDays, 45);

  const fetched = await getSettings();
  assert.equal(fetched.defaultPaymentTerms, '50% advance, 50% on delivery');
});

test('client create/update logs activity and getLeadsByClient/getQuotationsByClient return linked records', async () => {
  await resetDemoData();
  await login('sales.exec@leadquote.in', 'demo123');

  const counts = await getClientLeadCounts();
  assert.equal(counts['clt_1'], 1);

  const clientLeads = await getLeadsByClient('clt_1');
  assert.equal(clientLeads.length, 1);
  assert.equal(clientLeads[0]?.leadCode, 'LEAD-0001');

  const clientQuotations = await getQuotationsByClient('clt_1');
  assert.equal(clientQuotations.length, 1);
  assert.equal(clientQuotations[0]?.quotationCode, 'QT-0001');

  await assert.rejects(
    () =>
      createClient({
        companyName: 'Bad GST Co',
        contactPerson: 'Test',
        mobile: '9820111222',
        email: '',
        address: '',
        city: 'Mumbai',
        state: 'Maharashtra',
        gstin: 'INVALID123',
        status: 'Active',
      }),
    /GSTIN/i
  );

  const created = await createClient({
    companyName: 'Sahyadri Forgings Pvt. Ltd.',
    contactPerson: 'Prakash Sawant',
    mobile: '9823445566',
    email: 'prakash@sahyadriforgings.in',
    address: 'Chakan MIDC Phase 2, Pune',
    city: 'Pune',
    state: 'Maharashtra',
    gstin: '27AABCS4512D1Z8',
    remarks: 'High volume forging plant.',
    status: 'Active',
  });
  assert.equal(created.clientCode, 'CLT-0004');
  assert.equal((await getLeadsByClient(created.id)).length, 0);
  assert.equal((await getQuotationsByClient(created.id)).length, 0);

  const updated = await updateClient(created.id, {
    city: 'Nashik',
    remarks: 'Expanded to Nashik unit.',
  });
  assert.equal(updated.city, 'Nashik');

  const clientLogs = await getActivityLogs({ entityId: created.id });
  assert.equal(clientLogs.length, 2);
  assert.equal(clientLogs[0]?.action, 'UPDATED');
  assert.equal(clientLogs[1]?.action, 'CREATED');
});

test('follow-up API enforces lead visibility, auto-creates next follow-up, updates lead status, and logs to lead ActivityLog', async () => {
  await resetDemoData();

  // SALES_EXECUTIVE sees only follow-ups belonging to his assigned leads (lead_1 -> fu_1, fu_2)
  await login('sales.exec@leadquote.in', 'demo123');
  const execFollowUps = await getFollowUps();
  assert.equal(execFollowUps.length, 2);
  assert.ok(execFollowUps.every((f) => f.leadId === 'lead_1'));
  assert.equal((await getFollowUpsByLead('lead_2')).length, 0);

  // Creating a follow-up with nextFollowUpDate marks current Completed, auto-creates a new Pending follow-up,
  // updates lead status when requested, and logs directly on the lead's ActivityLog.
  const nextIso = new Date(Date.now() + 3 * 86400_000).toISOString();
  const createdFu = await createFollowUp({
    leadId: 'lead_1',
    scheduledAt: new Date().toISOString(),
    type: 'Meeting',
    notes: 'Discussed technical compliance and delivery window with plant head.',
    meetingRemarks: 'Plant electrical engineer attended.',
    clientResponse: 'Requested commercial quotation revision.',
    nextFollowUpDate: nextIso,
    status: 'Pending',
    updateLeadStatusTo: 'Negotiation',
  });

  assert.equal(createdFu.status, 'Completed');
  assert.ok(createdFu.completedAt);
  assert.ok(createdFu.nextFollowUpDate);

  const lead1FollowUps = await getFollowUpsByLead('lead_1');
  // Originally 2 + 1 completed + 1 auto-created pending = 4
  assert.equal(lead1FollowUps.length, 4);
  const autoNext = lead1FollowUps.find(
    (f) =>
      f.id !== createdFu.id &&
      f.status === 'Pending' &&
      f.scheduledAt === nextIso
  );
  assert.ok(autoNext, 'Expected auto-created pending next follow-up');

  const updatedLead = await getLead('lead_1');
  assert.equal(updatedLead?.status, 'Negotiation');

  const leadLogs = await getLeadActivityLogs('lead_1');
  assert.ok(leadLogs.some((l) => l.action === 'FOLLOWUP_ADDED'));
  assert.ok(
    leadLogs.some(
      (l) =>
        l.action === 'STATUS_CHANGED' &&
        l.description.includes('Negotiation')
    )
  );

  // Reschedule the auto-created pending follow-up
  const rescheduledDate = new Date(Date.now() + 5 * 86400_000).toISOString();
  const rescheduled = await rescheduleFollowUp(autoNext.id, rescheduledDate, {
    type: 'WhatsApp',
    notes: 'Client asked to move call by 2 days.',
  });
  assert.equal(rescheduled.type, 'WhatsApp');
  assert.equal(rescheduled.status, 'Pending');

  // Mark Completed requires notes
  await assert.rejects(
    () => completeFollowUp(autoNext.id, { notes: '   ' }),
    /notes/i
  );

  const completed = await completeFollowUp(autoNext.id, {
    notes: 'Confirmed revised pricing acceptance on WhatsApp.',
    clientResponse: 'PO approval expected next week.',
  });
  assert.equal(completed.status, 'Completed');
  assert.ok(completed.completedAt);

  const updatedLogs = await getLeadActivityLogs('lead_1');
  assert.ok(updatedLogs.some((l) => l.action === 'FOLLOWUP_RESCHEDULED'));
  assert.ok(updatedLogs.some((l) => l.action === 'FOLLOWUP_COMPLETED'));

  // SALES_MANAGER sees all team follow-ups; QUOTATION_EXECUTIVE sees none
  await logout();
  await login('sales.manager@leadquote.in', 'demo123');
  const mgrFollowUps = await getFollowUps();
  assert.equal(mgrFollowUps.length, 6); // 4 on lead_1 + fu_3 on lead_2 + fu_4 on lead_3

  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  assert.equal((await getFollowUps()).length, 0);
});

test('quotation request API enforces visibility, draft isolation, auto lead status update, and full review/clarification workflow', async () => {
  await resetDemoData();

  // Sales Executive (Amit) creates a Draft on LEAD-0001
  await login('sales.exec@leadquote.in', 'demo123');
  const draft = await createQuotationRequest({
    leadId: 'lead_1',
    clientRequirements: 'Additional spare PLC processor and IO expansion modules.',
    items: [
      {
        productName: 'Siemens S7-1500 Spare CPU',
        specification: 'CPU 1515-2 PN',
        quantity: 1,
        unit: 'Nos',
        description: 'Hot standby spare.',
      },
      {
        productName: 'Digital IO Expansion Rack',
        specification: '32 DI / 32 DO 24V DC',
        quantity: 2,
        unit: 'Set',
        description: 'Pre-wired terminal modules.',
      },
    ],
    specialInstructions: 'Deliver within 3 weeks.',
    requiredByDate: '2026-12-18',
    action: 'draft',
  });

  assert.equal(draft.requestCode, 'QR-0003');
  assert.equal(draft.status, 'Draft');
  assert.equal(draft.items.length, 2);

  // Sales Executive sees only own leads' requests (QR-0001 + QR-0003, NOT QR-0002)
  const execList = await getQuotationRequests();
  assert.equal(execList.length, 2);
  assert.equal(execList.some((r) => r.requestCode === 'QR-0002'), false);

  // Quotation Executive NEVER sees Drafts
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  const qeBeforeSubmit = await getQuotationRequests();
  assert.equal(qeBeforeSubmit.some((r) => r.id === draft.id), false);
  assert.equal(await getQuotationRequest(draft.id), null);
  assert.equal(await getSubmittedQuotationRequestCount(), 1); // QR-0002 only

  // Sales Manager sees team requests including Drafts
  await logout();
  await login('sales.manager@leadquote.in', 'demo123');
  assert.equal((await getQuotationRequests()).length, 3);

  // Sales Executive edits Draft and Submits -> Lead status becomes "Quotation Requested"
  await logout();
  await login('sales.exec@leadquote.in', 'demo123');
  const editedDraft = await updateQuotationRequest(draft.id, {
    specialInstructions: 'Include 18-month warranty certificate.',
  });
  assert.equal(editedDraft.specialInstructions, 'Include 18-month warranty certificate.');

  const submitted = await submitQuotationRequest(draft.id);
  assert.equal(submitted.status, 'Submitted');

  // Cannot edit once Submitted
  await assert.rejects(
    () => updateQuotationRequest(draft.id, { specialInstructions: 'Blocked edit' }),
    /only be edited in Draft or Clarification Required/i
  );

  // Linked lead automatically became "Quotation Requested" and logged it
  const updatedLead = await getLead('lead_1');
  assert.equal(updatedLead?.status, 'Quotation Requested');
  const leadLogs = await getLeadActivityLogs('lead_1');
  assert.ok(leadLogs.some((l) => l.action === 'QR_SUBMITTED'));
  assert.ok(
    leadLogs.some(
      (l) =>
        l.action === 'STATUS_CHANGED' &&
        l.description.includes('Quotation Requested')
    )
  );
  assert.equal((await getQuotationRequestsByLead('lead_1')).length, 2);

  // Quotation Executive now sees Submitted count = 2, starts review, asks clarification
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  assert.equal(await getSubmittedQuotationRequestCount(), 2);

  const underReview = await startQuotationRequestReview(draft.id);
  assert.equal(underReview.status, 'Under Review');
  assert.equal(await getSubmittedQuotationRequestCount(), 1);

  await assert.rejects(
    () => askQuotationRequestClarification(draft.id, '   '),
    /question/i
  );
  const clarified = await askQuotationRequestClarification(
    draft.id,
    'Please confirm required IP rating for spare IO rack enclosure.'
  );
  assert.equal(clarified.status, 'Clarification Required');
  assert.equal(clarified.clarifications.length, 1);
  assert.equal(clarified.clarifications[0]?.kind, 'question');

  // Sales Executive can edit in Clarification Required, replies, and re-submits
  await logout();
  await login('sales.exec@leadquote.in', 'demo123');
  await assert.rejects(
    () => submitQuotationRequest(draft.id, ''),
    /reply/i
  );
  const resubmitted = await submitQuotationRequest(
    draft.id,
    'Standard IP20 DIN-rail mount inside existing IP54 cabinet.'
  );
  assert.equal(resubmitted.status, 'Submitted');
  assert.equal(resubmitted.clarifications.length, 2);
  assert.equal(resubmitted.clarifications[1]?.kind, 'reply');

  // Quotation Executive resumes review and accepts for quotation -> In Progress -> Quotation Prepared
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  assert.equal(await getSubmittedQuotationRequestCount(), 2);
  await startQuotationRequestReview(draft.id);
  const inProgress = await acceptQuotationRequest(draft.id);
  assert.equal(inProgress.status, 'In Progress');

  const prepared = await markQuotationRequestPrepared(draft.id, 'QT-0002');
  assert.equal(prepared.status, 'Quotation Prepared');
  assert.ok(prepared.statusHistory.length >= 7);
});

test('Stage 7 quotation API enforces In Progress creation, IGST/CGST math, editability, Submit for Approval, Sales visibility, and PDF build', async () => {
  await resetDemoData();

  // Sign in as Quotation Executive (Kavita Iyer)
  await login('quotation.exec@leadquote.in', 'demo123');
  assert.equal(await previewNextQuotationCode(), 'QT-0002');

  // Cannot create quotation from QR-0002 while it is still Submitted
  await assert.rejects(
    () =>
      createQuotationFromRequest({
        quotationRequestId: 'qr_2',
        quotationDate: '2026-12-06',
        validityDays: 30,
        items: [
          {
            productName: '11kV VCB Panel',
            quantity: 4,
            unit: 'Bay',
            unitPrice: 700000,
            discountPercent: 0,
            gstPercent: 18,
          },
        ],
        paymentTerms: '30% Advance',
        deliveryTerms: '4 weeks',
        termsAndConditions: 'Standard warranty.',
      }),
    /In Progress/i
  );

  // Move QR-0002 to In Progress (Vardhman Infra in Gujarat vs Company in Maharashtra -> IGST)
  await startQuotationRequestReview('qr_2');
  await acceptQuotationRequest('qr_2');

  const draftQt = await createQuotationFromRequest({
    quotationRequestId: 'qr_2',
    quotationDate: '2026-12-06',
    validityDays: 30,
    items: [
      {
        productName: '11kV VCB Switchgear Panel (1250A)',
        description: '4-bay IEC 62271-200 switchgear',
        hsnSacCode: '85372000',
        quantity: 4,
        unit: 'Bay',
        unitPrice: 750000,
        discountPercent: 5,
        gstPercent: 18,
      },
      {
        productName: 'SCADA Telemetry Module',
        description: 'IEC 61850 gateway',
        hsnSacCode: '85176290',
        quantity: 1,
        unit: 'Set',
        unitPrice: 250000,
        discountPercent: 0,
        gstPercent: 18,
      },
    ],
    paymentTerms: '30% Advance, 70% before dispatch',
    deliveryTerms: 'Ex-Works Navi Mumbai, 6 weeks',
    termsAndConditions: '12-month warranty from commissioning.',
    internalNotes: 'Confidential target margin 22%.',
    action: 'draft',
  });

  assert.equal(draftQt.quotationCode, 'QT-0002');
  assert.equal(draftQt.revision, 'R0');
  assert.equal(draftQt.status, 'Draft');
  assert.equal(draftQt.validUntil, '2027-01-05');
  assert.equal(draftQt.taxType, 'INTER_STATE');
  assert.equal(draftQt.subtotal, 3250000);
  assert.equal(draftQt.discountTotal, 150000);
  assert.equal(draftQt.taxableValue, 3100000);
  assert.equal(draftQt.cgstAmount, 0);
  assert.equal(draftQt.sgstAmount, 0);
  assert.equal(draftQt.igstAmount, 558000);
  assert.equal(draftQt.grandTotal, 3658000);
  assert.equal(
    draftQt.amountInWords,
    'Rupees Thirty Six Lakh Fifty Eight Thousand Only'
  );

  // Edit Draft works cleanly
  const editedDraft = await updateQuotationDetails(draftQt.id, {
    quotationDate: '2026-12-06',
    validityDays: 45,
    items: draftQt.items,
    paymentTerms: '40% Advance, 60% before dispatch',
    deliveryTerms: draftQt.deliveryTerms,
    termsAndConditions: draftQt.termsAndConditions,
    internalNotes: draftQt.internalNotes,
    action: 'draft',
  });
  assert.equal(editedDraft.validityDays, 45);
  assert.equal(editedDraft.validUntil, '2027-01-20');

  // Verify PDF generation produces valid PDF buffer and exact filename QT-0002-R0.pdf
  const settings = await getSettings();
  const client = await getClient(editedDraft.clientId);
  const pdfDoc = buildQuotationPdfDoc({
    quotation: editedDraft,
    company: settings,
    client,
    preparedByName: 'Kavita Iyer',
  });
  assert.equal(getQuotationPdfFileName(editedDraft), 'QT-0002-R0.pdf');
  const pdfArrayBuf = pdfDoc.output('arraybuffer');
  assert.ok(pdfArrayBuf.byteLength > 1000);

  // Submit for Approval -> Pending Level 1 Approval + QR-0002 -> Quotation Prepared
  const submittedQt = await submitQuotationForApproval(editedDraft.id);
  assert.equal(submittedQt.status, 'Pending Level 1 Approval');

  const updatedQr = await getQuotationRequest('qr_2');
  assert.equal(updatedQr?.status, 'Quotation Prepared');

  // Cannot edit once Pending Level 1 Approval
  await assert.rejects(
    () =>
      updateQuotationDetails(submittedQt.id, {
        quotationDate: '2026-12-06',
        validityDays: 30,
        items: submittedQt.items,
        paymentTerms: submittedQt.paymentTerms,
        deliveryTerms: submittedQt.deliveryTerms,
        termsAndConditions: submittedQt.termsAndConditions,
      }),
    /Draft or Changes Requested/i
  );

  // Visibility check: Quotation Executive sees all (QT-0001 + QT-0002)
  assert.equal((await getQuotations()).length, 2);

  // Sales Executive Sneha (owner of LEAD-0002) MUST NOT see Pending Level 1 Approval QT-0002
  await logout();
  await login('sneha.exec@leadquote.in', 'demo123');
  assert.equal((await getQuotations()).length, 0);
  assert.equal(await getQuotation(submittedQt.id), null);
  assert.equal((await getQuotationsByClient('clt_2')).length, 0);

  // Sales Executive Amit (owner of LEAD-0001) sees ONLY Negotiation (post-Approved) QT-0001, NOT QT-0002
  await logout();
  await login('sales.exec@leadquote.in', 'demo123');
  const amitQuotes = await getQuotations();
  assert.equal(amitQuotes.length, 1);
  assert.equal(amitQuotes[0]?.quotationCode, 'QT-0001');
  assert.equal(await getQuotation(submittedQt.id), null);

  // Sales Manager Priya sees team's post-Approved quotes (QT-0001), NEVER Pending QT-0002
  await logout();
  await login('sales.manager@leadquote.in', 'demo123');
  const priyaQuotes = await getQuotations();
  assert.equal(priyaQuotes.length, 1);
  assert.equal(priyaQuotes[0]?.quotationCode, 'QT-0001');

  // Super Admin sees ALL quotations
  await logout();
  await login('admin@leadquote.in', 'demo123');
  assert.equal((await getQuotations()).length, 2);
});

test('Stage 8 two-level approval workflow enforces role/level/same-user rules, changes requested, revisions, Sales gate, and history', async () => {
  await resetDemoData();

  // 1. Quotation Executive creates & submits QT-0002 (R0) from QR-0002
  await login('quotation.exec@leadquote.in', 'demo123');
  await startQuotationRequestReview('qr_2');
  await acceptQuotationRequest('qr_2');

  const qtR0 = await createQuotationFromRequest({
    quotationRequestId: 'qr_2',
    quotationDate: '2026-12-06',
    validityDays: 30,
    items: [
      {
        productName: '11kV VCB Switchgear Panel (1250A)',
        description: '4-bay IEC 62271-200 switchgear',
        hsnSacCode: '85372000',
        quantity: 4,
        unit: 'Bay',
        unitPrice: 750000,
        discountPercent: 5,
        gstPercent: 18,
      },
    ],
    paymentTerms: '30% Advance, 70% before dispatch',
    deliveryTerms: 'Ex-Works Navi Mumbai, 6 weeks',
    termsAndConditions: 'Standard 12-month warranty.',
    action: 'submit',
  });
  assert.equal(qtR0.status, 'Pending Level 1 Approval');
  assert.equal(qtR0.revision, 'R0');

  // 2. Super Admin sees pending count = 1, read-only (cannot approve/reject)
  await logout();
  await login('admin@leadquote.in', 'demo123');
  assert.equal(await getPendingApprovalCount(), 1);
  assert.equal((await getApprovalQueue('pending')).length, 1);
  await assert.rejects(
    () => decideQuotationApproval(qtR0.id, { decision: 'Approved' }),
    /read-only/i
  );

  // 3. Upper Manager cannot skip Level 1
  await logout();
  await login('upper.manager@leadquote.in', 'demo123');
  assert.equal(await getPendingApprovalCount(), 0);
  await assert.rejects(
    () => decideQuotationApproval(qtR0.id, { decision: 'Approved' }),
    /Senior Manager/i
  );

  // 4. Senior Manager sees pending count = 1; Request Changes requires remarks; Reject requires reason
  await logout();
  await login('senior.manager@leadquote.in', 'demo123');
  assert.equal(await getPendingApprovalCount(), 1);
  assert.equal((await getApprovalQueue('pending')).length, 1);

  await assert.rejects(
    () => decideQuotationApproval(qtR0.id, { decision: 'Changes Requested', remarks: '   ' }),
    /Remarks are required/i
  );
  await assert.rejects(
    () => decideQuotationApproval(qtR0.id, { decision: 'Rejected', rejectionReason: '' }),
    /Rejection reason is required/i
  );

  // Request Changes at Level 1
  const changesRes = await decideQuotationApproval(qtR0.id, {
    decision: 'Changes Requested',
    remarks: 'Please verify cable lug pricing and add SCADA line item.',
  });
  assert.equal(changesRes.quotation.status, 'Changes Requested');
  assert.equal(await getPendingApprovalCount(), 0);
  assert.equal((await getApprovalQueue('rejected_returned')).length, 1);

  // 5. Quotation Executive edits Changes Requested quotation & re-submits -> back to Pending Level 1 Approval
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  const resubmitted = await updateQuotationDetails(qtR0.id, {
    quotationDate: '2026-12-06',
    validityDays: 30,
    items: [
      ...qtR0.items,
      {
        productName: 'SCADA Telemetry Interface',
        description: 'IEC 61850 gateway',
        hsnSacCode: '85176290',
        quantity: 1,
        unit: 'Set',
        unitPrice: 200000,
        discountPercent: 0,
        gstPercent: 18,
      },
    ],
    paymentTerms: qtR0.paymentTerms,
    deliveryTerms: qtR0.deliveryTerms,
    termsAndConditions: qtR0.termsAndConditions,
    action: 'submit',
  });
  assert.equal(resubmitted.status, 'Pending Level 1 Approval');

  // 6. Senior Manager approves Level 1 -> Pending Level 2 Approval; cannot act on Level 2
  await logout();
  await login('senior.manager@leadquote.in', 'demo123');
  const l1Approved = await decideQuotationApproval(qtR0.id, {
    decision: 'Approved',
    remarks: 'BOM verified after SCADA addition.',
  });
  assert.equal(l1Approved.quotation.status, 'Pending Level 2 Approval');
  assert.equal((await getApprovalQueue('approved')).length, 2); // qt_1 + qt_2
  await assert.rejects(
    () => decideQuotationApproval(qtR0.id, { decision: 'Approved' }),
    /Upper Manager/i
  );

  // Sales Executive Sneha STILL cannot see QT-0002 while Pending Level 2 Approval
  await logout();
  await login('sneha.exec@leadquote.in', 'demo123');
  assert.equal(await getQuotation(qtR0.id), null);
  assert.equal((await getQuotations()).length, 0);

  // 7. Upper Manager sees pending count = 1 and rejects at Level 2 with reason
  await logout();
  await login('upper.manager@leadquote.in', 'demo123');
  assert.equal(await getPendingApprovalCount(), 1);
  const l2Rejected = await decideQuotationApproval(qtR0.id, {
    decision: 'Rejected',
    rejectionReason: 'Discount exceeds quarterly cap; reduce discount to 2%.',
  });
  assert.equal(l2Rejected.quotation.status, 'Rejected');
  assert.equal(await getPendingApprovalCount(), 0);
  assert.equal((await getApprovalQueue('rejected_returned')).length, 1);

  // 8. Quotation Executive creates Revision R1 from Rejected R0 -> R0 becomes Superseded (read-only), R1 is Draft
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  const qtR1 = await createQuotationRevision(qtR0.id);
  assert.equal(qtR1.quotationCode, 'QT-0002');
  assert.equal(qtR1.revision, 'R1');
  assert.equal(qtR1.version, 1);
  assert.equal(qtR1.status, 'Draft');
  assert.equal(qtR1.parentQuotationId, qtR0.id);

  const supersededR0 = await getQuotation(qtR0.id);
  assert.equal(supersededR0?.status, 'Superseded');

  // Cannot edit Superseded R0
  await assert.rejects(
    () =>
      updateQuotationDetails(qtR0.id, {
        quotationDate: '2026-12-06',
        validityDays: 30,
        items: qtR0.items,
        paymentTerms: qtR0.paymentTerms,
        deliveryTerms: qtR0.deliveryTerms,
        termsAndConditions: qtR0.termsAndConditions,
      }),
    /Draft or Changes Requested/i
  );

  // Revisions list returns R1 and R0
  const revs = await getQuotationRevisions(qtR1.id);
  assert.equal(revs.length, 2);
  assert.equal(revs[0]?.revision, 'R1');
  assert.equal(revs[1]?.revision, 'R0');

  // Sales STILL cannot see Superseded unapproved R0 or Draft R1
  await logout();
  await login('sneha.exec@leadquote.in', 'demo123');
  assert.equal(await getQuotation(qtR0.id), null);
  assert.equal(await getQuotation(qtR1.id), null);
  assert.equal((await getQuotations()).length, 0);

  // 9. Submit R1 -> pass Level 1 -> verify same-user block -> pass Level 2 -> Sales can now see R1!
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  await submitQuotationForApproval(qtR1.id);

  await logout();
  await login('senior.manager@leadquote.in', 'demo123');
  await decideQuotationApproval(qtR1.id, {
    decision: 'Approved',
    remarks: 'R1 pricing checked.',
  });

  // Verify same user cannot approve both Level 1 and Level 2 even if role changed
  await logout();
  await login('admin@leadquote.in', 'demo123');
  await updateUser('usr_senior_mgr', { role: 'UPPER_MANAGER' });
  await logout();
  await login('senior.manager@leadquote.in', 'demo123');
  await assert.rejects(
    () => decideQuotationApproval(qtR1.id, { decision: 'Approved' }),
    /same user/i
  );
  // Restore role
  await logout();
  await login('admin@leadquote.in', 'demo123');
  await updateUser('usr_senior_mgr', { role: 'SENIOR_MANAGER' });

  // Distinct Upper Manager approves Level 2 -> Approved!
  await logout();
  await login('upper.manager@leadquote.in', 'demo123');
  const finalApproved = await decideQuotationApproval(qtR1.id, {
    decision: 'Approved',
    remarks: 'Approved R1 for release to Vardhman Infra.',
  });
  assert.equal(finalApproved.quotation.status, 'Approved');
  assert.ok(finalApproved.quotation.approvedAt);

  // Approval history across QT-0002 includes Submitted, Changes Requested, Rejected, Approved records with Revision tags
  const history = await getApprovalHistoryByQuotation(qtR1.id, true);
  assert.ok(history.length >= 6);
  assert.ok(history.some((h) => h.revision === 'R0' && h.action === 'Rejected' && h.rejectionReason));
  assert.ok(history.some((h) => h.revision === 'R1' && h.approvalLevel === 2 && h.action === 'Approved'));

  // Now Sneha (lead's Sales Executive) and Priya (Sales Manager) CAN see Approved R1, still NOT superseded unapproved R0
  await logout();
  await login('sneha.exec@leadquote.in', 'demo123');
  const snehaQuotes = await getQuotations();
  assert.equal(snehaQuotes.length, 1);
  assert.equal(snehaQuotes[0]?.id, qtR1.id);
  assert.equal(snehaQuotes[0]?.status, 'Approved');

  await logout();
  await login('sales.manager@leadquote.in', 'demo123');
  const priyaQuotes = await getQuotations();
  assert.equal(priyaQuotes.length, 2); // QT-0001 + QT-0002 R1
  assert.ok(priyaQuotes.some((q) => q.id === qtR1.id));

  // Verify ActivityLog captured approval decisions and revision creation
  const qtLogs = await getActivityLogs({ entityType: 'Quotation', entityId: qtR1.id });
  assert.ok(qtLogs.some((l) => l.action === 'REVISION_CREATED'));
  assert.ok(qtLogs.some((l) => l.action === 'LEVEL_1_APPROVED'));
  assert.ok(qtLogs.some((l) => l.action === 'LEVEL_2_APPROVED'));
});

test('Stage 9 sharing, clean PDF guard, negotiation timeline, revision request queue, and client acceptance/rejection closure', async () => {
  await resetDemoData();

  // 1. Quotation Executive creates Draft QT-0002 from QR-0002
  await login('quotation.exec@leadquote.in', 'demo123');
  await startQuotationRequestReview('qr_2');
  await acceptQuotationRequest('qr_2');

  const qt2 = await createQuotationFromRequest({
    quotationRequestId: 'qr_2',
    quotationDate: '2026-12-06',
    validityDays: 30,
    items: [
      {
        productName: '11kV VCB Switchgear Panel (1250A)',
        description: '4-bay IEC 62271-200 switchgear',
        hsnSacCode: '85372000',
        quantity: 4,
        unit: 'Bay',
        unitPrice: 750000,
        discountPercent: 5,
        gstPercent: 18,
      },
    ],
    paymentTerms: '30% Advance, 70% before dispatch',
    deliveryTerms: 'Ex-Works Navi Mumbai, 6 weeks',
    termsAndConditions: 'Standard 12-month warranty.',
    action: 'draft',
  });

  // Clean PDF and sharing MUST be blocked on Draft (both via API and buildQuotationPdfDoc requireClean)
  await assert.rejects(() => getQuotationForCleanPdf(qt2.id), /approv/i);
  const settings = await getSettings();
  const client2 = await getClient(qt2.clientId);
  assert.throws(
    () =>
      buildQuotationPdfDoc({
        quotation: qt2,
        company: settings,
        client: client2,
        preparedByName: 'Kavita Iyer',
        requireClean: true,
      }),
    /approv/i
  );

  // Admin also blocked from sharing a Draft or Pending quotation
  await logout();
  await login('admin@leadquote.in', 'demo123');
  await assert.rejects(
    () =>
      shareQuotationWithClient(qt2.id, {
        sharedDate: '2026-12-06',
        sharedVia: 'Email',
      }),
    /Approved/i
  );

  // Submit -> L1 Approve -> still blocked from clean PDF & sharing while Pending Level 2 Approval
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  await submitQuotationForApproval(qt2.id);

  await logout();
  await login('senior.manager@leadquote.in', 'demo123');
  await decideQuotationApproval(qt2.id, { decision: 'Approved', remarks: 'L1 ok' });
  await assert.rejects(() => getQuotationForCleanPdf(qt2.id), /approv/i);

  // L2 Approve -> now Approved
  await logout();
  await login('upper.manager@leadquote.in', 'demo123');
  await decideQuotationApproval(qt2.id, { decision: 'Approved', remarks: 'L2 ok' });

  // Wrong Sales Executive (Amit, not assigned to LEAD-0002) cannot share QT-0002
  await logout();
  await login('sales.exec@leadquote.in', 'demo123');
  await assert.rejects(
    () =>
      shareQuotationWithClient(qt2.id, {
        sharedDate: '2026-12-06',
        sharedVia: 'Email',
      }),
    /Sales Executive|permission|not found/i
  );

  // Lead's Sales Executive (Sneha) CAN download clean PDF and Mark as Shared
  await logout();
  await login('sneha.exec@leadquote.in', 'demo123');
  const cleanQt = await getQuotationForCleanPdf(qt2.id);
  assert.equal(cleanQt.status, 'Approved');
  const cleanPdf = buildQuotationPdfDoc({
    quotation: cleanQt,
    company: settings,
    client: client2,
    preparedByName: 'Kavita Iyer',
    requireClean: true,
  });
  assert.ok(cleanPdf.output('arraybuffer').byteLength > 1000);

  const sharedRes = await shareQuotationWithClient(qt2.id, {
    sharedDate: '2026-12-06',
    sharedVia: 'WhatsApp',
    sharingRemarks: 'Sent approved PDF to procurement head.',
  });
  assert.equal(sharedRes.quotation.status, 'Shared with Client');
  assert.equal(sharedRes.quotation.sharedVia, 'WhatsApp');
  assert.equal(sharedRes.quotation.sharedDate, '2026-12-06');

  const lead2AfterShare = await getLead('lead_2');
  assert.equal(lead2AfterShare?.status, 'Quotation Sent');

  // Appears in Negotiation Pipeline (Shared with Client)
  const pipelineAfterShare = await getNegotiationPipeline();
  assert.equal(pipelineAfterShare.length, 1);
  assert.equal(pipelineAfterShare[0]?.quotation.id, qt2.id);

  // 2. First Negotiation Entry moves quotation & lead to "Negotiation"
  const neg1 = await addNegotiationEntry(qt2.id, {
    entryDate: '2026-12-07',
    clientFeedback: 'Client liked the technical spec but requested a ₹1,50,000 commercial discount.',
    requestedDiscountType: 'amount',
    requestedDiscountValue: 150000,
    clientExpectedAmount: 3200000,
    ourCounteroffer: 3280000,
    remarks: 'Will consult pricing desk before next round.',
    status: 'Ongoing',
  });
  assert.equal(neg1.entry.status, 'Ongoing');
  assert.equal(neg1.quotation.status, 'Negotiation');
  assert.equal((await getLead('lead_2'))?.status, 'Negotiation');

  // Cannot request revised quotation until an entry has status "Revision Needed"
  await assert.rejects(
    () => requestRevisedQuotation(qt2.id, { notes: 'Early revision request' }),
    /Revision Needed/i
  );

  // 3. Second Negotiation Entry with status "Revision Needed"
  const neg2 = await addNegotiationEntry(qt2.id, {
    entryDate: '2026-12-08',
    clientFeedback: 'Client confirmed order if we revise payment terms and offer 4% extra discount.',
    requestedDiscountType: 'percent',
    requestedDiscountValue: 4,
    clientExpectedAmount: 3210000,
    ourCounteroffer: 3240000,
    remarks: 'Need official revised quotation R1.',
    status: 'Revision Needed',
  });
  assert.equal(neg2.entry.status, 'Revision Needed');

  // Verify chronological order (oldest -> newest) on both quotation & lead queries
  const qtTimeline = await getNegotiationsByQuotation(qt2.id);
  assert.equal(qtTimeline.length, 2);
  assert.equal(qtTimeline[0]?.id, neg1.entry.id);
  assert.equal(qtTimeline[1]?.id, neg2.entry.id);

  const leadTimeline = await getNegotiationsByLead('lead_2');
  assert.equal(leadTimeline.length, 2);
  assert.equal(leadTimeline[0]?.id, neg1.entry.id);
  assert.equal(leadTimeline[1]?.id, neg2.entry.id);

  // Request Revised Quotation -> appears in Quotation Executive's Revision Requests queue
  const revReqQt = await requestRevisedQuotation(qt2.id, {
    notes: 'Revise unit price by 3% and update payment terms to 25% advance.',
    negotiationId: neg2.entry.id,
  });
  assert.equal(revReqQt.revisionRequested, true);

  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  const revQueue = await getRevisionRequests();
  assert.equal(revQueue.length, 1);
  assert.equal(revQueue[0]?.quotation.id, qt2.id);

  // Quotation Executive creates Revision R1 -> R0 becomes Superseded & leaves revision queue, R1 is Draft (needs L1+L2 again)
  const qt2R1 = await createQuotationRevision(qt2.id);
  assert.equal(qt2R1.quotationCode, 'QT-0002');
  assert.equal(qt2R1.revision, 'R1');
  assert.equal(qt2R1.status, 'Draft');
  assert.equal(qt2R1.revisionRequested, false);
  assert.equal(Boolean(qt2R1.sharedDate), false);
  assert.equal((await getRevisionRequests()).length, 0);
  assert.equal((await getQuotation(qt2.id))?.status, 'Superseded');

  // Re-submit R1 -> L1 -> L2 -> Share R1 -> Client Rejected -> Lead becomes Lost with lostReason
  await submitQuotationForApproval(qt2R1.id);
  await logout();
  await login('senior.manager@leadquote.in', 'demo123');
  await decideQuotationApproval(qt2R1.id, { decision: 'Approved', remarks: 'R1 L1 approved' });
  await logout();
  await login('upper.manager@leadquote.in', 'demo123');
  await decideQuotationApproval(qt2R1.id, { decision: 'Approved', remarks: 'R1 L2 approved' });

  await logout();
  await login('sneha.exec@leadquote.in', 'demo123');
  await shareQuotationWithClient(qt2R1.id, {
    sharedDate: '2026-12-09',
    sharedVia: 'Email',
    sharingRemarks: 'Sent R1 revised offer.',
  });

  await assert.rejects(
    () => markQuotationRejectedByClient(qt2R1.id, { reason: '   ' }),
    /reason/i
  );
  const rejectedRes = await markQuotationRejectedByClient(qt2R1.id, {
    reason: 'Competitor offered 10% lower price with 2-week delivery.',
  });
  assert.equal(rejectedRes.quotation.status, 'Rejected by Client');
  assert.equal(rejectedRes.lead?.status, 'Lost');
  assert.equal(
    rejectedRes.lead?.lostReason,
    'Competitor offered 10% lower price with 2-week delivery.'
  );

  // 4. Client Accepted closure on seeded QT-0001 (Amit Kulkarni) -> Quotation "Accepted", Lead "Won"
  await logout();
  await login('sales.exec@leadquote.in', 'demo123');
  const acceptedRes = await markQuotationAcceptedByClient('qt_1', {
    finalAgreedAmount: 3000000,
    acceptedDate: '2026-12-06',
    remarks: 'PO #KAL-2026-881 confirmed.',
  });
  assert.equal(acceptedRes.quotation.status, 'Accepted');
  assert.equal(acceptedRes.quotation.finalAgreedAmount, 3000000);
  assert.equal(acceptedRes.lead?.status, 'Won');

  const lead1Logs = await getLeadActivityLogs('lead_1');
  assert.ok(lead1Logs.some((l) => l.action === 'CLIENT_ACCEPTED'));
});

test('Stage 10 & 11: role-based dashboards, reports visibility/filtering, record access checks, JSON export, and resetDemoData', async () => {
  await resetDemoData();

  // 1. Super Admin dashboard & reports
  const admin = await login('admin@leadquote.in', 'demo123');
  const adminStats = await getDashboardStats(admin);
  assert.equal(adminStats.totalClients, 3);
  assert.equal(adminStats.totalLeads, 3);
  assert.equal(adminStats.activeLeads, 3);
  assert.equal(adminStats.totalQuotationRequests, 2);
  assert.ok(adminStats.leadsByStatus.length === 9);
  assert.ok(adminStats.recentActivity.length > 0 && adminStats.recentActivity.length <= 10);

  const leadReport = await getLeadReport({});
  assert.equal(leadReport.totalCount, 3);
  const followUpReport = await getFollowUpReport({});
  assert.ok(followUpReport.byExecutive.length >= 2);
  const quotationReport = await getQuotationReport({});
  assert.equal(quotationReport.rows.length, 1);
  assert.equal(quotationReport.rows[0]?.quotationCode, 'QT-0001');
  assert.ok(quotationReport.rows[0]?.level1ApprovedAt);
  assert.ok(quotationReport.rows[0]?.level2ApprovedAt);
  const wonLostEmpty = await getWonLostReport({});
  assert.equal(wonLostEmpty.wonCount, 0);
  assert.equal(wonLostEmpty.lostCount, 0);

  // Export all data JSON (Super Admin only, strips passwords)
  const exportedJson = await exportAllDataJson();
  const parsedBackup = JSON.parse(exportedJson) as {
    exportedBy: string;
    users: Array<Record<string, unknown>>;
    leads: unknown[];
  };
  assert.equal(parsedBackup.exportedBy, admin.fullName);
  assert.equal(parsedBackup.leads.length, 3);
  assert.ok(parsedBackup.users.every((u) => !('password' in u)));

  // 2. Sales Manager dashboard (team performance) & reports allowed
  await logout();
  const manager = await login('sales.manager@leadquote.in', 'demo123');
  const mgrStats = await getDashboardStats(manager);
  assert.equal(mgrStats.totalLeads, 3);
  assert.equal(mgrStats.executivePerformance.length, 3);
  const mgrLeadReport = await getLeadReport({});
  assert.equal(mgrLeadReport.totalCount, 3);

  // Non-admin cannot export all data
  await assert.rejects(() => exportAllDataJson(), /Super Admin/i);

  // 3. Sales Executive (Amit): only own leads, denied on Sneha's lead_2, blocked from Reports
  await logout();
  const amit = await login('sales.exec@leadquote.in', 'demo123');
  const amitStats = await getDashboardStats(amit);
  assert.equal(amitStats.totalLeads, 1);
  assert.equal(await checkRecordAccess('Lead', 'lead_1'), 'allowed');
  assert.equal(await checkRecordAccess('Lead', 'lead_2'), 'denied');
  assert.equal(await checkRecordAccess('Lead', 'non_existent'), 'not_found');
  assert.equal(await checkRecordAccess('QuotationRequest', 'qr_2'), 'denied');
  await assert.rejects(() => getLeadReport({}), /Super Admin and Sales Manager/i);

  // 4. Quotation Executive: never sees Draft QRs, blocked from Reports
  await logout();
  const quoteExec = await login('quotation.exec@leadquote.in', 'demo123');
  const quoteStats = await getDashboardStats(quoteExec);
  assert.equal(quoteStats.newQuotationRequests, 1); // qr_2 is Submitted
  await assert.rejects(() => getQuotationReport({}), /Super Admin and Sales Manager/i);

  // Create a Draft QR as Amit, then verify Quotation Executive gets 'denied' on checkRecordAccess
  await logout();
  await login('sales.exec@leadquote.in', 'demo123');
  const draftQr = await createQuotationRequest({
    leadId: 'lead_1',
    clientRequirements: 'Draft expansion inquiry',
    items: [
      {
        id: 'di_1',
        productName: 'Feeder Pillar',
        specification: 'IP54',
        quantity: 1,
        unit: 'Nos',
        description: '',
      },
    ],
    requiredByDate: '2026-12-30',
    action: 'draft',
  });
  await logout();
  await login('quotation.exec@leadquote.in', 'demo123');
  assert.equal(await checkRecordAccess('QuotationRequest', draftQr.id), 'denied');

  // 5. Senior Manager & Upper Manager: blocked from Reports; dashboard tracks pending approvals
  await logout();
  const senior = await login('senior.manager@leadquote.in', 'demo123');
  const seniorStats = await getDashboardStats(senior);
  assert.equal(seniorStats.pendingLevel1Approvals, 0);
  await assert.rejects(() => getWonLostReport({}), /Super Admin and Sales Manager/i);

  await logout();
  const upper = await login('upper.manager@leadquote.in', 'demo123');
  const upperStats = await getDashboardStats(upper);
  assert.equal(upperStats.pendingLevel2Approvals, 0);
  await assert.rejects(() => getFollowUpReport({}), /Super Admin and Sales Manager/i);

  // 6. resetDemoData({ preserveAdminSession: true }) keeps Super Admin logged in and removes draftQr
  await logout();
  await login('admin@leadquote.in', 'demo123');
  await resetDemoData({ preserveAdminSession: true });
  const currentAfterReset = await getCurrentUser();
  assert.equal(currentAfterReset?.role, 'SUPER_ADMIN');
  assert.equal((await getQuotationRequests()).length, 2);
});




