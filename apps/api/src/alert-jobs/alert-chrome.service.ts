import { Injectable } from '@nestjs/common';
import { JobSource } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { ChromeJobsModel } from './alert-jobs.model';
import type { AlertRaw } from './alert-jobs.service';
import { CHROME_BATCH, chromeRef } from './chrome-reply';

/**
 * Bell: the 8:00 "N jobs need one click" (sent by AlertSummaryService on a day with no alert
 * summary). The kind keeps its old name, so older bell notes still read right.
 */
export const CHROME_REMINDER = 'CHROME_REMINDER';

interface LinkOnly {
  id: string;
  title: string;
  url: string;
  company: string;
  raw: AlertRaw;
}

/**
 * The alert jobs no free source had: Job posts lists them with a "Get it now" button. You open
 * the page and press "+ Job Hunter" in your browser (PageCaptureService). The app never opens
 * those pages itself.
 */
@Injectable()
export class AlertChromeService {
  constructor(private readonly prisma: PrismaService) {}

  /** Alert jobs still "link only" after the free sources were tried, oldest first. */
  private async linkOnly(userId: number): Promise<LinkOnly[]> {
    const rows = await this.prisma.job.findMany({
      where: {
        source: JobSource.EMAIL_ALERT,
        description: null,
        postingStatus: 'active',
        url: { not: null },
        listedFor: { some: { userId } },
        hiddenBy: { none: { userId } },
        raw: { path: ['tries'], gte: 1 },
      },
      select: { id: true, title: true, url: true, raw: true, company: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return rows.flatMap((row) => {
      const raw = row.raw as unknown as AlertRaw | null;
      if (!raw?.alert || raw.chrome === 'blocked' || !row.url) return [];
      return [{ id: row.id, title: row.title, url: row.url, company: row.company.name, raw }];
    });
  }

  /** How many jobs need one click (the 8:00 summary or reminder says so). */
  async count(userId: number): Promise<number> {
    return (await this.linkOnly(userId)).length;
  }

  /** How many jobs need one click, and the first 10 of them. */
  async jobs(userId: number): Promise<ChromeJobsModel> {
    const all = await this.linkOnly(userId);
    return {
      total: all.length,
      batch: all.slice(0, CHROME_BATCH).map((job) => ({
        ref: chromeRef(job.id),
        jobId: job.id,
        url: job.url,
        title: job.title,
        company: job.company,
      })),
    };
  }
}
