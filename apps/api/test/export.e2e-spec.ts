import JSZip from 'jszip';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, listAllJobsFor, resetDatabase, seedTestUsers } from './helpers';

const CREATE_JOB = `mutation ($input: CreateJobInput!) { createJob(input: $input) { id } }`;
const STATUS = `mutation ($id: ID!, $status: ApplicationStatus!) {
  updateJobStatus(id: $id, status: $status) { id }
}`;
const PAGE = `query ($filter: JobFilterInput) { jobsPage(filter: $filter) { items { title } } }`;
const EXPORT = `query ($filter: JobFilterInput, $columns: [String!]!, $format: ExportFormat!, $kind: ExportKind, $language: String) {
  exportJobs(filter: $filter, columns: $columns, format: $format, kind: $kind, language: $language) {
    fileName mimeType base64 rows capped
  }
}`;

interface Export {
  exportJobs: { fileName: string; mimeType: string; base64: string; rows: number; capped: boolean };
}

const text = (res: { data?: Export | null }) =>
  Buffer.from(res.data!.exportJobs.base64, 'base64').toString('utf8');

describe('exporting the job table, and searching many titles', () => {
  let t: TestApp;
  let ids: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    ids = {};
    for (const [title, companyName] of [
      ['Frontend Engineer', 'Acme'],
      ['React Developer', 'Beta'],
      ['Data Analyst', 'Gamma'],
    ] as const) {
      const res = await t.gql<{ createJob: { id: string } }>(CREATE_JOB, {
        input: { title, companyName, url: `https://jobs.example/${companyName}` },
      });
      ids[title] = res.data!.createJob.id;
    }
    await listAllJobsFor(t.prisma, 2);
  });

  it('finds jobs that match any of several comma-separated titles', async () => {
    const res = await t.asUser<{ jobsPage: { items: { title: string }[] } }>(PAGE, {
      filter: { search: 'frontend, react' },
    });
    expect(res.data!.jobsPage.items.map((job) => job.title).sort()).toEqual([
      'Frontend Engineer',
      'React Developer',
    ]);
  });

  it('gives a CSV of the filtered jobs with the asked columns, in German', async () => {
    const res = await t.asUser<Export>(EXPORT, {
      filter: { search: 'frontend, react' },
      columns: ['status'],
      format: 'CSV',
      language: 'de',
    });
    expect(res.errors).toBeUndefined();
    expect(res.data!.exportJobs.fileName).toMatch(/^meine-jobs-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(res.data!.exportJobs.mimeType).toContain('text/csv');
    expect(res.data!.exportJobs.rows).toBe(2);
    expect(res.data!.exportJobs.capped).toBe(false);
    const lines = text(res).replace('﻿', '').trim().split('\r\n');
    expect(lines[0]).toBe('Jobtitel,Firma,Link,Status');
    expect(lines.slice(1).sort()).toEqual([
      'Frontend Engineer,Acme,https://jobs.example/Acme,',
      'React Developer,Beta,https://jobs.example/Beta,',
    ]);
  });

  it('gives an Excel file and tab-separated text', async () => {
    const xlsx = await t.asUser<Export>(EXPORT, { columns: [], format: 'XLSX' });
    expect(xlsx.data!.exportJobs.fileName).toMatch(/^my-jobs-.*\.xlsx$/);
    const zip = await JSZip.loadAsync(Buffer.from(xlsx.data!.exportJobs.base64, 'base64'));
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet).toContain('Data Analyst');

    const tsv = await t.asUser<Export>(EXPORT, { columns: [], format: 'TSV' });
    expect(text(tsv).split('\n')[0]).toBe('Job title\tCompany\tLink');
  });

  it('exports only the jobs on the Tracker for the Tracker', async () => {
    await t.asUser(STATUS, { id: ids['Data Analyst'], status: 'APPLIED' });
    const res = await t.asUser<Export>(EXPORT, {
      columns: ['status'],
      format: 'CSV',
      kind: 'TRACKER',
    });
    expect(res.data!.exportJobs.fileName).toMatch(/^tracker-/);
    expect(text(res)).toContain('Data Analyst,Gamma,https://jobs.example/Gamma,Applied');
    expect(res.data!.exportJobs.rows).toBe(1);
  });

  it('exports only the jobs on your own list, and refuses a wrong language', async () => {
    // Data Analyst leaves user 2's list: their file no longer has it.
    await t.prisma.userJob.deleteMany({ where: { userId: 2, jobId: ids['Data Analyst']! } });
    const mine = await t.asUser<Export>(EXPORT, { columns: [], format: 'TSV' });
    expect(mine.data!.exportJobs.rows).toBe(2);
    expect(text(mine)).not.toContain('Data Analyst');

    const wrong = await t.asUser<Export>(EXPORT, { columns: [], format: 'CSV', language: 'fr' });
    expect(wrong.errors).toBeDefined();
  });
});
