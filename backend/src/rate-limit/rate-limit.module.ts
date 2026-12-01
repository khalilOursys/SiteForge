import { Module } from '@nestjs/common';
import { RateLimitStore } from './rate-limit.store';

/** Provides the counter store. The global RateLimitGuard is registered in AppModule, after AuthGuard. */
@Module({
  providers: [RateLimitStore],
  exports: [RateLimitStore],
})
export class RateLimitModule {}
