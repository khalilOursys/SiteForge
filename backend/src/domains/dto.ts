import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { DOMAIN_SIMULATIONS, type DomainSimulation } from '@siteforge/shared';
import { DOMAIN_MESSAGES } from './domains.service';

/** Query of `GET /api/domains/check`. The domain format itself is checked by `parseDomain()`. */
export class CheckDomainQuery {
  @IsString({ message: DOMAIN_MESSAGES.domainRequired })
  @IsNotEmpty({ message: DOMAIN_MESSAGES.domainRequired })
  @MaxLength(80, { message: DOMAIN_MESSAGES.invalidDomain })
  domain!: string;

  /** `fresh=true` skips the cache (« Re-vérifier maintenant »). */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  fresh?: boolean;

  /** Dev only (decision `domain-sim`): simulated RDAP answer; ignored in production. */
  @IsOptional()
  @IsIn(DOMAIN_SIMULATIONS, { message: DOMAIN_MESSAGES.invalidSimulation })
  simulate?: DomainSimulation;
}
