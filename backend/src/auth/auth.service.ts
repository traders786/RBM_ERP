import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.module.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 15;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async login(identifier: string, password: string, ipAddress?: string, userAgent?: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: identifier.toLowerCase() }, { username: identifier }],
        deletedAt: null,
      },
      include: {
        role: {
          include: {
            rolePermissions: {
              where: { granted: true },
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!user) {
      await this.prisma.loginHistory.create({
        data: { email: identifier, success: false, ipAddress, userAgent, reason: 'User not found' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isActive) {
      await this.prisma.loginHistory.create({
        data: { userId: user.id, email: user.email, success: false, ipAddress, userAgent, reason: 'Account disabled' },
      });
      throw new ForbiddenException('Account is disabled. Contact Super Admin.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.prisma.loginHistory.create({
        data: { userId: user.id, email: user.email, success: false, ipAddress, userAgent, reason: 'Account locked' },
      });
      throw new ForbiddenException('Account temporarily locked due to multiple failed login attempts. Try again later.');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      const attempts = user.failedLoginAttempts + 1;
      const lockedUntil =
        attempts >= MAX_FAILED_ATTEMPTS
          ? new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000)
          : null;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: attempts >= MAX_FAILED_ATTEMPTS ? 0 : attempts,
          lockedUntil,
        },
      });

      await this.prisma.loginHistory.create({
        data: { userId: user.id, email: user.email, success: false, ipAddress, userAgent, reason: 'Invalid password' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    await this.prisma.loginHistory.create({
      data: { userId: user.id, email: user.email, success: true, ipAddress, userAgent },
    });

    const tokens = await this.issueTokens(user.id, user.email, user.role.code, ipAddress, userAgent);

    await this.audit.log({
      userId: user.id,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      ipAddress,
    });

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        phone: user.phone,
        roleCode: user.role.code,
        roleName: user.role.name,
        permissions: user.role.rolePermissions.map((rp) => rp.permission.code),
      },
    };
  }

  private async issueTokens(
    userId: string,
    email: string,
    roleCode: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const payload = { sub: userId, email, roleCode };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET') || 'rbm-access-secret',
      expiresIn: (this.config.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m') as any,
    });

    const sessionId = uuidv4();
    const rawRefresh = `${sessionId}.${uuidv4()}`;
    const refreshTokenHash = await bcrypt.hash(rawRefresh, 10);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId,
        refreshTokenHash,
        ipAddress,
        userAgent,
        expiresAt,
      },
    });

    return { accessToken, refreshToken: rawRefresh };
  }

  async refresh(refreshToken: string, ipAddress?: string, userAgent?: string) {
    const [sessionId] = refreshToken.split('.');
    if (!sessionId) throw new UnauthorizedException('Invalid refresh token');

    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
      include: { user: { include: { role: true } } },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Session expired or revoked');
    }

    const matches = await bcrypt.compare(refreshToken, session.refreshTokenHash);
    if (!matches) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(session.user.id, session.user.email, session.user.role.code, ipAddress, userAgent);
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      const [sessionId] = refreshToken.split('.');
      if (sessionId) {
        await this.prisma.userSession.updateMany({
          where: { id: sessionId, userId },
          data: { revokedAt: new Date() },
        });
      }
    } else {
      await this.prisma.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { message: 'Logged out successfully' };
  }

  async requestPasswordReset(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) {
      return { message: 'If an account exists, a reset token has been generated.' };
    }
    const token = uuidv4();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetToken: token,
        passwordResetExpiry: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    return {
      message: 'Password reset token generated.',
      // Returned in dev mode for testing; in production send via email/WhatsApp
      resetToken: process.env.NODE_ENV !== 'production' ? token : undefined,
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        passwordResetToken: token,
        passwordResetExpiry: { gt: new Date() },
      },
    });
    if (!user) {
      throw new BadRequestException('Invalid or expired password reset token');
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordResetToken: null,
        passwordResetExpiry: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    return { message: 'Password has been reset successfully' };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) throw new BadRequestException('Current password is incorrect');
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    return { message: 'Password updated successfully' };
  }

  async getLoginHistory(userId?: string) {
    return this.prisma.loginHistory.findMany({
      where: userId ? { userId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
