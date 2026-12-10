import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Client, CompanySettings, Quotation } from '../types';
import { formatDate, formatIndianMobile } from './formatters';
import { getGstStateCode } from './indianStates';
import { isQuotationPreApproved } from './quotationCalc';

export interface QuotationPdfInput {
  quotation: Quotation;
  company: CompanySettings;
  client: Client | null;
  preparedByName?: string;
  requireClean?: boolean;
}

/**
 * Formats numbers in en-IN grouping without the Unicode ₹ symbol
 * (jsPDF's built-in Helvetica font does not embed the U+20B9 glyph).
 */
function fmtAmount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

function fmtRs(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}Rs. ${fmtAmount(Math.abs(safe))}`;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' | null {
  const lower = dataUrl.slice(0, 40).toLowerCase();
  if (lower.startsWith('data:image/png')) return 'PNG';
  if (lower.startsWith('data:image/jpeg') || lower.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  if (lower.startsWith('data:image/webp')) return 'WEBP';
  return null;
}

export function getQuotationPdfFileName(quotation: Pick<Quotation, 'quotationCode' | 'revision'>): string {
  const rev = quotation.revision?.trim() || 'R0';
  return `${quotation.quotationCode}-${rev}.pdf`;
}

/**
 * Builds an A4 portrait jsPDF document for a quotation.
 * Note: Internal notes are intentionally excluded from the PDF.
 */
export function buildQuotationPdfDoc({
  quotation,
  company,
  client,
  preparedByName,
  requireClean = false,
}: QuotationPdfInput): jsPDF {
  if (requireClean && isQuotationPreApproved(quotation.status)) {
    throw new Error(
      `Clean quotation PDF cannot be generated while status is "${quotation.status}". Both Level 1 and Level 2 approvals are required.`
    );
  }
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const brandDark: [number, number, number] = [15, 23, 42]; // slate-900
  const brandBlue: [number, number, number] = [29, 78, 216]; // brand-700
  const mutedText: [number, number, number] = [71, 85, 105]; // slate-600
  const borderColor: [number, number, number] = [203, 213, 225]; // slate-300
  const subtleBg: [number, number, number] = [248, 250, 252]; // slate-50

  let cursorY = 14;

  // ---------------------------------------------------------------------------
  // 1. Company Header (Logo + Company Info)
  // ---------------------------------------------------------------------------
  let textStartX = margin;
  if (company.logoUrl) {
    const imgFormat = detectImageFormat(company.logoUrl);
    if (imgFormat) {
      try {
        doc.addImage(company.logoUrl, imgFormat, margin, cursorY, 22, 22);
        textStartX = margin + 26;
      } catch {
        // Skip invalid or unsupported logo image without breaking PDF generation
      }
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...brandDark);
  doc.text(company.companyName || 'Company Name', textStartX, cursorY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...mutedText);

  const companyAddressLines: string[] = [];
  const rawAddr =
    company.address?.trim() ||
    [company.addressLine1, company.addressLine2, company.city, company.state, company.pincode]
      .filter(Boolean)
      .join(', ');
  if (rawAddr) {
    companyAddressLines.push(...doc.splitTextToSize(rawAddr, contentWidth - (textStartX - margin) - 42));
  }
  const stateCode = company.stateCode || getGstStateCode(company.state);
  const stateLine = company.state
    ? `State: ${company.state}${stateCode ? ` (${stateCode})` : ''}`
    : '';
  const contactLine = [
    company.phone ? `Phone: ${company.phone}` : '',
    company.email ? `Email: ${company.email}` : '',
    company.website ? `Web: ${company.website}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  let headerTextY = cursorY + 10;
  for (const line of companyAddressLines) {
    doc.text(line, textStartX, headerTextY);
    headerTextY += 4;
  }
  if (stateLine) {
    doc.text(stateLine, textStartX, headerTextY);
    headerTextY += 4;
  }
  if (contactLine) {
    const contactSplit = doc.splitTextToSize(contactLine, contentWidth - (textStartX - margin));
    doc.text(contactSplit, textStartX, headerTextY);
    headerTextY += contactSplit.length * 4;
  }
  if (company.gstin) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...brandDark);
    doc.text(`GSTIN: ${company.gstin}`, textStartX, headerTextY);
    headerTextY += 4.5;
  }

  cursorY = Math.max(cursorY + 24, headerTextY + 2);

  // Title Banner: "QUOTATION"
  doc.setFillColor(...brandBlue);
  doc.rect(margin, cursorY, contentWidth, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('QUOTATION', pageWidth / 2, cursorY + 6.2, { align: 'center' });

  cursorY += 12;

  // ---------------------------------------------------------------------------
  // 2. Bill To (Left) & Quotation Metadata (Right)
  // ---------------------------------------------------------------------------
  const leftBoxW = contentWidth * 0.54;
  const rightBoxW = contentWidth - leftBoxW - 4;
  const rightBoxX = margin + leftBoxW + 4;

  const clientName = client?.companyName || quotation.clientName || 'Client';
  const clientAddressParts = [
    client?.address,
    [client?.city, client?.state].filter(Boolean).join(', '),
    client?.pincode,
  ].filter(Boolean);
  const clientAddressStr = clientAddressParts.join(', ');
  const clientStateCode = client?.state ? getGstStateCode(client.state) : '';

  const billToLines: { text: string; bold?: boolean }[] = [
    { text: clientName, bold: true },
  ];
  if (client?.contactPerson) {
    billToLines.push({ text: `Attn: ${client.contactPerson}` });
  }
  if (clientAddressStr) {
    const wrapped = doc.splitTextToSize(clientAddressStr, leftBoxW - 8);
    for (const w of wrapped) billToLines.push({ text: w });
  }
  if (client?.state) {
    billToLines.push({
      text: `State: ${client.state}${clientStateCode ? ` (${clientStateCode})` : ''}`,
    });
  }
  if (client?.mobile || client?.email) {
    const contact = [
      client.mobile ? `Mob: ${formatIndianMobile(client.mobile)}` : '',
      client.email ? `Email: ${client.email}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const wrapped = doc.splitTextToSize(contact, leftBoxW - 8);
    for (const w of wrapped) billToLines.push({ text: w });
  }
  if (client?.gstin) {
    billToLines.push({ text: `GSTIN: ${client.gstin}`, bold: true });
  }

  const metaRows: [string, string][] = [
    ['Quotation No.', quotation.quotationCode],
    ['Revision', quotation.revision || 'R0'],
    ['Date', formatDate(quotation.quotationDate)],
    ['Valid Until', formatDate(quotation.validUntil)],
    ['Lead Ref.', quotation.leadCode],
  ];
  if (quotation.requestCode) {
    metaRows.push(['Request Ref.', quotation.requestCode]);
  }
  if (preparedByName) {
    metaRows.push(['Prepared By', preparedByName]);
  }

  const leftHeight = 9 + billToLines.length * 4.3 + 3;
  const rightHeight = 9 + metaRows.length * 4.8 + 2;
  const blockHeight = Math.max(leftHeight, rightHeight, 32);

  // Left Box: Bill To
  doc.setDrawColor(...borderColor);
  doc.setFillColor(...subtleBg);
  doc.rect(margin, cursorY, leftBoxW, blockHeight, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...brandBlue);
  doc.text('BILL TO', margin + 4, cursorY + 5.5);

  let billY = cursorY + 10.5;
  doc.setFontSize(8.5);
  for (const line of billToLines) {
    doc.setFont('helvetica', line.bold ? 'bold' : 'normal');
    doc.setTextColor(...(line.bold ? brandDark : mutedText));
    doc.text(line.text, margin + 4, billY);
    billY += 4.3;
  }

  // Right Box: Quotation Metadata
  doc.setDrawColor(...borderColor);
  doc.setFillColor(255, 255, 255);
  doc.rect(rightBoxX, cursorY, rightBoxW, blockHeight, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...brandBlue);
  doc.text('QUOTATION DETAILS', rightBoxX + 4, cursorY + 5.5);

  let metaY = cursorY + 10.5;
  doc.setFontSize(8.5);
  for (const [label, value] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...mutedText);
    doc.text(`${label}:`, rightBoxX + 4, metaY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...brandDark);
    doc.text(value, rightBoxX + rightBoxW - 4, metaY, { align: 'right' });
    metaY += 4.8;
  }

  cursorY += blockHeight + 5;

  // ---------------------------------------------------------------------------
  // 3. Items Table
  // ---------------------------------------------------------------------------
  const tableBody = quotation.items.map((item, idx) => {
    const titleAndDesc = item.description?.trim()
      ? `${item.productName}\n${item.description.trim()}`
      : item.productName;
    return [
      String(idx + 1),
      titleAndDesc,
      item.hsnSacCode || '—',
      `${item.quantity} ${item.unit}`,
      fmtAmount(item.unitPrice),
      item.discountPercent > 0 ? `${item.discountPercent}%` : '0%',
      fmtAmount(item.taxableAmount),
      `${item.gstPercent}%`,
      fmtAmount(item.totalAmount),
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    head: [
      [
        '#',
        'Product / Service & Description',
        'HSN/SAC',
        'Qty',
        'Unit Price\n(Rs.)',
        'Disc %',
        'Taxable\n(Rs.)',
        'GST %',
        'Line Total\n(Rs.)',
      ],
    ],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.3,
      textColor: brandDark,
      lineColor: borderColor,
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 18, halign: 'center' },
      3: { cellWidth: 16, halign: 'right' },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 12, halign: 'right' },
      6: { cellWidth: 23, halign: 'right' },
      7: { cellWidth: 12, halign: 'right' },
      8: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: subtleBg,
    },
  });

  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
    cursorY + 30;
  cursorY = lastTableY + 6;

  // Ensure enough room for Tax Summary + Words
  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 16) {
      doc.addPage();
      cursorY = 16;
    }
  };

  // ---------------------------------------------------------------------------
  // 4. Amount in Words (Left) & Tax Summary (Right)
  // ---------------------------------------------------------------------------
  ensureSpace(46);

  const summaryW = 76;
  const wordsW = contentWidth - summaryW - 6;
  const summaryX = margin + wordsW + 6;

  const summaryRows: { label: string; value: string; bold?: boolean; highlight?: boolean }[] = [
    { label: 'Subtotal', value: fmtRs(quotation.subtotal) },
    {
      label: 'Total Discount',
      value: quotation.discountTotal > 0 ? `- ${fmtRs(quotation.discountTotal)}` : fmtRs(0),
    },
    { label: 'Taxable Value', value: fmtRs(quotation.taxableValue), bold: true },
  ];

  if (quotation.taxType === 'INTRA_STATE') {
    summaryRows.push({ label: 'CGST', value: fmtRs(quotation.cgstAmount) });
    summaryRows.push({ label: 'SGST', value: fmtRs(quotation.sgstAmount) });
  } else {
    summaryRows.push({ label: 'IGST', value: fmtRs(quotation.igstAmount) });
  }

  summaryRows.push({
    label: 'Round Off',
    value:
      quotation.roundOff > 0
        ? `+ ${fmtRs(quotation.roundOff)}`
        : quotation.roundOff < 0
          ? `- ${fmtRs(Math.abs(quotation.roundOff))}`
          : fmtRs(0),
  });
  summaryRows.push({
    label: 'Grand Total',
    value: fmtRs(quotation.grandTotal),
    bold: true,
    highlight: true,
  });

  const summaryHeight = summaryRows.length * 5.6 + 4;

  // Left: Amount in Words + Supply Type note
  doc.setDrawColor(...borderColor);
  doc.setFillColor(...subtleBg);
  doc.rect(margin, cursorY, wordsW, summaryHeight, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...brandBlue);
  doc.text('AMOUNT IN WORDS', margin + 4, cursorY + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...brandDark);
  const wordLines = doc.splitTextToSize(quotation.amountInWords, wordsW - 8);
  doc.text(wordLines, margin + 4, cursorY + 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...mutedText);
  const taxNote =
    quotation.taxType === 'INTRA_STATE'
      ? 'Supply Type: Intra-State (CGST + SGST applicable)'
      : 'Supply Type: Inter-State (IGST applicable)';
  doc.text(taxNote, margin + 4, cursorY + summaryHeight - 4);

  // Right: Tax Summary Box
  doc.setDrawColor(...borderColor);
  doc.setFillColor(255, 255, 255);
  doc.rect(summaryX, cursorY, summaryW, summaryHeight, 'FD');

  let sumY = cursorY + 5;
  for (const row of summaryRows) {
    if (row.highlight) {
      doc.setFillColor(239, 246, 255);
      doc.rect(summaryX + 0.3, sumY - 3.8, summaryW - 0.6, 6.2, 'F');
    }
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.highlight ? 9.5 : 8.3);
    doc.setTextColor(...(row.highlight ? brandBlue : row.bold ? brandDark : mutedText));
    doc.text(row.label, summaryX + 4, sumY);
    doc.setTextColor(...(row.highlight ? brandBlue : brandDark));
    doc.text(row.value, summaryX + summaryW - 4, sumY, { align: 'right' });
    sumY += 5.6;
  }

  cursorY += summaryHeight + 7;

  // ---------------------------------------------------------------------------
  // 5. Payment & Delivery Terms + Terms & Conditions
  // ---------------------------------------------------------------------------
  const commercialSections: { heading: string; body: string }[] = [];
  if (quotation.paymentTerms?.trim()) {
    commercialSections.push({ heading: 'Payment Terms', body: quotation.paymentTerms.trim() });
  }
  if (quotation.deliveryTerms?.trim()) {
    commercialSections.push({ heading: 'Delivery Terms', body: quotation.deliveryTerms.trim() });
  }
  if (quotation.termsAndConditions?.trim()) {
    commercialSections.push({
      heading: 'Terms & Conditions',
      body: quotation.termsAndConditions.trim(),
    });
  }

  for (const sec of commercialSections) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const wrapped = doc.splitTextToSize(sec.body, contentWidth - 4);
    const needed = 6 + wrapped.length * 3.9 + 3;
    ensureSpace(needed);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...brandDark);
    doc.text(sec.heading, margin, cursorY);
    cursorY += 4.2;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...mutedText);
    doc.text(wrapped, margin, cursorY);
    cursorY += wrapped.length * 3.9 + 3.5;
  }

  // ---------------------------------------------------------------------------
  // 6. Bank Details (Left) & Authorised Signatory (Right)
  // ---------------------------------------------------------------------------
  ensureSpace(36);
  cursorY += 2;

  const bankW = contentWidth * 0.56;
  const sigW = contentWidth - bankW - 6;
  const sigX = margin + bankW + 6;
  const footerBoxH = 30;

  doc.setDrawColor(...borderColor);
  doc.setFillColor(...subtleBg);
  doc.rect(margin, cursorY, bankW, footerBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...brandBlue);
  doc.text('BANK DETAILS FOR NEFT / RTGS', margin + 4, cursorY + 5.5);

  const bankLines = [
    company.bankName ? `Bank: ${company.bankName}` : '',
    company.bankAccountName ? `Account Name: ${company.bankAccountName}` : '',
    company.bankAccountNumber ? `Account No.: ${company.bankAccountNumber}` : '',
    [
      company.bankIfsc ? `IFSC: ${company.bankIfsc}` : '',
      company.bankBranch ? `Branch: ${company.bankBranch}` : '',
    ]
      .filter(Boolean)
      .join('  |  '),
  ].filter(Boolean);

  let bankY = cursorY + 10.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...brandDark);
  for (const line of bankLines) {
    const wrapped = doc.splitTextToSize(line, bankW - 8);
    doc.text(wrapped, margin + 4, bankY);
    bankY += wrapped.length * 4.2;
  }

  // Authorised Signatory Block
  doc.setDrawColor(...borderColor);
  doc.setFillColor(255, 255, 255);
  doc.rect(sigX, cursorY, sigW, footerBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...brandDark);
  doc.text(`For ${company.companyName || 'Company'}`, sigX + sigW / 2, cursorY + 6, {
    align: 'center',
  });

  doc.setDrawColor(...borderColor);
  doc.line(sigX + 10, cursorY + footerBoxH - 9, sigX + sigW - 10, cursorY + footerBoxH - 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...mutedText);
  doc.text('Authorised Signatory', sigX + sigW / 2, cursorY + footerBoxH - 4.5, {
    align: 'center',
  });

  // ---------------------------------------------------------------------------
  // 7. Page Numbers & Diagonal Watermark (if status is before Approved)
  // ---------------------------------------------------------------------------
  const shouldWatermark = isQuotationPreApproved(quotation.status);
  const totalPages = doc.getNumberOfPages();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (shouldWatermark) {
      doc.saveGraphicsState();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(40);
      doc.setTextColor(220, 38, 38); // rose/red tint
      try {
        const gState = new (doc as unknown as {
          GState: new (opts: { opacity: number }) => unknown;
        }).GState({ opacity: 0.14 });
        doc.setGState(gState);
      } catch {
        doc.setTextColor(235, 200, 200);
      }
      doc.text('DRAFT - NOT APPROVED', pageWidth / 2, pageHeight / 2, {
        align: 'center',
        angle: 45,
      });
      doc.restoreGraphicsState();
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${quotation.quotationCode} (${quotation.revision || 'R0'})  |  Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 7,
      { align: 'center' }
    );
  }

  return doc;
}

/**
 * Generates and triggers browser download of the quotation PDF (`QT-0001-R0.pdf`).
 */
export function downloadQuotationPdf(input: QuotationPdfInput): string {
  const doc = buildQuotationPdfDoc(input);
  const fileName = getQuotationPdfFileName(input.quotation);
  doc.save(fileName);
  return fileName;
}
