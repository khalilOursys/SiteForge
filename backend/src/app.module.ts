import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AccountModule } from './account/account.module';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { ContactModule } from './contact/contact.module';
import { DomainsModule } from './domains/domains.module';
import { FilesModule } from './files/files.module';
import { GenerationModule } from './generation/generation.module';
import { HealthController } from './health/health.controller';
import { PlansModule } from './plans/plans.module';
import { PrismaModule } from './prisma/prisma.module';
import { PublishingModule } from './publishing/publishing.module';
import { RateLimitGuard } from './rate-limit/rate-limit.guard';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { SitesModule } from './sites/sites.module';

@Module({
  imports: [
    // Reads backend/.env: every backend script (npm -w backend, Jest) runs with backend/ as cwd.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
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
    AccountModule,
    PublishingModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global guards run in this order: AuthGuard first, so the `generation` rate limit can key on
    // the logged-in client (request.client) rather than the IP.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
