import test from 'node:test';
import assert from 'node:assert/strict';
import type { ApprovalRecord, FollowUp, Lead, Quotation, User } from '../types';
import { buildCsvContent, escapeCsvCell } from './csvExport';
import {
  aggregateLeadsByStatus,
  buildFollowUpReportRows,
  computeExecutivePerformance,
  extractApprovalDates,
  isDateInRange,
} from './dashboardReports';

test('escapeCsvCell and buildCsvContent properly quote commas, quotes, and newlines with UTF-8 BOM', () => {
  assert.equal(escapeCsvCell('Simple'), 'Simple');
  assert.equal(escapeCsvCell('₹1,25,000.00'), '"₹1,25,000.00"');
  assert.equal(escapeCsvCell('Say "Hello"'), '"Say ""Hello"""');
  assert.equal(escapeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');

  const csv = buildCsvContent(
    [{ code: 'QT-0001', amount: '₹1,25,000.00' }],
    [
      { header: 'Quotation', accessor: (r) => r.code },
      { header: 'Amount', accessor: (r) => r.amount },
    ]
  );
  assert.ok(csv.startsWith('\uFEFFQuotation,Amount\r\nQT-0001,"₹1,25,000.00"'));
});

test('isDateInRange enforces inclusive dateFrom and dateTo bounds', () => {
  assert.equal(
    isDateInRange('2026-12-06T10:00:00.000Z', {
      dateFrom: '2026-12-01',
      dateTo: '2026-12-06',
    }),
    true
  );
  assert.equal(
    isDateInRange('2026-11-30', { dateFrom: '2026-12-01', dateTo: '2026-12-31' }),
    false
  );
  assert.equal(
    isDateInRange('2026-12-07', { dateFrom: '2026-12-01', dateTo: '2026-12-06' }),
    false
  );
  assert.equal(isDateInRange('2026-12-06', {}), true);
});

test('aggregateLeadsByStatus returns all 9 statuses in pipeline order with accurate counts', () => {
  const leads = [
    { id: '1', status: 'New' },
    { id: '2', status: 'New' },
    { id: '3', status: 'Won' },
    { id: '4', status: 'Negotiation' },
  ] as unknown as Lead[];

  const points = aggregateLeadsByStatus(leads);
  assert.equal(points.length, 9);
  assert.equal(points.find((p) => p.status === 'New')?.count, 2);
  assert.equal(points.find((p) => p.status === 'Won')?.count, 1);
  assert.equal(points.find((p) => p.status === 'Lost')?.count, 0);
});

test('computeExecutivePerformance calculates monthly follow-ups, shared quotes, won/lost counts, and final won value', () => {
  const ref = new Date('2026-12-10T10:00:00.000Z');
  const execs = [
    { id: 'u1', fullName: 'Amit Kulkarni', role: 'SALES_EXECUTIVE' },
  ] as unknown as User[];
  const leads = [
    { id: 'l1', assignedTo: 'u1', status: 'Won', estimatedValue: 1000000 },
    { id: 'l2', assignedTo: 'u1', status: 'Lost', estimatedValue: 500000 },
    { id: 'l3', assignedTo: 'u1', status: 'Negotiation', estimatedValue: 750000 },
  ] as unknown as Lead[];
  const followUps = [
    {
      id: 'f1',
      leadId: 'l1',
      status: 'Completed',
      completedAt: '2026-12-05T09:00:00.000Z',
      scheduledAt: '2026-12-05T09:00:00.000Z',
    },
    {
      id: 'f2',
      leadId: 'l2',
      status: 'Completed',
      completedAt: '2026-11-20T09:00:00.000Z', // prior month -> excluded
      scheduledAt: '2026-11-20T09:00:00.000Z',
    },
  ] as unknown as FollowUp[];
  const quotations = [
    {
      id: 'q1',
      leadId: 'l1',
      salesExecutiveId: 'u1',
      status: 'Accepted',
      grandTotal: 1180000,
      finalAgreedAmount: 1120000,
      updatedAt: '2026-12-06T09:00:00.000Z',
    },
    {
      id: 'q2',
      leadId: 'l3',
      salesExecutiveId: 'u1',
      status: 'Shared with Client',
      grandTotal: 800000,
      updatedAt: '2026-12-06T09:00:00.000Z',
    },
  ] as unknown as Quotation[];

  const perf = computeExecutivePerformance(execs, leads, followUps, quotations, ref);
  assert.equal(perf.length, 1);
  assert.equal(perf[0]?.leadsAssigned, 3);
  assert.equal(perf[0]?.followUpsDoneThisMonth, 1);
  assert.equal(perf[0]?.quotationsShared, 2);
  assert.equal(perf[0]?.wonCount, 1);
  assert.equal(perf[0]?.lostCount, 1);
  assert.equal(perf[0]?.wonValue, 1120000);
});

test('buildFollowUpReportRows groups completed, pending, and overdue counts per executive', () => {
  const ref = new Date('2026-12-06T12:00:00');
  const users = [
    { id: 'u1', fullName: 'Amit Kulkarni' },
  ] as unknown as User[];
  const leads = [{ id: 'l1', assignedTo: 'u1' }] as unknown as Lead[];
  const followUps = [
    { id: 'f1', leadId: 'l1', status: 'Completed', scheduledAt: '2026-12-01T10:00:00' },
    { id: 'f2', leadId: 'l1', status: 'Pending', scheduledAt: '2026-12-02T10:00:00' }, // overdue (also pending)
    { id: 'f3', leadId: 'l1', status: 'Pending', scheduledAt: '2026-12-09T10:00:00' }, // upcoming pending
  ] as unknown as FollowUp[];

  const rows = buildFollowUpReportRows(followUps, leads, users, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.completed, 1);
  assert.equal(rows[0]?.overdue, 1);
  assert.equal(rows[0]?.pending, 2);
  assert.equal(rows[0]?.total, 3);
});

test('extractApprovalDates extracts latest Level 1 and Level 2 approval timestamps', () => {
  const approvals = [
    {
      id: 'a1',
      quotationId: 'qt_1',
      approvalLevel: 1,
      action: 'Approved',
      decidedAt: '2026-11-23T11:00:00.000Z',
    },
    {
      id: 'a2',
      quotationId: 'qt_1',
      approvalLevel: 2,
      action: 'Approved',
      decidedAt: '2026-11-24T09:00:00.000Z',
    },
  ] as unknown as ApprovalRecord[];

  const dates = extractApprovalDates('qt_1', approvals);
  assert.equal(dates.level1ApprovedAt, '2026-11-23T11:00:00.000Z');
  assert.equal(dates.level2ApprovedAt, '2026-11-24T09:00:00.000Z');
});
