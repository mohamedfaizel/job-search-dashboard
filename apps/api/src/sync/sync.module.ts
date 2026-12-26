import { Module } from '@nestjs/common';
import { AdzunaSyncModule } from '../adzuna/adzuna-sync.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { ArbeitnowModule } from '../arbeitnow/arbeitnow.module';
import { ArbeitsagenturModule } from '../arbeitsagentur/arbeitsagentur.module';
import { CompanyBoardsModule } from '../company-boards/company-boards.module';
import { JobHunterModule } from '../jobhunter/jobhunter.module';
import { JobsModule } from '../jobs/jobs.module';
import { JSearchSyncModule } from '../jsearch/jsearch-sync.module';
import { KeyPoolModule } from '../key-pool/key-pool.module';
import { TheJobsApiSyncModule } from '../thejobsapi/thejobsapi-sync.module';
import { SyncResolver } from './sync.resolver';
import { SyncService } from './sync.service';

@Module({
  imports: [
    JobsModule,
    JobHunterModule,
    ApiKeysModule,
    ArbeitsagenturModule,
    CompanyBoardsModule,
    KeyPoolModule,
    JSearchSyncModule,
    AdzunaSyncModule,
    ArbeitnowModule,
    TheJobsApiSyncModule,
  ],
  providers: [SyncService, SyncResolver],
  exports: [SyncService],
})
export class SyncModule {}
