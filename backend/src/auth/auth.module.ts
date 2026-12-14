import { Module } from '@nestjs/common';
import { BillingCoreModule } from '../billing/billing-core.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionsService } from './sessions.service';

/** The global AuthGuard is registered in AppModule, before the RateLimitGuard it must precede. */
@Module({
  // What deleting or restoring an account does to its subscriptions (step 45).
  imports: [BillingCoreModule],
  controllers: [AuthController],
  providers: [AuthService, SessionsService],
  // AuthService: the admin panel's account restore (step 40).
  exports: [SessionsService, AuthService],
})
export class AuthModule {}
