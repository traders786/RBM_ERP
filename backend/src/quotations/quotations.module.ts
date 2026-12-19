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
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { BookingStatus, QuotationStatus, RoleCode } from '@prisma/client';
import { IsArray, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { addMoney, mulMoney, pctMoney, subMoney, toDecimal } from '../common/utils/money.util.js';

export interface QuotationAddonInput {
  pricingCatalogueId?: string;
  decorationId?: string;
  quantity: number;
}

export class CreateQuotationDto {
  @IsString()
  customerId!: string;

  @IsString()
  packageId!: string;

  @IsString()
  eventName!: string;

  @IsOptional()
  @IsString()
  eventType?: string;

  @IsString()
  eventDate!: string;

  @IsOptional()
  @IsString()
  eventEndDate?: string;

  @IsOptional()
  @IsString()
  startTime?: string;

  @IsOptional()
  @IsString()
  endTime?: string;

  @IsInt()
  @Min(1)
  guestCount!: number;

  @IsInt()
  @Min(0)
  additionalRooms!: number;

  @IsInt()
  @Min(0)
  flatsCount!: number;

  @IsOptional()
  @IsArray()
  addons?: QuotationAddonInput[];

  @IsOptional()
  @IsArray()
  sectionIds?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @IsString()
  discountReason?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async getSettingNumber(key: string, fallback: number): Promise<number> {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key } });
    return setting ? Number(setting.value) : fallback;
  }

  private async getSettingBoolean(key: string, fallback: boolean): Promise<boolean> {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key } });
    return setting ? setting.value === 'true' : fallback;
  }

  findAll() {
    return this.prisma.quotation.findMany({
      include: {
        customer: true,
        package: true,
        createdBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const q = await this.prisma.quotation.findUnique({
      where: { id },
      include: {
        customer: true,
        package: { include: { inclusions: true, exclusions: true } },
        createdBy: { select: { fullName: true } },
      },
    });
    if (!q) throw new NotFoundException('Quotation not found');
    return q;
  }

  async create(dto: CreateQuotationDto, actor: AuthUser) {
    const pkg = await this.prisma.package.findUnique({ where: { id: dto.packageId } });
    if (!pkg || !pkg.isActive) throw new BadRequestException('Selected package is invalid or inactive');

    const discount = dto.discountAmount ?? 0;
    if (discount > 0 && actor.roleCode === RoleCode.RECEPTIONIST && !actor.permissions.includes('discounts.approve')) {
      throw new ForbiddenException('Only authorised Administrators can approve discounts.');
    }

    const flatRate = await this.getSettingNumber('flat_rate', 6000);
    const additionalRoomRate = await this.getSettingNumber('additional_room_rate', 2500);
    const gstEnabled = await this.getSettingBoolean('gst_enabled', true);
    const gstPercent = gstEnabled ? await this.getSettingNumber('gst_percent', 18) : 0;

    // Resolve add-ons from central pricing catalogue & decoration catalogue (never trust client price)
    const resolvedAddons: Array<{
      pricingCatalogueId?: string;
      decorationId?: string;
      itemName: string;
      category: string;
      quantity: number;
      unitPrice: string;
      totalPrice: string;
    }> = [];

    let addonsTotal = '0.00';
    let decorationTotal = '0.00';

    for (const addon of dto.addons || []) {
      const qty = Math.max(1, addon.quantity || 1);
      if (addon.pricingCatalogueId) {
        const cat = await this.prisma.pricingCatalogue.findUnique({ where: { id: addon.pricingCatalogueId } });
        if (!cat || !cat.isActive) throw new BadRequestException('Invalid catalogue item selected');
        const lineTotal = mulMoney(cat.price.toString(), qty);
        resolvedAddons.push({
          pricingCatalogueId: cat.id,
          itemName: cat.serviceName,
          category: cat.category,
          quantity: qty,
          unitPrice: cat.price.toString(),
          totalPrice: lineTotal,
        });
        if (cat.category === 'DECORATION' || cat.category === 'STAGE') {
          decorationTotal = addMoney(decorationTotal, lineTotal);
        } else {
          addonsTotal = addMoney(addonsTotal, lineTotal);
        }
      } else if (addon.decorationId) {
        const dec = await this.prisma.decoration.findUnique({ where: { id: addon.decorationId } });
        if (!dec) throw new BadRequestException('Invalid decoration item selected');
        const lineTotal = mulMoney(dec.price.toString(), qty);
        resolvedAddons.push({
          decorationId: dec.id,
          itemName: dec.name,
          category: dec.category,
          quantity: qty,
          unitPrice: dec.price.toString(),
          totalPrice: lineTotal,
        });
        decorationTotal = addMoney(decorationTotal, lineTotal);
      }
    }

    const basePackagePrice = pkg.basePrice.toString();
    const additionalRoomsCharge = mulMoney(dto.additionalRooms, additionalRoomRate);
    const flatsCharge = mulMoney(dto.flatsCount, flatRate);
    const otherCharges = toDecimal(dto.otherCharges || 0).toFixed(2);

    const subtotal = addMoney(
      basePackagePrice,
      additionalRoomsCharge,
      flatsCharge,
      addonsTotal,
      decorationTotal,
      otherCharges,
    );

    const gstAmount = gstPercent > 0 ? pctMoney(subtotal, gstPercent) : '0.00';
    const discountStr = toDecimal(discount).toFixed(2);
    const totalAmount = subMoney(addMoney(subtotal, gstAmount), discountStr);

    if (toDecimal(totalAmount).isNegative()) {
      throw new BadRequestException('Discount cannot exceed total quotation amount');
    }

    const count = await this.prisma.quotation.count();
    const year = new Date().getFullYear();
    const quotationNumber = `QTN-${year}-${String(count + 1).padStart(4, '0')}`;

    const eventDate = new Date(dto.eventDate);
    const validUntil = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const created = await this.prisma.quotation.create({
      data: {
        quotationNumber,
        customerId: dto.customerId,
        packageId: pkg.id,
        createdById: actor.id,
        eventName: dto.eventName,
        eventType: dto.eventType || 'Wedding',
        eventDate,
        eventEndDate: dto.eventEndDate ? new Date(dto.eventEndDate) : eventDate,
        startTime: dto.startTime || '10:00',
        endTime: dto.endTime || '23:00',
        guestCount: dto.guestCount,
        includedRooms: pkg.includedRoomsCount, // 5 rooms included in every package
        additionalRooms: dto.additionalRooms,
        additionalRoomRate,
        additionalRoomsCharge,
        flatsCount: dto.flatsCount,
        flatRate,
        flatsCharge,
        basePackagePrice,
        addonsTotal,
        decorationTotal,
        otherCharges,
        subtotal,
        gstPercent,
        gstAmount,
        discountAmount: discountStr,
        discountReason: dto.discountReason,
        totalAmount,
        selectedAddonsJson: resolvedAddons,
        selectedSectionsJson: dto.sectionIds || [],
        notes: dto.notes,
        validUntil,
      },
      include: { customer: true, package: true },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'CREATE_QUOTATION',
      entity: 'Quotation',
      entityId: created.id,
      newValues: { quotationNumber, totalAmount },
    });

    return created;
  }

  async updateStatus(id: string, status: QuotationStatus) {
    return this.prisma.quotation.update({
      where: { id },
      data: { status },
    });
  }

  async convertToBooking(id: string, actor: AuthUser) {
    const quotation = await this.prisma.quotation.findUnique({ where: { id } });
    if (!quotation) throw new NotFoundException('Quotation not found');
    if (quotation.convertedBookingId) {
      throw new BadRequestException('Quotation has already been converted to a booking');
    }

    const pkg = quotation.packageId
      ? await this.prisma.package.findUnique({ where: { id: quotation.packageId } })
      : null;

    // Determine sections based on package if not explicitly provided
    let sectionIds = (quotation.selectedSectionsJson as string[]) || [];
    if (sectionIds.length === 0) {
      const allSections = await this.prisma.venueSection.findMany();
      sectionIds = allSections
        .filter((s) => {
          if (s.code === 'UPPER_BANQUET_HALL') return pkg?.includesUpperHall ?? false;
          if (s.code === 'BASEMENT_DINING' || s.code === 'STAGE_OUTDOOR') return true;
          return false;
        })
        .map((s) => s.id);
    }

    const startDT = new Date(quotation.eventDate);
    const endDT = quotation.eventEndDate ? new Date(quotation.eventEndDate) : new Date(quotation.eventDate);
    endDT.setHours(23, 59, 59, 999);

    // Check conflicts against CONFIRMED / PARTIALLY_PAID / FULLY_PAID bookings
    if (sectionIds.length > 0) {
      const conflicts = await this.prisma.bookingSection.findMany({
        where: {
          venueSectionId: { in: sectionIds },
          startDateTime: { lte: endDT },
          endDateTime: { gte: startDT },
          booking: {
            status: { in: [BookingStatus.CONFIRMED, BookingStatus.PARTIALLY_PAID, BookingStatus.FULLY_PAID] },
            deletedAt: null,
          },
        },
        include: { venueSection: true, booking: true },
      });

      if (conflicts.length > 0) {
        const names = conflicts.map((c) => `${c.venueSection.name} (${c.booking.bookingNumber})`).join(', ');
        throw new BadRequestException(`Venue conflict detected for: ${names}`);
      }
    }

    const bookingCount = await this.prisma.booking.count();
    const bookingNumber = `RBM-${new Date().getFullYear()}-${String(bookingCount + 1).padStart(4, '0')}`;
    const addons = (quotation.selectedAddonsJson as any[]) || [];

    const booking = await this.prisma.$transaction(async (tx) => {
      const created = await tx.booking.create({
        data: {
          bookingNumber,
          customerId: quotation.customerId,
          packageId: quotation.packageId,
          createdById: actor.id,
          eventName: quotation.eventName,
          eventType: quotation.eventType,
          eventStartDate: startDT,
          eventEndDate: endDT,
          startTime: quotation.startTime,
          endTime: quotation.endTime,
          guestCount: quotation.guestCount,
          includedRooms: quotation.includedRooms,
          additionalRooms: quotation.additionalRooms,
          additionalRoomRate: quotation.additionalRoomRate,
          additionalRoomsCharge: quotation.additionalRoomsCharge,
          flatsCount: quotation.flatsCount,
          flatRate: quotation.flatRate,
          flatsCharge: quotation.flatsCharge,
          basePackagePrice: quotation.basePackagePrice,
          addonsTotal: quotation.addonsTotal,
          decorationTotal: quotation.decorationTotal,
          otherCharges: quotation.otherCharges,
          gstPercent: quotation.gstPercent,
          gstAmount: quotation.gstAmount,
          discountAmount: quotation.discountAmount,
          totalAmount: quotation.totalAmount,
          paidAmount: 0,
          balanceAmount: quotation.totalAmount,
          status: BookingStatus.CONFIRMED,
          specialInstructions: quotation.notes,
          bookingSections: {
            create: sectionIds.map((secId) => ({
              venueSectionId: secId,
              startDateTime: startDT,
              endDateTime: endDT,
            })),
          },
          bookingAddons: {
            create: addons.map((a) => ({
              pricingCatalogueId: a.pricingCatalogueId,
              decorationId: a.decorationId,
              itemName: a.itemName,
              category: a.category,
              quantity: a.quantity,
              unitPrice: a.unitPrice,
              totalPrice: a.totalPrice,
            })),
          },
          events: {
            create: {
              title: quotation.eventName,
              eventType: quotation.eventType,
              startDateTime: startDT,
              endDateTime: endDT,
              guestCount: quotation.guestCount,
              checklists: {
                create: [
                  { phase: 'BEFORE_EVENT', taskName: 'Booking confirmation & advance verification' },
                  { phase: 'BEFORE_EVENT', taskName: 'Decoration preparation & hall cleaning' },
                  { phase: 'BEFORE_EVENT', taskName: 'Room preparation, lighting & generator check' },
                  { phase: 'DURING_EVENT', taskName: 'Reception, dining & guest assistance' },
                  { phase: 'AFTER_EVENT', taskName: 'Final payment settlement, inventory return & clearance' },
                ],
              },
            },
          },
        },
        include: { customer: true, package: true },
      });

      await tx.quotation.update({
        where: { id: quotation.id },
        data: {
          status: QuotationStatus.CONVERTED,
          convertedBookingId: created.id,
        },
      });

      return created;
    });

    await this.audit.log({
      userId: actor.id,
      action: 'CONVERT_QUOTATION_TO_BOOKING',
      entity: 'Booking',
      entityId: booking.id,
      newValues: { quotationNumber: quotation.quotationNumber, bookingNumber },
    });

    return booking;
  }
}

@Controller('quotations')
@UseGuards(JwtAuthGuard, RbacGuard)
export class QuotationsController {
  constructor(private readonly quotationsService: QuotationsService) {}

  @Get()
  @RequirePermissions('bookings.view')
  findAll() {
    return this.quotationsService.findAll();
  }

  @Get(':id')
  @RequirePermissions('bookings.view')
  findOne(@Param('id') id: string) {
    return this.quotationsService.findOne(id);
  }

  @Post()
  @RequirePermissions('bookings.create')
  create(@Body() dto: CreateQuotationDto, @CurrentUser() actor: AuthUser) {
    return this.quotationsService.create(dto, actor);
  }

  @Patch(':id/status')
  @RequirePermissions('bookings.update')
  updateStatus(@Param('id') id: string, @Body() body: { status: QuotationStatus }) {
    return this.quotationsService.updateStatus(id, body.status);
  }

  @Post(':id/convert')
  @RequirePermissions('bookings.create')
  convert(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.quotationsService.convertToBooking(id, actor);
  }
}

@Module({
  providers: [QuotationsService],
  controllers: [QuotationsController],
  exports: [QuotationsService],
})
export class QuotationsModule {}
