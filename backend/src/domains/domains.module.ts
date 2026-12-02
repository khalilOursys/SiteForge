import { Module } from '@nestjs/common';
import { DomainsController } from './domains.controller';
import { DomainsService } from './domains.service';
import { RDAP_FETCH, RdapService, type RdapFetch } from './rdap.service';

/** Domain availability check (step 09): live RDAP query through rdap.org, cached in the DB. */
@Module({
  controllers: [DomainsController],
  providers: [
    { provide: RDAP_FETCH, useValue: ((url, init) => fetch(url, init)) satisfies RdapFetch },
    RdapService,
    DomainsService,
  ],
})
export class DomainsModule {}
