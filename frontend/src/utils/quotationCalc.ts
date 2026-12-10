import type { QuotationStatus } from '../types';

export const ALLOWED_GST_RATES = [0, 5, 12, 18, 28] as const;
export type GstRate = (typeof ALLOWED_GST_RATES)[number];

export const QUOTATION_STATUSES: readonly QuotationStatus[] = [
  'Draft',
  'Pending Level 1 Approval',
  'Pending Level 2 Approval',
  'Rejected',
  'Changes Requested',
  'Approved',
  'Shared with Client',
  'Negotiation',
  'Accepted',
  'Rejected by Client',
  'Superseded',
];

export const PRE_APPROVED_QUOTATION_STATUSES: readonly QuotationStatus[] = [
  'Draft',
  'Pending Level 1 Approval',
  'Pending Level 2 Approval',
  'Rejected',
  'Changes Requested',
];

export const SALES_VISIBLE_QUOTATION_STATUSES: readonly QuotationStatus[] = [
  'Approved',
  'Shared with Client',
  'Negotiation',
  'Accepted',
  'Rejected by Client',
  'Superseded',
];

export const EDITABLE_QUOTATION_STATUSES: readonly QuotationStatus[] = [
  'Draft',
  'Changes Requested',
];

export type TaxRegime = 'INTRA_STATE' | 'INTER_STATE';

export interface QuotationLineInput {
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  gstPercent: number;
}

export interface QuotationLineCalculation {
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  totalAmount: number;
}

export interface QuotationSummaryCalculation {
  taxType: TaxRegime;
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxTotal: number;
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
  amountInWords: string;
}

/**
 * Rounds a number to exactly 2 decimal places using half-away-from-zero precision.
 */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 100;
  const rounded = Math.round((value + Math.sign(value) * Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Determines whether supply is intra-state (CGST + SGST) or inter-state (IGST).
 */
export function determineTaxRegime(
  clientState?: string | null,
  companyState?: string | null
): TaxRegime {
  const cState = (clientState ?? '').trim().toLowerCase();
  const sState = (companyState ?? '').trim().toLowerCase();
  if (cState && sState && cState === sState) {
    return 'INTRA_STATE';
  }
  return 'INTER_STATE';
}

/**
 * Calculates per-row quotation amounts, rounded to 2 decimal places.
 * Amount = Qty * Unit Price
 * Discount amount = Amount * (Discount % / 100)
 * Taxable = Amount - Discount
 * GST amount = Taxable * (GST % / 100)
 * Line Total = Taxable + GST amount
 */
export function calculateLineItem(
  input: QuotationLineInput
): QuotationLineCalculation {
  const qty = Number.isFinite(input.quantity) && input.quantity > 0 ? input.quantity : 0;
  const unitPrice =
    Number.isFinite(input.unitPrice) && input.unitPrice >= 0 ? input.unitPrice : 0;
  const discountPct = Number.isFinite(input.discountPercent)
    ? Math.min(100, Math.max(0, input.discountPercent))
    : 0;
  const gstPct =
    Number.isFinite(input.gstPercent) && input.gstPercent >= 0 ? input.gstPercent : 0;

  const grossAmount = round2(qty * unitPrice);
  const discountAmount = round2((grossAmount * discountPct) / 100);
  const taxableAmount = round2(grossAmount - discountAmount);
  const gstAmount = round2((taxableAmount * gstPct) / 100);
  const totalAmount = round2(taxableAmount + gstAmount);

  return {
    grossAmount,
    discountAmount,
    taxableAmount,
    gstAmount,
    totalAmount,
  };
}

/**
 * Calculates full quotation totals, CGST/SGST vs IGST split, round-off,
 * grand total, and Indian Rupees amount in words.
 */
export function calculateQuotationSummary(
  items: QuotationLineInput[],
  clientState?: string | null,
  companyState?: string | null
): QuotationSummaryCalculation {
  const taxType = determineTaxRegime(clientState, companyState);

  let subtotal = 0;
  let discountTotal = 0;
  let taxableValue = 0;
  let taxTotal = 0;

  for (const item of items) {
    const calc = calculateLineItem(item);
    subtotal = round2(subtotal + calc.grossAmount);
    discountTotal = round2(discountTotal + calc.discountAmount);
    taxableValue = round2(taxableValue + calc.taxableAmount);
    taxTotal = round2(taxTotal + calc.gstAmount);
  }

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (taxType === 'INTRA_STATE') {
    cgstAmount = round2(taxTotal / 2);
    sgstAmount = round2(taxTotal - cgstAmount);
  } else {
    igstAmount = taxTotal;
  }

  const rawTotal = round2(taxableValue + taxTotal);
  const roundedWhole = Math.round(rawTotal);
  const roundOff = round2(roundedWhole - rawTotal);
  const grandTotal = round2(rawTotal + roundOff);

  return {
    taxType,
    subtotal,
    discountTotal,
    taxableValue,
    cgstAmount,
    sgstAmount,
    igstAmount,
    taxTotal,
    rawTotal,
    roundOff,
    grandTotal,
    amountInWords: numberToIndianWords(grandTotal),
  };
}

/**
 * Adds validity days to a YYYY-MM-DD quotation date and returns YYYY-MM-DD.
 */
export function computeValidUntilDate(
  quotationDate: string,
  validityDays: number
): string {
  const safeDays =
    Number.isFinite(validityDays) && validityDays > 0 ? Math.floor(validityDays) : 0;
  const parts = quotationDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return quotationDate;
  }
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  date.setUTCDate(date.getUTCDate() + safeDays);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function canEditQuotationStatus(status: QuotationStatus): boolean {
  return EDITABLE_QUOTATION_STATUSES.includes(status);
}

export function isQuotationPreApproved(status: QuotationStatus): boolean {
  return PRE_APPROVED_QUOTATION_STATUSES.includes(status);
}

export function isQuotationVisibleToSales(status: QuotationStatus): boolean {
  return SALES_VISIBLE_QUOTATION_STATUSES.includes(status);
}

// ---------------------------------------------------------------------------
// Indian Number to Words ("Rupees One Lakh Twenty Five Thousand Only")
// ---------------------------------------------------------------------------

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function threeDigitWords(n: number): string {
  if (n === 0) return '';
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(whole: number): string {
  if (whole === 0) return 'Zero';

  const parts: string[] = [];
  const crore = Math.floor(whole / 10_000_000);
  let remainder = whole % 10_000_000;

  if (crore > 0) {
    // Handles values >= 100 Crore recursively in Indian system
    parts.push(
      `${crore >= 100 ? integerToIndianWords(crore) : twoDigitWords(crore)} Crore`
    );
  }

  const lakh = Math.floor(remainder / 100_000);
  remainder %= 100_000;
  if (lakh > 0) {
    parts.push(`${twoDigitWords(lakh)} Lakh`);
  }

  const thousand = Math.floor(remainder / 1_000);
  remainder %= 1_000;
  if (thousand > 0) {
    parts.push(`${twoDigitWords(thousand)} Thousand`);
  }

  if (remainder > 0) {
    parts.push(threeDigitWords(remainder));
  }

  return parts.join(' ');
}

/**
 * Formats a numeric INR amount into Indian legal currency wording.
 * Example: 125000 -> "Rupees One Lakh Twenty Five Thousand Only"
 */
export function numberToIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Rupees Zero Only';
  }

  const normalized = round2(Math.abs(amount));
  const wholeRupees = Math.floor(normalized);
  const paise = Math.round((normalized - wholeRupees) * 100);

  const rupeeText = integerToIndianWords(wholeRupees);
  if (paise > 0) {
    return `Rupees ${rupeeText} and ${twoDigitWords(paise)} Paise Only`;
  }
  return `Rupees ${rupeeText} Only`;
}
