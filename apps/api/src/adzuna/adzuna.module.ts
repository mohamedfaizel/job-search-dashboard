import { Module } from '@nestjs/common';
import { AdzunaClient } from './adzuna.client';

/** The Adzuna API client on its own, so Settings can test a key without the import code. */
@Module({
  providers: [AdzunaClient],
  exports: [AdzunaClient],
})
export class AdzunaModule {}
