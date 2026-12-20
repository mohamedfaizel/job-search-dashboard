import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CheckResult, IssueApi, SourceCheck } from './doctor';
import {
  BOARDS,
  defaultChecks,
  githubIssues,
  issueBody,
  issueTitle,
  LABEL,
  main,
  perBoard,
  report,
  runChecks,
  summary,
} from './doctor';

const ok = (name: string, details: Record<string, number> = { search: 5 }): SourceCheck => ({
  name,
  run: () => Promise.resolve(details),
});

function fakeApi(open: { number: number; title: string }[] = []) {
  const calls: string[] = [];
  const api: IssueApi = {
    openIssues: () => Promise.resolve(open),
    create: (title, body) => {
      calls.push(`create ${title} ${body.split('\n')[0] ?? ''}`);
      return Promise.resolve();
    },
    comment: (issue, body) => {
      calls.push(`comment ${String(issue)} ${body.split('\n')[0] ?? ''}`);
      return Promise.resolve();
    },
    close: (issue) => {
      calls.push(`close ${String(issue)}`);
      return Promise.resolve();
    },
  };
  return { api, calls };
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('job-source doctor', () => {
  it('calls a source OK when one place gave jobs, broken when empty or failing', async () => {
    const results = await runChecks([
      ok('Arbeitsagentur'),
      ok('Arbeitnow', { 'page 1': 0 }),
      { name: 'lever', run: () => Promise.reject(new Error('500 Server Error')) },
      perBoard('greenhouse', BOARDS.slice(0, 2), (board) =>
        board.slug === 'stripe' ? Promise.reject(new Error('404 Not Found')) : Promise.resolve(3),
      ),
    ]);
    expect(results).toEqual([
      { name: 'Arbeitsagentur', ok: true, details: { search: 5 } },
      { name: 'Arbeitnow', ok: false, details: { 'page 1': 0 } },
      { name: 'lever', ok: false, details: { error: '500 Server Error' } },
      { name: 'greenhouse', ok: true, details: { stripe: '404 Not Found', gitlab: 3 } },
    ]);
    expect(summary(results)).toContain('BROKEN Arbeitnow: {"page 1":0}');
    expect(summary(results)).toContain('OK     Arbeitsagentur');
  });

  it('writes an issue that says what failed and what to do', () => {
    const result: CheckResult = {
      name: 'lever',
      ok: false,
      details: { palantir: 0, spotify: '404' },
    };
    const body = issueBody(result, 'https://github.com/o/r/actions/runs/1');
    expect(issueTitle('lever')).toBe('Source broken: lever');
    expect(body).toContain('- palantir: 0 jobs\n- spotify: 404');
    expect(body).toContain('Run: https://github.com/o/r/actions/runs/1');
    expect(body).toContain('Never merge it.');
    expect(issueBody(result, null)).not.toContain('Run:');
  });

  it('opens one issue per broken source and closes it when the source works again', async () => {
    const results: CheckResult[] = [
      { name: 'lever', ok: false, details: { palantir: 0 } },
      { name: 'ashby', ok: false, details: { ramp: 0 } },
      { name: 'Arbeitnow', ok: true, details: { 'page 1': 90 } },
      { name: 'recruitee', ok: true, details: { x: 1 } },
    ];
    const { api, calls } = fakeApi([
      { number: 7, title: 'Source broken: ashby' },
      { number: 8, title: 'Source broken: Arbeitnow' },
    ]);
    expect(await report(results, api, null)).toEqual({ opened: ['lever'], closed: ['Arbeitnow'] });
    expect(calls).toEqual([
      'create Source broken: lever The nightly job-source check could not get jobs from **lever**.',
      'comment 8 Works again:',
      'close 8',
    ]);
  });

  it("talks to GitHub's issues API with the token", async () => {
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(json([{ number: 1, title: 'Source broken: lever' }]))
      .mockReturnValueOnce(json({}))
      .mockReturnValueOnce(json({}))
      .mockReturnValueOnce(json({}))
      .mockReturnValueOnce(json({}, 403));
    const api = githubIssues('o/r', 'tok', fetchMock as typeof fetch);
    expect(await api.openIssues()).toEqual([{ number: 1, title: 'Source broken: lever' }]);
    await api.create('t', 'b');
    await api.comment(1, 'c');
    await api.close(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `https://api.github.com/repos/o/r/issues?state=open&labels=${LABEL}&per_page=100`,
    );
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer tok');
    expect(
      fetchMock.mock.calls.map((c): unknown[] => [(c[1] as RequestInit).method, c[0] as string]),
    ).toEqual([
      ['GET', expect.any(String)],
      ['POST', 'https://api.github.com/repos/o/r/issues'],
      ['POST', 'https://api.github.com/repos/o/r/issues/1/comments'],
      ['PATCH', 'https://api.github.com/repos/o/r/issues/1'],
    ]);
    expect(JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string)).toEqual({
      title: 't',
      body: 'b',
      labels: [LABEL],
    });
    await expect(api.close(2)).rejects.toThrow('GitHub answered 403 for PATCH /issues/2');
  });

  it('only prints the report without a GitHub token', async () => {
    const log = vi.fn();
    expect(await main({}, [ok('Arbeitsagentur')], log)).toBe(0);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('reports to GitHub in the nightly run', async () => {
    const fetchMock = vi.fn().mockReturnValueOnce(json([])).mockReturnValueOnce(json({}));
    vi.stubGlobal('fetch', fetchMock);
    const log = vi.fn();
    const code = await main(
      {
        GITHUB_REPOSITORY: 'o/r',
        GITHUB_TOKEN: 'tok',
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_RUN_ID: '42',
      },
      [ok('Arbeitnow', { 'page 1': 0 })],
      log,
    );
    expect(code).toBe(0);
    const body = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string) as {
      body: string;
    };
    expect(body.body).toContain('Run: https://github.com/o/r/actions/runs/42');
    expect(log).toHaveBeenLastCalledWith('Issues opened: Arbeitnow; closed: none');
  });

  it('checks the real readers: Arbeitsagentur, Arbeitnow and each career-page tool', async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      if (url.includes('arbeitsagentur')) {
        return json({
          ergebnisliste: [{ referenznummer: '1', stellenangebotsTitel: 'Dev', firma: 'A' }, {}],
        });
      }
      if (url.includes('arbeitnow')) {
        return json({ data: [{ slug: 's', title: 'Dev', company_name: 'A', url: 'u', tags: [] }] });
      }
      if (url.includes('greenhouse')) return json({ jobs: [] });
      return json({}, 500);
    });
    vi.stubGlobal('fetch', fetchMock);
    const checks = defaultChecks([
      { ats: 'greenhouse', slug: 'stripe' },
      { ats: 'lever', slug: 'palantir' },
    ]);
    expect(checks.map((c) => c.name)).toEqual([
      'Arbeitsagentur',
      'Arbeitnow',
      'greenhouse',
      'lever',
    ]);
    const results = await runChecks(checks);
    expect(results[0]).toEqual({ name: 'Arbeitsagentur', ok: true, details: { search: 1 } });
    expect(results[1]?.name).toBe('Arbeitnow');
    expect(results[2]).toEqual({ name: 'greenhouse', ok: false, details: { stripe: 0 } });
    expect(results[3]?.ok).toBe(false);
    expect(defaultChecks()).toHaveLength(2 + new Set(BOARDS.map((b) => b.ats)).size);
  });

  it('notes when Arbeitnow does not answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockReturnValueOnce(json({}, 503)).mockRejectedValueOnce(new TypeError('offline')),
    );
    const arbeitnow = defaultChecks([])[1]!;
    await expect(arbeitnow.run()).rejects.toThrow("Arbeitnow isn't answering right now (503)");
    await expect(arbeitnow.run()).rejects.toThrow("Arbeitnow isn't answering right now.");
  });

  it('fails the run instead of opening issues when every source is down', async () => {
    const log = vi.fn();
    const down = (name: string): SourceCheck => ({
      name,
      run: () => Promise.reject(new Error('x')),
    });
    expect(
      await main({ GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'o/r' }, [down('a'), down('b')], log),
    ).toBe(1);
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining('network problem'));
  });
});
