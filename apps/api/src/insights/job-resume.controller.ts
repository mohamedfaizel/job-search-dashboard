import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import JSZip from 'jszip';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { apiError } from '../common/api-error';
import { DocumentsService } from '../documents/documents.service';
import type { DocumentFile } from '../documents/documents.service';
import { MAX_RESUME_BYTES } from '../profile/profile.controller';
import type { UploadedResume } from '../profile/resume-text';
import { extractResumeText, safeType, uploadType } from '../profile/resume-text';
import type { JobInsightsModel } from './insights.model';
import { InsightsService } from './insights.service';

/** The most jobs one queue ZIP holds: the first ones in your queue order. */
export const ZIP_MAX_JOBS = 25;

/** Claude often answers in plain text or Markdown, so those are accepted next to PDF and Word. */
const isText = (file: UploadedResume) => /\.(txt|md)$/i.test(file.originalname);
const isDocument = (file: UploadedResume) => /\.(pdf|docx)$/i.test(file.originalname);

/**
 * The resume you wrote for one job. Upload and download are plain REST, like the profile
 * resume: browsers send files as multipart/form-data and save downloads from a link, and the
 * login cookie goes with both. Pasting text and deleting are GraphQL mutations.
 */
@Controller('job-resume')
export class JobResumeController {
  constructor(
    private readonly insights: InsightsService,
    private readonly documents: DocumentsService,
  ) {}

  /**
   * Every queued job's resume and cover letter in one ZIP ("AQ-Dec-21.zip"), no folders.
   * One download instead of many: browsers cancel quick link downloads that are still loading.
   * Declared before ':jobId', which would match "queue.zip" too. A file that can't be made (no
   * cover letter) is left out, so the others still arrive.
   */
  @Get('queue.zip')
  async queueZip(
    @CurrentUser() user: SessionUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    // Capped so one click can't keep the PDF renderer busy for minutes.
    const ready = (await this.insights.applyQueue(user.id))
      .filter((item) => item.ready)
      .slice(0, ZIP_MAX_JOBS);
    if (ready.length === 0) {
      throw apiError(BadRequestException, 'QUEUE_NO_KITS', 'No job in your Apply queue has a kit');
    }
    const zip = new JSZip();
    // No folders: every file sits at the top, so you can pick them straight from the ZIP.
    const used = new Set<string>();
    for (const item of ready) {
      for (const kind of ['resume', 'cover-letter'] as const) {
        try {
          const file = await this.documents.jobPdf(user.id, item.jobId, kind);
          zip.file(uniqueName(file.name, used), file.bytes);
        } catch {
          // Left out: the other files are still useful.
        }
      }
    }
    return send(res, {
      name: queueZipName(new Date()),
      type: 'application/zip',
      bytes: await zip.generateAsync({ type: 'nodebuffer' }),
    });
  }

  @Post(':jobId')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_RESUME_BYTES } }))
  async upload(
    @CurrentUser() user: SessionUser,
    @Param('jobId') jobId: string,
    @UploadedFile() file: UploadedResume | undefined,
  ): Promise<JobInsightsModel> {
    if (!file) throw apiError(BadRequestException, 'FILE_REQUIRED', 'Choose a file to upload');
    if (!isText(file) && !isDocument(file)) {
      throw apiError(
        BadRequestException,
        'JOB_RESUME_FILE_TYPE',
        'Upload a PDF, Word (.docx), text or Markdown file',
      );
    }
    const text = isText(file) ? file.buffer.toString('utf8') : await extractResumeText(file);
    return this.insights.saveJobResume(user.id, jobId, text, {
      name: file.originalname,
      type: uploadType(file),
      bytes: file.buffer,
    });
  }

  /**
   * The saved resume as a PDF in your template, named like
   * "Mohamed-Faizel-Resume-ComputerFutures.pdf". ?template=modern picks another template for
   * this download.
   */
  @Get(':jobId/resume.pdf')
  async resumePdf(
    @CurrentUser() user: SessionUser,
    @Param('jobId') jobId: string,
    @Query('template') template: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return send(res, await this.documents.jobPdf(user.id, jobId, 'resume', template));
  }

  /** The saved resume as an editable Word file, in the layout of your own Word resume. */
  @Get(':jobId/resume.docx')
  async resumeDocx(
    @CurrentUser() user: SessionUser,
    @Param('jobId') jobId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return send(res, await this.documents.jobDocx(user.id, jobId));
  }

  @Get(':jobId/cover-letter.pdf')
  async coverLetterPdf(
    @CurrentUser() user: SessionUser,
    @Param('jobId') jobId: string,
    @Query('template') template: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return send(res, await this.documents.jobPdf(user.id, jobId, 'cover-letter', template));
  }

  @Get(':jobId')
  async download(
    @CurrentUser() user: SessionUser,
    @Param('jobId') jobId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return send(res, await this.insights.jobResumeFile(user.id, jobId));
  }
}

/** "AQ-Dec-21.zip": AQ for Apply queue, then the day in Berlin time. */
export function queueZipName(now: Date): string {
  const day = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(now);
  return `AQ-${day.replace(' ', '-')}.zip`;
}

/**
 * The file name, or "CL_Acme_2.pdf" when two jobs at the same company would share it: the ZIP
 * has no folders, so the second file would replace the first.
 */
export function uniqueName(name: string, used: Set<string>): string {
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let candidate = name;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${stem}_${String(n)}${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

/** Sends a file as a download, keeping its name. */
export function send(
  res: Response,
  file: DocumentFile,
  disposition = 'attachment',
): StreamableFile {
  res.set({
    // Only types we know; a stored "text/html" is sent as a plain download, never as a page.
    'Content-Type': safeType(file.type),
    // filename* carries names with accents or spaces; filename is the plain fallback.
    'Content-Disposition': `${disposition}; filename="${file.name.replace(/[^\w.-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  });
  return new StreamableFile(file.bytes);
}
