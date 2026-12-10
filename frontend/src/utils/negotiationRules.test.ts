import test from 'node:test';
import assert from 'node:assert/strict';
import type { NegotiationRecord } from '../types';
import {
  calculateDaysSinceShared,
  canDownloadCleanPdf,
  canNegotiateOrCloseStatus,
  canShareQuotationStatus,
  computeRequestedDiscountPercent,
  getLatestNegotiationEntry,
  sortNegotiationsChronological,
  validateClientAcceptanceInput,
  validateClientRejectionInput,
  validateNegotiationEntryInput,
  validateShareQuotationInput,
} from './negotiationRules';

test('clean PDF and sharing status gates strictly block statuses before Approved', () => {
  assert.equal(canDownloadCleanPdf('Draft'), false);
  assert.equal(canDownloadCleanPdf('Pending Level 1 Approval'), false);
  assert.equal(canDownloadCleanPdf('Pending Level 2 Approval'), false);
  assert.equal(canDownloadCleanPdf('Rejected'), false);
  assert.equal(canDownloadCleanPdf('Changes Requested'), false);
  assert.equal(canDownloadCleanPdf('Approved'), true);
  assert.equal(canDownloadCleanPdf('Shared with Client'), true);
  assert.equal(canDownloadCleanPdf('Negotiation'), true);
  assert.equal(canDownloadCleanPdf('Accepted'), true);

  assert.equal(canShareQuotationStatus('Draft'), false);
  assert.equal(canShareQuotationStatus('Pending Level 2 Approval'), false);
  assert.equal(canShareQuotationStatus('Approved'), true);
  assert.equal(canShareQuotationStatus('Shared with Client'), false);
  assert.equal(canShareQuotationStatus('Negotiation'), false);

  assert.equal(canNegotiateOrCloseStatus('Approved'), false);
  assert.equal(canNegotiateOrCloseStatus('Shared with Client'), true);
  assert.equal(canNegotiateOrCloseStatus('Negotiation'), true);
  assert.equal(canNegotiateOrCloseStatus('Accepted'), false);
  assert.equal(canNegotiateOrCloseStatus('Rejected by Client'), false);
});

test('requested discount percentage converts both % and ₹ accurately', () => {
  assert.equal(computeRequestedDiscountPercent(1000000, 'percent', 7.5), 7.5);
  assert.equal(computeRequestedDiscountPercent(1000000, 'amount', 50000), 5);
  assert.equal(computeRequestedDiscountPercent(1831950, 'amount', 91597.5), 5);
  assert.equal(computeRequestedDiscountPercent(1000000, 'percent', 0), 0);
  assert.equal(computeRequestedDiscountPercent(0, 'amount', 5000), 0);
});

test('days since shared calculates calendar days accurately', () => {
  const ref = new Date(2026, 11, 6); // 06-12-2026
  assert.equal(calculateDaysSinceShared('2026-12-06', ref), 0);
  assert.equal(calculateDaysSinceShared('2026-12-01', ref), 5);
  assert.equal(calculateDaysSinceShared('2026-11-24', ref), 12);
  assert.equal(calculateDaysSinceShared('2026-12-10', ref), 0); // future date clamps at 0
  assert.equal(calculateDaysSinceShared(null, ref), null);
});

test('negotiation entries sort chronologically oldest -> newest and latest picks the tail', () => {
  const makeEntry = (
    id: string,
    roundNumber: number,
    entryDate: string,
    createdAt: string
  ): NegotiationRecord => ({
    id,
    quotationId: 'qt_1',
    quotationCode: 'QT-0001',
    leadId: 'lead_1',
    clientId: 'clt_1',
    roundNumber,
    entryDate,
    status: 'Ongoing',
    originalAmount: 1000000,
    discountRequestedPercent: 5,
    initiatedBy: 'usr_1',
    handledBy: 'usr_1',
    clientFeedback: `Round ${roundNumber}`,
    createdAt,
    updatedAt: createdAt,
    createdBy: 'usr_1',
  });

  const e2 = makeEntry('n2', 2, '2026-12-03', '2026-12-03T10:00:00.000Z');
  const e1 = makeEntry('n1', 1, '2026-12-01', '2026-12-01T09:00:00.000Z');
  const e3 = makeEntry('n3', 3, '2026-12-03', '2026-12-03T14:30:00.000Z');

  const sorted = sortNegotiationsChronological([e3, e2, e1]);
  assert.deepEqual(
    sorted.map((x) => x.id),
    ['n1', 'n2', 'n3']
  );
  assert.equal(getLatestNegotiationEntry([e3, e2, e1])?.id, 'n3');
});

test('validation helpers enforce required fields for sharing, negotiation, and closure', () => {
  assert.ok(validateShareQuotationInput({ sharedDate: '', sharedVia: 'Email' }));
  assert.ok(validateShareQuotationInput({ sharedDate: '2026-12-06', sharedVia: 'Fax' }));
  assert.equal(
    validateShareQuotationInput({ sharedDate: '2026-12-06', sharedVia: 'WhatsApp' }),
    null
  );

  assert.ok(
    validateNegotiationEntryInput({
      entryDate: '2026-12-06',
      clientFeedback: '   ',
      status: 'Ongoing',
    })
  );
  assert.ok(
    validateNegotiationEntryInput({
      entryDate: '2026-12-06',
      clientFeedback: 'Asked for 5% off',
      status: 'Ongoing',
      requestedDiscountType: 'percent',
      requestedDiscountValue: 120,
    })
  );
  assert.equal(
    validateNegotiationEntryInput({
      entryDate: '2026-12-06',
      clientFeedback: 'Client asked for ₹50,000 reduction',
      status: 'Revision Needed',
      requestedDiscountType: 'amount',
      requestedDiscountValue: 50000,
      clientExpectedAmount: 1750000,
      ourCounteroffer: 1785000,
    }),
    null
  );

  assert.ok(validateClientAcceptanceInput({ finalAgreedAmount: 0, acceptedDate: '2026-12-06' }));
  assert.equal(
    validateClientAcceptanceInput({ finalAgreedAmount: 1785000, acceptedDate: '2026-12-06' }),
    null
  );

  assert.ok(validateClientRejectionInput({ reason: '' }));
  assert.equal(validateClientRejectionInput({ reason: 'Budget deferred to FY27' }), null);
});
