import { Module } from '@nestjs/common';
import { AdminAuditService } from './admin-audit.service';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminBootstrapService } from './admin-bootstrap.service';
import { AdminSessionsService } from './admin-sessions.service';

/**
 * The platform admin panel's API (step 40, T075), under /api/admin. The global
 * `AdminSessionGuard` is registered in AppModule, between AuthGuard and RateLimitGuard.
 */
@Module({
  controllers: [AdminAuthController],
  providers: [AdminAuthService, AdminSessionsService, AdminAuditService, AdminBootstrapService],
  exports: [AdminSessionsService, AdminAuditService],
})
export class AdminModule {}
