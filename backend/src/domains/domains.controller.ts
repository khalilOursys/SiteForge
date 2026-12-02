import { Controller, Get, Query } from '@nestjs/common';
import type { DomainCheckResult } from '@siteforge/shared';
import { RateLimit } from '../rate-limit/rate-limit';
import { DomainsService } from './domains.service';
import { CheckDomainQuery } from './dto';

@Controller('domains')
export class DomainsController {
  constructor(private readonly domains: DomainsService) {}

  /**
   * `GET /api/domains/check?domain=boulangerie-martin.fr[&fresh=true][&simulate=…]` (session):
   * 200 `DomainCheckResult` (`available | taken | unknown`, `fromCache`, `checkedAt`…); 400 invalid
   * domain or extension; 401 without a session; 429 over the `domain` limit (10/min per client).
   */
  @RateLimit('domain')
  @Get('check')
  check(@Query() query: CheckDomainQuery): Promise<DomainCheckResult> {
    return this.domains.check(query.domain, { fresh: query.fresh, simulate: query.simulate });
  }
}
