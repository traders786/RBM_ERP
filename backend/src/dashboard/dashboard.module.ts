import { Body, Controller, Get, Injectable, Module, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { addMoney } from '../common/utils/money.util.js';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getSummary(startDate?: string, endDate?: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const start = startDate ? new Date(startDate) : startOfMonth;
    const end = endDate ? new Date(endDate) : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

    const [
      allBookings,
      todaysEvents,
      upcomingEvents,
      payments,
      rooms,
      flats,
      sections,
      customersCount,
      enquiriesCount,
    ] = await Promise.all([
      this.prisma.booking.findMany({
        where: { deletedAt: null, status: { not: BookingStatus.CANCELLED } },
        include: { package: true },
      }),
      this.prisma.booking.findMany({
        where: {
          deletedAt: null,
          status: { not: BookingStatus.CANCELLED },
          eventStartDate: { gte: todayStart, lte: todayEnd },
        },
        include: { customer: true, package: true },
      }),
      this.prisma.booking.findMany({
        where: {
          deletedAt: null,
          status: { not: BookingStatus.CANCELLED },
          eventStartDate: { gt: todayEnd },
        },
        include: { customer: true, package: true },
        orderBy: { eventStartDate: 'asc' },
        take: 10,
      }),
      this.prisma.payment.findMany({
        where: { isRefund: false },
        orderBy: { paymentDate: 'asc' },
      }),
      this.prisma.room.findMany(),
      this.prisma.flat.findMany(),
      this.prisma.venueSection.findMany(),
      this.prisma.customer.count({ where: { deletedAt: null } }),
      this.prisma.booking.count({ where: { deletedAt: null, status: BookingStatus.ENQUIRY } }),
    ]);

    let totalRevenue = '0.00';
    let monthlyRevenue = '0.00';
    let outstandingPayments = '0.00';
    let advanceCollections = '0.00';

    for (const b of allBookings) {
      outstandingPayments = addMoney(outstandingPayments, b.balanceAmount.toString());
    }

    const monthlyTrendMap: Record<string, number> = {};
    for (const p of payments) {
      const amt = p.amount.toString();
      totalRevenue = addMoney(totalRevenue, amt);
      if (p.paymentDate >= start && p.paymentDate <= end) {
        monthlyRevenue = addMoney(monthlyRevenue, amt);
      }
      if (p.paymentType === 'ADVANCE') {
        advanceCollections = addMoney(advanceCollections, amt);
      }
      const key = p.paymentDate.toISOString().slice(0, 7);
      monthlyTrendMap[key] = (monthlyTrendMap[key] || 0) + Number(amt);
    }

    const packageSalesMap: Record<string, { name: string; count: number; revenue: number }> = {};
    const eventTypeMap: Record<string, number> = {};
    for (const b of allBookings) {
      const pkgName = b.package?.name || 'Custom';
      if (!packageSalesMap[pkgName]) {
        packageSalesMap[pkgName] = { name: pkgName, count: 0, revenue: 0 };
      }
      packageSalesMap[pkgName].count += 1;
      packageSalesMap[pkgName].revenue += Number(b.totalAmount);

      eventTypeMap[b.eventType] = (eventTypeMap[b.eventType] || 0) + 1;
    }

    const confirmedCount = allBookings.filter((b) => b.status !== BookingStatus.ENQUIRY).length;
    const conversionRate = allBookings.length > 0 ? Math.round((confirmedCount / allBookings.length) * 100) : 0;

    return {
      kpis: {
        totalBookings: allBookings.length,
        todaysEventsCount: todaysEvents.length,
        upcomingEventsCount: upcomingEvents.length,
        monthlyBookings: allBookings.filter((b) => b.eventStartDate >= start && b.eventStartDate <= end).length,
        totalRevenue,
        monthlyRevenue,
        outstandingPayments,
        advanceCollections,
        availableRooms: rooms.filter((r) => r.status === 'AVAILABLE').length,
        totalRooms: rooms.length,
        availableFlats: flats.filter((f) => f.status === 'AVAILABLE').length,
        totalFlats: flats.length,
        availableSections: sections.filter((s) => !s.isUnderMaintenance && s.isActive).length,
        customersCount,
        enquiriesCount,
        conversionRate,
      },
      todaysEvents,
      upcomingEvents,
      charts: {
        monthlyRevenueTrend: Object.entries(monthlyTrendMap).map(([month, revenue]) => ({ month, revenue })),
        packageSales: Object.values(packageSalesMap),
        eventCategories: Object.entries(eventTypeMap).map(([name, value]) => ({ name, value })),
      },
    };
  }

  // WhatsApp Business Cloud API
  async sendWhatsappTemplate(data: {
    recipient: string;
    templateName: string;
    variables?: string[];
    previewText?: string;
  }) {
    const phoneId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');
    const token = this.config.get<string>('WHATSAPP_ACCESS_TOKEN');
    const apiUrl = this.config.get<string>('WHATSAPP_API_URL') || 'https://graph.facebook.com/v20.0';

    let status = 'SIMULATED_SENT';
    let providerId: string | undefined;
    let errorMessage: string | undefined;

    if (phoneId && token) {
      try {
        const response = await fetch(`${apiUrl}/${phoneId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: data.recipient.replace(/[^0-9]/g, ''),
            type: 'template',
            template: {
              name: data.templateName,
              language: { code: 'en' },
              components: data.variables?.length
                ? [{ type: 'body', parameters: data.variables.map((v) => ({ type: 'text', text: v })) }]
                : [],
            },
          }),
        });
        const json: any = await response.json();
        if (response.ok) {
          status = 'SENT';
          providerId = json.messages?.[0]?.id;
        } else {
          status = 'FAILED';
          errorMessage = json.error?.message || 'WhatsApp API error';
        }
      } catch (e: any) {
        status = 'FAILED';
        errorMessage = e.message;
      }
    }

    return this.prisma.whatsappLog.create({
      data: {
        recipient: data.recipient,
        templateName: data.templateName,
        payload: { variables: data.variables, previewText: data.previewText },
        status,
        providerId,
        errorMessage,
      },
    });
  }

  getWhatsappLogs() {
    return this.prisma.whatsappLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  }

  getNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { OR: [{ userId }, { userId: null }] },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  markNotificationRead(id: string) {
    return this.prisma.notification.update({ where: { id }, data: { isRead: true } });
  }

  getSettings() {
    return this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
  }

  updateSetting(key: string, value: string) {
    return this.prisma.systemSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }
}

@Controller('dashboard')
@UseGuards(JwtAuthGuard, RbacGuard)
export class DashboardController {
  constructor(private readonly dash: DashboardService) {}

  @Get('summary')
  summary(@Query('startDate') startDate?: string, @Query('endDate') endDate?: string) {
    return this.dash.getSummary(startDate, endDate);
  }

  @Post('whatsapp/send')
  @RequirePermissions('whatsapp.send')
  sendWhatsapp(@Body() body: any) {
    return this.dash.sendWhatsappTemplate(body);
  }

  @Get('whatsapp/logs')
  @RequirePermissions('whatsapp.send')
  whatsappLogs() {
    return this.dash.getWhatsappLogs();
  }

  @Get('notifications')
  notifications(@CurrentUser() user: AuthUser) {
    return this.dash.getNotifications(user.id);
  }

  @Patch('notifications/:id/read')
  markRead(@Param('id') id: string) {
    return this.dash.markNotificationRead(id);
  }

  @Get('settings')
  settings() {
    return this.dash.getSettings();
  }

  @Patch('settings/:key')
  @RequirePermissions('settings.manage')
  updateSetting(@Param('key') key: string, @Body() body: { value: string }) {
    return this.dash.updateSetting(key, body.value);
  }
}

@Module({
  providers: [DashboardService],
  controllers: [DashboardController],
  exports: [DashboardService],
})
export class DashboardModule {}
