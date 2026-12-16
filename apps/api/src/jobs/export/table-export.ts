import JSZip from 'jszip';

/** The table's columns you can export, in the web table's order. */
export const EXPORT_COLUMNS = [
  'title',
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
] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

export type ExportLanguage = 'en' | 'de';

/** The fields of a job the export reads: what JobsService.findPage gives back. */
export interface ExportJob {
  title: string;
  company: { name: string };
  url: string | null;
  postedAt: Date;
  city: string | null;
  location: string | null;
  countryCode: string | null;
  seniority: string | null;
  salaryMinUsd: number | null;
  salaryMaxUsd: number | null;
  visa: string | null;
  skills: string[];
  jobFunction: string | null;
  language: string | null;
  workplace: string | null;
  industry: string | null;
  provider: string | null;
  source: string;
  fitScore: number | null;
  applicationStatus: string;
}

/** One cell: plain text or a number, or a link that shows `text`. */
export type Cell = string | number | { link: string; text: string };

export interface ExportTable {
  headers: string[];
  rows: Cell[][];
}

type HeaderKey =
  | 'title'
  | 'company'
  | 'link'
  | 'fit'
  | 'city'
  | 'country'
  | 'postedAt'
  | 'seniority'
  | 'salary'
  | 'visa'
  | 'skills'
  | 'jobFunction'
  | 'language'
  | 'workplace'
  | 'industry'
  | 'provider'
  | 'status'
  | 'open';

const HEADERS: Record<ExportLanguage, Record<HeaderKey, string>> = {
  en: {
    title: 'Job title',
    company: 'Company',
    link: 'Link',
    fit: 'Fit %',
    city: 'City',
    country: 'Country',
    postedAt: 'Posted',
    seniority: 'Seniority',
    salary: 'Salary (USD)',
    visa: 'Visa',
    skills: 'Skills',
    jobFunction: 'Function',
    language: 'Ad language',
    workplace: 'Workplace',
    industry: 'Industry',
    provider: 'Source',
    status: 'Status',
    open: 'Open',
  },
  de: {
    title: 'Jobtitel',
    company: 'Firma',
    link: 'Link',
    fit: 'Passt %',
    city: 'Stadt',
    country: 'Land',
    postedAt: 'Veröffentlicht',
    seniority: 'Erfahrung',
    salary: 'Gehalt (USD)',
    visa: 'Visum',
    skills: 'Skills',
    jobFunction: 'Bereich',
    language: 'Sprache der Anzeige',
    workplace: 'Arbeitsort',
    industry: 'Branche',
    provider: 'Quelle',
    status: 'Status',
    open: 'Öffnen',
  },
};

const STATUS: Record<ExportLanguage, Record<string, string>> = {
  en: {
    NONE: '',
    SAVED: 'Saved',
    APPLIED: 'Applied',
    INTERVIEWING: 'Interviewing',
    OFFER: 'Offer',
    REJECTED: 'Rejected',
    NO_REPLY: 'No reply',
  },
  de: {
    NONE: '',
    SAVED: 'Gemerkt',
    APPLIED: 'Beworben',
    INTERVIEWING: 'Im Gespräch',
    OFFER: 'Angebot',
    REJECTED: 'Absage',
    NO_REPLY: 'Keine Antwort',
  },
};

const VISA: Record<ExportLanguage, Record<string, string>> = {
  en: { OFFERS: 'Offers visa', NO: 'No visa', NOT_STATED: '' },
  de: { OFFERS: 'Mit Visum', NO: 'Kein Visum', NOT_STATED: '' },
};

const WORKPLACE: Record<ExportLanguage, Record<string, string>> = {
  en: { ONSITE: 'On-site', HYBRID: 'Hybrid', REMOTE: 'Remote' },
  de: { ONSITE: 'Vor Ort', HYBRID: 'Hybrid', REMOTE: 'Remote' },
};

/** "45000–60000", one end alone, or empty. */
function salary(min: number | null, max: number | null): string {
  if (min && max) return min === max ? String(min) : `${min}–${max}`;
  return String(min ?? max ?? '');
}

/** A date as 2026-12-16: sorts well and reads the same in English and German. */
const day = (date: Date) => date.toISOString().slice(0, 10);

/** Each export column's header names and how a job fills them. One web column can give several. */
function columnParts(
  column: ExportColumn,
  lang: ExportLanguage,
): { headers: string[]; cells: (job: ExportJob) => Cell[] } {
  const h = HEADERS[lang];
  const parts: Record<ExportColumn, { headers: string[]; cells: (job: ExportJob) => Cell[] }> = {
    title: {
      headers: [h.title, h.company, h.link],
      cells: (job) => [job.title, job.company.name, job.url ? { link: job.url, text: h.open } : ''],
    },
    scores: { headers: [h.fit], cells: (job) => [job.fitScore ?? ''] },
    location: {
      headers: [h.city, h.country],
      cells: (job) => [job.city ?? job.location ?? '', job.countryCode ?? ''],
    },
    postedAt: { headers: [h.postedAt], cells: (job) => [day(job.postedAt)] },
    details: {
      headers: [h.seniority, h.salary, h.visa],
      cells: (job) => [
        job.seniority ?? '',
        salary(job.salaryMinUsd, job.salaryMaxUsd),
        job.visa ? (VISA[lang][job.visa] ?? '') : '',
      ],
    },
    skills: { headers: [h.skills], cells: (job) => [job.skills.join(', ')] },
    jobFunction: { headers: [h.jobFunction], cells: (job) => [job.jobFunction ?? ''] },
    language: { headers: [h.language], cells: (job) => [job.language ?? ''] },
    workplace: {
      headers: [h.workplace],
      cells: (job) => [job.workplace ? (WORKPLACE[lang][job.workplace] ?? job.workplace) : ''],
    },
    industry: { headers: [h.industry], cells: (job) => [job.industry ?? ''] },
    provider: { headers: [h.provider], cells: (job) => [job.provider ?? job.source] },
    status: {
      headers: [h.status],
      cells: (job) => [STATUS[lang][job.applicationStatus] ?? job.applicationStatus],
    },
  };
  return parts[column];
}

/**
 * The jobs as a table with the columns you see, in the table's order. The title column always
 * comes first (it can't be hidden in the app either), with the company and the posting's link.
 */
export function buildTable(
  jobs: ExportJob[],
  columns: string[],
  lang: ExportLanguage,
): ExportTable {
  const wanted = new Set<string>(['title', ...columns]);
  const parts = EXPORT_COLUMNS.filter((column) => wanted.has(column)).map((column) =>
    columnParts(column, lang),
  );
  return {
    headers: parts.flatMap((part) => part.headers),
    rows: jobs.map((job) => parts.flatMap((part) => part.cells(job))),
  };
}

/** A link cell as text: the address itself, so it still works when pasted. */
const plain = (cell: Cell): string => (typeof cell === 'object' ? cell.link : String(cell));

/** CSV for Excel and Google Sheets: quoted where needed, with a BOM so Excel reads ä, ö, ü. */
export function toCsv({ headers, rows }: ExportTable): string {
  const quote = (value: string) => {
    // A cell starting with = + - @ would run as a formula in Excel; a ' in front keeps it text.
    const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = [headers, ...rows.map((row) => row.map(plain))].map((line) =>
    line.map(quote).join(','),
  );
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** Tab-separated text for the clipboard: pastes as a table into Sheets, Excel, Word and mail. */
export function toTsv({ headers, rows }: ExportTable): string {
  const clean = (value: string) => value.replace(/[\t\r\n]+/g, ' ');
  return [headers, ...rows.map((row) => row.map(plain))]
    .map((line) => line.map(clean).join('\t'))
    .join('\n');
}

const xml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    // Characters Excel's XML can't hold (control codes) are dropped.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** "A", "B", … "Z", "AA": the Excel name of a column number (0 = A). */
export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

function xlsxCell(cell: Cell, ref: string, style: number): string {
  if (typeof cell === 'number') return `<c r="${ref}" s="${style}"><v>${cell}</v></c>`;
  if (typeof cell === 'object') {
    const formula = `HYPERLINK("${cell.link.replaceAll('"', '""')}","${cell.text}")`;
    return `<c r="${ref}" s="2" t="str"><f>${xml(formula)}</f><v>${xml(cell.text)}</v></c>`;
  }
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF1155CC"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2B705"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf fontId="2" applyFont="1"/></cellXfs>
</styleSheet>`;

/**
 * An Excel file (.xlsx) built by hand with JSZip, which the API already has: a gold, bold header
 * row that stays on top when you scroll, and links you can click. No extra library needed.
 */
export async function toXlsx({ headers, rows }: ExportTable, sheetName: string): Promise<Buffer> {
  const all: Cell[][] = [headers, ...rows];
  const sheetRows = all
    .map(
      (row, r) =>
        `<row r="${r + 1}">${row.map((cell, c) => xlsxCell(cell, `${columnName(c)}${r + 1}`, r === 0 ? 1 : 0)).join('')}</row>`,
    )
    .join('');
  const widths = headers
    .map((_, c) => {
      const longest = Math.max(...all.map((row) => plain(row[c] ?? '').length));
      return `<col min="${c + 1}" max="${c + 1}" width="${Math.min(60, Math.max(8, longest + 2))}" customWidth="1"/>`;
    })
    .join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${widths ? `<cols>${widths}</cols>` : ''}<sheetData>${sheetRows}</sheetData></worksheet>`;

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file('xl/styles.xml', STYLES);
  zip.file('xl/worksheets/sheet1.xml', sheet);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
