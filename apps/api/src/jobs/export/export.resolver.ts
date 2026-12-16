import { Args, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../../auth/auth.decorators';
import { CurrentUser } from '../../auth/auth.decorators';
import { ExportJobsArgs, JobExport } from './export.dto';
import { ExportService } from './export.service';

@Resolver()
export class ExportResolver {
  constructor(private readonly exports: ExportService) {}

  @Query(() => JobExport, {
    description:
      'The jobs on My Jobs (or the Tracker) with the columns you see, as Excel, CSV or tab-separated text',
  })
  exportJobs(@CurrentUser() user: SessionUser, @Args() args: ExportJobsArgs): Promise<JobExport> {
    return this.exports.export(user.id, args);
  }
}
