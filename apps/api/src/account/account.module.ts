import { Module } from '@nestjs/common';
import { GoogleClientModule } from '../gmail/google-client.module';
import { ResumeMatcherModule } from '../resume-matcher/resume-matcher.module';
import { AccountEraser } from './account-eraser';
import { AccountResolver } from './account.resolver';
import { AccountService } from './account.service';

/** Settings › Account: download all your data, or delete your own account. */
@Module({
  imports: [GoogleClientModule, ResumeMatcherModule],
  providers: [AccountEraser, AccountService, AccountResolver],
  exports: [AccountEraser],
})
export class AccountModule {}
