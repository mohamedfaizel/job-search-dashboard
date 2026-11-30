import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { AlertJobsModel, AlertRunModel } from './alert-jobs.model';
import { AlertJobsService } from './alert-jobs.service';

/** Settings › Gmail: jobs from your job alert emails. Always the logged-in user's own. */
@Resolver()
export class AlertJobsResolver {
  constructor(private readonly alerts: AlertJobsService) {}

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
}
