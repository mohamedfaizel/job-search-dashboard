import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { TranslateResolver } from './translate.resolver';
import { TranslateService } from './translate.service';

/** "Translate" on the Ad tab: AI translations of job ads, saved per user. */
@Module({
  imports: [ApiKeysModule],
  providers: [TranslateService, TranslateResolver],
})
export class TranslateModule {}
