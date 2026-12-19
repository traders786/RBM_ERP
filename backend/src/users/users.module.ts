import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { RoleCode } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions, Roles } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';

export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  username!: string;

  @IsString()
  fullName!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsEnum(RoleCode)
  roleCode!: RoleCode;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsEnum(RoleCode)
  roleCode?: RoleCode;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll() {
    return this.prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    if (dto.roleCode === RoleCode.SUPER_ADMIN && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Only Super Admin can create Super Admin accounts');
    }

    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email: dto.email.toLowerCase() }, { username: dto.username }] },
    });
    if (existing) {
      throw new BadRequestException('Email or username already exists');
    }

    const role = await this.prisma.role.findUnique({ where: { code: dto.roleCode } });
    if (!role) throw new BadRequestException('Invalid role');

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const created = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        username: dto.username,
        fullName: dto.fullName,
        phone: dto.phone,
        passwordHash,
        roleId: role.id,
      },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        phone: true,
        isActive: true,
        role: { select: { code: true, name: true } },
      },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'CREATE_USER',
      entity: 'User',
      entityId: created.id,
      newValues: created,
    });

    return created;
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!existing || existing.deletedAt) throw new NotFoundException('User not found');

    if (existing.role.code === RoleCode.SUPER_ADMIN && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot modify Super Admin account');
    }

    let roleId = existing.roleId;
    if (dto.roleCode) {
      if (dto.roleCode === RoleCode.SUPER_ADMIN && actor.roleCode !== RoleCode.SUPER_ADMIN) {
        throw new ForbiddenException('Only Super Admin can assign Super Admin role');
      }
      const role = await this.prisma.role.findUnique({ where: { code: dto.roleCode } });
      if (!role) throw new BadRequestException('Invalid role');
      roleId = role.id;
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        fullName: dto.fullName,
        phone: dto.phone,
        isActive: dto.isActive,
        roleId,
      },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        phone: true,
        isActive: true,
        role: { select: { code: true, name: true } },
      },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'UPDATE_USER',
      entity: 'User',
      entityId: id,
      oldValues: { fullName: existing.fullName, isActive: existing.isActive, role: existing.role.code },
      newValues: updated,
    });

    return updated;
  }

  async softDelete(id: string, actor: AuthUser) {
    const existing = await this.prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!existing) throw new NotFoundException('User not found');
    if (existing.id === actor.id) throw new BadRequestException('Cannot delete your own account');
    if (existing.role.code === RoleCode.SUPER_ADMIN && actor.roleCode !== RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot delete Super Admin');
    }

    await this.prisma.user.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'DELETE_USER',
      entity: 'User',
      entityId: id,
    });

    return { message: 'User deactivated' };
  }

  async getRolesWithPermissions() {
    const roles = await this.prisma.role.findMany({
      include: {
        rolePermissions: {
          include: { permission: true },
        },
      },
      orderBy: { code: 'asc' },
    });
    const permissions = await this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
    return { roles, permissions };
  }

  async updateRolePermission(roleId: string, permissionId: string, granted: boolean, actor: AuthUser) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.code === RoleCode.SUPER_ADMIN) {
      throw new ForbiddenException('Super Admin permissions cannot be restricted');
    }

    const updated = await this.prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId, permissionId } },
      update: { granted },
      create: { roleId, permissionId, granted },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'UPDATE_ROLE_PERMISSION',
      entity: 'RolePermission',
      entityId: updated.id,
      newValues: { roleCode: role.code, permissionId, granted },
    });

    return updated;
  }

  async getAuditLogs() {
    return this.prisma.auditLog.findMany({
      include: { user: { select: { fullName: true, email: true, role: { select: { code: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}

@Controller('users')
@UseGuards(JwtAuthGuard, RbacGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions('users.manage')
  findAll() {
    return this.usersService.findAll();
  }

  @Post()
  @RequirePermissions('users.manage')
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.usersService.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('users.manage')
  update(@Param('id') id: string, @Body() dto: UpdateUserDto, @CurrentUser() actor: AuthUser) {
    return this.usersService.update(id, dto, actor);
  }

  @Delete(':id')
  @Roles(RoleCode.SUPER_ADMIN)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.usersService.softDelete(id, actor);
  }

  @Get('roles-permissions')
  @RequirePermissions('roles.manage')
  rolesPermissions() {
    return this.usersService.getRolesWithPermissions();
  }

  @Patch('roles/:roleId/permissions/:permissionId')
  @Roles(RoleCode.SUPER_ADMIN)
  togglePermission(
    @Param('roleId') roleId: string,
    @Param('permissionId') permissionId: string,
    @Body() body: { granted: boolean },
    @CurrentUser() actor: AuthUser,
  ) {
    return this.usersService.updateRolePermission(roleId, permissionId, body.granted, actor);
  }

  @Get('audit-logs')
  @RequirePermissions('audit.view')
  auditLogs() {
    return this.usersService.getAuditLogs();
  }
}

@Module({
  providers: [UsersService],
  controllers: [UsersController],
  exports: [UsersService],
})
export class UsersModule {}
