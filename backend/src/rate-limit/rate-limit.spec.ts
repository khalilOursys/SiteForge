import { emailOf, normalizeIp } from './rate-limit';
import type { AuthRequest } from '../auth/auth.types';
import { RateLimitStore } from './rate-limit.store';

describe('normalizeIp', () => {
  it('keeps IPv4 and unwraps IPv4-mapped IPv6', () => {
    expect(normalizeIp('203.0.113.7')).toBe('203.0.113.7');
    expect(normalizeIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('cuts IPv6 to its /64 prefix, compressed or not', () => {
    expect(normalizeIp('2001:db8:0:1::42')).toBe('2001:db8:0:1::/64');
    expect(normalizeIp('2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0:1::/64');
    expect(normalizeIp('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(normalizeIp('::1')).toBe('0:0:0:0::/64');
  });

  it('handles a missing IP', () => {
    expect(normalizeIp(undefined)).toBe('unknown');
  });
});

describe('emailOf', () => {
  it('normalizes the body email like the DTOs, and ignores non-strings', () => {
    expect(emailOf({ body: { email: '  Jean@Exemple.FR ' } } as AuthRequest)).toBe(
      'jean@exemple.fr',
    );
    expect(emailOf({ body: { email: 42 } } as unknown as AuthRequest)).toBe('');
    expect(emailOf({} as AuthRequest)).toBe('');
  });
});

describe('RateLimitStore', () => {
  it('allows `limit` hits per window, then refuses until the window resets', () => {
    const store = new RateLimitStore();
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(store.hit('k', 3, 60_000, t0).allowed).toBe(true);
    const refused = store.hit('k', 3, 60_000, t0 + 15_000);
    expect(refused).toEqual({ allowed: false, retryAfterSeconds: 45 });
    expect(store.hit('other', 3, 60_000, t0 + 15_000).allowed).toBe(true);
    expect(store.hit('k', 3, 60_000, t0 + 60_000).allowed).toBe(true);
  });
});
