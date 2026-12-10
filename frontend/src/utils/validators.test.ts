import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canEditQuotationRequest,
  classifyFollowUpBucket,
  findClientDuplicates,
  isFollowUpOverdue,
  isQuotationRequestTransitionAllowed,
  isValidEmail,
  isValidGstin,
  isValidIfsc,
  isValidIndianMobile,
  validateClientForm,
  validateFollowUpForm,
  validateLeadForm,
  validatePasswordChange,
  validateProfileEdit,
  validateQuotationRequestForm,
  validateUserForm,
} from './validators';

test('email and Indian mobile/GSTIN/IFSC validators enforce formats', () => {
  assert.equal(isValidEmail('rahul@company.in'), true);
  assert.equal(isValidEmail('bad-email'), false);

  assert.equal(isValidIndianMobile('9820112233'), true);
  assert.equal(isValidIndianMobile('6000000000'), true);
  assert.equal(isValidIndianMobile('5123456789'), false);
  assert.equal(isValidIndianMobile('982011223'), false);
  assert.equal(isValidIndianMobile('98201122334'), false);

  assert.equal(isValidGstin('27AABCB4829K1Z5'), true);
  assert.equal(isValidGstin('INVALIDGST'), false);

  assert.equal(isValidIfsc('HDFC0000142'), true);
  assert.equal(isValidIfsc('HDFC1000142'), false);
});

test('validateUserForm enforces required fields, unique email, mobile, and reporting manager', () => {
  const errors = validateUserForm(
    {
      fullName: '',
      email: 'admin@leadquote.in',
      mobile: '12345',
      department: '',
      designation: '',
      role: 'SALES_EXECUTIVE',
      managerId: '',
      status: 'Active',
      password: '123',
    },
    {
      mode: 'create',
      existingEmails: ['admin@leadquote.in'],
    }
  );

  assert.ok(errors.fullName);
  assert.ok(errors.email);
  assert.ok(errors.mobile);
  assert.ok(errors.department);
  assert.ok(errors.designation);
  assert.ok(errors.managerId);
  assert.ok(errors.password);

  const validErrors = validateUserForm(
    {
      fullName: 'Kiran Deshpande',
      email: 'kiran@leadquote.in',
      mobile: '9820998877',
      department: 'Sales',
      designation: 'Sales Executive',
      role: 'SALES_EXECUTIVE',
      managerId: 'usr_sales_mgr',
      status: 'Active',
      password: 'password123',
    },
    {
      mode: 'create',
      existingEmails: ['admin@leadquote.in'],
    }
  );
  assert.deepEqual(validErrors, {});
});

test('validatePasswordChange requires min 8 chars and matching confirmation', () => {
  const shortErr = validatePasswordChange('demo123', 'short', 'short');
  assert.ok(shortErr.newPassword);

  const mismatchErr = validatePasswordChange('demo123', 'newpass123', 'newpass456');
  assert.ok(mismatchErr.confirmPassword);

  const ok = validatePasswordChange('demo123', 'StrongPass99', 'StrongPass99');
  assert.deepEqual(ok, {});
});

test('validateProfileEdit validates fullName and 10-digit Indian mobile', () => {
  const invalid = validateProfileEdit('A', '4444444444');
  assert.ok(invalid.fullName);
  assert.ok(invalid.mobile);

  assert.deepEqual(validateProfileEdit('Amit Kulkarni', '9819223344'), {});
});

test('validateClientForm enforces required fields and optional GSTIN/email formats', () => {
  const errors = validateClientForm({
    companyName: '',
    contactPerson: '',
    mobile: '12345',
    email: 'invalid-email',
    address: '',
    city: '',
    state: '',
    gstin: 'BADGSTIN',
    remarks: '',
  });
  assert.ok(errors.companyName);
  assert.ok(errors.contactPerson);
  assert.ok(errors.mobile);
  assert.ok(errors.email);
  assert.ok(errors.gstin);

  const minimalValid = validateClientForm({
    companyName: 'Shree Engineering Works',
    contactPerson: 'Manoj Joshi',
    mobile: '9820111222',
    email: '',
    address: '',
    city: 'Mumbai',
    state: 'Maharashtra',
    gstin: '',
    remarks: '',
  });
  assert.deepEqual(minimalValid, {});
});

test('findClientDuplicates warns on matching mobile or GSTIN excluding self', () => {
  const existing = [
    {
      id: 'clt_1',
      companyName: 'Kalyani Auto Components Ltd.',
      mobile: '9823012345',
      gstin: '27AAACK7123M1Z9',
    },
  ];

  const dup = findClientDuplicates(
    { mobile: '9823012345', gstin: '27aaack7123m1z9' },
    existing
  );
  assert.equal(dup.mobileMatch?.id, 'clt_1');
  assert.equal(dup.gstinMatch?.id, 'clt_1');

  const selfExcluded = findClientDuplicates(
    { mobile: '9823012345', gstin: '27AAACK7123M1Z9' },
    existing,
    'clt_1'
  );
  assert.equal(selfExcluded.mobileMatch, undefined);
  assert.equal(selfExcluded.gstinMatch, undefined);
});

test('validateLeadForm enforces required fields and Lost Reason when status is Lost', () => {
  const invalid = validateLeadForm({
    clientId: '',
    contactPerson: '',
    contactPhone: '12345',
    contactEmail: 'not-an-email',
    source: 'Website',
    title: '',
    requirements: '',
    assignedTo: '',
    estimatedValue: '-500',
    priority: 'High',
    status: 'Lost',
    lostReason: '',
  });

  assert.ok(invalid.clientId);
  assert.ok(invalid.contactPerson);
  assert.ok(invalid.contactPhone);
  assert.ok(invalid.contactEmail);
  assert.ok(invalid.title);
  assert.ok(invalid.assignedTo);
  assert.ok(invalid.estimatedValue);
  assert.ok(invalid.lostReason);

  const validLost = validateLeadForm({
    clientId: 'clt_1',
    contactPerson: 'Suresh Deshpande',
    contactPhone: '9823012345',
    contactEmail: 's.deshpande@kalyaniauto.in',
    source: 'Reference',
    title: 'Hydraulic Press Control Panel',
    requirements: '2 panels with PLC.',
    assignedTo: 'usr_sales_exec_1',
    estimatedValue: '1500000',
    priority: 'High',
    status: 'Lost',
    lostReason: 'Client selected a lower-cost local vendor.',
  });
  assert.deepEqual(validLost, {});
});

test('classifyFollowUpBucket and isFollowUpOverdue classify Today, Overdue, Upcoming, and Completed', () => {
  const todayKey = '2026-12-06';
  const todayIso = new Date(2026, 11, 6, 16, 30, 0).toISOString();
  const yesterdayIso = new Date(2026, 11, 5, 11, 0, 0).toISOString();
  const tomorrowIso = new Date(2026, 11, 7, 10, 0, 0).toISOString();

  assert.equal(
    classifyFollowUpBucket({ status: 'Pending', scheduledAt: todayIso }, todayKey),
    'today'
  );
  assert.equal(
    isFollowUpOverdue({ status: 'Pending', scheduledAt: todayIso }, todayKey),
    false
  );

  assert.equal(
    classifyFollowUpBucket({ status: 'Pending', scheduledAt: yesterdayIso }, todayKey),
    'overdue'
  );
  assert.equal(
    isFollowUpOverdue({ status: 'Pending', scheduledAt: yesterdayIso }, todayKey),
    true
  );

  assert.equal(
    classifyFollowUpBucket({ status: 'Pending', scheduledAt: tomorrowIso }, todayKey),
    'upcoming'
  );
  assert.equal(
    classifyFollowUpBucket({ status: 'Completed', scheduledAt: yesterdayIso }, todayKey),
    'completed'
  );
  assert.equal(
    isFollowUpOverdue({ status: 'Completed', scheduledAt: yesterdayIso }, todayKey),
    false
  );
});

test('validateFollowUpForm requires lead, date, notes, and Lost Reason when updating lead status to Lost', () => {
  const invalid = validateFollowUpForm({
    leadId: '',
    scheduledAt: '',
    type: 'Call',
    notes: '   ',
    meetingRemarks: '',
    clientResponse: '',
    nextFollowUpDate: '',
    status: 'Pending',
    alsoUpdateLeadStatus: true,
    newLeadStatus: 'Lost',
    lostReason: '',
  });
  assert.ok(invalid.leadId);
  assert.ok(invalid.scheduledAt);
  assert.ok(invalid.notes);
  assert.ok(invalid.lostReason);

  const valid = validateFollowUpForm({
    leadId: 'lead_1',
    scheduledAt: '2026-12-06T15:30',
    type: 'Meeting',
    notes: 'Reviewed updated panel BOM with plant engineer.',
    meetingRemarks: 'Need revised IP55 datasheet.',
    clientResponse: 'Positive, requested quote by Friday.',
    nextFollowUpDate: '2026-12-09T11:00',
    status: 'Pending',
    alsoUpdateLeadStatus: true,
    newLeadStatus: 'Interested',
    lostReason: '',
  });
  assert.deepEqual(valid, {});
});

test('canEditQuotationRequest and isQuotationRequestTransitionAllowed enforce Stage 6 workflow', () => {
  assert.equal(canEditQuotationRequest('Draft'), true);
  assert.equal(canEditQuotationRequest('Clarification Required'), true);
  assert.equal(canEditQuotationRequest('Submitted'), false);
  assert.equal(canEditQuotationRequest('Under Review'), false);
  assert.equal(canEditQuotationRequest('In Progress'), false);
  assert.equal(canEditQuotationRequest('Quotation Prepared'), false);

  assert.equal(
    isQuotationRequestTransitionAllowed('Draft', 'Submitted', 'SALES_EXECUTIVE'),
    true
  );
  assert.equal(
    isQuotationRequestTransitionAllowed('Submitted', 'Under Review', 'SALES_EXECUTIVE'),
    false
  );
  assert.equal(
    isQuotationRequestTransitionAllowed('Submitted', 'Under Review', 'QUOTATION_EXECUTIVE'),
    true
  );
  assert.equal(
    isQuotationRequestTransitionAllowed('Under Review', 'Clarification Required', 'QUOTATION_EXECUTIVE'),
    true
  );
  assert.equal(
    isQuotationRequestTransitionAllowed('Clarification Required', 'Submitted', 'SALES_MANAGER'),
    true
  );
  assert.equal(
    isQuotationRequestTransitionAllowed('Under Review', 'In Progress', 'QUOTATION_EXECUTIVE'),
    true
  );
});

test('validateQuotationRequestForm enforces client requirements and valid repeatable items', () => {
  const invalid = validateQuotationRequestForm({
    clientRequirements: '  ',
    items: [
      {
        id: 'r1',
        productName: '',
        specification: '',
        quantity: '0',
        unit: 'Nos',
        description: '',
      },
    ],
    specialInstructions: '',
    requiredByDate: '',
  });
  assert.ok(invalid.clientRequirements);
  assert.ok(invalid.itemErrors?.r1?.productName);
  assert.ok(invalid.itemErrors?.r1?.quantity);

  const valid = validateQuotationRequestForm({
    clientRequirements: 'Supply 2 units of IP54 PLC panels with commissioning.',
    items: [
      {
        id: 'r1',
        productName: 'PLC Control Panel',
        specification: 'IP54 Siemens S7-1500',
        quantity: '2',
        unit: 'Nos',
        description: 'Factory tested',
      },
    ],
    specialInstructions: 'Include FAT report.',
    requiredByDate: '2026-12-20',
  });
  assert.deepEqual(valid, {});
});
