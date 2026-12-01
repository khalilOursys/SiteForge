import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { AuthRequest } from '../auth/auth.types';
import {
  RATE_LIMIT_GROUP_KEY,
  RATE_LIMIT_MESSAGES,
  RATE_LIMIT_RULES,
  RateLimitGroup,
} from './rate-limit';
import { RateLimitStore } from './rate-limit.store';

/**
 * Global guard (APP_GUARD, registered after AuthGuard so `request.client` is known). Routes without
 * `@RateLimit()` pass through. Over the limit: 429 with a French message and a Retry-After header.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly store: RateLimitStore,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const group = this.reflector.getAllAndOverride<RateLimitGroup | undefined>(
      RATE_LIMIT_GROUP_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!group) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<AuthRequest>();
    let retryAfterSeconds = 0;
    // Every rule counts the request, even when an earlier one already refuses it.
    for (const rule of RATE_LIMIT_RULES[group]) {
      const result = this.store.hit(`${rule.name}:${rule.tracker(req)}`, rule.limit, rule.windowMs);
      if (!result.allowed) {
        retryAfterSeconds = Math.max(retryAfterSeconds, result.retryAfterSeconds);
      }
    }
    if (retryAfterSeconds === 0) return true;

    http.getResponse<Response>().setHeader('Retry-After', String(retryAfterSeconds));
    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        message: RATE_LIMIT_MESSAGES[group],
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
