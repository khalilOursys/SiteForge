import { Injectable } from '@nestjs/common';

interface Window {
  count: number;
  resetAt: number;
}

export interface HitResult {
  allowed: boolean;
  /** Seconds until the window resets (for Retry-After). */
  retryAfterSeconds: number;
}

/** Expired windows are swept once every this many hits, so the map can't grow without bound. */
const SWEEP_EVERY = 1000;

/**
 * Fixed-window counters in memory. Enough for one API process on one VPS; several instances would
 * need a shared store (Redis or PostgreSQL). One store per Nest app, so each test app starts empty.
 */
@Injectable()
export class RateLimitStore {
  private readonly windows = new Map<string, Window>();
  private hits = 0;

  /** Counts one request on `key` and says whether it stays within `limit` per `windowMs`. */
  hit(key: string, limit: number, windowMs: number, now = Date.now()): HitResult {
    if (++this.hits % SWEEP_EVERY === 0) this.sweep(now);

    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + windowMs };
      this.windows.set(key, window);
    }
    window.count++;
    return {
      allowed: window.count <= limit,
      retryAfterSeconds: Math.max(1, Math.ceil((window.resetAt - now) / 1000)),
    };
  }

  private sweep(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
  }
}
