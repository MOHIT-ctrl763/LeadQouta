import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLineItem,
  calculateQuotationSummary,
  canEditQuotationStatus,
  computeValidUntilDate,
  determineTaxRegime,
  isQuotationPreApproved,
  isQuotationVisibleToSales,
  numberToIndianWords,
  round2,
} from './quotationCalc';

test('round2 rounds accurately to 2 decimals without -0', () => {
  assert.equal(round2(10.005), 10.01);
  assert.equal(round2(1250.454), 1250.45);
  assert.equal(round2(-0), 0);
});

test('calculateLineItem computes gross, discount, taxable, GST, and line total', () => {
  const row = calculateLineItem({
    quantity: 2,
    unitPrice: 725000,
    discountPercent: 5,
    gstPercent: 18,
  });
  assert.equal(row.grossAmount, 1450000);
  assert.equal(row.discountAmount, 72500);
  assert.equal(row.taxableAmount, 1377500);
  assert.equal(row.gstAmount, 247950);
  assert.equal(row.totalAmount, 1625450);

  // Fractional rounding edge case
  const frac = calculateLineItem({
    quantity: 3,
    unitPrice: 333.33,
    discountPercent: 2.5,
    gstPercent: 12,
  });
  assert.equal(frac.grossAmount, 999.99);
  assert.equal(frac.discountAmount, 25);
  assert.equal(frac.taxableAmount, 974.99);
  assert.equal(frac.gstAmount, 117);
  assert.equal(frac.totalAmount, 1091.99);
});

test('calculateQuotationSummary splits CGST+SGST for intra-state and IGST for inter-state', () => {
  const items = [
    { quantity: 2, unitPrice: 725000, discountPercent: 5, gstPercent: 18 },
    { quantity: 1, unitPrice: 175000, discountPercent: 0, gstPercent: 18 },
  ];

  // Same state: Maharashtra === Maharashtra -> CGST + SGST
  const intra = calculateQuotationSummary(items, 'Maharashtra', 'Maharashtra');
  assert.equal(intra.taxType, 'INTRA_STATE');
  assert.equal(intra.subtotal, 1625000);
  assert.equal(intra.discountTotal, 72500);
  assert.equal(intra.taxableValue, 1552500);
  assert.equal(intra.taxTotal, 279450);
  assert.equal(intra.cgstAmount, 139725);
  assert.equal(intra.sgstAmount, 139725);
  assert.equal(intra.igstAmount, 0);
  assert.equal(intra.roundOff, 0);
  assert.equal(intra.grandTotal, 1831950);
  assert.equal(
    intra.amountInWords,
    'Rupees Eighteen Lakh Thirty One Thousand Nine Hundred Fifty Only'
  );

  // Different state: Gujarat !== Maharashtra -> IGST
  const inter = calculateQuotationSummary(items, 'Gujarat', 'Maharashtra');
  assert.equal(inter.taxType, 'INTER_STATE');
  assert.equal(inter.cgstAmount, 0);
  assert.equal(inter.sgstAmount, 0);
  assert.equal(inter.igstAmount, 279450);
  assert.equal(inter.grandTotal, 1831950);
});

test('calculateQuotationSummary computes roundOff to nearest whole Rupee', () => {
  // 100.30 + 18% GST = 118.354 -> rawTotal 118.35 -> roundOff -0.35 -> grandTotal 118
  const down = calculateQuotationSummary(
    [{ quantity: 1, unitPrice: 100.3, discountPercent: 0, gstPercent: 18 }],
    'Maharashtra',
    'Maharashtra'
  );
  assert.equal(down.rawTotal, 118.35);
  assert.equal(down.roundOff, -0.35);
  assert.equal(down.grandTotal, 118);

  // 100.60 + 18% GST = 118.708 -> rawTotal 118.71 -> roundOff +0.29 -> grandTotal 119
  const up = calculateQuotationSummary(
    [{ quantity: 1, unitPrice: 100.6, discountPercent: 0, gstPercent: 18 }],
    'Gujarat',
    'Maharashtra'
  );
  assert.equal(up.rawTotal, 118.71);
  assert.equal(up.roundOff, 0.29);
  assert.equal(up.grandTotal, 119);
});

test('numberToIndianWords converts Indian currency amounts accurately', () => {
  assert.equal(
    numberToIndianWords(125000),
    'Rupees One Lakh Twenty Five Thousand Only'
  );
  assert.equal(
    numberToIndianWords(10502500),
    'Rupees One Crore Five Lakh Two Thousand Five Hundred Only'
  );
  assert.equal(
    numberToIndianWords(1250.5),
    'Rupees One Thousand Two Hundred Fifty and Fifty Paise Only'
  );
  assert.equal(numberToIndianWords(0), 'Rupees Zero Only');
});

test('computeValidUntilDate adds validity days cleanly across month boundaries', () => {
  assert.equal(computeValidUntilDate('2026-11-23', 30), '2026-12-23');
  assert.equal(computeValidUntilDate('2026-12-15', 30), '2027-01-14');
});

test('status helpers enforce Draft/Changes Requested editability, watermark, and Sales visibility', () => {
  assert.equal(determineTaxRegime('maharashtra', 'Maharashtra'), 'INTRA_STATE');
  assert.equal(determineTaxRegime('Karnataka', 'Maharashtra'), 'INTER_STATE');

  assert.equal(canEditQuotationStatus('Draft'), true);
  assert.equal(canEditQuotationStatus('Changes Requested'), true);
  assert.equal(canEditQuotationStatus('Pending Level 1 Approval'), false);
  assert.equal(canEditQuotationStatus('Approved'), false);

  assert.equal(isQuotationPreApproved('Draft'), true);
  assert.equal(isQuotationPreApproved('Pending Level 1 Approval'), true);
  assert.equal(isQuotationPreApproved('Pending Level 2 Approval'), true);
  assert.equal(isQuotationPreApproved('Rejected'), true);
  assert.equal(isQuotationPreApproved('Changes Requested'), true);
  assert.equal(isQuotationPreApproved('Approved'), false);
  assert.equal(isQuotationPreApproved('Shared with Client'), false);

  assert.equal(isQuotationVisibleToSales('Draft'), false);
  assert.equal(isQuotationVisibleToSales('Pending Level 1 Approval'), false);
  assert.equal(isQuotationVisibleToSales('Pending Level 2 Approval'), false);
  assert.equal(isQuotationVisibleToSales('Rejected'), false);
  assert.equal(isQuotationVisibleToSales('Changes Requested'), false);
  assert.equal(isQuotationVisibleToSales('Approved'), true);
  assert.equal(isQuotationVisibleToSales('Shared with Client'), true);
  assert.equal(isQuotationVisibleToSales('Negotiation'), true);
  assert.equal(isQuotationVisibleToSales('Accepted'), true);
  assert.equal(isQuotationVisibleToSales('Rejected by Client'), true);
  assert.equal(isQuotationVisibleToSales('Superseded'), true);
});
