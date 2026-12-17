import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module';
import { AuthModule } from '../auth/auth.module';
import { BillingCoreModule } from '../billing/billing-core.module';
import { BillingModule } from '../billing/billing.module';
import { DesignsModule } from '../designs/designs.module';
import { FilesModule } from '../files/files.module';
import { PlansModule } from '../plans/plans.module';
import { PublishingModule } from '../publishing/publishing.module';
import { SiteExportService } from '../site-export/site-export.service';
import { SitesModule } from '../sites/sites.module';
import { AdminActionsService } from './admin-actions.service';
import { AdminAuditService } from './admin-audit.service';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminBootstrapService } from './admin-bootstrap.service';
import { AdminReadService } from './admin-read.service';
import { AdminSessionsService } from './admin-sessions.service';
import { AdminPanelController } from './admin.controller';

/**
 * The platform admin panel's API (step 40, T075), under /api/admin. The global
 * `AdminSessionGuard` is registered in AppModule, between AuthGuard and RateLimitGuard. It reads
 * the existing tables and acts through the existing services (publishing, sites, auth, account).
 */
@Module({
  imports: [
    SitesModule,
    PublishingModule,
    AuthModule,
    AccountModule,
    BillingModule,
    // ExtraDesignsService: each site's extra AI designs on the client page (step 47).
    BillingCoreModule,
    // The site export (step 31): the draft plan, the design files, the stored pictures.
    PlansModule,
    DesignsModule,
    FilesModule,
  ],
  controllers: [AdminAuthController, AdminPanelController],
  providers: [
    AdminAuthService,
    AdminSessionsService,
    AdminAuditService,
    AdminBootstrapService,
    AdminReadService,
    AdminActionsService,
    SiteExportService,
  ],
  exports: [AdminSessionsService, AdminAuditService],
})
export class AdminModule {}
