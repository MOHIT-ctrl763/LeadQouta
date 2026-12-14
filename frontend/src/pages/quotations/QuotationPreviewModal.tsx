import { Download } from 'lucide-react';
import { Modal } from '../../components';
import type { Client, CompanySettings, Quotation } from '../../types';
import { formatDate, formatINR, formatIndianMobile } from '../../utils/formatters';
import { getGstStateCode } from '../../utils/indianStates';
import { isQuotationPreApproved } from '../../utils/quotationCalc';
import {
  downloadQuotationPdf,
  getQuotationPdfFileName,
} from '../../utils/quotationPdf';

export interface QuotationPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  quotation: Quotation | null;
  company: CompanySettings | null;
  client: Client | null;
  preparedByName?: string;
  onDownloaded?: (fileName: string) => void;
}

export function QuotationPreviewModal({
  isOpen,
  onClose,
  quotation,
  company,
  client,
  preparedByName,
  onDownloaded,
}: QuotationPreviewModalProps) {
  if (!quotation || !company) return null;

  const showWatermark = isQuotationPreApproved(quotation.status);
  const companyStateCode = company.stateCode || getGstStateCode(company.state);
  const clientStateCode = client?.state ? getGstStateCode(client.state) : '';
  const companyAddress =
    company.address?.trim() ||
    [
      company.addressLine1,
      company.addressLine2,
      company.city,
      company.state,
      company.pincode,
    ]
      .filter(Boolean)
      .join(', ');

  const clientAddress = [
    client?.address,
    [client?.city, client?.state].filter(Boolean).join(', '),
    client?.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const handleDownload = () => {
    const fileName = downloadQuotationPdf({
      quotation,
      company,
      client,
      preparedByName,
    });
    onDownloaded?.(fileName);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Quotation Preview — ${quotation.quotationCode} (${quotation.revision || 'R0'})`}
      description={
        showWatermark
          ? 'Pre-approval preview. PDF includes the "DRAFT - NOT APPROVED" watermark until approved.'
          : 'Client-ready A4 quotation preview. Internal notes are excluded.'
      }
      size="xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download {getQuotationPdfFileName(quotation)}</span>
          </button>
        </>
      }
    >
      {/* A4 Document Sheet Preview */}
      <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-white p-6 sm:p-8 shadow-sm text-slate-900">
        {showWatermark && (
          <div
            aria-label="Draft watermark"
            className="pointer-events-none select-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden"
          >
            <span className="-rotate-45 whitespace-nowrap text-4xl sm:text-5xl font-black tracking-widest text-rose-600/20 uppercase">
              DRAFT - NOT APPROVED
            </span>
          </div>
        )}

        <div className="relative z-20 space-y-5">
          {/* Company Header */}
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              {company.logoUrl && (
                <img
                  src={company.logoUrl}
                  alt={`${company.companyName} logo`}
                  className="h-14 w-14 shrink-0 rounded-md border border-slate-200 object-contain bg-white p-1"
                />
              )}
              <div className="space-y-0.5">
                <h3 className="text-lg font-bold tracking-tight text-slate-900">
                  {company.companyName}
                </h3>
                {companyAddress && (
                  <p className="text-xs text-slate-600 max-w-md">
                    {companyAddress}
                  </p>
                )}
                {company.state && (
                  <p className="text-xs text-slate-600">
                    State: {company.state}
                    {companyStateCode ? ` (${companyStateCode})` : ''}
                  </p>
                )}
                <p className="text-xs text-slate-600">
                  {[
                    company.phone ? `Phone: ${company.phone}` : '',
                    company.email ? `Email: ${company.email}` : '',
                    company.website ? `Web: ${company.website}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {company.gstin && (
                  <p className="text-xs font-semibold text-slate-800 font-mono">
                    GSTIN: {company.gstin}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* QUOTATION Title Banner */}
          <div className="rounded-md bg-brand-700 py-2 text-center text-sm font-bold tracking-widest text-white uppercase">
            QUOTATION
          </div>

          {/* Bill To + Quotation Metadata */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:col-span-7">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">
                Bill To
              </p>
              <p className="mt-1.5 text-sm font-bold text-slate-900">
                {client?.companyName || quotation.clientName}
              </p>
              {client?.contactPerson && (
                <p className="mt-0.5 text-xs text-slate-700">
                  Attn: {client.contactPerson}
                </p>
              )}
              {clientAddress && (
                <p className="mt-0.5 text-xs text-slate-600">{clientAddress}</p>
              )}
              {client?.state && (
                <p className="mt-0.5 text-xs text-slate-600">
                  State: {client.state}
                  {clientStateCode ? ` (${clientStateCode})` : ''}
                </p>
              )}
              {(client?.mobile || client?.email) && (
                <p className="mt-0.5 text-xs text-slate-600">
                  {[
                    client.mobile ? `Mob: ${formatIndianMobile(client.mobile)}` : '',
                    client.email ? `Email: ${client.email}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {client?.gstin && (
                <p className="mt-1 font-mono text-xs font-semibold text-slate-800">
                  GSTIN: {client.gstin}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 sm:col-span-5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">
                Quotation Details
              </p>
              <dl className="mt-2 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Quotation No.</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {quotation.quotationCode}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Revision</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {quotation.revision || 'R0'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Quotation Date</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {formatDate(quotation.quotationDate)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Valid Until</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {formatDate(quotation.validUntil)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Lead Ref.</dt>
                  <dd className="font-mono font-semibold text-slate-800">
                    {quotation.leadCode}
                  </dd>
                </div>
                {quotation.requestCode && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Request Ref.</dt>
                    <dd className="font-mono font-semibold text-slate-800">
                      {quotation.requestCode}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-800 text-white">
                <tr>
                  <th className="px-2.5 py-2 text-center font-semibold">#</th>
                  <th className="px-2.5 py-2 text-left font-semibold">
                    Product / Service
                  </th>
                  <th className="px-2.5 py-2 text-center font-semibold">
                    HSN/SAC
                  </th>
                  <th className="px-2.5 py-2 text-right font-semibold">Qty</th>
                  <th className="px-2.5 py-2 text-right font-semibold">
                    Unit Price
                  </th>
                  <th className="px-2.5 py-2 text-right font-semibold">Disc</th>
                  <th className="px-2.5 py-2 text-right font-semibold">
                    Taxable
                  </th>
                  <th className="px-2.5 py-2 text-right font-semibold">GST</th>
                  <th className="px-2.5 py-2 text-right font-semibold">
                    Line Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {quotation.items.map((item, idx) => (
                  <tr key={item.id || idx}>
                    <td className="px-2.5 py-2 text-center text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-2.5 py-2">
                      <p className="font-semibold text-slate-900">
                        {item.productName}
                      </p>
                      {item.description && (
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {item.description}
                        </p>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-center font-mono text-slate-700">
                      {item.hsnSacCode || '—'}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                      {formatINR(item.unitPrice)}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                      {item.discountPercent}%
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                      {formatINR(item.taxableAmount)}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">
                      {item.gstPercent}%
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(item.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Amount in Words + Tax Summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:col-span-7">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">
                  Amount in Words
                </p>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">
                  {quotation.amountInWords}
                </p>
              </div>
              <p className="mt-3 text-[11px] text-slate-500">
                {quotation.taxType === 'INTRA_STATE'
                  ? 'Supply Type: Intra-State (CGST + SGST)'
                  : 'Supply Type: Inter-State (IGST)'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 sm:col-span-5">
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Subtotal</dt>
                  <dd className="font-medium tabular-nums">
                    {formatINR(quotation.subtotal)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total Discount</dt>
                  <dd className="font-medium text-rose-700 tabular-nums">
                    {quotation.discountTotal > 0
                      ? `- ${formatINR(quotation.discountTotal)}`
                      : formatINR(0)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1.5">
                  <dt className="font-semibold text-slate-800">Taxable Value</dt>
                  <dd className="font-semibold text-slate-900 tabular-nums">
                    {formatINR(quotation.taxableValue)}
                  </dd>
                </div>
                {quotation.taxType === 'INTRA_STATE' ? (
                  <>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">CGST</dt>
                      <dd className="tabular-nums">
                        {formatINR(quotation.cgstAmount)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">SGST</dt>
                      <dd className="tabular-nums">
                        {formatINR(quotation.sgstAmount)}
                      </dd>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <dt className="text-slate-600">IGST</dt>
                    <dd className="tabular-nums">
                      {formatINR(quotation.igstAmount)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-slate-600">Round Off</dt>
                  <dd className="tabular-nums">
                    {quotation.roundOff > 0
                      ? `+ ${formatINR(quotation.roundOff)}`
                      : quotation.roundOff < 0
                        ? `- ${formatINR(Math.abs(quotation.roundOff))}`
                        : formatINR(0)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 bg-brand-50/70 -mx-4 px-4 py-2 mt-2">
                  <dt className="text-sm font-bold text-brand-800">
                    Grand Total
                  </dt>
                  <dd className="text-sm font-bold text-brand-800 tabular-nums">
                    {formatINR(quotation.grandTotal)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Commercial Terms (hidden from UI) */}
          {false && (
          <div className="space-y-3 border-t border-slate-200 pt-4 text-xs">
            {quotation.paymentTerms && (
              <div>
                <p className="font-semibold text-slate-900">Payment Terms</p>
                <p className="mt-0.5 text-slate-600 whitespace-pre-line">
                  {quotation.paymentTerms}
                </p>
              </div>
            )}
            {quotation.deliveryTerms && (
              <div>
                <p className="font-semibold text-slate-900">Delivery Terms</p>
                <p className="mt-0.5 text-slate-600 whitespace-pre-line">
                  {quotation.deliveryTerms}
                </p>
              </div>
            )}
            {quotation.termsAndConditions && (
              <div>
                <p className="font-semibold text-slate-900">
                  Terms &amp; Conditions
                </p>
                <p className="mt-0.5 text-slate-600 whitespace-pre-line">
                  {quotation.termsAndConditions}
                </p>
              </div>
            )}
          </div>
          )}

          {/* Bank Details + Authorised Signatory */}
          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-12">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs sm:col-span-7">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">
                Bank Details
              </p>
              <dl className="mt-2 space-y-1 text-slate-700">
                {company.bankName && (
                  <div>
                    <span className="text-slate-500">Bank:</span>{' '}
                    <span className="font-medium">{company.bankName}</span>
                  </div>
                )}
                {company.bankAccountName && (
                  <div>
                    <span className="text-slate-500">Account Name:</span>{' '}
                    <span className="font-medium">{company.bankAccountName}</span>
                  </div>
                )}
                {company.bankAccountNumber && (
                  <div>
                    <span className="text-slate-500">Account No.:</span>{' '}
                    <span className="font-mono font-medium">
                      {company.bankAccountNumber}
                    </span>
                  </div>
                )}
                {(company.bankIfsc || company.bankBranch) && (
                  <div>
                    <span className="text-slate-500">IFSC / Branch:</span>{' '}
                    <span className="font-mono font-medium">
                      {company.bankIfsc}
                    </span>
                    {company.bankBranch ? ` · ${company.bankBranch}` : ''}
                  </div>
                )}
              </dl>
            </div>

            <div className="flex flex-col items-center justify-between rounded-lg border border-slate-200 bg-white p-4 text-center text-xs sm:col-span-5">
              <p className="font-semibold text-slate-900">
                For {company.companyName}
              </p>
              <div className="mt-10 w-full border-t border-slate-300 pt-1.5 text-slate-600">
                Authorised Signatory
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
