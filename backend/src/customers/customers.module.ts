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
  Query,
  UseGuards,
} from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions, Roles } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { RoleCode } from '@prisma/client';

export class CreateCustomerDto {
  @IsString()
  fullName!: string;

  @IsString()
  mobile!: string;

  @IsOptional()
  @IsString()
  alternateMobile?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  idProofType?: string;

  @IsOptional()
  @IsString()
  idProofNumber?: string;

  @IsOptional()
  @IsString()
  whatsappNumber?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateCustomerDto extends CreateCustomerDto {}

export class CreateFollowupDto {
  @IsOptional()
  @IsString()
  bookingId?: string;

  @IsString()
  followupDate!: string;

  @IsOptional()
  @IsString()
  channel?: string;

  @IsString()
  notes!: string;
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(search?: string) {
    return this.prisma.customer.findMany({
      where: {
        deletedAt: null,
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { mobile: { contains: search } },
                { customerCode: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        _count: { select: { bookings: true, quotations: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        bookings: { orderBy: { createdAt: 'desc' }, include: { package: true } },
        quotations: { orderBy: { createdAt: 'desc' }, include: { package: true } },
        payments: { orderBy: { paymentDate: 'desc' }, include: { receipt: true } },
        followups: { orderBy: { followupDate: 'desc' } },
      },
    });
    if (!customer || customer.deletedAt) throw new NotFoundException('Customer not found');
    return customer;
  }

  async create(dto: CreateCustomerDto, actor: AuthUser) {
    const normalizedMobile = dto.mobile.replace(/\s+/g, '');
    const duplicate = await this.prisma.customer.findUnique({
      where: { mobile: normalizedMobile },
    });
    if (duplicate) {
      throw new BadRequestException(
        `A customer with mobile ${normalizedMobile} already exists (${duplicate.customerCode} - ${duplicate.fullName}).`,
      );
    }

    const count = await this.prisma.customer.count();
    const customerCode = `CUST-${String(count + 1).padStart(4, '0')}`;

    const created = await this.prisma.customer.create({
      data: {
        ...dto,
        mobile: normalizedMobile,
        whatsappNumber: dto.whatsappNumber || normalizedMobile,
        customerCode,
      },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'CREATE_CUSTOMER',
      entity: 'Customer',
      entityId: created.id,
      newValues: created,
    });

    return created;
  }

  async update(id: string, dto: Partial<UpdateCustomerDto>, actor: AuthUser) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Customer not found');

    if (dto.mobile && dto.mobile !== existing.mobile) {
      const dup = await this.prisma.customer.findUnique({ where: { mobile: dto.mobile } });
      if (dup && dup.id !== id) {
        throw new BadRequestException('Another customer already uses this mobile number');
      }
    }

    const updated = await this.prisma.customer.update({
      where: { id },
      data: dto,
    });

    await this.audit.log({
      userId: actor.id,
      action: 'UPDATE_CUSTOMER',
      entity: 'Customer',
      entityId: id,
      newValues: dto,
    });

    return updated;
  }

  async mergeCustomers(primaryId: string, duplicateId: string, actor: AuthUser) {
    if (primaryId === duplicateId) throw new BadRequestException('Cannot merge a customer with itself');
    const [primary, duplicate] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: primaryId } }),
      this.prisma.customer.findUnique({ where: { id: duplicateId } }),
    ]);
    if (!primary || !duplicate) throw new NotFoundException('Customer not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.booking.updateMany({ where: { customerId: duplicateId }, data: { customerId: primaryId } });
      await tx.quotation.updateMany({ where: { customerId: duplicateId }, data: { customerId: primaryId } });
      await tx.payment.updateMany({ where: { customerId: duplicateId }, data: { customerId: primaryId } });
      await tx.customerFollowup.updateMany({ where: { customerId: duplicateId }, data: { customerId: primaryId } });
      await tx.customer.update({
        where: { id: duplicateId },
        data: { deletedAt: new Date(), mobile: `${duplicate.mobile}-merged-${Date.now()}` },
      });
    });

    await this.audit.log({
      userId: actor.id,
      action: 'MERGE_CUSTOMERS',
      entity: 'Customer',
      entityId: primaryId,
      newValues: { mergedDuplicateId: duplicateId },
    });

    return this.findOne(primaryId);
  }

  async addFollowup(customerId: string, dto: CreateFollowupDto) {
    return this.prisma.customerFollowup.create({
      data: {
        customerId,
        bookingId: dto.bookingId,
        followupDate: new Date(dto.followupDate),
        channel: dto.channel || 'PHONE',
        notes: dto.notes,
      },
    });
  }

  async updateFollowupStatus(followupId: string, status: string) {
    return this.prisma.customerFollowup.update({
      where: { id: followupId },
      data: { status },
    });
  }
}

@Controller('customers')
@UseGuards(JwtAuthGuard, RbacGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermissions('customers.view')
  findAll(@Query('search') search?: string) {
    return this.customersService.findAll(search);
  }

  @Get(':id')
  @RequirePermissions('customers.view')
  findOne(@Param('id') id: string) {
    return this.customersService.findOne(id);
  }

  @Post()
  @RequirePermissions('customers.manage')
  create(@Body() dto: CreateCustomerDto, @CurrentUser() actor: AuthUser) {
    return this.customersService.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('customers.manage')
  update(@Param('id') id: string, @Body() dto: Partial<UpdateCustomerDto>, @CurrentUser() actor: AuthUser) {
    return this.customersService.update(id, dto, actor);
  }

  @Post('merge')
  @Roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)
  merge(@Body() body: { primaryId: string; duplicateId: string }, @CurrentUser() actor: AuthUser) {
    return this.customersService.mergeCustomers(body.primaryId, body.duplicateId, actor);
  }

  @Post(':id/followups')
  @RequirePermissions('customers.manage')
  addFollowup(@Param('id') id: string, @Body() dto: CreateFollowupDto) {
    return this.customersService.addFollowup(id, dto);
  }

  @Patch('followups/:followupId')
  @RequirePermissions('customers.manage')
  updateFollowup(@Param('followupId') followupId: string, @Body() body: { status: string }) {
    return this.customersService.updateFollowupStatus(followupId, body.status);
  }
}

@Module({
  providers: [CustomersService],
  controllers: [CustomersController],
  exports: [CustomersService],
})
export class CustomersModule {}
