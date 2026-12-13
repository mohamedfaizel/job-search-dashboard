import { Module } from '@nestjs/common';
import { SearchTipsResolver } from './search-tips.resolver';
import { SearchTipsService } from './search-tips.service';

/** Search tuner: tips from the jobs you hid (no AI). */
@Module({
  providers: [SearchTipsService, SearchTipsResolver],
  exports: [SearchTipsService],
})
export class SearchTipsModule {}
