import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { DOMAIN_SIMULATIONS, type DomainSimulation } from '@siteforge/shared';

export const DOMAIN_MESSAGES = {
  domainRequired: 'Indiquez le nom de domaine à vérifier.',
  invalidDomain:
    'Nom de domaine invalide : lettres, chiffres et tirets uniquement (pas de tiret au début ni à la fin, ni « -- » en 3e et 4e position), avec une extension proposée (.fr, .com, .eu, .net, .org, .shop).',
  invalidSimulation: 'Simulation inconnue : available, taken ou error.',
} as const;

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
