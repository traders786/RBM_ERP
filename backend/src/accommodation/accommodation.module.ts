import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { RoomStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';

export class AllocateRoomDto {
  @IsString()
  roomId!: string;

  @IsString()
  bookingId!: string;

  @IsOptional()
  @IsBoolean()
  isIncludedInPkg?: boolean;

  @IsOptional()
  @IsString()
  guestName?: string;

  @IsOptional()
  @IsString()
  guestPhone?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class AllocateFlatDto {
  @IsString()
  flatId!: string;

  @IsString()
  bookingId!: string;

  @IsOptional()
  @IsString()
  guestName?: string;

  @IsOptional()
  @IsString()
  guestPhone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  guestCount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  paidAmount?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

@Injectable()
export class AccommodationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  getRooms() {
    return this.prisma.room.findMany({
      include: {
        allocations: {
          where: { status: { in: ['ALLOCATED', 'CHECKED_IN'] } },
          include: { booking: { select: { bookingNumber: true, eventName: true } } },
        },
      },
      orderBy: { roomNumber: 'asc' },
    });
  }

  async updateRoomStatus(id: string, status: RoomStatus) {
    return this.prisma.room.update({ where: { id }, data: { status } });
  }

  async allocateRoom(dto: AllocateRoomDto, actor: AuthUser) {
    const room = await this.prisma.room.findUnique({ where: { id: dto.roomId } });
    if (!room) throw new NotFoundException('Room not found');
    if (room.status === RoomStatus.MAINTENANCE) {
      throw new BadRequestException('Room is currently under maintenance');
    }

    const existingCount = await this.prisma.roomAllocation.count({
      where: { bookingId: dto.bookingId, isIncludedInPkg: true, status: { not: 'CANCELLED' } },
    });
    const booking = await this.prisma.booking.findUnique({ where: { id: dto.bookingId } });
    if (!booking) throw new NotFoundException('Booking not found');

    const isIncluded = dto.isIncludedInPkg ?? existingCount < booking.includedRooms;
    const chargeAmount = isIncluded ? 0 : Number(room.baseRate);

    const allocation = await this.prisma.$transaction(async (tx) => {
      const alloc = await tx.roomAllocation.create({
        data: {
          roomId: room.id,
          bookingId: dto.bookingId,
          isIncludedInPkg: isIncluded,
          chargeAmount,
          guestName: dto.guestName,
          guestPhone: dto.guestPhone,
          notes: dto.notes,
        },
      });
      await tx.room.update({ where: { id: room.id }, data: { status: RoomStatus.RESERVED } });
      return alloc;
    });

    await this.audit.log({
      userId: actor.id,
      action: 'ALLOCATE_ROOM',
      entity: 'RoomAllocation',
      entityId: allocation.id,
      newValues: { roomNumber: room.roomNumber, bookingId: dto.bookingId, isIncluded },
    });

    return allocation;
  }

  async checkInRoom(allocationId: string) {
    const alloc = await this.prisma.roomAllocation.findUnique({ where: { id: allocationId } });
    if (!alloc) throw new NotFoundException('Allocation not found');
    return this.prisma.$transaction(async (tx) => {
      await tx.room.update({ where: { id: alloc.roomId }, data: { status: RoomStatus.OCCUPIED } });
      return tx.roomAllocation.update({
        where: { id: allocationId },
        data: { status: 'CHECKED_IN', checkInAt: new Date() },
      });
    });
  }

  async checkOutRoom(allocationId: string) {
    const alloc = await this.prisma.roomAllocation.findUnique({ where: { id: allocationId } });
    if (!alloc) throw new NotFoundException('Allocation not found');
    return this.prisma.$transaction(async (tx) => {
      await tx.room.update({ where: { id: alloc.roomId }, data: { status: RoomStatus.AVAILABLE } });
      return tx.roomAllocation.update({
        where: { id: allocationId },
        data: { status: 'CHECKED_OUT', checkOutAt: new Date() },
      });
    });
  }

  getFlats() {
    return this.prisma.flat.findMany({
      include: {
        allocations: {
          where: { status: { in: ['ALLOCATED', 'CHECKED_IN'] } },
          include: { booking: { select: { bookingNumber: true, eventName: true } } },
        },
      },
      orderBy: { flatNumber: 'asc' },
    });
  }

  async updateFlatStatus(id: string, status: RoomStatus) {
    return this.prisma.flat.update({ where: { id }, data: { status } });
  }

  async allocateFlat(dto: AllocateFlatDto, actor: AuthUser) {
    const flat = await this.prisma.flat.findUnique({ where: { id: dto.flatId } });
    if (!flat) throw new NotFoundException('Flat not found');
    if (flat.status === RoomStatus.MAINTENANCE) {
      throw new BadRequestException('Flat is currently under maintenance');
    }

    const setting = await this.prisma.systemSetting.findUnique({ where: { key: 'flat_rate' } });
    const chargeAmount = setting ? Number(setting.value) : Number(flat.flatRate);

    const allocation = await this.prisma.$transaction(async (tx) => {
      const alloc = await tx.flatAllocation.create({
        data: {
          flatId: flat.id,
          bookingId: dto.bookingId,
          chargeAmount,
          paidAmount: dto.paidAmount ?? 0,
          guestName: dto.guestName,
          guestPhone: dto.guestPhone,
          guestCount: dto.guestCount ?? 4,
          notes: dto.notes,
        },
      });
      await tx.flat.update({ where: { id: flat.id }, data: { status: RoomStatus.RESERVED } });
      return alloc;
    });

    await this.audit.log({
      userId: actor.id,
      action: 'ALLOCATE_FLAT',
      entity: 'FlatAllocation',
      entityId: allocation.id,
      newValues: { flatNumber: flat.flatNumber, bookingId: dto.bookingId, chargeAmount },
    });

    return allocation;
  }

  async checkInFlat(allocationId: string) {
    const alloc = await this.prisma.flatAllocation.findUnique({ where: { id: allocationId } });
    if (!alloc) throw new NotFoundException('Flat allocation not found');
    return this.prisma.$transaction(async (tx) => {
      await tx.flat.update({ where: { id: alloc.flatId }, data: { status: RoomStatus.OCCUPIED } });
      return tx.flatAllocation.update({
        where: { id: allocationId },
        data: { status: 'CHECKED_IN', checkInAt: new Date() },
      });
    });
  }

  async checkOutFlat(allocationId: string) {
    const alloc = await this.prisma.flatAllocation.findUnique({ where: { id: allocationId } });
    if (!alloc) throw new NotFoundException('Flat allocation not found');
    return this.prisma.$transaction(async (tx) => {
      await tx.flat.update({ where: { id: alloc.flatId }, data: { status: RoomStatus.AVAILABLE } });
      return tx.flatAllocation.update({
        where: { id: allocationId },
        data: { status: 'CHECKED_OUT', checkOutAt: new Date() },
      });
    });
  }
}

@Controller('accommodation')
@UseGuards(JwtAuthGuard, RbacGuard)
export class AccommodationController {
  constructor(private readonly accService: AccommodationService) {}

  @Get('rooms')
  @RequirePermissions('rooms.manage')
  rooms() {
    return this.accService.getRooms();
  }

  @Patch('rooms/:id/status')
  @RequirePermissions('rooms.manage')
  updateRoomStatus(@Param('id') id: string, @Body() body: { status: RoomStatus }) {
    return this.accService.updateRoomStatus(id, body.status);
  }

  @Post('rooms/allocate')
  @RequirePermissions('rooms.manage')
  allocateRoom(@Body() dto: AllocateRoomDto, @CurrentUser() actor: AuthUser) {
    return this.accService.allocateRoom(dto, actor);
  }

  @Post('rooms/allocations/:id/checkin')
  @RequirePermissions('rooms.manage')
  checkInRoom(@Param('id') id: string) {
    return this.accService.checkInRoom(id);
  }

  @Post('rooms/allocations/:id/checkout')
  @RequirePermissions('rooms.manage')
  checkOutRoom(@Param('id') id: string) {
    return this.accService.checkOutRoom(id);
  }

  @Get('flats')
  @RequirePermissions('rooms.manage')
  flats() {
    return this.accService.getFlats();
  }

  @Patch('flats/:id/status')
  @RequirePermissions('rooms.manage')
  updateFlatStatus(@Param('id') id: string, @Body() body: { status: RoomStatus }) {
    return this.accService.updateFlatStatus(id, body.status);
  }

  @Post('flats/allocate')
  @RequirePermissions('rooms.manage')
  allocateFlat(@Body() dto: AllocateFlatDto, @CurrentUser() actor: AuthUser) {
    return this.accService.allocateFlat(dto, actor);
  }

  @Post('flats/allocations/:id/checkin')
  @RequirePermissions('rooms.manage')
  checkInFlat(@Param('id') id: string) {
    return this.accService.checkInFlat(id);
  }

  @Post('flats/allocations/:id/checkout')
  @RequirePermissions('rooms.manage')
  checkOutFlat(@Param('id') id: string) {
    return this.accService.checkOutFlat(id);
  }
}

@Module({
  providers: [AccommodationService],
  controllers: [AccommodationController],
  exports: [AccommodationService],
})
export class AccommodationModule {}
