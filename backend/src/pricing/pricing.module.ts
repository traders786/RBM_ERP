import {
  Body,
  Controller,
  Delete,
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
import { IsBoolean, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';

export class CreatePricingItemDto {
  @IsString()
  code!: string;

  @IsString()
  serviceName!: string;

  @IsString()
  category!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  @Min(0)
  price!: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  applicableTaxPct?: number;

  @IsOptional()
  @IsString()
  packageInclusion?: string;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
}

export class UpdatePricingItemDto {
  @IsOptional()
  @IsString()
  serviceName?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  applicableTaxPct?: number;

  @IsOptional()
  @IsString()
  packageInclusion?: string;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  findAll(includeInactive = false, category?: string) {
    return this.prisma.pricingCatalogue.findMany({
      where: {
        deletedAt: null,
        ...(includeInactive ? {} : { isActive: true }),
        ...(category ? { category } : {}),
      },
      orderBy: [{ category: 'asc' }, { serviceName: 'asc' }],
    });
  }

  async create(dto: CreatePricingItemDto, actor: AuthUser) {
    const item = await this.prisma.pricingCatalogue.create({
      data: {
        code: dto.code.toUpperCase(),
        serviceName: dto.serviceName,
        category: dto.category.toUpperCase(),
        description: dto.description,
        price: dto.price,
        unit: dto.unit || 'per event',
        applicableTaxPct: dto.applicableTaxPct ?? 0,
        packageInclusion: dto.packageInclusion,
        isAvailable: dto.isAvailable ?? true,
      },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'CREATE_PRICING_ITEM',
      entity: 'PricingCatalogue',
      entityId: item.id,
      newValues: item,
    });

    return item;
  }

  async update(id: string, dto: UpdatePricingItemDto, actor: AuthUser) {
    const existing = await this.prisma.pricingCatalogue.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Catalogue item not found');

    const updated = await this.prisma.pricingCatalogue.update({
      where: { id },
      data: dto,
    });

    await this.audit.log({
      userId: actor.id,
      action: 'UPDATE_PRICING_ITEM',
      entity: 'PricingCatalogue',
      entityId: id,
      oldValues: { price: existing.price, isActive: existing.isActive },
      newValues: { price: updated.price, isActive: updated.isActive },
    });

    return updated;
  }

  async remove(id: string, actor: AuthUser) {
    await this.prisma.pricingCatalogue.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });
    await this.audit.log({
      userId: actor.id,
      action: 'DEACTIVATE_PRICING_ITEM',
      entity: 'PricingCatalogue',
      entityId: id,
    });
    return { message: 'Catalogue item deactivated' };
  }
}

@Controller('pricing')
@UseGuards(JwtAuthGuard, RbacGuard)
export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  @Get()
  findAll(
    @Query('includeInactive') includeInactive?: string,
    @Query('category') category?: string,
  ) {
    return this.pricingService.findAll(includeInactive === 'true', category);
  }

  @Post()
  @RequirePermissions('pricing.manage')
  create(@Body() dto: CreatePricingItemDto, @CurrentUser() actor: AuthUser) {
    return this.pricingService.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('pricing.manage')
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePricingItemDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.pricingService.update(id, dto, actor);
  }

  @Delete(':id')
  @RequirePermissions('pricing.manage')
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.pricingService.remove(id, actor);
  }
}

@Module({
  providers: [PricingService],
  controllers: [PricingController],
  exports: [PricingService],
})
export class PricingModule {}
