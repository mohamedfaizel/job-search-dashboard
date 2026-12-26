import type { ConfigService } from '@nestjs/config';
import { fromArbeitnow, readArbeitnowPage } from '../arbeitnow/arbeitnow';
import { ArbeitsagenturClient } from '../arbeitsagentur/arbeitsagentur.client';
import { isUsable } from '../arbeitsagentur/arbeitsagentur.mapper';
import { getErrorMessage } from '../common/errors';
import { CompanyBoardsClient } from '../company-boards/company-boards.client';
import type { BoardRef } from '../company-boards/company-boards.types';

/**
 * Job-source doctor: a nightly check that each free job source still gives jobs, using the
 * app's own readers. A source that fails or finds nothing gets a GitHub issue
 * "Source broken: <name>", which the twice-weekly Claude Code run picks up and fixes (PR only).
 * Paid sources (The Jobs API, JobsPipe, JSearch, Adzuna) need keys, so they are not checked here.
 */

/** One source to check. `boards`: career pages tried for it; it is broken only if all fail. */
export interface SourceCheck {
  name: string;
  /** Jobs found for each place it looked ("stripe": 12), or that place's error. Throws when
   * nothing could be read at all. */
  run: () => Promise<Record<string, number | string>>;
}

export interface CheckResult {
  name: string;
  ok: boolean;
  /** What each place gave: a number of jobs, or the error. */
  details: Record<string, number | string>;
}

/** Two well-known boards per career-page tool: one closing its page is not a broken reader. */
export const BOARDS: BoardRef[] = [
  { ats: 'greenhouse', slug: 'stripe' },
  { ats: 'greenhouse', slug: 'gitlab' },
  { ats: 'lever', slug: 'palantir' },
  { ats: 'lever', slug: 'spotify' },
  { ats: 'ashby', slug: 'ramp' },
  { ats: 'ashby', slug: 'deepl' },
  { ats: 'personio', slug: 'xitaso' },
  { ats: 'smartrecruiters', slug: 'boschgroup' },
  { ats: 'smartrecruiters', slug: 'deliveryhero' },
  { ats: 'recruitee', slug: 'virtual7jobs' },
  { ats: 'recruitee', slug: 'quantumsystemsgmbh' },
];

/** The label every doctor issue has, so the Claude Code run finds them. */
export const LABEL = 'source-broken';
export const issueTitle = (name: string) => `Source broken: ${name}`;

/** The app's real readers: Arbeitsagentur, Arbeitnow and each career-page tool. */
export function defaultChecks(boards = BOARDS): SourceCheck[] {
  const ba = new ArbeitsagenturClient({ get: () => undefined } as unknown as ConfigService);
  const company = new CompanyBoardsClient();
  const tools = [...new Set(boards.map((b) => b.ats))];
  return [
    {
      name: 'Arbeitsagentur',
      run: async () => {
        const res = await ba.search({ what: 'Softwareentwickler', days: 7, page: 1, size: 5 });
        return { search: (res.stellenangebote ?? []).filter(isUsable).length };
      },
    },
    {
      name: 'Arbeitnow',
      run: async () => ({ 'page 1': fromArbeitnow(await readArbeitnowPage(1)).length }),
    },
    ...tools.map((ats) =>
      perBoard(
        ats,
        boards.filter((b) => b.ats === ats),
        async (board) => (await company.postings(board)).length,
      ),
    ),
  ];
}

/** Runs every check. A source is OK when at least one of its places gave a job. */
export async function runChecks(checks: SourceCheck[]): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of checks) {
    let details: Record<string, number | string>;
    try {
      details = await check.run();
    } catch (error) {
      details = { error: getErrorMessage(error) };
    }
    const ok = Object.values(details).some((v) => typeof v === 'number' && v > 0);
    results.push({ name: check.name, ok, details });
  }
  return results;
}

/** Wraps a board check so one failing board is noted and the others still run. */
export function perBoard(
  name: string,
  boards: BoardRef[],
  read: (board: BoardRef) => Promise<number>,
): SourceCheck {
  return {
    name,
    run: async () => {
      const found: Record<string, number | string> = {};
      for (const board of boards) {
        try {
          found[board.slug] = await read(board);
        } catch (error) {
          found[board.slug] = getErrorMessage(error);
        }
      }
      return found;
    },
  };
}

const line = (details: CheckResult['details']) =>
  Object.entries(details)
    .map(([where, value]) =>
      typeof value === 'number' ? `- ${where}: ${String(value)} jobs` : `- ${where}: ${value}`,
    )
    .join('\n');

/** The issue text: what failed, and what the fixing run should do. */
export function issueBody(result: CheckResult, runUrl: string | null): string {
  return [
    `The nightly job-source check could not get jobs from **${result.name}**.`,
    '',
    line(result.details),
    '',
    runUrl ? `Run: ${runUrl}` : '',
    '',
    'For the Claude Code fix run: find why the reader in `apps/api/src` no longer works (the',
    "site's answer changed, a new address, a board that closed), fix it with a test, and open a",
    'pull request. Never merge it. If only one board closed, change the list in',
    '`apps/api/src/source-doctor/doctor.ts` instead.',
  ]
    .filter((text, i, all) => text !== '' || all[i - 1] !== '')
    .join('\n');
}

/** The few GitHub calls the doctor needs. */
export interface IssueApi {
  openIssues: () => Promise<{ number: number; title: string }[]>;
  create: (title: string, body: string) => Promise<void>;
  comment: (issue: number, body: string) => Promise<void>;
  close: (issue: number) => Promise<void>;
}

/**
 * Opens one issue per broken source (never a second one while it is open), and closes the
 * issue of a source that works again, with a short note. Safe to run twice.
 */
export async function report(
  results: CheckResult[],
  api: IssueApi,
  runUrl: string | null,
): Promise<{ opened: string[]; closed: string[] }> {
  const open = await api.openIssues();
  const opened: string[] = [];
  const closed: string[] = [];
  for (const result of results) {
    const issue = open.find((i) => i.title === issueTitle(result.name));
    if (!result.ok && !issue) {
      await api.create(issueTitle(result.name), issueBody(result, runUrl));
      opened.push(result.name);
    }
    if (result.ok && issue) {
      await api.comment(issue.number, `Works again:\n\n${line(result.details)}`);
      await api.close(issue.number);
      closed.push(result.name);
    }
  }
  return { opened, closed };
}

/** GitHub's REST API with the workflow's token, for one repository ("owner/name"). */
export function githubIssues(repo: string, token: string, fetchFn = fetch): IssueApi {
  const call = async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetchFn(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`GitHub answered ${String(res.status)} for ${method} ${path}`);
    return res.json();
  };
  return {
    openIssues: async () =>
      (await call(`/issues?state=open&labels=${LABEL}&per_page=100`)) as {
        number: number;
        title: string;
      }[],
    create: async (title, body) => {
      await call('/issues', 'POST', { title, body, labels: [LABEL] });
    },
    comment: async (issue, body) => {
      await call(`/issues/${String(issue)}/comments`, 'POST', { body });
    },
    close: async (issue) => {
      await call(`/issues/${String(issue)}`, 'PATCH', { state: 'closed' });
    },
  };
}

/** A short report for the log, one line per source. */
export function summary(results: CheckResult[]): string {
  return results
    .map((r) => `${r.ok ? 'OK    ' : 'BROKEN'} ${r.name}: ${JSON.stringify(r.details)}`)
    .join('\n');
}

/**
 * The whole nightly run. Without GITHUB_TOKEN (on your PC) it only prints the report.
 * Returns the exit code: 0 when it ran (a broken source is reported, not a failed run), 1 when
 * every source failed.
 */
export async function main(
  env: Record<string, string | undefined>,
  checks: SourceCheck[] = defaultChecks(),
  log: (text: string) => void = console.log,
): Promise<number> {
  const results = await runChecks(checks);
  log(summary(results));
  // Every source down at once is almost always the runner's network, not our readers: fail the
  // run (GitHub emails you) instead of opening an issue for each source.
  if (results.length > 1 && results.every((r) => !r.ok)) {
    log('Every source failed: most likely a network problem on the runner. No issues opened.');
    return 1;
  }
  const repo = env['GITHUB_REPOSITORY'];
  const token = env['GITHUB_TOKEN'];
  if (!repo || !token) return 0;
  const runUrl =
    env['GITHUB_RUN_ID'] && env['GITHUB_SERVER_URL']
      ? `${env['GITHUB_SERVER_URL']}/${repo}/actions/runs/${env['GITHUB_RUN_ID']}`
      : null;
  const done = await report(results, githubIssues(repo, token), runUrl);
  log(
    `Issues opened: ${done.opened.join(', ') || 'none'}; closed: ${done.closed.join(', ') || 'none'}`,
  );
  return 0;
}
