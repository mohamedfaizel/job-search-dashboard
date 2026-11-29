import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { JobsModule } from '../jobs/jobs.module';
import { AdzunaSyncService } from './adzuna-sync.service';
import { AdzunaModule } from './adzuna.module';

/** Adzuna imports, with the user's own App ID and key. */
@Module({
  imports: [AdzunaModule, ApiKeysModule, JobsModule],
  providers: [AdzunaSyncService],
  exports: [AdzunaSyncService],
})
export class AdzunaSyncModule {}
