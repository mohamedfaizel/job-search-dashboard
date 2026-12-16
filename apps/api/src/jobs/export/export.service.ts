import { Injectable } from '@nestjs/common';
import { JobFilterInput } from '../dto/jobs.args';
import { JobsService } from '../jobs.service';
import { ApplicationStatus } from '../models/enums';
import type { ExportJobsArgs, JobExport } from './export.dto';
import { ExportFormat, ExportKind } from './export.dto';
import { buildTable, toCsv, toTsv, toXlsx } from './table-export';

/** The most jobs one file holds, so a huge list can't tie up the API. */
export const EXPORT_MAX = 2000;

const MIME: Record<ExportFormat, string> = {
  [ExportFormat.XLSX]: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  [ExportFormat.CSV]: 'text/csv; charset=utf-8',
  [ExportFormat.TSV]: 'text/tab-separated-values; charset=utf-8',
};

const FILE_NAMES: Record<ExportKind, Record<'en' | 'de', string>> = {
  [ExportKind.MY_JOBS]: { en: 'my-jobs', de: 'meine-jobs' },
  [ExportKind.TRACKER]: { en: 'tracker', de: 'tracker' },
};

/** Every status the Tracker shows: all but "not applied". */
const TRACKED = Object.values(ApplicationStatus).filter(
  (status) => status !== ApplicationStatus.NONE,
);

/**
 * "Download" on My Jobs and the Tracker: the jobs you see, with the columns you see, as Excel,
 * CSV or text for the clipboard. It reads your own list only, through JobsService.findPage, so
 * the same filters and the same per-user rules apply as on screen.
 */
@Injectable()
export class ExportService {
  constructor(private readonly jobs: JobsService) {}

  async export(userId: number, args: ExportJobsArgs, now = new Date()): Promise<JobExport> {
    const tracker = args.kind === ExportKind.TRACKER;
    const filter = tracker
      ? Object.assign(new JobFilterInput(), args.filter, { applicationStatuses: TRACKED })
      : args.filter;
    const page = await this.jobs.findPage(userId, {
      ...(filter ? { filter } : {}),
      ...(args.sort ? { sort: args.sort } : {}),
      page: 1,
      pageSize: EXPORT_MAX,
    });
    const table = buildTable(page.items, args.columns, args.language);
    const base = `${FILE_NAMES[args.kind][args.language]}-${now.toISOString().slice(0, 10)}`;
    const file = await this.encode(table, args.format, base);
    return {
      fileName: `${base}.${args.format}`,
      mimeType: MIME[args.format],
      base64: file.toString('base64'),
      rows: page.items.length,
      capped: page.total > page.items.length,
    };
  }

  private async encode(
    table: ReturnType<typeof buildTable>,
    format: ExportFormat,
    sheet: string,
  ): Promise<Buffer> {
    if (format === ExportFormat.XLSX) return toXlsx(table, sheet.slice(0, 31));
    return Buffer.from(format === ExportFormat.CSV ? toCsv(table) : toTsv(table), 'utf8');
  }
}
