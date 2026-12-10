import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCode,
  formatDate,
  formatDateTime,
  formatINR,
  formatIndianMobile,
  formatTime12h,
} from './formatters';

test('formatINR formats Indian Rupee grouping correctly', () => {
  assert.equal(formatINR(125000), '₹1,25,000.00');
  assert.equal(formatINR(12345678.5), '₹1,23,45,678.50');
  assert.equal(formatINR(0), '₹0.00');
  assert.equal(formatINR(-45000.75), '-₹45,000.75');
  assert.equal(formatINR(125000, { showSymbol: false }), '1,25,000.00');
  assert.equal(formatINR(125000, { decimals: 0 }), '₹1,25,000');
  assert.equal(formatINR(null), '₹0.00');
});

test('formatDate outputs DD-MM-YYYY', () => {
  assert.equal(formatDate('2026-03-05'), '05-03-2026');
  assert.equal(formatDate(new Date(2026, 11, 1)), '01-12-2026');
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate('invalid-date'), '—');
});

test('formatTime12h outputs 12-hour time with AM/PM', () => {
  assert.equal(formatTime12h(new Date(2026, 5, 10, 0, 5)), '12:05 AM');
  assert.equal(formatTime12h(new Date(2026, 5, 10, 12, 30)), '12:30 PM');
  assert.equal(formatTime12h(new Date(2026, 5, 10, 14, 45)), '02:45 PM');
  assert.equal(formatTime12h(new Date(2026, 5, 10, 9, 0)), '09:00 AM');
});

test('formatDateTime combines DD-MM-YYYY and 12-hour time', () => {
  const dt = new Date(2026, 10, 23, 15, 15);
  assert.equal(formatDateTime(dt), '23-11-2026, 03:15 PM');
});

test('formatCode generates zero-padded uppercase codes', () => {
  assert.equal(formatCode('lead', 1), 'LEAD-0001');
  assert.equal(formatCode('QR', 42), 'QR-0042');
  assert.equal(formatCode('QT', 12345), 'QT-12345');
});

test('formatIndianMobile formats 10-digit numbers with +91', () => {
  assert.equal(formatIndianMobile('9820112233'), '+91 98201 12233');
  assert.equal(formatIndianMobile('919820112233'), '+91 98201 12233');
  assert.equal(formatIndianMobile(''), '—');
});
