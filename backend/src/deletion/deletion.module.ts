import { Module } from '@nestjs/common';
import { BillingCoreModule } from '../billing/billing-core.module';
import { FilesModule } from '../files/files.module';
import { DeletionPurgeService } from './deletion-purge.service';

/** The daily purge of deleted sites and accounts past the recovery window (step 22). */
@Module({
  imports: [FilesModule, BillingCoreModule],
  providers: [DeletionPurgeService],
  exports: [DeletionPurgeService],
})
export class DeletionModule {}
