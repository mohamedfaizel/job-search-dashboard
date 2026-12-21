import { Controller, Get, Param, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { send } from '../insights/job-resume.controller';
import { TailorService } from './tailor.service';

/**
 * PDF downloads use plain REST: a link the browser opens and saves, which GraphQL can't serve.
 * The login cookie goes with the link, so each user only gets their own files.
 */
@Controller('tailored')
export class TailorController {
  constructor(private readonly tailor: TailorService) {}

  @Get(':jobId/resume.pdf')
  async resume(
    @CurrentUser() user: SessionUser,
    @Param('jobId') jobId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.file(res, user.id, jobId, 'resume');
  }

  @Get(':jobId/cover-letter.pdf')
  async coverLetter(
    @CurrentUser() user: SessionUser,
    @Param('jobId') jobId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.file(res, user.id, jobId, 'cover-letter');
  }

  /** The PDF (yours only: pdf() checks), named CV_Acme_Developer.pdf or CL_Acme.pdf. */
  private async file(
    res: Response,
    userId: number,
    jobId: string,
    kind: 'resume' | 'cover-letter',
  ): Promise<StreamableFile> {
    const bytes = Buffer.from(await this.tailor.pdf(userId, jobId, kind));
    const name = await this.tailor.pdfName(jobId, kind);
    return send(res, { name, type: 'application/pdf', bytes });
  }
}
