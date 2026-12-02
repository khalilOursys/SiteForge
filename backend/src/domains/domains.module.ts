import { Module } from '@nestjs/common';
import { DomainsController } from './domains.controller';
import { DomainsService } from './domains.service';
import { RDAP_FETCH, RdapService, type RdapFetch } from './rdap.service';

/** Domain availability check (steps 09–10): live RDAP query to the extension's registry, cached in the DB. */
@Module({
  controllers: [DomainsController],
  providers: [
    { provide: RDAP_FETCH, useValue: ((url, init) => fetch(url, init)) satisfies RdapFetch },
    RdapService,
    DomainsService,
  ],
})
export class DomainsModule {}
