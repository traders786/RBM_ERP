import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { VenueModule } from './venue/venue.module.js';
import { PackagesModule } from './packages/packages.module.js';
import { PricingModule } from './pricing/pricing.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { QuotationsModule } from './quotations/quotations.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { AccommodationModule } from './accommodation/accommodation.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
    PrismaModule,
    AuditModule,
    AuthModule,
    UsersModule,
    VenueModule,
    PackagesModule,
    PricingModule,
    CustomersModule,
    QuotationsModule,
    BookingsModule,
    PaymentsModule,
    AccommodationModule,
    OperationsModule,
    DocumentsModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
