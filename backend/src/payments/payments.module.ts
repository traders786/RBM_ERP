import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BookingStatus, PaymentMode, PaymentType, RoleCode } from '@prisma/client';
import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { addMoney, compareMoney, subMoney, toDecimal } from '../common/utils/money.util.js';

export class RecordPaymentDto {
  @IsString()
  bookingId!: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsEnum(PaymentType)
  paymentType!: PaymentType;

  @IsEnum(PaymentMode)
  paymentMode!: PaymentMode;

  @IsOptional()
  @IsString()
  externalRef?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  findAll(bookingId?: string) {
    return this.prisma.payment.findMany({
      where: bookingId ? { bookingId } : undefined,
      include: {
        booking: { select: { bookingNumber: true, eventName: true } },
        customer: { select: { fullName: true, mobile: true } },
        recordedBy: { select: { fullName: true } },
        receipt: true,
      },
      orderBy: { paymentDate: 'desc' },
    });
  }

  async recordPayment(dto: RecordPaymentDto, actor: AuthUser) {
    const isRefund = dto.paymentType === PaymentType.REFUND;
    if (isRefund && actor.roleCode !== RoleCode.SUPER_ADMIN && !actor.permissions.includes('payments.refund')) {
      throw new ForbiddenException('Only Super Admin or authorised user can approve refunds');
    }

    const booking = await this.prisma.booking.findUnique({ where: { id: dto.bookingId } });
    if (!booking || booking.deletedAt) throw new NotFoundException('Booking not found');

    const amountStr = toDecimal(dto.amount).toFixed(2);
    if (!isRefund && compareMoney(amountStr, booking.balanceAmount.toString()) > 0) {
      throw new BadRequestException(
        `Payment amount (₹${amountStr}) exceeds outstanding balance (₹${booking.balanceAmount.toString()})`,
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const count = await tx.payment.count();
      const year = new Date().getFullYear();
      const transactionRef = `TXN-${year}-${String(count + 1).padStart(5, '0')}`;
      const receiptNumber = `RCP-${year}-${String(count + 1).padStart(5, '0')}`;

      const newPaid = isRefund
        ? subMoney(booking.paidAmount.toString(), amountStr)
        : addMoney(booking.paidAmount.toString(), amountStr);

      const newBalance = subMoney(booking.totalAmount.toString(), newPaid);

      let newStatus = booking.status;
      if (!isRefund) {
        if (compareMoney(newBalance, 0) <= 0) {
          newStatus = BookingStatus.FULLY_PAID;
        } else if (compareMoney(newPaid, 0) > 0) {
          newStatus = BookingStatus.PARTIALLY_PAID;
        }
      }

      const payment = await tx.payment.create({
        data: {
          transactionRef,
          bookingId: booking.id,
          customerId: booking.customerId,
          recordedById: actor.id,
          amount: amountStr,
          paymentType: dto.paymentType,
          paymentMode: dto.paymentMode,
          externalRef: dto.externalRef,
          notes: dto.notes,
          isRefund,
          approvedBy: isRefund ? actor.fullName : undefined,
        },
      });

      const receipt = await tx.paymentReceipt.create({
        data: {
          receiptNumber,
          paymentId: payment.id,
          balanceAfter: newBalance,
        },
      });

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          paidAmount: newPaid,
          balanceAmount: newBalance,
          status: newStatus,
        },
      });

      return { payment, receipt, newBalance, newStatus };
    });

    await this.audit.log({
      userId: actor.id,
      action: isRefund ? 'RECORD_REFUND' : 'RECORD_PAYMENT',
      entity: 'Payment',
      entityId: result.payment.id,
      newValues: { transactionRef: result.payment.transactionRef, amount: amountStr, bookingId: booking.id },
    });

    return result;
  }

  async generateInvoice(bookingId: string, actor: AuthUser) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('Booking not found');

    const count = await this.prisma.invoice.count();
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const subtotal = subMoney(
      addMoney(booking.totalAmount.toString(), booking.discountAmount.toString()),
      booking.gstAmount.toString(),
    );

    const invoice = await this.prisma.invoice.create({
      data: {
        invoiceNumber,
        bookingId: booking.id,
        subtotal,
        gstAmount: booking.gstAmount,
        discountAmount: booking.discountAmount,
        totalAmount: booking.totalAmount,
        paidAmount: booking.paidAmount,
        balanceAmount: booking.balanceAmount,
      },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'GENERATE_INVOICE',
      entity: 'Invoice',
      entityId: invoice.id,
      newValues: { invoiceNumber, bookingId },
    });

    return invoice;
  }

  async getReports(startDate?: string, endDate?: string) {
    const start = startDate ? new Date(startDate) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const end = endDate ? new Date(endDate) : new Date();
    end.setHours(23, 59, 59, 999);

    const [payments, outstandingBookings] = await Promise.all([
      this.prisma.payment.findMany({
        where: { paymentDate: { gte: start, lte: end } },
        include: { booking: true, customer: true, receipt: true },
        orderBy: { paymentDate: 'desc' },
      }),
      this.prisma.booking.findMany({
        where: {
          deletedAt: null,
          status: { not: BookingStatus.CANCELLED },
          balanceAmount: { gt: 0 },
        },
        include: { customer: true, package: true },
        orderBy: { eventStartDate: 'asc' },
      }),
    ]);

    let totalCollected = '0.00';
    let totalRefunded = '0.00';
    const byMode: Record<string, string> = {};

    for (const p of payments) {
      if (p.isRefund) {
        totalRefunded = addMoney(totalRefunded, p.amount.toString());
      } else {
        totalCollected = addMoney(totalCollected, p.amount.toString());
        byMode[p.paymentMode] = addMoney(byMode[p.paymentMode] || '0', p.amount.toString());
      }
    }

    let totalOutstanding = '0.00';
    for (const b of outstandingBookings) {
      totalOutstanding = addMoney(totalOutstanding, b.balanceAmount.toString());
    }

    return {
      period: { start, end },
      totalCollected,
      totalRefunded,
      netCollection: subMoney(totalCollected, totalRefunded),
      byMode,
      totalOutstanding,
      payments,
      outstandingBookings,
    };
  }
}

@Controller('payments')
@UseGuards(JwtAuthGuard, RbacGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @RequirePermissions('payments.view')
  findAll(@Query('bookingId') bookingId?: string) {
    return this.paymentsService.findAll(bookingId);
  }

  @Post()
  @RequirePermissions('payments.record')
  record(@Body() dto: RecordPaymentDto, @CurrentUser() actor: AuthUser) {
    return this.paymentsService.recordPayment(dto, actor);
  }

  @Post('invoices/:bookingId')
  @RequirePermissions('payments.record')
  generateInvoice(@Param('bookingId') bookingId: string, @CurrentUser() actor: AuthUser) {
    return this.paymentsService.generateInvoice(bookingId, actor);
  }

  @Get('reports/summary')
  @RequirePermissions('reports.view')
  reports(@Query('startDate') startDate?: string, @Query('endDate') endDate?: string) {
    return this.paymentsService.getReports(startDate, endDate);
  }
}

@Module({
  providers: [PaymentsService],
  controllers: [PaymentsController],
  exports: [PaymentsService],
})
export class PaymentsModule {}
