import { Module } from '@nestjs/common';
import { AdzunaModule } from '../adzuna/adzuna.module';
import { JobHunterModule } from '../jobhunter/jobhunter.module';
import { JSearchModule } from '../jsearch/jsearch.module';
import { ApiKeysResolver } from './api-keys.resolver';
import { ApiKeysService } from './api-keys.service';

/** Each user's own keys for paid services (Settings > API keys). */
@Module({
  imports: [JobHunterModule, JSearchModule, AdzunaModule],
  providers: [ApiKeysService, ApiKeysResolver],
  exports: [ApiKeysService],
})
export class ApiKeysModule {}
