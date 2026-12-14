import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '../auth/guards/roles.guard.js';
import type { AuthUserPayload } from '../auth/auth.types.js';
import { gymRole } from '../auth/guards/roles.guard.js';
import { payrollPeriodRange, trainerNamesMatch } from '../gym-ops/payroll-period.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildInvoicePdf,
  invoiceDocumentToHtml,
  type InvoiceDocument,
  type InvoiceLine,
} from './invoice-pdf.js';

export type InvoiceDownloadResult = {
  filename: string;
  content: string;
  contentType: string;
  encoding: 'base64' | 'utf8';
  textBody?: string;
};

type SellerContext = {
  name: string;
  address: string | null;
  gstin: string | null;
  prefix: string;
};

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async download(
    user: AuthUserPayload,
    gymSlug: string,
    kind: string,
    id: string,
    format?: string,
  ): Promise<InvoiceDownloadResult> {
    const k = kind.toLowerCase();
    switch (k) {
      case 'payment':
        return this.paymentInvoice(user, gymSlug, id, format);
      case 'supplement':
        return this.supplementInvoice(user, gymSlug, id, format);
      case 'expense':
        return this.expenseVoucher(user, gymSlug, id, format);
      case 'payroll':
        return this.payrollPayslip(user, gymSlug, id, format);
      default:
        throw new NotFoundException('Unknown invoice type');
    }
  }

  private async sellerForGym(gymId: string): Promise<SellerContext> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: gymId },
      include: { directoryProfile: true },
    });
    if (!tenant) throw new NotFoundException('Gym not found');
    const dir = tenant.directoryProfile;
    const addressParts = [
      tenant.billingAddressLine?.trim(),
      dir?.addressLine?.trim(),
      [dir?.area, dir?.city].filter(Boolean).join(', '),
      dir?.state,
    ].filter((p) => p && p.length > 0);
    return {
      name: tenant.billingLegalName?.trim() || tenant.name,
      address: addressParts.length ? addressParts.join(', ') : null,
      gstin: tenant.billingGstin?.trim() || null,
      prefix: tenant.invoicePrefix?.trim() || 'ATH',
    };
  }

  private formatDate(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  private async pack(
    doc: InvoiceDocument,
    baseFilename: string,
    format?: string,
  ): Promise<InvoiceDownloadResult> {
    const wantHtml = format?.toLowerCase() === 'html';
    if (wantHtml) {
      const html = invoiceDocumentToHtml(doc);
      return {
        filename: `${baseFilename}.html`,
        content: html,
        contentType: 'text/html; charset=utf-8',
        encoding: 'utf8',
        textBody: this.plainFromDoc(doc),
      };
    }
    const pdf = await buildInvoicePdf(doc);
    return {
      filename: `${baseFilename}.pdf`,
      content: pdf.toString('base64'),
      contentType: 'application/pdf',
      encoding: 'base64',
      textBody: this.plainFromDoc(doc),
    };
  }

  private plainFromDoc(doc: InvoiceDocument): string {
    const lines = [
      doc.title,
      `${doc.seller.name}`,
      `No. ${doc.number}`,
      `Date: ${doc.issuedOn}`,
      '',
      `${doc.partyLabel}: ${doc.party.name}`,
      doc.party.detail ?? '',
      '',
      ...doc.lines.map((l) => `${this.lineLabel(l)}: INR ${l.amountInr}`),
      '',
      `Total: INR ${doc.totalInr}`,
      ...(doc.footerNotes ?? []),
    ];
    return lines.filter(Boolean).join('\n');
  }

  private lineLabel(line: InvoiceLine): string {
    const qty = line.qty != null && line.qty !== 1 ? ` x ${line.qty}` : '';
    return `${line.label}${qty}`;
  }

  private async paymentInvoice(
    user: AuthUserPayload,
    gymSlug: string,
    paymentId: string,
    format?: string,
  ) {
    const row = await this.prisma.gymPayment.findUnique({
      where: { id: paymentId },
      include: { member: true, tenant: true, membershipPlan: true },
    });
    if (!row || (row.status !== 'paid' && row.status !== 'refunded'))
      throw new NotFoundException('Payment not found');
    const admin = gymRole(user, Role.GYM_ADMIN, row.tenant.slug);
    const memberOk =
      user.roles.some(
        (r) =>
          r.role === Role.MEMBER &&
          r.gymId === row.gymId &&
          user.id === row.memberUserId,
      ) && gymSlug === row.tenant.slug;
    if (!admin && !memberOk) throw new ForbiddenException('Not allowed');

    const seller = await this.sellerForGym(row.gymId);
    const short = row.id.replace(/-/g, '').slice(0, 8).toUpperCase();
    const refunded = row.refundedAmountInr ?? 0;
    const lines: InvoiceLine[] = [
      {
        label: row.title,
        detail: row.membershipPlan?.name ?? row.method,
        amountInr: row.amountInr,
      },
    ];
    if (refunded > 0) {
      lines.push({ label: 'Refund', amountInr: -refunded });
    }
    const doc: InvoiceDocument = {
      title: 'Tax invoice / Receipt',
      number: `${seller.prefix}-PAY-${short}`,
      issuedOn: this.formatDate(row.createdAt),
      seller,
      partyLabel: 'Bill to',
      party: {
        name: row.member.name,
        detail: row.member.email,
      },
      lines,
      totalInr: row.amountInr - refunded,
      footerNotes: refunded > 0 ? [`Status: ${row.status}`] : undefined,
    };
    return this.pack(doc, `invoice-payment-${short}`, format);
  }

  private async supplementInvoice(
    user: AuthUserPayload,
    gymSlug: string,
    saleId: string,
    format?: string,
  ) {
    const row = await this.prisma.gymSupplementSale.findUnique({
      where: { id: saleId },
      include: { member: true, tenant: true },
    });
    if (!row) throw new NotFoundException('Sale not found');
    const admin = gymRole(user, Role.GYM_ADMIN, row.tenant.slug);
    const memberOk =
      user.roles.some(
        (r) =>
          r.role === Role.MEMBER &&
          r.gymId === row.gymId &&
          user.id === row.memberUserId,
      ) && gymSlug === row.tenant.slug;
    if (!admin && !memberOk) throw new ForbiddenException('Not allowed');

    const seller = await this.sellerForGym(row.gymId);
    const items = Array.isArray(row.lineItems) ? row.lineItems : [];
    const lines: InvoiceLine[] = items.map((item: unknown) => {
      const o = item as Record<string, unknown>;
      const label = String(o.productName ?? o.name ?? o.label ?? 'Item');
      const qty = Number(o.qty ?? o.quantity ?? 1);
      const unit = Number(o.unitPriceInr ?? o.priceInr ?? 0);
      const amountInr = Number(o.amountInr ?? o.lineTotalInr ?? unit * qty);
      return {
        label,
        qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
        detail: Number.isFinite(unit) && unit > 0 ? `${unit} INR each` : undefined,
        amountInr: Number.isFinite(amountInr) ? amountInr : 0,
      };
    });
    if (!lines.length) {
      lines.push({
        label: 'Supplement sale',
        qty: 1,
        amountInr: row.amountInr,
      });
    }
    const doc: InvoiceDocument = {
      title: 'Retail invoice',
      number: row.billNumber,
      issuedOn: this.formatDate(row.createdAt),
      seller,
      partyLabel: 'Bill to',
      party: { name: row.member.name, detail: row.member.email },
      lines,
      totalInr: row.amountInr,
      footerNotes: [
        `Payment: ${row.paymentMethod}`,
        row.notes ? `Notes: ${row.notes}` : '',
      ].filter(Boolean),
    };
    return this.pack(
      doc,
      `invoice-${row.billNumber.replace(/[^\w-]+/g, '_')}`,
      format,
    );
  }

  private async expenseVoucher(
    user: AuthUserPayload,
    gymSlug: string,
    expenseId: string,
    format?: string,
  ) {
    const row = await this.prisma.gymOtherExpense.findUnique({
      where: { id: expenseId },
      include: { tenant: true, createdBy: true },
    });
    if (!row) throw new NotFoundException('Expense not found');
    if (!gymRole(user, Role.GYM_ADMIN, row.tenant.slug))
      throw new ForbiddenException('Not allowed');

    const seller = await this.sellerForGym(row.gymId);
    const short = row.id.replace(/-/g, '').slice(0, 8).toUpperCase();
    const doc: InvoiceDocument = {
      title: 'Expense voucher',
      number: `${seller.prefix}-EXP-${short}`,
      issuedOn: this.formatDate(row.paidAt),
      seller,
      partyLabel: 'Paid to / Vendor',
      party: {
        name: row.title,
        detail: `Category: ${row.category}`,
      },
      lines: [
        {
          label: row.title,
          detail: row.notes ?? undefined,
          amountInr: row.amountInr,
        },
      ],
      totalInr: row.amountInr,
      footerNotes: [`Recorded by: ${row.createdBy.name}`],
    };
    return this.pack(doc, `voucher-expense-${short}`, format);
  }

  private async payrollPayslip(
    user: AuthUserPayload,
    gymSlug: string,
    runId: string,
    format?: string,
  ) {
    const row = await this.prisma.trainerPayrollRun.findUnique({
      where: { id: runId },
      include: { tenant: true },
    });
    if (!row) throw new NotFoundException('Payroll run not found');
    const slug = (gymSlug ?? '').trim().toLowerCase();
    const admin = gymRole(user, Role.GYM_ADMIN, row.tenant.slug);
    const trainerOk =
      Boolean(gymRole(user, Role.TRAINER, slug)) &&
      slug === row.tenant.slug &&
      user.roles.some((r) => r.role === Role.TRAINER && r.gymId === row.gymId) &&
      trainerNamesMatch(row.trainerName, user.name);
    if (!admin && !trainerOk) throw new ForbiddenException('Not allowed');

    const seller = await this.sellerForGym(row.gymId);
    const short = row.id.replace(/-/g, '').slice(0, 8).toUpperCase();
    const total = row.baseInr + row.commissionInr;
    let issuedOn = row.period;
    try {
      issuedOn = payrollPeriodRange(row.period).issuedOn;
    } catch {
      issuedOn = row.period;
    }
    const doc: InvoiceDocument = {
      title: 'Salary payslip',
      number: `${seller.prefix}-SAL-${row.period.replace(/\s+/g, '-')}-${short}`,
      issuedOn,
      seller,
      partyLabel: 'Employee',
      party: { name: row.trainerName, detail: `Period: ${row.period}` },
      lines: [
        { label: 'Base salary', amountInr: row.baseInr },
        { label: 'Commission', amountInr: row.commissionInr },
      ],
      totalInr: total,
      footerNotes: [`Status: ${row.status}`, 'For gym payroll records.'],
    };
    return this.pack(doc, `payslip-${short}`, format);
  }
}