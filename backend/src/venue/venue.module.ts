import {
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
import { IsBoolean, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';

export class UpdateSectionDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  capacity?: number;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isUnderMaintenance?: boolean;

  @IsOptional()
  @IsString()
  maintenanceNote?: string;
}

export class CreateFacilityDto {
  @IsString()
  name!: string;

  @IsString()
  code!: string;

  @IsOptional()
  @IsString()
  venueSectionId?: string;

  @IsString()
  category!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isComplimentary?: boolean;
}

@Injectable()
export class VenueService {
  constructor(private readonly prisma: PrismaService) {}

  findAllSections() {
    return this.prisma.venueSection.findMany({
      include: { facilities: true },
      orderBy: { code: 'asc' },
    });
  }

  async updateSection(id: string, dto: UpdateSectionDto) {
    const existing = await this.prisma.venueSection.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Venue section not found');
    return this.prisma.venueSection.update({ where: { id }, data: dto });
  }

  findAllFacilities() {
    return this.prisma.facility.findMany({
      include: { venueSection: true },
      orderBy: { name: 'asc' },
    });
  }

  createFacility(dto: CreateFacilityDto) {
    return this.prisma.facility.create({ data: dto });
  }

  async toggleFacility(id: string, isActive: boolean) {
    return this.prisma.facility.update({ where: { id }, data: { isActive } });
  }
}

@Controller('venue')
@UseGuards(JwtAuthGuard, RbacGuard)
export class VenueController {
  constructor(private readonly venueService: VenueService) {}

  @Get('sections')
  sections() {
    return this.venueService.findAllSections();
  }

  @Patch('sections/:id')
  @RequirePermissions('settings.manage')
  updateSection(@Param('id') id: string, @Body() dto: UpdateSectionDto) {
    return this.venueService.updateSection(id, dto);
  }

  @Get('facilities')
  facilities() {
    return this.venueService.findAllFacilities();
  }

  @Post('facilities')
  @RequirePermissions('settings.manage')
  createFacility(@Body() dto: CreateFacilityDto) {
    return this.venueService.createFacility(dto);
  }

  @Patch('facilities/:id/toggle')
  @RequirePermissions('settings.manage')
  toggleFacility(@Param('id') id: string, @Body() body: { isActive: boolean }) {
    return this.venueService.toggleFacility(id, body.isActive);
  }
}

@Module({
  providers: [VenueService],
  controllers: [VenueController],
  exports: [VenueService],
})
export class VenueModule {}
