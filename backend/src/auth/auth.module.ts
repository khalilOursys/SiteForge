import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionsService } from './sessions.service';

/** The global AuthGuard is registered in AppModule, before the RateLimitGuard it must precede. */
@Module({
  controllers: [AuthController],
  providers: [AuthService, SessionsService],
  // AuthService: the admin panel's account restore (step 40).
  exports: [SessionsService, AuthService],
})
export class AuthModule {}
