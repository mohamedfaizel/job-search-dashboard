import { Module } from '@nestjs/common';
import { AdzunaModule } from '../adzuna/adzuna.module';
import { JobHunterModule } from '../jobhunter/jobhunter.module';
import { JSearchModule } from '../jsearch/jsearch.module';
import { BraveClient } from '../people/brave.client';
import { HunterClient } from '../people/hunter.client';
import { TheJobsApiModule } from '../thejobsapi/thejobsapi.module';
import { ApiKeysResolver } from './api-keys.resolver';
import { ApiKeysService } from './api-keys.service';

/** Each user's own keys for paid services (Settings > API keys). */
@Module({
  imports: [JobHunterModule, JSearchModule, AdzunaModule, TheJobsApiModule],
  // Hunter's and Brave's clients live here so Settings can test their keys; People uses them too.
  providers: [ApiKeysService, ApiKeysResolver, HunterClient, BraveClient],
  exports: [ApiKeysService, HunterClient, BraveClient],
})
export class ApiKeysModule {}
