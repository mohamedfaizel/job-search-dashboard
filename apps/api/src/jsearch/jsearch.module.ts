import { Module } from '@nestjs/common';
import { JSearchClient } from './jsearch.client';

/** The JSearch API client on its own, so Settings can test a key without the import code. */
@Module({
  providers: [JSearchClient],
  exports: [JSearchClient],
})
export class JSearchModule {}
