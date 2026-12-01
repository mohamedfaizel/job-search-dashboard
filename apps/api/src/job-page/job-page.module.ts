import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { JobPageResolver } from './job-page.resolver';
import { JobPageService } from './job-page.service';

/** Auto-add a job from a link: reads one job ad page the user asked for. */
@Module({
  imports: [ApiKeysModule],
  providers: [JobPageService, JobPageResolver],
  exports: [JobPageService],
})
export class JobPageModule {}
