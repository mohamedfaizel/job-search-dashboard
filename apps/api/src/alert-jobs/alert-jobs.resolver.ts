import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { AlertChromeService } from './alert-chrome.service';
import {
  AlertJobsModel,
  AlertRunModel,
  ChromeJobsModel,
  ChromeReplyModel,
} from './alert-jobs.model';
import { AlertJobsService } from './alert-jobs.service';

/** Settings › Gmail: jobs from your job alert emails. Always the logged-in user's own. */
@Resolver()
export class AlertJobsResolver {
  constructor(
    private readonly alerts: AlertJobsService,
    private readonly chrome: AlertChromeService,
  ) {}

  @Query(() => AlertJobsModel, { description: 'Jobs from job alert emails: on/off and senders' })
  alertJobs(@CurrentUser() user: SessionUser): Promise<AlertJobsModel> {
    return this.alerts.settings(user.id);
  }

  @Mutation(() => Boolean, { description: 'Add the jobs in job alert emails to Job posts, or not' })
  setAlertJobs(@CurrentUser() user: SessionUser, @Args('on') on: boolean): Promise<boolean> {
    return this.alerts.setOn(user.id, on);
  }

  @Mutation(() => Boolean, { description: "Read one board's alert emails (true) or not" })
  setAlertSender(
    @CurrentUser() user: SessionUser,
    @Args('board') board: string,
    @Args('on') on: boolean,
  ): Promise<boolean> {
    return this.alerts.setSender(user.id, board, on);
  }

  @Mutation(() => AlertRunModel, { description: 'Reads new job alert emails now' })
  checkAlertEmails(@CurrentUser() user: SessionUser): Promise<AlertRunModel> {
    return this.alerts.runUser(user.id);
  }

  @Mutation(() => Boolean, { description: 'The 8:00 reminder for jobs that need Claude in Chrome' })
  setAlertChromeReminder(
    @CurrentUser() user: SessionUser,
    @Args('on') on: boolean,
  ): Promise<boolean> {
    return this.alerts.setChromeReminder(user.id, on);
  }

  @Query(() => ChromeJobsModel, {
    description: 'Alert jobs no free source had, and the next Claude in Chrome prompt (up to 10)',
  })
  chromeJobs(@CurrentUser() user: SessionUser): Promise<ChromeJobsModel> {
    return this.chrome.jobs(user.id);
  }

  @Mutation(() => ChromeReplyModel, {
    description: "Reads Claude in Chrome's pasted reply and completes, closes or skips the jobs",
  })
  pasteChromeReply(
    @CurrentUser() user: SessionUser,
    @Args('reply') reply: string,
  ): Promise<ChromeReplyModel> {
    return this.chrome.paste(user.id, reply);
  }
}
