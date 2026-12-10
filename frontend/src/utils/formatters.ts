/**
 * Indian B2B Formatting Utilities
 *
 * - Currency: Indian Rupee (₹) with en-IN grouping (e.g. ₹1,25,000.00)
 * - Dates: DD-MM-YYYY
 * - Time: 12-hour format with AM/PM (e.g. 02:30 PM)
 * - Readable Codes: LEAD-0001, QR-0001, QT-0001
 */

export interface CurrencyFormatOptions {
  showSymbol?: boolean;
  decimals?: number;
}

/**
 * Formats a number in Indian Rupee format with en-IN grouping.
 * Example: formatINR(125000) -> "₹1,25,000.00"
 */
export function formatINR(
  amount: number | null | undefined,
  options: CurrencyFormatOptions = {}
): string {
  const { showSymbol = true, decimals = 2 } = options;
  const safeAmount =
    typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;

  const isNegative = safeAmount < 0;
  const absAmount = Math.abs(safeAmount);

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absAmount);

  const prefix = showSymbol ? '₹' : '';
  return isNegative ? `-${prefix}${formatted}` : `${prefix}${formatted}`;
}

function parseDateInput(input: string | Date | null | undefined): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const localDate = new Date(year, month, day);
    return Number.isNaN(localDate.getTime()) ? null : localDate;
  }
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a date string or Date object as DD-MM-YYYY.
 */
export function formatDate(dateInput: string | Date | null | undefined): string {
  const date = parseDateInput(dateInput);
  if (!date) return '—';
  return `${pad2(date.getDate())}-${pad2(date.getMonth() + 1)}-${date.getFullYear()}`;
}

/**
 * Formats a date string or Date object in 12-hour time (hh:mm AM/PM).
 */
export function formatTime12h(dateInput: string | Date | null | undefined): string {
  const date = parseDateInput(dateInput);
  if (!date) return '—';

  const hours24 = date.getHours();
  const minutes = date.getMinutes();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;

  return `${pad2(hours12)}:${pad2(minutes)} ${period}`;
}

/**
 * Formats a date string or Date object as "DD-MM-YYYY, hh:mm AM/PM".
 */
export function formatDateTime(dateInput: string | Date | null | undefined): string {
  const date = parseDateInput(dateInput);
  if (!date) return '—';
  return `${formatDate(date)}, ${formatTime12h(date)}`;
}

/**
 * Formats a running sequential code with zero-padded suffix.
 * Example: formatCode('LEAD', 1) -> "LEAD-0001"
 */
export function formatCode(
  prefix: string,
  sequence: number,
  padLength = 4
): string {
  const cleanPrefix = prefix.trim().toUpperCase();
  const safeSeq = Math.max(1, Math.floor(sequence));
  return `${cleanPrefix}-${String(safeSeq).padStart(padLength, '0')}`;
}

/**
 * Formats a 10-digit Indian mobile number cleanly for display.
 */
export function formatIndianMobile(mobile: string | null | undefined): string {
  if (!mobile) return '—';
  const digits = mobile.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return mobile;
}
