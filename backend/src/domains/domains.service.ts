import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DOMAIN_CACHE_TTL_MS,
  parseDomain,
  type DomainCheckResult,
  type DomainSimulation,
} from '@siteforge/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RdapService, type RdapLookup } from './rdap.service';

export const DOMAIN_MESSAGES = {
  domainRequired: 'Indiquez le nom de domaine à vérifier.',
  invalidDomain:
    'Nom de domaine invalide : lettres, chiffres et tirets uniquement, avec une extension proposée (.fr, .com, .eu, .net, .org, .shop).',
  invalidSimulation: 'Simulation inconnue : available, taken ou error.',
} as const;

const SIMULATED: Record<DomainSimulation, RdapLookup> = {
  available: { status: 'available', httpStatus: 404, reason: null },
  taken: { status: 'taken', httpStatus: 200, reason: null },
  error: { status: 'unknown', httpStatus: 503, reason: 'unexpected-status' },
};

export interface CheckDomainOptions {
  /** Skip the cache read (« Re-vérifier maintenant »); the result is still cached. */
  fresh?: boolean;
  /** Dev only (decision `domain-sim`); ignored in production. */
  simulate?: DomainSimulation;
}

/**
 * Domain check with a cache (T017, T018). An `available` or `taken` result is stored in
 * `verification_domaine` and reused for `DOMAIN_CACHE_TTL_MS` (decision `domain-cache-ttl`); an
 * `unknown` one is stored for the record but never reused, so « Réessayer » always asks RDAP again.
 */
@Injectable()
export class DomainsService {
  private readonly logger = new Logger(DomainsService.name);

  constructor(
    private readonly rdap: RdapService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async check(rawDomain: string, options: CheckDomainOptions = {}): Promise<DomainCheckResult> {
    const parsed = parseDomain(rawDomain);
    if (!parsed) throw new BadRequestException([DOMAIN_MESSAGES.invalidDomain]);
    const { domain } = parsed;

    const simulate = this.isProduction() ? undefined : options.simulate;
    if (options.simulate && !simulate) {
      this.logger.warn('Ignored a domain check simulation request in production');
    }
    if (simulate) {
      // Never read from nor written to the cache: a simulated answer must not outlive the test.
      return {
        domain,
        ...SIMULATED[simulate],
        fromCache: false,
        simulated: true,
        checkedAt: new Date().toISOString(),
        expiresAt: null,
      };
    }

    if (!options.fresh) {
      const cached = await this.prisma.domainCheck.findFirst({
        where: {
          domain,
          status: { in: ['available', 'taken'] },
          expiresAt: { gt: new Date() },
        },
        orderBy: { checkedAt: 'desc' },
      });
      if (cached) {
        return {
          domain,
          status: cached.status,
          httpStatus: cached.httpStatus,
          reason: null,
          fromCache: true,
          simulated: false,
          checkedAt: cached.checkedAt.toISOString(),
          expiresAt: cached.expiresAt.toISOString(),
        };
      }
    }

    const lookup = await this.rdap.lookup(domain);
    const checkedAt = new Date();
    const cacheable = lookup.status !== 'unknown';
    // An unknown row expires at once: it's history, never a cache hit.
    const expiresAt = cacheable ? new Date(checkedAt.getTime() + DOMAIN_CACHE_TTL_MS) : checkedAt;
    await this.prisma.domainCheck.create({
      data: {
        domain,
        status: lookup.status,
        httpStatus: lookup.httpStatus,
        checkedAt,
        expiresAt,
      },
    });
    return {
      domain,
      ...lookup,
      fromCache: false,
      simulated: false,
      checkedAt: checkedAt.toISOString(),
      expiresAt: cacheable ? expiresAt.toISOString() : null,
    };
  }

  private isProduction(): boolean {
    return this.config.get<string>('NODE_ENV') === 'production';
  }
}
