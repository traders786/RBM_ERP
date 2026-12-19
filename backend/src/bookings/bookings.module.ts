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
  Query,
  UseGuards,
} from '@nestjs/common';
import { BookingStatus, RoleCode } from '@prisma/client';
import { IsArray, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { addMoney, compareMoney, mulMoney, pctMoney, subMoney, toDecimal } from '../common/utils/money.util.js';

export class CreateBookingDto {
  @IsString()
  customerId!: string;

  @IsOptional()
  @IsString()
  packageId?: string;

  @IsString()
  eventName!: string;

  @IsOptional()
  @IsString()
  eventType?: string;

  @IsString()
  eventStartDate!: string;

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

  @IsOptional()
  @IsString()
  diningSetup?: string;

  @IsOptional()
  @IsString()
  foodingArrangements?: string;

  @IsOptional()
  @IsString()
  specialInstructions?: string;

  @IsInt()
  @Min(0)
  additionalRooms!: number;

  @IsInt()
  @Min(0)
  flatsCount!: number;

  @IsOptional()
  @IsArray()
  sectionIds?: string[];

  @IsOptional()
  @IsArray()
  addons?: Array<{ pricingCatalogueId?: string; decorationId?: string; quantity: number }>;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}

export class AddExtraChargesDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  dieselCharges?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  labourCharges?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;
}

const CONFIRMED_STATUSES: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.PARTIALLY_PAID,
  BookingStatus.FULLY_PAID,
];

@Injectable()
export class BookingsService {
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

  async findAll(status?: BookingStatus, search?: string) {
    return this.prisma.booking.findMany({
      where: {
        deletedAt: null,
        ...(status ? { status } : {}),
        ...(search
          ? {
              OR: [
                { bookingNumber: { contains: search, mode: 'insensitive' } },
                { eventName: { contains: search, mode: 'insensitive' } },
                { customer: { fullName: { contains: search, mode: 'insensitive' } } },
                { customer: { mobile: { contains: search } } },
              ],
            }
          : {}),
      },
      include: {
        customer: true,
        package: true,
        bookingSections: { include: { venueSection: true } },
        _count: { select: { payments: true, roomAllocations: true, flatAllocations: true } },
      },
      orderBy: { eventStartDate: 'asc' },
    });
  }

  async findOne(id: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        customer: true,
        package: { include: { inclusions: true, exclusions: true } },
        createdBy: { select: { fullName: true, email: true } },
        bookingSections: { include: { venueSection: true } },
        bookingAddons: true,
        events: { include: { checklists: true, eventMenus: true } },
        roomAllocations: { include: { room: true } },
        flatAllocations: { include: { flat: true } },
        payments: { include: { receipt: true, recordedBy: { select: { fullName: true } } }, orderBy: { paymentDate: 'desc' } },
        invoices: true,
        staffAssignments: { include: { staff: true } },
        inventoryAllocations: { include: { inventory: true } },
      },
    });
    if (!booking || booking.deletedAt) throw new NotFoundException('Booking not found');
    return booking;
  }

  async checkConflicts(sectionIds: string[], startDate: Date, endDate: Date, excludeBookingId?: string) {
    if (!sectionIds || sectionIds.length === 0) return [];
    return this.prisma.bookingSection.findMany({
      where: {
        venueSectionId: { in: sectionIds },
        startDateTime: { lte: endDate },
        endDateTime: { gte: startDate },
        ...(excludeBookingId ? { bookingId: { not: excludeBookingId } } : {}),
        booking: {
          status: { in: CONFIRMED_STATUSES },
          deletedAt: null,
        },
      },
      include: {
        venueSection: true,
        booking: { select: { id: true, bookingNumber: true, eventName: true, status: true } },
      },
    });
  }

  async create(dto: CreateBookingDto, actor: AuthUser) {
    const discount = dto.discountAmount ?? 0;
    if (discount > 0 && actor.roleCode === RoleCode.RECEPTIONIST && !actor.permissions.includes('discounts.approve')) {
      throw new ForbiddenException('Only authorised Administrators can approve discounts.');
    }

    const pkg = dto.packageId
      ? await this.prisma.package.findUnique({ where: { id: dto.packageId } })
      : null;

    let sectionIds = dto.sectionIds || [];
    if (sectionIds.length === 0 && pkg) {
      const allSections = await this.prisma.venueSection.findMany();
      sectionIds = allSections
        .filter((s) => {
          if (s.code === 'UPPER_BANQUET_HALL') return pkg.includesUpperHall;
          if (s.code === 'BASEMENT_DINING' || s.code === 'STAGE_OUTDOOR') return true;
          return false;
        })
        .map((s) => s.id);
    }

    const startDT = new Date(dto.eventStartDate);
    const endDT = dto.eventEndDate ? new Date(dto.eventEndDate) : new Date(dto.eventStartDate);
    endDT.setHours(23, 59, 59, 999);

    const targetStatus = dto.status || BookingStatus.CONFIRMED;
    if (CONFIRMED_STATUSES.includes(targetStatus)) {
      const conflicts = await this.checkConflicts(sectionIds, startDT, endDT);
      if (conflicts.length > 0) {
        const names = conflicts.map((c) => `${c.venueSection.name} (${c.booking.bookingNumber})`).join(', ');
        throw new BadRequestException(`Booking conflict detected for: ${names}`);
      }
    }

    const flatRate = await this.getSettingNumber('flat_rate', 6000);
    const additionalRoomRate = await this.getSettingNumber('additional_room_rate', 2500);
    const gstEnabled = await this.getSettingBoolean('gst_enabled', true);
    const gstPercent = gstEnabled ? await this.getSettingNumber('gst_percent', 18) : 0;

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
        if (!cat || !cat.isActive) throw new BadRequestException('Invalid catalogue item');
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
        if (!dec) throw new BadRequestException('Invalid decoration item');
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

    const basePackagePrice = pkg ? pkg.basePrice.toString() : '0.00';
    const includedRooms = pkg ? pkg.includedRoomsCount : 5;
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

    const count = await this.prisma.booking.count();
    const bookingNumber = `RBM-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const booking = await this.prisma.booking.create({
      data: {
        bookingNumber,
        customerId: dto.customerId,
        packageId: pkg?.id,
        createdById: actor.id,
        eventName: dto.eventName,
        eventType: dto.eventType || 'Wedding',
        eventStartDate: startDT,
        eventEndDate: endDT,
        startTime: dto.startTime || '10:00',
        endTime: dto.endTime || '23:00',
        guestCount: dto.guestCount,
        diningSetup: dto.diningSetup,
        foodingArrangements: dto.foodingArrangements,
        specialInstructions: dto.specialInstructions,
        includedRooms,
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
        gstPercent,
        gstAmount,
        discountAmount: discountStr,
        totalAmount,
        paidAmount: 0,
        balanceAmount: totalAmount,
        status: targetStatus,
        bookingSections: {
          create: sectionIds.map((secId) => ({
            venueSectionId: secId,
            startDateTime: startDT,
            endDateTime: endDT,
          })),
        },
        bookingAddons: {
          create: resolvedAddons,
        },
        events: {
          create: {
            title: dto.eventName,
            eventType: dto.eventType || 'Wedding',
            startDateTime: startDT,
            endDateTime: endDT,
            guestCount: dto.guestCount,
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
      include: { customer: true, package: true, bookingSections: { include: { venueSection: true } } },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'CREATE_BOOKING',
      entity: 'Booking',
      entityId: booking.id,
      newValues: { bookingNumber, status: booking.status, totalAmount },
    });

    return booking;
  }

  async updateStatus(id: string, status: BookingStatus, reason: string | undefined, actor: AuthUser) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: { bookingSections: true },
    });
    if (!booking || booking.deletedAt) throw new NotFoundException('Booking not found');

    if (status === BookingStatus.CANCELLED && !actor.permissions.includes('bookings.cancel') && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Only Admin or Super Admin can approve booking cancellations');
    }

    if (CONFIRMED_STATUSES.includes(status)) {
      const sectionIds = booking.bookingSections.map((bs) => bs.venueSectionId);
      const conflicts = await this.checkConflicts(sectionIds, booking.eventStartDate, booking.eventEndDate, booking.id);
      if (conflicts.length > 0) {
        const names = conflicts.map((c) => `${c.venueSection.name} (${c.booking.bookingNumber})`).join(', ');
        throw new BadRequestException(`Cannot confirm booking due to conflict: ${names}`);
      }
    }

    const updated = await this.prisma.booking.update({
      where: { id },
      data: {
        status,
        ...(status === BookingStatus.CANCELLED ? { cancellationReason: reason, cancelledAt: new Date() } : {}),
      },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'UPDATE_BOOKING_STATUS',
      entity: 'Booking',
      entityId: id,
      oldValues: { status: booking.status },
      newValues: { status, reason },
    });

    return updated;
  }

  async addExtraCharges(id: string, dto: AddExtraChargesDto, actor: AuthUser) {
    const booking = await this.prisma.booking.findUnique({ where: { id } });
    if (!booking || booking.deletedAt) throw new NotFoundException('Booking not found');

    const newDiesel = addMoney(booking.dieselCharges.toString(), dto.dieselCharges ?? 0);
    const newLabour = addMoney(booking.labourCharges.toString(), dto.labourCharges ?? 0);
    const newOther = addMoney(booking.otherCharges.toString(), dto.otherCharges ?? 0);

    const addedSum = addMoney(dto.dieselCharges ?? 0, dto.labourCharges ?? 0, dto.otherCharges ?? 0);
    const newTotal = addMoney(booking.totalAmount.toString(), addedSum);
    const newBalance = subMoney(newTotal, booking.paidAmount.toString());

    const updated = await this.prisma.booking.update({
      where: { id },
      data: {
        dieselCharges: newDiesel,
        labourCharges: newLabour,
        otherCharges: newOther,
        totalAmount: newTotal,
        balanceAmount: newBalance,
        status: compareMoney(newBalance, 0) > 0 && booking.status === BookingStatus.FULLY_PAID
          ? BookingStatus.PARTIALLY_PAID
          : booking.status,
      },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'ADD_BOOKING_CHARGES',
      entity: 'Booking',
      entityId: id,
      newValues: dto,
    });

    return updated;
  }

  async getCalendar(start: string, end: string, sectionId?: string) {
    const startDate = new Date(start);
    const endDate = new Date(end);

    const [sections, bookingSections, rooms, flats] = await Promise.all([
      this.prisma.venueSection.findMany({ orderBy: { code: 'asc' } }),
      this.prisma.bookingSection.findMany({
        where: {
          ...(sectionId ? { venueSectionId: sectionId } : {}),
          startDateTime: { lte: endDate },
          endDateTime: { gte: startDate },
          booking: {
            status: { not: BookingStatus.CANCELLED },
            deletedAt: null,
          },
        },
        include: {
          venueSection: true,
          booking: {
            include: { customer: true, package: true },
          },
        },
        orderBy: { startDateTime: 'asc' },
      }),
      this.prisma.room.findMany({ orderBy: { roomNumber: 'asc' } }),
      this.prisma.flat.findMany({ orderBy: { flatNumber: 'asc' } }),
    ]);

    return {
      sections,
      bookings: bookingSections.map((bs) => ({
        id: bs.id,
        bookingId: bs.booking.id,
        bookingNumber: bs.booking.bookingNumber,
        eventName: bs.booking.eventName,
        eventType: bs.booking.eventType,
        customerName: bs.booking.customer.fullName,
        customerMobile: bs.booking.customer.mobile,
        packageName: bs.booking.package?.name,
        sectionId: bs.venueSection.id,
        sectionName: bs.venueSection.name,
        sectionCode: bs.venueSection.code,
        startDateTime: bs.startDateTime,
        endDateTime: bs.endDateTime,
        status: bs.booking.status,
        colorCode: CONFIRMED_STATUSES.includes(bs.booking.status)
          ? 'RED'
          : bs.booking.status === BookingStatus.TENTATIVE || bs.booking.status === BookingStatus.AWAITING_ADVANCE
          ? 'YELLOW'
          : 'GREEN',
      })),
      roomsSummary: {
        total: rooms.length,
        available: rooms.filter((r) => r.status === 'AVAILABLE').length,
        maintenance: rooms.filter((r) => r.status === 'MAINTENANCE').length,
      },
      flatsSummary: {
        total: flats.length,
        available: flats.filter((f) => f.status === 'AVAILABLE').length,
        maintenance: flats.filter((f) => f.status === 'MAINTENANCE').length,
      },
    };
  }
}

@Controller('bookings')
@UseGuards(JwtAuthGuard, RbacGuard)
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get()
  @RequirePermissions('bookings.view')
  findAll(@Query('status') status?: BookingStatus, @Query('search') search?: string) {
    return this.bookingsService.findAll(status, search);
  }

  @Get('calendar')
  @RequirePermissions('bookings.view')
  calendar(
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('sectionId') sectionId?: string,
  ) {
    const now = new Date();
    const s = start || new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const e = end || new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).toISOString();
    return this.bookingsService.getCalendar(s, e, sectionId);
  }

  @Get(':id')
  @RequirePermissions('bookings.view')
  findOne(@Param('id') id: string) {
    return this.bookingsService.findOne(id);
  }

  @Post()
  @RequirePermissions('bookings.create')
  create(@Body() dto: CreateBookingDto, @CurrentUser() actor: AuthUser) {
    return this.bookingsService.create(dto, actor);
  }

  @Patch(':id/status')
  @RequirePermissions('bookings.update')
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: BookingStatus; reason?: string },
    @CurrentUser() actor: AuthUser,
  ) {
    return this.bookingsService.updateStatus(id, body.status, body.reason, actor);
  }

  @Post(':id/charges')
  @RequirePermissions('bookings.update')
  addCharges(
    @Param('id') id: string,
    @Body() dto: AddExtraChargesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.bookingsService.addExtraCharges(id, dto, actor);
  }
}

@Module({
  providers: [BookingsService],
  controllers: [BookingsController],
  exports: [BookingsService],
})
export class BookingsModule {}
