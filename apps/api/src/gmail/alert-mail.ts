import { createHash } from 'node:crypto';

/** A job board that sends job alert emails, and the addresses (or domains) it sends them from. */
export interface AlertSender {
  /** Our id for the board, also stored as the job's `provider`. */
  board: string;
  name: string;
  from: string[];
}

/**
 * The boards whose alert emails we read. Only the alert senders: application confirmations and
 * newsletters from the same boards come from other addresses.
 */
export const ALERT_SENDERS: AlertSender[] = [
  { board: 'stepstone', name: 'StepStone', from: ['jobagent.stepstone.de'] },
  {
    board: 'linkedin',
    name: 'LinkedIn',
    from: ['jobalerts-noreply@linkedin.com', 'jobs-noreply@linkedin.com'],
  },
  {
    board: 'indeed',
    name: 'Indeed',
    from: ['alert@indeed.com', 'jobalert@indeed.com', 'donotreply@match.indeed.com'],
  },
  { board: 'xing', name: 'XING', from: ['jobs@xing.com', 'jobempfehlungen@xing.com'] },
  { board: 'glassdoor', name: 'Glassdoor', from: ['noreply@glassdoor.com'] },
];

/** The board whose alert sender wrote this "From" header, or null. */
export function senderBoard(from: string): string | null {
  const address = (/<([^<>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();
  const hit = ALERT_SENDERS.find((sender) =>
    sender.from.some((entry) =>
      entry.includes('@') ? address === entry : address.endsWith(`@${entry}`),
    ),
  );
  return hit?.board ?? null;
}

/** One job read from an alert email: what the email says, nothing more. */
export interface AlertJob {
  title: string;
  company: string;
  city: string | null;
  /** All the places the email names, e.g. "Berlin, Hamburg". */
  location: string | null;
  url: string;
  /** Stable for the same job in the next email: the board's job id, or a hash. */
  ref: string;
  /** True when the email cut the title short ("Senior Backend Dev…"). */
  truncated: boolean;
}

/** Labels in front of a link that mean "this is the job". Other labelled links are not jobs. */
const JOB_LABELS = new Set([
  '',
  'view job',
  'zum job',
  'job ansehen',
  'stelle ansehen',
  'zur stelle',
  'apply',
  'jetzt bewerben',
]);

/** The line before a link (or its label) says the link is not a job: footers and settings. */
const FOOTER =
  /unsubscribe|abmelden|melden|manage|edit alert|see all|alle jobs|alle stellen|settings|einstellungen|datenschutz|privacy|impressum|help|hilfe|stellenbeschreibung|feedback|weitere jobs|more jobs|view all/i;

/** Badges, buttons and greetings between the job lines. */
const NOISE_LINES = new Set([
  'easily apply',
  'einfach bewerben',
  'fast growing',
  'this company is actively hiring',
  'actively hiring',
  'actively recruiting',
  'be an early applicant',
  'ich bin interessiert',
  'läuft bald ab',
  'beliebter job',
  'passt hervorragend',
  'passt gut',
  'top job',
  'new',
  'neu',
  'promoted',
  'gesponsert',
  'sponsored',
  'recently posted',
  'urgently hiring',
]);

const NOISE_WORDS =
  /€|\$|£|\/year|\/jahr|per year|pro jahr|mitarbeiter|employees|feste anstellung|homeoffice|vollzeit|teilzeit|full-time|part-time|job alert|jobagent|other alerts|jobs are based on|we found|wir haben/i;

/** Labelled detail lines on Indeed's job cards ("Job type: Vollzeit", "Work setting: Bar"). */
const DETAIL_LABEL =
  /^(?:job ?type|jobart|anstellungsart|schedule|arbeitszeit(?:en)?|work setting|arbeitsumfeld|arbeitsort|benefits?|leistungen|pay|gehalt|shift|schicht|qualifications?|qualifikationen|education|ausbildung|language|sprache|experience|erfahrung):\s/i;

const MAX_LINE = 100;
/** More lines than this before a link is a full ad text in the email, not a job card. */
const MAX_BLOCK = 40;

/** Cleans a line: HTML leftovers out, spaces squeezed. */
const clean = (line: string) =>
  line
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function isNoise(line: string): boolean {
  const lower = line.toLowerCase();
  if (NOISE_LINES.has(lower) || NOISE_WORDS.test(line)) return true;
  if (line.length > MAX_LINE || line.endsWith(':') || DETAIL_LABEL.test(line)) return true;
  // Greetings ("Hallo Sam,"), bullets and lines of dashes.
  if (/^(?:hi|hallo|hello|hey|guten tag|liebe|lieber)\b/i.test(line) && line.endsWith(',')) {
    return true;
  }
  if (/^[•*·▪–-]\s/.test(line) || /^[-=_*~]{3,}$/.test(line)) return true;
  // Section heads such as "12 new jobs" or "5 Stellen in Berlin".
  return /\b\d+\+? (?:new |neue )?(?:jobs|stellen|stellenangebote)\b/i.test(line);
}

/** A line that is only a link, maybe after a label ("View job: https://…"). */
function linkLine(line: string): { label: string; url: string } | null {
  const at = line.search(/https?:\/\//);
  if (at < 0) return null;
  const url = line.slice(at).replace(/^<|>$/g, '');
  if (/\s/.test(url)) return null;
  const label = line
    .slice(0, at)
    .replace(/[\s:<]+$/, '')
    .trim()
    .toLowerCase();
  return { label, url };
}

const ELLIPSIS = /(?:…|\.\.\.)$/;

/** The board's own id for the job when the link has one, so the next email finds the same job. */
function refOf(board: string, url: string, title: string, company: string): string {
  const linkedin = /\/jobs\/view\/(\d+)/.exec(url)?.[1];
  if (linkedin) return linkedin;
  const indeed = /[?&](?:jk|vjk)=([\da-f]+)/i.exec(url)?.[1];
  if (indeed) return indeed;
  return createHash('sha1')
    .update(`${board}|${title.toLowerCase()}|${company.toLowerCase()}`)
    .digest('hex')
    .slice(0, 16);
}

/** Picks title, company and place from the job lines in front of one link. */
function jobFrom(board: string, lines: string[], url: string): AlertJob | null {
  let title: string | undefined;
  let company: string | undefined;
  let place: string | undefined;
  // Indeed puts "Company - City" on one line.
  const dash =
    board === 'indeed' ? lines.findIndex((line, i) => i > 0 && line.includes(' - ')) : -1;
  if (dash > 0) {
    title = lines[dash - 1];
    const [name, ...rest] = (lines[dash] ?? '').split(' - ');
    company = name;
    place = rest.join(' - ');
  } else {
    // Title, company and place are the last job lines before the link.
    const last = lines.slice(-3);
    if (last.length < 2) return null;
    [title, company, place] = last.length === 3 ? last : [last[0], last[1], undefined];
  }
  title = title?.trim();
  company = company?.trim();
  if (!title || !company || title.length < 3 || /^https?:/.test(company)) return null;
  const location = place?.trim() || null;
  const truncated = ELLIPSIS.test(title);
  const shortTitle = title.replace(ELLIPSIS, '').trim();
  return {
    title: shortTitle,
    company,
    city: location?.split(/,|\(| \/ /)[0]?.trim() || null,
    location,
    url,
    ref: refOf(board, url, shortTitle, company),
    truncated,
  };
}

/**
 * Reads the jobs from one alert email's plain text. Every alert lists each job as a few lines
 * (title, company, place, maybe salary and badges) and then a link, so it finds each link that
 * leads to a job and reads the lines in front of it. Works for StepStone, LinkedIn, Indeed and
 * most other boards; a layout it can't read gives no jobs rather than wrong ones.
 */
export function parseAlertMail(board: string, text: string): AlertJob[] {
  const jobs: AlertJob[] = [];
  const seen = new Set<string>();
  let block: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    const link = linkLine(line);
    if (!link) {
      block.push(line);
      continue;
    }
    const lines = block.filter(Boolean);
    block = [];
    // A link's text on the line above it ("View job", then the link), as HTML mail gives it.
    const label =
      link.label || (JOB_LABELS.has(lines.at(-1)?.toLowerCase() ?? '-') ? (lines.pop() ?? '') : '');
    const before = label || lines.at(-1) || '';
    if (!JOB_LABELS.has(link.label) || FOOTER.test(before) || lines.length > MAX_BLOCK) continue;
    const job = jobFrom(
      board,
      lines.filter((l) => !isNoise(l)),
      link.url,
    );
    if (!job) continue;
    const key = `${job.title.toLowerCase()}|${job.company.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push(job);
  }
  return jobs;
}
