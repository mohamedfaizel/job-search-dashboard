import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { ExportJob } from './table-export';
import { buildTable, columnName, toCsv, toTsv, toXlsx } from './table-export';

function job(overrides: Partial<ExportJob> = {}): ExportJob {
  return {
    title: 'Frontend Developer',
    company: { name: 'Acme GmbH' },
    url: 'https://jobs.example/1',
    postedAt: new Date('2026-12-10T08:00:00Z'),
    city: 'Berlin',
    location: null,
    countryCode: 'DE',
    seniority: 'Senior',
    salaryMinUsd: 60000,
    salaryMaxUsd: 75000,
    visa: 'OFFERS',
    skills: ['react', 'typescript'],
    jobFunction: 'Engineering',
    language: 'de',
    workplace: 'HYBRID',
    industry: 'Software',
    provider: 'indeed',
    source: 'JOBHUNTER',
    fitScore: 87,
    applicationStatus: 'APPLIED',
    ...overrides,
  };
}

describe('buildTable', () => {
  it('always starts with title, company and link, then the asked columns in table order', () => {
    const table = buildTable([job()], ['status', 'scores', 'unknown'], 'en');
    expect(table.headers).toEqual(['Job title', 'Company', 'Link', 'Fit %', 'Status']);
    expect(table.rows[0]).toEqual([
      'Frontend Developer',
      'Acme GmbH',
      { link: 'https://jobs.example/1', text: 'Open' },
      87,
      'Applied',
    ]);
  });

  it('fills every column, in German', () => {
    const all = [
      'scores',
      'location',
      'postedAt',
      'details',
      'skills',
      'jobFunction',
      'language',
      'workplace',
      'industry',
      'provider',
      'status',
    ];
    const table = buildTable([job()], all, 'de');
    expect(table.headers).toContain('Firma');
    expect(table.headers).toContain('Veröffentlicht');
    expect(table.rows[0]).toEqual([
      'Frontend Developer',
      'Acme GmbH',
      { link: 'https://jobs.example/1', text: 'Öffnen' },
      87,
      'Berlin',
      'DE',
      '2026-12-10',
      'Senior',
      '60000–75000',
      'Mit Visum',
      'react, typescript',
      'Engineering',
      'de',
      'Hybrid',
      'Software',
      'indeed',
      'Beworben',
    ]);
  });

  it('leaves empty what a job does not have', () => {
    const bare = job({
      url: null,
      city: null,
      location: 'Remote, EU',
      countryCode: null,
      seniority: null,
      salaryMinUsd: null,
      salaryMaxUsd: 50000,
      visa: null,
      skills: [],
      jobFunction: null,
      language: null,
      workplace: null,
      industry: null,
      provider: null,
      fitScore: null,
      applicationStatus: 'NONE',
    });
    const table = buildTable(
      [bare],
      [
        'scores',
        'location',
        'details',
        'skills',
        'jobFunction',
        'language',
        'workplace',
        'industry',
        'provider',
        'status',
      ],
      'en',
    );
    expect(table.rows[0]).toEqual([
      'Frontend Developer',
      'Acme GmbH',
      '',
      '',
      'Remote, EU',
      '',
      '',
      '50000',
      '',
      '',
      '',
      '',
      '',
      '',
      'JOBHUNTER',
      '',
    ]);
  });

  it('shows one salary when both ends are the same, and none at all when there is none', () => {
    const same = buildTable([job({ salaryMinUsd: 5, salaryMaxUsd: 5 })], ['details'], 'en');
    expect(same.rows[0]![4]).toBe('5');
    const none = buildTable(
      [job({ salaryMinUsd: null, salaryMaxUsd: null, visa: 'NOT_STATED' })],
      ['details'],
      'en',
    );
    expect(none.rows[0]!.slice(4)).toEqual(['', '']);
  });
});

describe('toCsv', () => {
  it('quotes commas and quotes, keeps formulas as text, and adds a BOM for Excel', () => {
    const csv = toCsv({
      headers: ['Job title', 'Link'],
      rows: [
        ['Dev, "Senior"', { link: 'https://a.example', text: 'Open' }],
        ['=SUM(A1)', 3],
      ],
    });
    expect(csv).toBe('﻿Job title,Link\r\n"Dev, ""Senior""",https://a.example\r\n\'=SUM(A1),3\r\n');
  });
});

describe('toTsv', () => {
  it('joins with tabs and keeps each row on one line', () => {
    expect(toTsv({ headers: ['A', 'B'], rows: [['one\ttwo', 'line\nbreak']] })).toBe(
      'A\tB\none two\tline break',
    );
  });
});

describe('columnName', () => {
  it('names columns like Excel', () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual([
      'A',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
  });
});

describe('toXlsx', () => {
  it('builds a real Excel file with a frozen header, links and safe text', async () => {
    const table = buildTable([job({ title: 'R&D <Lead>\u0007' })], ['scores'], 'en');
    const buffer = await toXlsx(table, 'my-jobs');
    const zip = await JSZip.loadAsync(buffer);
    expect(Object.keys(zip.files)).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        'xl/workbook.xml',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
      ]),
    );
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('R&amp;D &lt;Lead&gt;</t>');
    expect(sheet).toContain('HYPERLINK(&quot;https://jobs.example/1&quot;,&quot;Open&quot;)');
    expect(sheet).toContain('<v>87</v>');
    const workbook = await zip.file('xl/workbook.xml')!.async('string');
    expect(workbook).toContain('name="my-jobs"');
  });

  it('still makes a file with only a header row', async () => {
    const buffer = await toXlsx(buildTable([], [], 'en'), 'x');
    const sheet = await (
      await JSZip.loadAsync(buffer)
    )
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    expect(sheet).toContain('<row r="1">');
    expect(sheet).not.toContain('<row r="2">');
  });
});
