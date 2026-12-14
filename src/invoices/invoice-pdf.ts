import PDFDocument from 'pdfkit';

export type InvoiceLine = {
  label: string;
  detail?: string;
  qty?: number;
  amountInr: number;
};

export type InvoiceDocument = {
  title: string;
  number: string;
  issuedOn: string;
  seller: { name: string; address?: string | null; gstin?: string | null };
  partyLabel: string;
  party: { name: string; detail?: string | null };
  lines: InvoiceLine[];
  totalInr: number;
  footerNotes?: string[];
};

function inr(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
}

export function buildInvoicePdf(doc: InvoiceDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    pdf.on('data', (c: Buffer) => chunks.push(c));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const accent = '#E86B3A';
    pdf.fillColor(accent).fontSize(20).text(doc.seller.name, { continued: false });
    pdf.fillColor('#333').fontSize(9);
    if (doc.seller.address) pdf.text(doc.seller.address);
    if (doc.seller.gstin) pdf.text(`GSTIN: ${doc.seller.gstin}`);
    pdf.moveDown(0.5);

    pdf.fontSize(16).fillColor('#0E1A44').text(doc.title);
    pdf.fontSize(9).fillColor('#444');
    pdf.text(`No. ${doc.number}`);
    pdf.text(`Date: ${doc.issuedOn}`);
    pdf.moveDown();

    pdf.fontSize(10).fillColor('#111').text(doc.partyLabel);
    pdf.fontSize(10).text(doc.party.name, { underline: false });
    if (doc.party.detail) pdf.fontSize(9).fillColor('#555').text(doc.party.detail);
    pdf.moveDown();

    const tableTop = pdf.y;
    const colDesc = 48;
    const colAmt = 480;
    pdf.fontSize(9).fillColor('#666');
    pdf.text('Description', colDesc, tableTop);
    pdf.text('Amount', colAmt, tableTop, { width: 80, align: 'right' });
    pdf.moveTo(48, tableTop + 14).lineTo(547, tableTop + 14).strokeColor('#ddd').stroke();

    let y = tableTop + 22;
    pdf.fillColor('#222').fontSize(9);
    for (const line of doc.lines) {
      const detail = line.detail ? ` — ${line.detail}` : '';
      const qty =
        line.qty != null && line.qty !== 1 ? ` × ${line.qty}` : '';
      pdf.text(`${line.label}${qty}${detail}`, colDesc, y, { width: 400 });
      pdf.text(inr(line.amountInr), colAmt, y, { width: 80, align: 'right' });
      y += 18;
      if (y > 700) {
        pdf.addPage();
        y = 48;
      }
    }

    pdf.moveTo(48, y + 4).lineTo(547, y + 4).strokeColor('#ddd').stroke();
    y += 12;
    pdf.fontSize(11).fillColor('#111').text('Total', colDesc, y);
    pdf.text(inr(doc.totalInr), colAmt, y, { width: 80, align: 'right' });

    if (doc.footerNotes?.length) {
      pdf.moveDown(2);
      pdf.fontSize(8).fillColor('#777');
      for (const note of doc.footerNotes) {
        pdf.text(note);
      }
    }

    pdf.fontSize(8).fillColor('#999').text(
      'Computer-generated document for gym records.',
      48,
      750,
      { align: 'center', width: 500 },
    );

    pdf.end();
  });
}

export function invoiceDocumentToHtml(doc: InvoiceDocument): string {
    const rows = doc.lines
    .map((l) => {
      const qty = l.qty != null && l.qty !== 1 ? ` × ${l.qty}` : '';
      return `<tr><td>${escapeHtml(l.label)}${escapeHtml(qty)}${l.detail ? ` <span class="muted">${escapeHtml(l.detail)}</span>` : ''}</td><td class="amt">${escapeHtml(inr(l.amountInr))}</td></tr>`;
    })
    .join('');
  const sellerExtra = [
    doc.seller.address ? escapeHtml(doc.seller.address) : '',
    doc.seller.gstin ? `GSTIN: ${escapeHtml(doc.seller.gstin)}` : '',
  ]
    .filter(Boolean)
    .join('<br/>');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(doc.title)} ${escapeHtml(doc.number)}</title>
<style>body{font-family:system-ui;max-width:640px;margin:2rem auto;padding:1rem;color:#111}
h1{font-size:1.25rem;color:#0E1A44}.brand{color:#E86B3A;font-size:1.1rem;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:14px;margin:1rem 0}td{padding:6px 0;border-bottom:1px solid #eee}
.amt{text-align:right;font-variant-numeric:tabular-nums}.total{font-weight:700} .muted{color:#666;font-size:12px}
footer{font-size:11px;color:#888;margin-top:2rem}</style></head><body>
<p class="brand">${escapeHtml(doc.seller.name)}</p>
${sellerExtra ? `<p class="muted">${sellerExtra}</p>` : ''}
<h1>${escapeHtml(doc.title)}</h1>
<p class="muted">No. ${escapeHtml(doc.number)} · ${escapeHtml(doc.issuedOn)}</p>
<p><strong>${escapeHtml(doc.partyLabel)}</strong><br/>${escapeHtml(doc.party.name)}${doc.party.detail ? `<br/><span class="muted">${escapeHtml(doc.party.detail)}</span>` : ''}</p>
<table>${rows}<tr class="total"><td>Total</td><td class="amt">${escapeHtml(inr(doc.totalInr))}</td></tr></table>
${(doc.footerNotes ?? []).map((n) => `<p class="muted">${escapeHtml(n)}</p>`).join('')}
<footer>Computer-generated document for gym records.</footer></body></html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}