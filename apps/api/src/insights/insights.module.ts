import { Module } from '@nestjs/common';
import { CalendarModule } from '../calendar/calendar.module';
import { DocumentsModule } from '../documents/documents.module';
import { OutboxModule } from '../outbox/outbox.module';
import { ResumeMatcherModule } from '../resume-matcher/resume-matcher.module';
import { ApplyKitController, ApplyQueueController } from './apply-kit.controller';
import { CorpusService } from './corpus.service';
import { FitService } from './fit.service';
import { InsightsResolver } from './insights.resolver';
import { InsightsService } from './insights.service';
import { JobResumeController } from './job-resume.controller';
import { ReplyMatchService } from './reply-match.service';

/** Job insights without AI: skill tags, TF-IDF keywords, language detection and Fit %. */
@Module({
  imports: [DocumentsModule, ResumeMatcherModule, CalendarModule, OutboxModule],
  controllers: [JobResumeController, ApplyKitController, ApplyQueueController],
  providers: [InsightsService, InsightsResolver, CorpusService, FitService, ReplyMatchService],
  exports: [FitService, InsightsService],
})
export class InsightsModule {}
