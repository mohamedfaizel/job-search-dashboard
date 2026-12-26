import { Module } from '@nestjs/common';
import { TheJobsApiClient } from './thejobsapi.client';

/** The Jobs API client on its own, so Settings can check a key without the import code. */
@Module({
  providers: [TheJobsApiClient],
  exports: [TheJobsApiClient],
})
export class TheJobsApiModule {}
