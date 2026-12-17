import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AccountModule } from './account/account.module';
import { AdminSessionGuard } from './admin/admin-session.guard';
import { AdminModule } from './admin/admin.module';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { ShopPaymentsWebhookModule } from './shop-payments/shop-payments-webhook.module';
import { ShopPaymentsModule } from './shop-payments/shop-payments.module';
import { ContactModule } from './contact/contact.module';
import { CustomersModule } from './customers/customers.module';
import { DeletionModule } from './deletion/deletion.module';
import { DomainsModule } from './domains/domains.module';
import { FilesModule } from './files/files.module';
import { GenerationModule } from './generation/generation.module';
import { HealthController } from './health/health.controller';
import { PlansModule } from './plans/plans.module';
import { PrismaModule } from './prisma/prisma.module';
import { DesignsModule } from './designs/designs.module';
import { PublishingModule } from './publishing/publishing.module';
import { RateLimitGuard } from './rate-limit/rate-limit.guard';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { SitesModule } from './sites/sites.module';

@Module({
  imports: [
    // Reads backend/.env: every backend script (npm -w backend, Jest) runs with backend/ as cwd.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    // Cron jobs: the daily purge of deleted sites and accounts (step 22).
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    RateLimitModule,
    SitesModule,
    FilesModule,
    PlansModule,
    ContactModule,
    GenerationModule,
    DomainsModule,
    CatalogueModule,
    ShopPaymentsModule,
    ShopPaymentsWebhookModule,
    CustomersModule,
    AccountModule,
    PublishingModule,
    DesignsModule,
    DeletionModule,
    AdminModule,
    BillingModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global guards run in this order: AuthGuard first, so the `generation` rate limit can key on
    // the logged-in client (request.client) rather than the IP. AdminSessionGuard (step 40) opens
    // the /api/admin routes with an admin session only, and sets request.admin for the limits.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: AdminSessionGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
