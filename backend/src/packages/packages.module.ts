import {
  BadRequestException,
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
  UseGuards,
} from '@nestjs/common';
import { PackageCode } from '@prisma/client';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';

export class UpdatePackageDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  tagline?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  basePrice?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  includedRoomsCount?: number;

  @IsOptional()
  @IsBoolean()
  includesUpperHall?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AddPackageItemDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  category?: string;
}

@Injectable()
export class PackagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  findAll() {
    return this.prisma.package.findMany({
      include: {
        inclusions: { orderBy: { sortOrder: 'asc' } },
        exclusions: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: { displayOrder: 'asc' },
    });
  }

  async findOne(id: string) {
    const pkg = await this.prisma.package.findUnique({
      where: { id },
      include: {
        inclusions: { orderBy: { sortOrder: 'asc' } },
        exclusions: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!pkg) throw new NotFoundException('Package not found');
    return pkg;
  }

  async update(id: string, dto: UpdatePackageDto, actor: AuthUser) {
    const existing = await this.prisma.package.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Package not found');

    if (
      existing.code === PackageCode.RBM_ROYAL_CELEBRATION &&
      dto.includesUpperHall === true
    ) {
      throw new BadRequestException(
        'Business Rule Violation: The Upper Banquet Hall must NOT be included in RBM Royal Celebration.',
      );
    }

    const updated = await this.prisma.package.update({
      where: { id },
      data: {
        name: dto.name,
        tagline: dto.tagline,
        description: dto.description,
        basePrice: dto.basePrice,
        includedRoomsCount: dto.includedRoomsCount ?? existing.includedRoomsCount,
        includesUpperHall:
          existing.code === PackageCode.RBM_ROYAL_CELEBRATION
            ? false
            : dto.includesUpperHall,
        isActive: dto.isActive,
      },
      include: { inclusions: true, exclusions: true },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'UPDATE_PACKAGE',
      entity: 'Package',
      entityId: id,
      oldValues: { basePrice: existing.basePrice, includesUpperHall: existing.includesUpperHall },
      newValues: { basePrice: updated.basePrice, includesUpperHall: updated.includesUpperHall },
    });

    return updated;
  }

  async addInclusion(packageId: string, dto: AddPackageItemDto) {
    return this.prisma.packageInclusion.create({
      data: {
        packageId,
        title: dto.title,
        description: dto.description,
        category: dto.category || 'VENUE',
      },
    });
  }

  async removeInclusion(inclusionId: string) {
    await this.prisma.packageInclusion.delete({ where: { id: inclusionId } });
    return { message: 'Inclusion removed' };
  }

  async addExclusion(packageId: string, dto: AddPackageItemDto) {
    return this.prisma.packageExclusion.create({
      data: {
        packageId,
        title: dto.title,
        description: dto.description,
      },
    });
  }

  async removeExclusion(exclusionId: string) {
    await this.prisma.packageExclusion.delete({ where: { id: exclusionId } });
    return { message: 'Exclusion removed' };
  }
}

@Controller('packages')
@UseGuards(JwtAuthGuard, RbacGuard)
export class PackagesController {
  constructor(private readonly packagesService: PackagesService) {}

  @Get()
  findAll() {
    return this.packagesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.packagesService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('packages.manage')
  update(@Param('id') id: string, @Body() dto: UpdatePackageDto, @CurrentUser() actor: AuthUser) {
    return this.packagesService.update(id, dto, actor);
  }

  @Post(':id/inclusions')
  @RequirePermissions('packages.manage')
  addInclusion(@Param('id') id: string, @Body() dto: AddPackageItemDto) {
    return this.packagesService.addInclusion(id, dto);
  }

  @Delete('inclusions/:inclusionId')
  @RequirePermissions('packages.manage')
  removeInclusion(@Param('inclusionId') inclusionId: string) {
    return this.packagesService.removeInclusion(inclusionId);
  }

  @Post(':id/exclusions')
  @RequirePermissions('packages.manage')
  addExclusion(@Param('id') id: string, @Body() dto: AddPackageItemDto) {
    return this.packagesService.addExclusion(id, dto);
  }

  @Delete('exclusions/:exclusionId')
  @RequirePermissions('packages.manage')
  removeExclusion(@Param('exclusionId') exclusionId: string) {
    return this.packagesService.removeExclusion(exclusionId);
  }
}

@Module({
  providers: [PackagesService],
  controllers: [PackagesController],
  exports: [PackagesService],
})
export class PackagesModule {}
