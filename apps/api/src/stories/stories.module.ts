import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { StoriesResolver } from './stories.resolver';
import { StoriesService } from './stories.service';

/** Your story bank: STAR stories for interviews. */
@Module({
  imports: [ApiKeysModule],
  providers: [StoriesService, StoriesResolver],
  exports: [StoriesService],
})
export class StoriesModule {}
