import { Module } from '@nestjs/common';
import { AdminVideoGuidesResolver, VideoGuidesResolver } from './video-guides.resolver';
import { VideoGuidesService } from './video-guides.service';

/** Video guides on About us, managed on Admin › Videos. */
@Module({
  providers: [VideoGuidesService, VideoGuidesResolver, AdminVideoGuidesResolver],
})
export class VideoGuidesModule {}
