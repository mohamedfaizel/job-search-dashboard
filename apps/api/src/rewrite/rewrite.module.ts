import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { InsightsModule } from '../insights/insights.module';
import { SavedAnswersModule } from '../saved-answers/saved-answers.module';
import { RewriteResolver } from './rewrite.resolver';
import { RewriteService } from './rewrite.service';

/** "Rewrite my resume" (line changes you keep or undo) and "Answer a question" on the Apply tab. */
@Module({
  imports: [ApiKeysModule, InsightsModule, SavedAnswersModule],
  providers: [RewriteService, RewriteResolver],
  exports: [RewriteService],
})
export class RewriteModule {}
