import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { location, router } from '@/test/navigation';
import { QuickPanel } from '../../components/QuickPanel';
import { OPEN_QUICK_PANEL } from '../../components/quickPanelEvents';
import { tipOf } from '../../test/tips';
import { JobsDashboard } from './JobsDashboard';
import { JOBS, makeJob } from './test/fixtures';
import {
  alertSkipped,
  chromeJobs,
  watchSuggestions,
  api,
  applications,
  applyQueue,
  kitRunChange,
  me,
  OFF_PAGE_JOB_ID,
  requests,
  server,
  tableSettings,
} from './test/server';

function renderDashboard(locale: 'en' | 'de' = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <QuickPanel />
        <JobsDashboard />
      </DataProvider>
    </Intl>,
  );
}

// The "All jobs" card asks for a one-row page just to read the total; skip that one.
const lastJobsPageVariables = () =>
  requests.filter((r) => r.operation === 'JobsPage' && r.variables['pageSize'] !== 1).at(-1)
    ?.variables;

const card = (name: RegExp) => screen.getByRole('button', { name });

/** Picks a status from the switch, or from "More ▾" when it waits there (0 jobs, or Hidden). */
async function pickCard(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  const inSwitch = screen.queryByRole('button', { name });
  if (inSwitch) {
    await user.click(inSwitch);
    return;
  }
  await user.click(screen.getByRole('button', { name: 'More' }));
  await user.click(screen.getByRole('menuitem', { name }));
}

/** The Apply queue is a tab of the Quick panel: open the panel, then the tab. */
async function openQueue(user: ReturnType<typeof userEvent.setup>, count: number) {
  await user.click(await screen.findByRole('button', { name: /^Open the Quick panel/ }));
  const panel = await screen.findByRole('dialog', { name: 'Quick panel' });
  const tab = within(panel).getByRole('tab', { name: /Apply queue/ });
  await waitFor(() => {
    expect(tab).toHaveTextContent(`Apply queue${String(count)}`);
  });
  await user.click(tab);
  return within(panel).getByRole('tabpanel');
}

describe('JobsDashboard', () => {
  it("shows What's new once, above the jobs", async () => {
    localStorage.removeItem('jsh.whatsNew.2026-11');
    renderDashboard();
    await screen.findByText('Senior Frontend Engineer');
    expect(screen.getByRole('heading', { name: "What's new" })).toBeInTheDocument();
  });

  it('shows jobs from the API', async () => {
    renderDashboard();

    expect(
      await screen.findByRole('button', { name: 'Senior Frontend Engineer' }),
    ).toBeInTheDocument();
    const row = screen.getByRole('button', { name: 'Senior Frontend Engineer' }).closest('tr')!;
    // The company sits under the title, and the country and workplace under the city.
    expect(within(row).getByText('Acme')).toBeInTheDocument();
    expect(within(row).getByText('$90k - $120k')).toBeInTheDocument();
    expect(within(row).getByText('Berlin')).toBeInTheDocument();
    expect(within(row).getByText('Germany · Remote')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: /Open posting for Senior/ })).toHaveAttribute(
      'href',
      'https://example.com/jobs/1',
    );
    expect(screen.getByText('Showing 1–2 of 2')).toBeInTheDocument();
  });

  it('shows the list in German', async () => {
    renderDashboard('de');

    expect(await screen.findByRole('heading', { name: 'Meine Jobs' })).toBeInTheDocument();
    const row = (await screen.findByRole('button', { name: 'Senior Frontend Engineer' })).closest(
      'tr',
    )!;
    expect(within(row).getByText('90 Tsd. $ – 120 Tsd. $')).toBeInTheDocument();
    expect(within(row).getByText('Deutschland · Remote')).toBeInTheDocument();
    expect(within(row).getByText('Visa-Unterstützung')).toBeInTheDocument();
    expect(
      within(row).getByRole('combobox', { name: 'Status für Senior Frontend Engineer bei Acme' }),
    ).toHaveDisplayValue('Nicht beworben');
    expect(
      within(row).getByRole('link', {
        name: 'Anzeige für Senior Frontend Engineer bei Acme öffnen',
      }),
    ).toBeInTheDocument();

    expect(screen.getByRole('columnheader', { name: /Details/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Bewertungen/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Alle Jobs/ })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Jobs suchen' })).toHaveAttribute(
      'placeholder',
      'Jobtitel oder Firma',
    );
    expect(screen.getByRole('button', { name: /^Veröffentlicht filtern/ })).toBeInTheDocument();
    expect(screen.getByText('1–2 von 2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Job (Firma) filtern' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Acme' }));
    expect(
      await screen.findByRole('button', { name: 'Job (Firma) filtern (1 ausgewählt)' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 Filter aktiv')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Spalten/ }));
    expect(screen.getByRole('dialog', { name: 'Spalten ein- oder ausblenden' })).toHaveTextContent(
      'Fähigkeiten',
    );
  });

  it('sorts on the server when a header is clicked', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    // Details sorts by salary.
    await userEvent.click(screen.getByRole('button', { name: /^details/i }));
    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({
        sort: { field: 'SALARY', direction: 'ASC' },
      });
    });
    expect(screen.getByRole('columnheader', { name: /details/i })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
  });

  it('filters by a column value', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    // The Job column filters by company.
    await userEvent.click(screen.getByRole('button', { name: 'Filter Job (Company)' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Acme' }));

    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({
        filter: { companies: ['Acme'] },
        page: 1,
      });
    });
    expect(
      screen.getByRole('button', { name: 'Filter Job (Company) (1 selected)' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 filter active')).toBeInTheDocument();
  });

  it('shows what each ad says about visas and filters by it', async () => {
    renderDashboard();
    const table = await screen.findByRole('table');
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    expect(within(table).getByText('Visa support')).toBeInTheDocument();
    expect(within(table).getByText('No sponsorship')).toBeInTheDocument();

    // One funnel on the Details column filters seniority and visa.
    await userEvent.click(
      screen.getByRole('button', { name: 'Filter Details (Seniority · Visa)' }),
    );
    const visaList = screen.getByRole('list', { name: 'Visa' });
    await userEvent.click(within(visaList).getByRole('checkbox', { name: 'Visa support' }));

    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({ filter: { visas: ['OFFERS'] } });
    });
    expect(
      screen.getByRole('button', { name: 'Filter Details (Seniority · Visa) (1 selected)' }),
    ).toBeInTheDocument();
  });

  it('shows the job popup in German', async () => {
    renderDashboard('de');
    await userEvent.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));

    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    expect(within(dialog).getByText(/Veröffentlicht am 24\. Okt\. 2026/)).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Bewerbungsstatus' })).toHaveDisplayValue(
      'Nicht beworben',
    );
    expect(
      await within(dialog).findByRole('region', { name: 'Fähigkeiten und Schlagwörter' }),
    ).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('tab', { name: /Bewerben/ }));
    expect(within(dialog).getByRole('list', { name: 'Bewerbungsschritte' })).toHaveTextContent(
      'Mit Claude schreiben',
    );
    expect(
      await within(dialog).findByRole('button', { name: /Prompt kopieren und Claude öffnen/ }),
    ).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('tab', { name: 'Anzeige' }));
    expect(
      within(dialog).getByRole('link', { name: 'Original-Anzeige öffnen' }),
    ).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('tab', { name: 'KI-Score' }));
    expect(within(dialog).getByText(/kostet jeder Lauf Guthaben/)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
    expect(
      screen.queryByRole('dialog', { name: 'Senior Frontend Engineer' }),
    ).not.toBeInTheDocument();
  });

  it('opens the description in a popup', async () => {
    renderDashboard();
    await userEvent.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));

    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    // Opens on the Fit tab; the ad has its own tab.
    expect(within(dialog).getByRole('tab', { name: 'Fit' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Job ad' }));
    // The table page has no ad text: the popup loads it.
    expect(
      await within(dialog).findByText(/build the dashboard of the future/i),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.operation === 'JobAd')).toBe(true);
    expect(within(dialog).getByRole('link', { name: /open original posting/i })).toHaveAttribute(
      'href',
      'https://example.com/jobs/1',
    );

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(
      screen.queryByRole('dialog', { name: 'Senior Frontend Engineer' }),
    ).not.toBeInTheDocument();
  });

  it('opens with the newest jobs first and shows each job’s Fit %', async () => {
    server.use(
      api.query('JobsPage', ({ variables }) => {
        requests.push({ operation: 'JobsPage', variables });
        return HttpResponse.json({
          data: {
            jobsPage: {
              items: [
                makeJob({ fitScore: 82 }),
                makeJob({ id: 'job-2', title: 'Backend Developer', fitScore: null }),
              ],
              total: 2,
              page: 1,
              pageSize: 25,
            },
          },
        });
      }),
    );
    renderDashboard();

    const fit = await screen.findByRole('button', {
      name: 'Fit 82%: Senior Frontend Engineer',
    });
    expect(lastJobsPageVariables()).toMatchObject({
      sort: { field: 'POSTED_AT', direction: 'DESC' },
    });
    expect(screen.getByRole('columnheader', { name: /Posted/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    // Resume-Matcher's Match column waits in the Columns menu.
    expect(screen.queryByRole('columnheader', { name: /Match/ })).not.toBeInTheDocument();

    await userEvent.click(fit);
    expect(screen.getByRole('dialog', { name: 'Senior Frontend Engineer' })).toBeInTheDocument();
  });

  it('shows a guessed Fit as "~54%" for an ad with no text', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [makeJob({ fitScore: 54, fitEstimate: true })],
              total: 1,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    renderDashboard();

    const guess = await screen.findByRole('button', {
      name: 'Fit about 54% (a guess from the title): Senior Frontend Engineer',
    });
    expect(guess).toHaveTextContent('~54%');
    await userEvent.click(guess);
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    expect(within(dialog).getByText('~54% fit')).toBeVisible();
  });

  it('links Adzuna jobs to Adzuna and marks a job also found on another board', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [makeJob({ source: 'ADZUNA', provider: 'adzuna', alsoOn: ['arbeitnow'] })],
              total: 1,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    // The Source column starts hidden: switch it on, as a saved choice would.
    localStorage.setItem('jobsearch.dashboard.columns', JSON.stringify({ provider: true }));
    renderDashboard();

    const link = await screen.findByRole('link', { name: 'Jobs by Adzuna' });
    expect(link).toHaveAttribute('href', 'https://www.adzuna.de');
    expect(tipOf(screen.getByText('+ Arbeitnow'))).toBe('Also found on Arbeitnow. Saved once.');
  });

  it('says which hiring system a job from The Jobs API came through', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [
                makeJob({ id: '1', source: 'THEJOBSAPI', provider: 'workday' }),
                makeJob({ id: '2', title: 'Second job', source: 'THEJOBSAPI', provider: null }),
              ],
              total: 2,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    localStorage.setItem('jobsearch.dashboard.columns', JSON.stringify({ provider: true }));
    renderDashboard();
    expect(await screen.findByText('The Jobs API via Workday')).toBeVisible();
    expect(screen.getByText('The Jobs API')).toBeVisible();
  });

  it('tags jobs from job alert emails with the board that sent the alert', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [
                makeJob({ source: 'EMAIL_ALERT', provider: 'stepstone', alsoOn: ['greenhouse'] }),
              ],
              total: 1,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    localStorage.setItem('jobsearch.dashboard.columns', JSON.stringify({ provider: true }));
    renderDashboard();

    const alert = (await screen.findByText('StepStone')).closest('span') as HTMLElement;
    expect(tipOf(alert)).toBe('From your StepStone job alert email');
    expect(screen.getByText('+ Greenhouse')).toBeInTheDocument();
  });

  it('marks email jobs that still wait for their full ad', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [
                makeJob({
                  id: 'mail-1',
                  source: 'EMAIL_ALERT',
                  provider: 'linkedin',
                  hasAd: false,
                  url: 'https://www.linkedin.com/jobs/view/1',
                }),
              ],
              total: 1,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    localStorage.setItem('jobsearch.dashboard.columns', JSON.stringify({ provider: true }));
    renderDashboard();

    // A gold info mark by the title, not a chip in the Source column.
    const mark = await screen.findByRole('button', { name: 'Looking for full ad…' });
    expect(mark).toHaveAccessibleDescription(expect.stringContaining('looks for the full ad'));
    expect(mark.closest('[data-looking-for-ad]')).not.toBeNull();
    // The source opens the ad, and + Job Hunter then knows which email job it is.
    const source = screen.getByRole('link', { name: 'LinkedIn' });
    expect(source).toHaveAttribute('href', 'https://www.linkedin.com/jobs/view/1');
    expect(source).toHaveAttribute('target', '_blank');
    source.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await userEvent.click(source);
    expect(JSON.parse(localStorage.getItem('jobsearch.getItNow') ?? '{}')).toMatchObject({
      jobId: 'mail-1',
    });
  });

  it('shows the Apply kit score next to Fit, for jobs with a saved Claude reply', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [
                makeJob({ fitScore: 84, applyScore: 88 }),
                makeJob({ id: 'job-2', title: 'Backend Developer', fitScore: 60 }),
              ],
              total: 2,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    renderDashboard();

    const score = await screen.findByRole('button', {
      name: 'Kit 88%: apply kit score for Senior Frontend Engineer',
    });
    // Shown in the Scores column, labelled Kit, next to Fit.
    expect(screen.getByRole('columnheader', { name: /Scores/ })).toBeInTheDocument();
    expect(score).toHaveTextContent('Kit 88%');
    expect(
      screen.queryByRole('button', { name: /apply kit score for Backend Developer/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(score);
    expect(screen.getByRole('dialog', { name: 'Senior Frontend Engineer' })).toBeInTheDocument();
  });

  it('marks jobs imported since your last visit as New, with a chip to show only those', async () => {
    server.use(
      api.mutation('StartJobsVisit', () =>
        HttpResponse.json({ data: { startJobsVisit: '2026-10-29T18:00:00.000Z' } }),
      ),
    );
    const user = userEvent.setup();
    renderDashboard();

    const chip = await screen.findByRole('button', { name: /^New\s*1$/ });
    const backend = screen.getByRole('button', { name: 'Backend Developer' }).closest('tr')!;
    expect(within(backend).getByText('New')).toBeInTheDocument();
    const frontend = screen
      .getByRole('button', { name: 'Senior Frontend Engineer' })
      .closest('tr')!;
    expect(within(frontend).queryByText('New')).not.toBeInTheDocument();

    await user.click(chip);
    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({
        filter: { createdAfter: '2026-10-29T18:00:00.000Z' },
      });
    });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('button', { name: 'Backend Developer' })).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Senior Frontend Engineer' }),
      ).not.toBeInTheDocument();
    });
    // New is a view of the list: All jobs neither changes its count nor looks selected.
    const all = screen.getByRole('button', { name: /^All jobs/ });
    expect(all).toHaveAttribute('aria-pressed', 'false');
    expect(all).toHaveTextContent(/All jobs\s*\d+/);
    await user.click(all);
    await waitFor(() => {
      expect(chip).toHaveAttribute('aria-pressed', 'false');
    });
    expect(all).toHaveAttribute('aria-pressed', 'true');
  });

  it('tells a brand-new account there are no jobs yet, and points at the search line', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({ data: { jobsPage: { items: [], total: 0, page: 1, pageSize: 25 } } }),
      ),
    );
    renderDashboard('de');

    expect(await screen.findByText('Noch keine Jobs')).toBeInTheDocument();
    expect(screen.getByText(/Gib oben in der Suchzeile einen Jobtitel ein/)).toBeVisible();
    // Not the "clear your filters" hint: there are no filters to clear.
    expect(screen.queryByText(/Setz ein paar Filter zurück/)).not.toBeInTheDocument();
  });

  it('says every job is on the Tracker when nothing is left and no filter is set', async () => {
    const job = JOBS[0] as (typeof JOBS)[number];
    applications.push({
      status: 'APPLIED',
      updatedAt: '2026-10-26T09:00:00.000Z',
      followedUpAt: null,
      followUpDue: false,
      job: { ...job, applicationStatus: 'APPLIED' },
    });
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({ data: { jobsPage: { items: [], total: 0, page: 1, pageSize: 25 } } }),
      ),
    );
    renderDashboard();

    expect(await screen.findByText(/All your jobs are on the Tracker now/)).toBeInTheDocument();
    expect(screen.queryByText(/Try clearing some filters/)).not.toBeInTheDocument();
  });

  it('leaves no empty space under the page buttons', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    expect(screen.getByTestId('pager')).not.toHaveClass('pb-20');
  });

  it('says to clear filters when a search finds nothing', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({ data: { jobsPage: { items: [], total: 0, page: 1, pageSize: 25 } } }),
      ),
    );
    await user.type(screen.getByRole('searchbox'), 'zzz');

    expect(await screen.findByText(/Try clearing some filters/)).toBeInTheDocument();
    expect(screen.queryByText('No jobs yet')).not.toBeInTheDocument();
  });

  it('shows All jobs, puts statuses with no jobs under More, and opens one from there', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    expect(card(/^All jobs/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /^Interviewing/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'More' }));
    const menu = screen.getByRole('menu', { name: 'More' });
    expect(within(menu).getByRole('menuitem', { name: /^New/ })).toHaveTextContent('New0');
    for (const name of [/^Saved/, /^Applied/, /^Interviewing/, /^Offer/, /^Rejected/, /^Hidden/]) {
      expect(within(menu).getByRole('menuitem', { name })).toBeInTheDocument();
    }
    // Esc closes it; a click outside too.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // A picked status moves into the switch, pressed.
    await pickCard(user, /^Offer/);
    expect(card(/^Offer/)).toHaveAttribute('aria-pressed', 'true');
    // The New chip is a view of All jobs: it shows only while it has jobs or is on.
    await pickCard(user, /^New/);
    expect(card(/^New/)).toHaveAttribute('aria-pressed', 'true');
  });

  describe('saved settings', () => {
    it('puts back the filters and sort you saved, loading the table once', async () => {
      tableSettings.current = JSON.stringify({
        filters: { countryCodes: ['DE'], workplaces: ['REMOTE'] },
        sort: { field: 'SALARY', direction: 'DESC' },
        postedWithinDays: 7,
        minFit: 70,
        pageSize: 50,
        columns: { details: false },
      });
      renderDashboard();

      await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
      expect(lastJobsPageVariables()).toMatchObject({
        pageSize: 50,
        sort: { field: 'SALARY', direction: 'DESC' },
        filter: { countryCodes: ['DE'], workplaces: ['REMOTE'], minFit: 70 },
      });
      expect(screen.queryByRole('columnheader', { name: /Details/ })).not.toBeInTheDocument();
      // The defaults were never asked for first.
      expect(
        requests.filter((r) => r.operation === 'JobsPage' && r.variables['sort'] !== undefined),
      ).not.toContainEqual(
        expect.objectContaining({ variables: expect.objectContaining({ pageSize: 25 }) }),
      );
    });

    it('ignores saved text it cannot use', async () => {
      tableSettings.current =
        '{"sort":{"field":"NOPE","direction":"UP"},"filters":{"x":["y"]},"minFit":500}';
      renderDashboard();

      await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
      expect(lastJobsPageVariables()).toMatchObject({
        sort: { field: 'POSTED_AT', direction: 'DESC' },
      });
      expect(lastJobsPageVariables()).toMatchObject({
        filter: { hideExpired: true, hideApplied: true },
      });
    });

    it('saves a change once you stop clicking, and nothing before', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
      expect(requests.filter((r) => r.operation === 'SaveTableSettings')).toEqual([]);

      await user.click(screen.getByRole('button', { name: /^Filter Location \(City/ }));
      await user.click(screen.getByRole('checkbox', { name: 'Remote' }));

      await waitFor(
        () => {
          expect(requests.filter((r) => r.operation === 'SaveTableSettings')).toHaveLength(1);
        },
        { timeout: 3000 },
      );
      expect(JSON.parse(tableSettings.current!)).toMatchObject({
        filters: { workplaces: ['REMOTE'] },
        sort: { field: 'POSTED_AT', direction: 'DESC' },
      });
    });

    it('keeps the columns this browser remembered when nothing is saved yet', async () => {
      localStorage.setItem('jobsearch.dashboard.columns', '{"details":false}');
      renderDashboard();
      await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
      expect(screen.queryByRole('columnheader', { name: /Details/ })).not.toBeInTheDocument();
    });
  });

  it('recalculates Fit on request', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    await userEvent.click(screen.getByRole('button', { name: 'Recalculate Fit' }));
    await waitFor(() => {
      expect(requests).toContainEqual({ operation: 'RecalculateFit', variables: {} });
    });
  });

  it('shows your AI matcher score in the Scores column', async () => {
    server.use(
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [
                makeJob({ matchStatus: 'READY', matchScore: 81.6 }),
                makeJob({ id: 'job-2', title: 'Backend Developer', matchStatus: 'PENDING' }),
              ],
              total: 2,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    renderDashboard();

    const score = await screen.findByRole('button', {
      name: 'AI 82: resume match for Senior Frontend Engineer',
    });
    expect(screen.getByText('Matching…')).toBeInTheDocument();

    await userEvent.click(score);
    expect(screen.getByRole('dialog', { name: 'Senior Frontend Engineer' })).toBeInTheDocument();
  });

  it('hides the AI score and its tab while an admin has it switched off', async () => {
    server.use(
      api.query('AiScoreEnabled', () => HttpResponse.json({ data: { aiScoreEnabled: false } })),
      api.query('JobsPage', () =>
        HttpResponse.json({
          data: {
            jobsPage: {
              items: [makeJob({ matchStatus: 'READY', matchScore: 81.6 })],
              total: 1,
              page: 1,
              pageSize: 25,
            },
          },
        }),
      ),
    );
    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    await waitFor(() => {
      expect(within(dialog).queryByRole('tab', { name: 'AI score' })).toBeNull();
    });
    expect(within(dialog).getByRole('tab', { name: 'Job ad' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /resume match for/ })).toBeNull();
  });

  it('hides and shows columns from the Columns menu, and remembers the choice', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    expect(screen.getByRole('columnheader', { name: /Details/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Columns/ }));
    const menu = screen.getByRole('dialog', { name: 'Show or hide columns' });
    // The title opens the popup, so it can't be switched off.
    expect(within(menu).getByRole('checkbox', { name: /^Job/ })).toBeDisabled();
    await userEvent.click(within(menu).getByRole('checkbox', { name: 'Details' }));

    expect(screen.queryByRole('columnheader', { name: /Details/ })).not.toBeInTheDocument();
    expect(screen.queryByText('$90k - $120k')).not.toBeInTheDocument();
    // Details plus the six columns that start hidden.
    expect(screen.getByRole('button', { name: /Columns/ })).toHaveAccessibleName(
      /^Columns\s*7\s*hidden$/,
    );
    await waitFor(
      () => {
        expect(JSON.parse(tableSettings.current!)).toMatchObject({ columns: { details: false } });
      },
      { timeout: 3000 },
    );

    await userEvent.click(within(menu).getByRole('button', { name: 'Show all columns' }));
    expect(screen.getByRole('columnheader', { name: /Details/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Industry/ })).toBeInTheDocument();

    // Columns that read a field (Skills) have ids too, so only that one goes.
    await userEvent.click(within(menu).getByRole('checkbox', { name: 'Skills' }));
    expect(screen.queryByRole('columnheader', { name: /Skills/ })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Function/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Columns/ })).toHaveAccessibleName(
      /^Columns\s*1\s*hidden$/,
    );
  });

  it('starts with only the columns you decide on, the rest in the menu', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    for (const name of [
      /Match/,
      /Skills/,
      /Seniority/,
      /Salary/,
      /Visa/,
      /Language/,
      /Source/,
      /Workplace/,
      /Industry/,
    ]) {
      expect(screen.queryByRole('columnheader', { name })).not.toBeInTheDocument();
    }
    // The Job header holds the search box, so its name doesn't start with "Job".
    for (const name of [/Job/, /Scores/, /Location/, /Posted/, /Details/, /Status/]) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }

    await userEvent.click(screen.getByRole('button', { name: /Columns/ }));
    const menu = screen.getByRole('dialog', { name: 'Show or hide columns' });
    expect(within(menu).getByRole('checkbox', { name: 'Workplace' })).not.toBeChecked();
    await userEvent.click(within(menu).getByRole('checkbox', { name: 'Workplace' }));
    expect(screen.getByRole('columnheader', { name: /Workplace/ })).toBeInTheDocument();
    await waitFor(
      () => {
        expect(JSON.parse(tableSettings.current!)).toMatchObject({ columns: { workplace: true } });
      },
      { timeout: 3000 },
    );
  });

  it('starts with the columns hidden on an earlier visit', async () => {
    localStorage.setItem('jobsearch.dashboard.hiddenColumns', '["salary","match"]');
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    expect(screen.queryByRole('columnheader', { name: /Salary/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Match/ })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Location/ })).toBeInTheDocument();
  });

  it('shows counts above the table', async () => {
    renderDashboard();

    const jobsFound = (await screen.findByText('All jobs')).closest('button')!;
    await waitFor(() => {
      expect(within(jobsFound).getByText('2')).toBeInTheDocument();
    });
    expect(jobsFound).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows a card’s jobs in the table when you click it', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    await pickCard(user, /^Applied/);
    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({
        filter: { applicationStatuses: ['APPLIED'], hideExpired: true },
      });
    });
    expect(card(/^Applied/)).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Senior Frontend Engineer' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Backend Developer' })).toBeInTheDocument();
    // "All jobs" still counts every status.
    expect(within(card(/^All jobs/)).getByText('2')).toBeInTheDocument();

    // Clicking the card that is on goes back to all jobs.
    await user.click(card(/^Applied/));
    expect(card(/^All jobs/)).toHaveAttribute('aria-pressed', 'true');
    expect(lastJobsPageVariables()).toMatchObject({
      filter: { hideExpired: true, hideApplied: true },
    });
  });

  it('hides a job from its popup, with Undo', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });

    await user.click(within(dialog).getByRole('button', { name: 'Hide this job' }));

    expect(await screen.findByRole('status')).toHaveTextContent(/Hid/);
    expect(requests).toContainEqual({ operation: 'HideJob', variables: { id: 'job-1' } });
  });

  it('goes to the Apply tab from the footer and marks the job Applied', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });

    await user.click(within(dialog).getByRole('button', { name: 'Apply →' }));
    expect(within(dialog).getByRole('tab', { name: /^Apply/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Mark Applied' }));
    await waitFor(() => {
      expect(requests).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: 'job-1', status: 'APPLIED' },
      });
    });
  });

  it('maximizes the job popup and restores it', async () => {
    renderDashboard();
    await userEvent.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Maximize' }));
    expect(dialog).toHaveClass('w-screen');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Restore size' }));
    expect(dialog).toHaveClass('max-w-3xl');
  });

  it('minimizes the job popup to a small bar and opens it again where you left it', async () => {
    renderDashboard();
    await userEvent.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Job ad' }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Minimize' }));
    // Still open (no close), now the small bar with the job's title.
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).queryByRole('tablist')).toBeNull();
    expect(dialog).toHaveClass('lg:bottom-5');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Open the job again' }));
    expect(within(dialog).getByRole('tab', { name: 'Job ad' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // The bar's X closes the job.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Minimize' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(
      screen.queryByRole('dialog', { name: 'Senior Frontend Engineer' }),
    ).not.toBeInTheDocument();
  });

  it('keeps several minimized jobs side by side and opens each one again', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const first = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    await user.click(within(first).getByRole('tab', { name: 'Job ad' }));
    await user.click(within(first).getByRole('button', { name: 'Minimize' }));

    await user.click(screen.getByRole('button', { name: 'Backend Developer' }));
    const second = screen.getByRole('dialog', { name: 'Backend Developer' });
    await user.click(within(second).getByRole('button', { name: 'Minimize' }));

    // Two bars: the newest on the right (slot 0), the older one to its left.
    expect(first).toHaveAttribute('open');
    expect(second).toHaveAttribute('open');
    expect(second.style.getPropertyValue('--slot')).toBe('0');
    expect(first.style.getPropertyValue('--slot')).toBe('1');

    // The first one opens again where you left it; the other stays a bar.
    await user.click(within(first).getByRole('button', { name: 'Open the job again' }));
    expect(
      await within(first).findByRole('tab', { name: 'Job ad', selected: true }),
    ).toBeInTheDocument();
    expect(within(second).queryByRole('tablist')).toBeNull();
    expect(second.style.getPropertyValue('--slot')).toBe('0');

    // Closing the open one leaves the bar.
    await user.click(within(first).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Senior Frontend Engineer' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Backend Developer' })).toHaveAttribute('open');
  });

  it('updates the application status from the table', async () => {
    renderDashboard();
    const select = await screen.findByRole('combobox', {
      name: 'Status for Senior Frontend Engineer at Acme',
    });

    await userEvent.selectOptions(select, 'Applied');

    await waitFor(() => {
      expect(requests).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: 'job-1', status: 'APPLIED' },
      });
    });
  });

  it('hides a job, lists it under Hidden jobs and brings it back', async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(
      await screen.findByRole('button', { name: 'Hide Senior Frontend Engineer at Acme' }),
    );

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Hid “Senior Frontend Engineer” at Acme.',
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Senior Frontend Engineer' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Backend Developer' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'More' }));
    await waitFor(() => {
      expect(screen.getByRole('menuitem', { name: /^Hidden/ })).toHaveTextContent('Hidden1');
    });
    await user.click(screen.getByRole('menuitem', { name: /^Hidden/ }));

    expect(screen.getByRole('heading', { name: 'Hidden jobs' })).toBeInTheDocument();
    expect(lastJobsPageVariables()).toMatchObject({ filter: { hidden: true } });
    await user.click(
      await screen.findByRole('button', { name: 'Unhide Senior Frontend Engineer at Acme' }),
    );
    expect(await screen.findByText('No hidden jobs match.')).toBeInTheDocument();

    await user.click(card(/^All jobs/));
    expect(
      await screen.findByRole('button', { name: 'Senior Frontend Engineer' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'My Jobs' })).toBeInTheDocument();
  });

  it('lists the jobs your rules skipped under Skipped, with why, and a link to the rules', async () => {
    alertSkipped.count = 3;
    const user = userEvent.setup();
    renderDashboard();
    const skipped = await screen.findByRole('button', { name: /^Skipped/ });
    expect(skipped).toHaveTextContent('Skipped3');
    expect(tipOf(skipped)).toContain('held back');
    await user.click(skipped);

    expect(screen.getByRole('heading', { name: 'Skipped by your rules' })).toBeInTheDocument();
    const opened: unknown[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener(OPEN_QUICK_PANEL, listen);
    await user.click(screen.getByRole('button', { name: /Edit the rules/ }));
    window.removeEventListener(OPEN_QUICK_PANEL, listen);
    expect(opened).toEqual(['saved']);
    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({ filter: { skipped: true } });
    });
    // Skipped lists them however old: the Posted filter is not sent.
    expect(lastJobsPageVariables()?.['filter']).not.toHaveProperty('postedAfter');
    expect(await screen.findByText('Title word')).toBeInTheDocument();
    expect(screen.getByText('Needs fluent German')).toBeInTheDocument();

    // Hidden and Skipped never show together.
    await pickCard(user, /^Hidden/);
    expect(screen.getByRole('heading', { name: 'Hidden jobs' })).toBeInTheDocument();
    expect(lastJobsPageVariables()).toMatchObject({ filter: { hidden: true } });
  });

  it('lists link-only alert jobs with a "Get it now" link each', async () => {
    for (let i = 0; i < 12; i++) {
      chromeJobs.push({
        ref: `js-${i}`,
        jobId: `job-${i}`,
        url: `https://click.stepstone.de/${i}`,
        title: `Developer ${i}`,
        company: 'Acme',
      });
    }
    const user = userEvent.setup();
    renderDashboard();
    // They live in the Quick panel's One click tab, not on the page.
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    expect(screen.queryByText('12 jobs need one click')).not.toBeInTheDocument();
    await user.click(
      await screen.findByRole('button', { name: 'Open the Quick panel, 12 things to do' }),
    );
    await user.click(screen.getByRole('tab', { name: /^One click/ }));
    const panel = screen.getByRole('tabpanel', { name: 'One click' });
    // No count badge and no extra ⓘ: the tab shows the count, the guide ⓘ explains the button.
    expect(within(panel).queryByText('12 jobs need one click')).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'About Claude in Chrome' })).toBeNull();
    const links = within(panel).getAllByRole('link', { name: /^Get it now/ });
    expect(links).toHaveLength(10);
    expect(links[0]).toHaveAttribute('href', 'https://click.stepstone.de/0');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(within(panel).getByText('+ 2 more after these')).toBeVisible();

    // Pressing it remembers the job, so the + Job Hunter window fills this one.
    links[0]!.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await user.click(links[0]!);
    expect(JSON.parse(localStorage.getItem('jobsearch.getItNow') ?? '{}')).toMatchObject({
      jobId: 'job-0',
    });
    expect(
      within(panel).getByRole('button', { name: 'Copy prompt for Claude in Chrome (all 10)' }),
    ).toBeVisible();
  });

  it('suggests watching a company that came up in 3 alerts', async () => {
    watchSuggestions.push(
      { companyId: 1, company: 'Zalando SE', board: 'greenhouse:zalando', jobs: 5 },
      { companyId: 2, company: 'Delivery Hero', board: 'smartrecruiters:deliveryhero', jobs: 3 },
    );
    const user = userEvent.setup();
    renderDashboard();
    const card = within(await screen.findByRole('region', { name: 'Suggestions' }));
    expect(card.getByText('Greenhouse · 5 alert jobs')).toBeVisible();
    expect(card.getByText('SmartRecruiters · 3 alert jobs')).toBeVisible();

    await user.click(card.getByRole('button', { name: "Watch Zalando SE's career page" }));
    expect(
      await card.findByText(
        'Added Zalando SE to “Backend Berlin”. Its next run reads the career page.',
      ),
    ).toBeVisible();
    await user.click(card.getByRole('button', { name: 'No thanks, Delivery Hero' }));
    expect(requests).toContainEqual({ operation: 'WatchCompany', variables: { companyId: 1 } });
    expect(requests).toContainEqual({
      operation: 'DismissWatchSuggestion',
      variables: { companyId: 2 },
    });
    await waitFor(() => {
      expect(card.queryByText('Delivery Hero')).not.toBeInTheDocument();
    });
  });

  it('shows no "Skipped" chip when nothing was skipped', async () => {
    renderDashboard();
    expect(await screen.findByRole('button', { name: 'Backend Developer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Skipped by your rules/ })).not.toBeInTheDocument();
  });

  it('undoes a hide', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(
      await screen.findByRole('button', { name: 'Hide Backend Developer at Beta GmbH' }),
    );

    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    expect(await screen.findByRole('button', { name: 'Backend Developer' })).toBeInTheDocument();
    expect(requests.map((r) => r.operation)).toContain('UnhideJob');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the API error when loading fails', async () => {
    server.use(
      api.query('JobsPage', () => HttpResponse.json({ errors: [{ message: 'Database is down' }] })),
    );
    renderDashboard();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load jobs: Database is down',
    );
  });

  it('filters from the column headers: where, posted and Fit ≥', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    // Location's funnel covers the city, the country and remote / hybrid / on-site.
    await user.click(
      screen.getByRole('button', { name: /^Filter Location \(City · Country · Workplace\)/ }),
    );
    await user.click(screen.getByRole('checkbox', { name: 'Remote' }));
    await user.click(screen.getByRole('checkbox', { name: 'Germany' }));
    // The table opens on any time; a week is your own choice, so it counts as a filter.
    await user.click(screen.getByRole('button', { name: /^Filter Posted/ }));
    expect(screen.getByRole('radio', { name: 'Any time' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Last week' }));
    await user.click(screen.getByRole('button', { name: 'Filter Scores' }));
    await user.click(screen.getByRole('button', { name: '≥ 70%' }));
    expect(screen.getByRole('spinbutton', { name: 'Lowest Fit %' })).toHaveValue(70);

    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({
        filter: {
          workplaces: ['REMOTE'],
          countryCodes: ['DE'],
          postedAfter: expect.any(String) as unknown,
          minFit: 70,
        },
      });
    });
    expect(screen.getByText('4 filters active')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByText('4 filters active')).toBeNull();
    expect(screen.getByRole('button', { name: 'Filter Scores' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Filter Posted/ })).toBeInTheDocument();
    // Clear all goes back to "any time": no Posted filter at all.
    // "Showing" goes first in the bar and looks like All jobs; no ✕, Any time is in the list.
    const posted = screen.getByRole('button', { name: 'Showing: Any time' });
    expect(lastJobsPageVariables()?.['filter']).not.toHaveProperty('postedAfter');
    await user.click(posted);
    expect(screen.getByRole('button', { name: 'Any time' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Last 2 weeks' }));
    await waitFor(() => {
      expect(lastJobsPageVariables()?.['filter']).toHaveProperty('postedAfter');
    });
    expect(screen.queryByRole('button', { name: 'Last 2 weeks' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Showing: Last 2 weeks' }));
    await user.click(screen.getByRole('button', { name: 'Any time' }));
    await waitFor(() => {
      expect(lastJobsPageVariables()?.['filter']).not.toHaveProperty('postedAfter');
    });
  });

  it('types a Fit % of your own, and clears it from the panel', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    await user.click(screen.getByRole('button', { name: 'Filter Scores' }));
    await user.type(screen.getByRole('spinbutton', { name: 'Lowest Fit %' }), '85');
    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({ filter: { minFit: 85 } });
    });
    expect(screen.getByRole('button', { name: /^Filter Scores \(1/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filter' }));
    await waitFor(() => {
      expect(lastJobsPageVariables()?.filter).not.toHaveProperty('minFit');
    });
  });

  describe('on a phone', () => {
    beforeEach(() => {
      // jsdom has no matchMedia (so tests get the desktop); this one says "phone".
      vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
          matches: true,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        })),
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('keeps the job popup footer to one row, with the rest behind More', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
      const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
      expect(within(dialog).queryByRole('combobox', { name: 'Application status' })).toBeNull();
      expect(within(dialog).getAllByRole('button', { name: 'Save to tracker' })).toHaveLength(2);
      expect(within(dialog).getAllByRole('button', { name: 'Hide this job' })).toHaveLength(2);
      expect(within(dialog).getByRole('button', { name: 'Apply →' })).toBeInTheDocument();

      const more = within(dialog).getByRole('button', { name: /^More: status/ });
      await user.click(more);
      expect(more).toHaveAttribute('aria-expanded', 'true');
      expect(
        within(dialog).getByRole('combobox', { name: 'Application status' }),
      ).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: /open original posting/i })).toBeVisible();
      await user.keyboard('{Escape}');
      expect(more).toHaveAttribute('aria-expanded', 'false');
    });

    it('saves, deletes and hides from the phone popup footer, each with its tip', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
      const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
      const save = within(dialog).getAllByRole('button', { name: 'Save to tracker' })[1]!;
      expect(tipOf(save)).toBe('Save to tracker');
      await user.click(save);
      const hide = within(dialog).getAllByRole('button', { name: 'Hide this job' })[1]!;
      expect(tipOf(hide)).toBe('Hide this job');

      await user.click(within(dialog).getByRole('button', { name: /^More: status/ }));
      const remove = within(dialog)
        .getAllByRole('button', { name: /^Delete/ })
        .at(-1)!;
      expect(tipOf(remove)).not.toBe('');
      await user.click(remove);
      expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    });

    it('hides a job from the phone popup footer', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
      const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
      await user.click(within(dialog).getAllByRole('button', { name: 'Hide this job' })[1]!);
      expect(await screen.findByRole('status')).toBeInTheDocument();
    });

    it('gives every control in a job card a 44 px tap area', async () => {
      const user = userEvent.setup();
      renderDashboard();
      const title = await screen.findByText('Senior Frontend Engineer');
      // The card itself (the set-up bar above the list has list items too).
      const card = title.closest('li')!;
      expect(card.className).toContain('[&_button]:min-h-11');
      expect(card.className).toContain('[&_select]:h-11');
      const box = within(card).getByRole('checkbox');
      const square = box.closest('label')!;
      expect(square).toHaveClass('h-11', 'w-11');
      await user.click(square);
      expect(box).toBeChecked();
    });

    it('shows cards, a full-width search and every filter in one sheet', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await screen.findByText('Senior Frontend Engineer');
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByRole('searchbox', { name: 'Search jobs' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Recalculate Fit' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Filters' }));
      const sheet = screen.getByRole('dialog', { name: 'Filters' });
      await user.click(within(sheet).getByRole('button', { name: 'Remote' }));
      await user.click(within(sheet).getByRole('button', { name: 'Fit ≥ 70%' }));
      await waitFor(() => {
        expect(lastJobsPageVariables()).toMatchObject({
          filter: { workplaces: ['REMOTE'], minFit: 70 },
        });
      });
      expect(
        screen.getByRole('button', { name: 'Filters (2 filters active)' }),
      ).toBeInTheDocument();

      await user.click(within(sheet).getByRole('button', { name: 'Clear all' }));
      expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
      await user.click(within(sheet).getByRole('button', { name: 'Done' }));
      expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull();
    });
  });

  it('saves a job with the bookmark icon', async () => {
    renderDashboard();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Save Senior Frontend Engineer at Acme' }),
    );

    await waitFor(() => {
      expect(requests).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: 'job-1', status: 'SAVED' },
      });
    });
    // Backend Developer is already Applied, so there is nothing to save.
    expect(
      screen.getByRole('button', { name: 'Save Backend Developer at Beta GmbH' }),
    ).toBeDisabled();
  });

  it('hides several ticked jobs at once and undoes it', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    await user.click(screen.getByRole('checkbox', { name: 'Select all jobs on this page' }));
    const bar = screen.getByRole('region', { name: 'Selected jobs' });
    expect(bar).toHaveTextContent('2 selected');
    await user.click(within(bar).getByRole('button', { name: 'Hide' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Hid 2 jobs.');
    expect(requests.filter((r) => r.operation === 'HideJob')).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Selected jobs' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(requests.filter((r) => r.operation === 'UnhideJob')).toHaveLength(2);
    });
  });

  describe('deleting jobs', () => {
    const deletes = () => requests.filter((r) => r.operation === 'DeleteJobs');

    it('asks in the row for an untouched job, waits for Undo, then deletes it', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

      await user.click(screen.getByRole('button', { name: /^Delete Senior Frontend Engineer/ }));
      expect(screen.getByText('Delete for good?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'No, keep it' }));
      expect(screen.queryByText('Delete for good?')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /^Delete Senior Frontend Engineer/ }));
      await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
      expect(screen.getByRole('status')).toHaveTextContent(
        "Job deleted. It won't come back in your searches.",
      );
      // Gone from the table at once, but only sent when the Undo time is over.
      expect(screen.queryByRole('button', { name: 'Senior Frontend Engineer' })).toBeNull();
      expect(deletes()).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Undo' }));
      expect(await screen.findByRole('button', { name: 'Senior Frontend Engineer' })).toBeVisible();
      expect(deletes()).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: /^Delete Senior Frontend Engineer/ }));
      await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
      // Closing the note sends the delete now.
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      await waitFor(() => {
        expect(deletes()).toEqual([{ operation: 'DeleteJobs', variables: { ids: ['job-1'] } }]);
      });
    });

    it('sends the delete by itself after 10 seconds', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
        renderDashboard();
        await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
        await user.click(screen.getByRole('button', { name: /^Delete Senior Frontend Engineer/ }));
        await user.click(screen.getByRole('button', { name: 'Yes, delete' }));

        vi.advanceTimersByTime(10_000);
        await waitFor(() => {
          expect(deletes()).toHaveLength(1);
        });
        expect(screen.queryByRole('status')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('lists what goes with a job you worked on, and deletes it at once', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await user.click(await screen.findByRole('button', { name: /^Delete Backend Developer/ }));

      const dialog = await screen.findByRole('alertdialog', {
        name: 'Delete “Backend Developer” at Beta GmbH?',
      });
      expect(await within(dialog).findByText('This also deletes, for you:')).toBeVisible();
      expect(dialog).toHaveTextContent('Tracker status of 1 job, with its steps');
      expect(dialog).toHaveTextContent('1 apply kit (resume and cover letter)');

      await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await waitFor(() => {
        expect(deletes()).toEqual([{ operation: 'DeleteJobs', variables: { ids: ['job-2'] } }]);
      });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.queryByText(/Job deleted/)).toBeNull();
    });

    it('deletes ticked jobs after asking, and Keep does nothing', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
      const selectAll = () =>
        user.click(screen.getByRole('checkbox', { name: 'Select all jobs on this page' }));
      const deleteTicked = () =>
        user.click(
          within(screen.getByRole('region', { name: 'Selected jobs' })).getByRole('button', {
            name: 'Delete',
          }),
        );

      await selectAll();
      await deleteTicked();
      let dialog = await screen.findByRole('alertdialog', { name: 'Delete 2 jobs?' });
      await within(dialog).findByText('This also deletes, for you:');
      await user.click(within(dialog).getByRole('button', { name: 'Keep' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(deletes()).toHaveLength(0);

      await selectAll();
      await deleteTicked();
      dialog = await screen.findByRole('alertdialog', { name: 'Delete 2 jobs?' });
      await within(dialog).findByText('This also deletes, for you:');
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await waitFor(() => {
        expect(deletes()).toEqual([
          { operation: 'DeleteJobs', variables: { ids: ['job-1', 'job-2'] } },
        ]);
      });
    });

    it('deletes from the job popup, with Undo for an untouched job', async () => {
      const user = userEvent.setup();
      renderDashboard();
      await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
      const popup = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
      await user.click(within(popup).getByRole('button', { name: 'Delete this job' }));

      const dialog = await screen.findByRole('alertdialog');
      expect(
        await within(dialog).findByText('You never acted on this job. Nothing else goes with it.'),
      ).toBeVisible();
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
      expect(screen.getByRole('status')).toHaveTextContent('Job deleted.');
      expect(deletes()).toHaveLength(0);
    });

    it('says when it cannot check or cannot delete', async () => {
      server.use(
        api.query('JobDeleteImpact', () =>
          HttpResponse.json({ errors: [{ message: 'down' }], data: null }),
        ),
        api.mutation('DeleteJobs', () =>
          HttpResponse.json({ errors: [{ message: 'no database' }], data: null }),
        ),
      );
      const user = userEvent.setup();
      renderDashboard();
      await user.click(await screen.findByRole('button', { name: /^Delete Backend Developer/ }));
      const dialog = await screen.findByRole('alertdialog');
      expect(await within(dialog).findByText(/Could not check what goes with it/)).toBeVisible();
      expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeDisabled();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('alertdialog')).toBeNull();

      await user.click(screen.getByRole('button', { name: /^Delete Senior Frontend Engineer/ }));
      await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete: no database');
      // The delete failed, so the job is still yours and its row comes back.
      expect(await screen.findByRole('button', { name: 'Senior Frontend Engineer' })).toBeVisible();
    });

    it('never shows a deleted row again while the table loads after the delete', async () => {
      // Hold the delete's answer, like a slow server, to look at the table in between.
      let answer: () => void = () => undefined;
      const answered = new Promise<void>((resolve) => {
        answer = resolve;
      });
      server.use(
        api.mutation('DeleteJobs', async ({ variables }) => {
          requests.push({ operation: 'DeleteJobs', variables });
          await answered;
          return HttpResponse.json({ data: { deleteJobs: 1 } });
        }),
      );
      const user = userEvent.setup();
      renderDashboard();
      await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
      await user.click(screen.getByRole('button', { name: /^Delete Senior Frontend Engineer/ }));
      await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
      // The Undo time ends: the delete is sent, and the row stays away while it is on its way.
      await user.click(screen.getByRole('button', { name: 'Dismiss' }));
      await waitFor(() => {
        expect(deletes()).toHaveLength(1);
      });
      expect(screen.queryByRole('button', { name: 'Senior Frontend Engineer' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Backend Developer' })).toBeVisible();
      answer();
      await waitFor(() => {
        expect(requests.filter((r) => r.operation === 'JobsPage').length).toBeGreaterThan(1);
      });
      expect(screen.queryByRole('button', { name: 'Senior Frontend Engineer' })).toBeNull();
    });

    it('takes a job you worked on out of the table as soon as you confirm', async () => {
      let answer: () => void = () => undefined;
      const answered = new Promise<void>((resolve) => {
        answer = resolve;
      });
      server.use(
        api.mutation('DeleteJobs', async ({ variables }) => {
          requests.push({ operation: 'DeleteJobs', variables });
          await answered;
          return HttpResponse.json({ data: { deleteJobs: 1 } });
        }),
      );
      const user = userEvent.setup();
      renderDashboard();
      await user.click(await screen.findByRole('button', { name: /^Delete Backend Developer/ }));
      const dialog = await screen.findByRole('alertdialog');
      await within(dialog).findByText('This also deletes, for you:');
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
      expect(screen.queryByRole('button', { name: 'Backend Developer' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Senior Frontend Engineer' })).toBeVisible();
      answer();
      await waitFor(() => {
        expect(deletes()).toHaveLength(1);
      });
      expect(screen.queryByRole('button', { name: 'Backend Developer' })).toBeNull();
    });
  });

  it('asks "Did you apply?" after you open a posting from the Apply kit', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    await user.click(within(dialog).getByRole('tab', { name: /^Apply/ }));

    vi.spyOn(window, 'open').mockReturnValue(null);
    await user.click(await within(dialog).findByRole('button', { name: /Fill the form/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Copy prompt and open posting' }));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));

    const ask = screen.getByRole('list', { name: 'Did you apply?' });
    expect(ask).toHaveTextContent('Did you apply to Senior Frontend Engineer at Acme?');
    // Kept in this browser, so the question is still there after a reload.
    // Kept for this account only (Ada is user 2), never for whoever logs in next.
    expect(localStorage.getItem('jobsearch.dashboard.applying.u2')).toContain('job-1');

    await user.click(within(ask).getByRole('button', { name: 'Yes, mark Applied' }));
    await waitFor(() => {
      expect(requests).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: 'job-1', status: 'APPLIED' },
      });
    });
    expect(screen.queryByRole('list', { name: 'Did you apply?' })).not.toBeInTheDocument();
  });

  it("never asks about another account's job, and drops the old shared list", async () => {
    const asked = (id: string) => [
      { id, title: 'Someone else’s job', company: 'Other Co', openedAt: Date.now() },
    ];
    localStorage.setItem('jobsearch.dashboard.applying', JSON.stringify(asked('old-1')));
    localStorage.setItem('jobsearch.dashboard.applying.u7', JSON.stringify(asked('theirs-1')));
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });

    expect(screen.queryByRole('list', { name: 'Did you apply?' })).not.toBeInTheDocument();
    expect(localStorage.getItem('jobsearch.dashboard.applying')).toBeNull();
    // User 7's own list stays for when they log in again.
    expect(localStorage.getItem('jobsearch.dashboard.applying.u7')).toContain('theirs-1');
  });

  it('quietly drops "Did you apply?" when that job is gone', async () => {
    localStorage.setItem(
      'jobsearch.dashboard.applying.u2',
      JSON.stringify([
        { id: 'gone-1', title: 'Deleted Job', company: 'Gone GmbH', openedAt: Date.now() },
      ]),
    );
    let answered = false;
    server.use(
      api.mutation('UpdateJobStatus', () => {
        answered = true;
        return HttpResponse.json({
          errors: [
            {
              message: 'Job gone-1 not found',
              extensions: { apiCode: 'JOB_NOT_FOUND', apiParams: { id: 'gone-1' } },
            },
          ],
        });
      }),
    );
    const user = userEvent.setup();
    renderDashboard();

    const ask = await screen.findByRole('list', { name: 'Did you apply?' });
    expect(ask).toHaveTextContent('Deleted Job');
    await user.click(within(ask).getByRole('button', { name: 'Yes, mark Applied' }));

    expect(screen.queryByRole('list', { name: 'Did you apply?' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(answered).toBe(true);
    });
    expect(localStorage.getItem('jobsearch.dashboard.applying.u2')).toBe('[]');
    expect(screen.queryByText(/was not found/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('writes the queued kits with your own key, and shows what it cost', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    await user.click(screen.getByRole('checkbox', { name: 'Select all jobs on this page' }));
    const bar = screen.getByRole('region', { name: 'Selected jobs' });
    await user.click(within(bar).getByRole('button', { name: 'Add to Apply queue' }));
    const queue = await openQueue(user, 2);

    // The tooltip says it costs API money, and copy-and-paste is free.
    expect(within(queue).getByRole('tooltip')).toHaveTextContent('costs API money');
    await user.click(within(queue).getByRole('button', { name: 'Kit settings' }));
    await user.click(within(queue).getByRole('button', { name: 'Resume' }));
    await user.click(await within(queue).findByRole('button', { name: 'Write with my key' }));

    expect(requests).toContainEqual({
      operation: 'WriteApplyQueueKits',
      variables: { input: { resume: false, cover: true, answers: true, masterMin: 90 } },
    });
    await vi.waitFor(() => {
      expect(within(queue).getByRole('status')).toHaveTextContent('2 kits written');
    });
    expect(within(queue).getByRole('status')).toHaveTextContent('Cost €0.04');
    expect(within(queue).getByRole('status')).toHaveTextContent('Cache saved 20%');
    expect(await within(queue).findAllByText('Ready')).toHaveLength(2);
    // The settings stay for next time, in this browser.
    expect(localStorage.getItem('jobsearch.queueKits')).toContain('"resume":false');
  });

  /** Two queued jobs with no reply, and the queue window open. */
  async function queueTwo(user: ReturnType<typeof userEvent.setup>) {
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    await user.click(screen.getByRole('checkbox', { name: 'Select all jobs on this page' }));
    const bar = screen.getByRole('region', { name: 'Selected jobs' });
    await user.click(within(bar).getByRole('button', { name: 'Add to Apply queue' }));
    return openQueue(user, 2);
  }

  it('shows which kit it is writing, and never uses the master resume when unticked', async () => {
    kitRunChange.current = { running: true, done: 0, written: 0, jobId: 'job-2' };
    const user = userEvent.setup();
    const queue = await queueTwo(user);
    await user.click(within(queue).getByRole('button', { name: 'Kit settings' }));
    await user.click(
      within(queue).getByRole('checkbox', {
        name: /Use my master resume when it already scores 90%/,
      }),
    );
    await user.click(within(queue).getByRole('button', { name: 'Write with my key' }));
    expect(requests).toContainEqual({
      operation: 'WriteApplyQueueKits',
      variables: { input: { resume: true, cover: true, answers: true, masterMin: null } },
    });
    expect(await within(queue).findByText(/Writing kit 1 of 2/)).toBeInTheDocument();
    expect(within(queue).getByRole('button', { name: 'Writing…' })).toBeDisabled();
    expect(within(queue).getAllByText('Writing…')).toHaveLength(2);
  });

  it.each([
    ['KEY_REFUSED', 'Your AI key was refused'],
    ['NO_RESUME', 'Add your resume first'],
    ['NONE_WRITTEN', 'The AI provider did not answer'],
  ])('says why no kit was written (%s)', async (reason, text) => {
    kitRunChange.current = { written: 0, failed: 0, reason, costCents: null };
    const user = userEvent.setup();
    const queue = await queueTwo(user);
    await user.click(within(queue).getByRole('button', { name: 'Write with my key' }));
    expect(await within(queue).findByRole('alert')).toHaveTextContent(text);
  });

  it('says how many kits failed, and when the cost is unknown', async () => {
    kitRunChange.current = {
      written: 1,
      failed: 1,
      belowTarget: 1,
      costCents: null,
      savedPercent: 0,
    };
    const user = userEvent.setup();
    const queue = await queueTwo(user);
    await user.click(within(queue).getByRole('button', { name: 'Write with my key' }));
    const status = await within(queue).findByRole('status');
    expect(status).toHaveTextContent('1 kit written');
    expect(status).toHaveTextContent('1 kit could not be written');
    expect(status).toHaveTextContent('1 resume stayed below 90%');
    expect(status).toHaveTextContent('Cost unknown for this model');
  });

  it('greys out Write with my key without a Claude, OpenAI, Gemini or Amazon Nova key', async () => {
    me.keys = [];
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    await user.click(screen.getByRole('checkbox', { name: 'Select all jobs on this page' }));
    const bar = screen.getByRole('region', { name: 'Selected jobs' });
    await user.click(within(bar).getByRole('button', { name: 'Add to Apply queue' }));
    const queue = await openQueue(user, 2);
    expect(await within(queue).findByRole('alert')).toHaveTextContent(
      'No Claude, OpenAI, Gemini or Amazon Nova key saved yet.',
    );
    expect(within(queue).getByRole('button', { name: 'Write with my key' })).toBeDisabled();
  });

  it('adds ticked jobs to the Apply queue and marks them all Applied', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    expect(screen.queryByRole('dialog', { name: 'Quick panel' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Select all jobs on this page' }));
    const bar = screen.getByRole('region', { name: 'Selected jobs' });
    await user.click(within(bar).getByRole('button', { name: 'Add to Apply queue' }));

    expect(requests).toContainEqual({
      operation: 'AddToApplyQueue',
      variables: { jobIds: ['job-1', 'job-2'] },
    });
    const queue = await openQueue(user, 2);
    expect(queue).toHaveTextContent('2 of 2 missing');

    // One Claude chat writes the replies for both, and pasting it back saves each.
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await user.click(
      await within(queue).findByRole('button', {
        name: '1. Copy prompt for 2 jobs and open Claude',
      }),
    );
    expect(await navigator.clipboard.readText()).toBe('QUEUE PROMPT for job-1, job-2');
    expect(open).toHaveBeenCalledWith('https://claude.ai/new', '_blank', 'noopener');
    // The compact row: the eye shows the prompt, the pencil opens a box to paste into.
    const eye = within(queue).getByRole('button', { name: 'Show the prompt' });
    await user.click(eye);
    expect(eye).toHaveAttribute('aria-expanded', 'true');
    expect(within(queue).getByRole('textbox', { name: 'Prompt for the queued jobs' })).toHaveValue(
      'QUEUE PROMPT for job-1, job-2',
    );
    await user.click(within(queue).getByRole('button', { name: 'or paste it yourself' }));
    expect(
      within(queue).getByRole('textbox', { name: 'Claude’s reply for the queue' }),
    ).toBeInTheDocument();
    await navigator.clipboard.writeText('=== JOB 1: job-1 === … === JOB 2: job-2 === …');
    await user.click(
      within(queue).getByRole('button', { name: '2. Paste Claude’s reply from clipboard' }),
    );
    // The status already shows the "prompt copied" note, so wait for its text to change.
    await vi.waitFor(() => {
      expect(within(queue).getByRole('status')).toHaveTextContent(
        'Saved Claude’s replies for 2 of 2 jobs.',
      );
    });
    expect(requests).toContainEqual({
      operation: 'SaveApplyQueueReply',
      variables: { text: '=== JOB 1: job-1 === … === JOB 2: job-2 === …' },
    });
    expect(within(queue).getAllByText('Ready')).toHaveLength(2);
    expect(within(queue).getByRole('link', { name: 'Open queue page' })).toHaveAttribute(
      'href',
      'http://localhost:3000/apply-queue',
    );
    // Each ready job's row has its own CV and cover letter buttons (no pop-up).
    const downloads = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const realFetch = globalThis.fetch;
    const files = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) =>
        (input instanceof Request ? input.url : input.toString()).includes('/job-resume/')
          ? Promise.resolve(new Response('%PDF'))
          : realFetch(input, init),
      );
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    await user.click(
      within(queue).getByRole('button', { name: 'Download resume for Backend Developer' }),
    );
    await vi.waitFor(() => {
      expect(downloads).toHaveBeenCalledTimes(1);
    });
    downloads.mockClear();
    // The box above Copy prompt starts ticked: copying also downloads every kit's PDFs.
    const also = within(queue).getByRole('checkbox', {
      name: 'Also download all files (one ZIP)',
    });
    expect(also).toBeChecked();
    await user.click(
      within(queue).getByRole('button', { name: 'Copy prompt for Claude in Chrome' }),
    );
    await vi.waitFor(() => {
      expect(downloads).toHaveBeenCalled();
    });
    expect(
      within(queue).getByRole<HTMLTextAreaElement>('textbox', {
        name: 'Prompt for the Apply queue',
      }).value,
    ).toContain('Never click Submit');
    // Unticked, copying downloads nothing, and the choice is kept for next time.
    await user.click(also);
    downloads.mockClear();
    await user.click(
      within(queue).getByRole('button', { name: 'Copy prompt for Claude in Chrome' }),
    );
    expect(downloads).not.toHaveBeenCalled();
    expect(localStorage.getItem('jobsearch.alsoDownloadPdfs')).toBe('off');
    localStorage.removeItem('jobsearch.alsoDownloadPdfs');
    downloads.mockRestore();
    files.mockRestore();

    await user.click(
      within(queue).getByRole('button', { name: 'Remove Backend Developer from the queue' }),
    );
    expect(await screen.findByRole('tab', { name: /^Apply queue\s*1$/ })).toBeInTheDocument();

    await user.click(within(queue).getByRole('button', { name: 'Mark all Applied' }));
    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveTextContent('Nothing in your queue yet');
    });
    expect(requests).toContainEqual({
      operation: 'UpdateJobStatus',
      variables: { id: 'job-1', status: 'APPLIED' },
    });
  });

  it('adds a job to the Apply queue from its popup', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    await user.click(within(dialog).getByRole('tab', { name: /^Apply/ }));

    await user.click(await within(dialog).findByRole('button', { name: 'Add to Apply queue' }));
    // The button sits in the popup's bottom bar, next to Mark Applied.
    const inQueue = await within(dialog).findByRole('button', { name: 'In Apply queue' });
    expect(inQueue).toHaveAttribute('aria-pressed', 'true');
    expect(inQueue.closest('footer')).not.toBeNull();
  });

  it('opens the job popup from its title in the Apply queue, even when it is on another page', async () => {
    applyQueue.push(
      {
        jobId: 'job-1',
        title: 'Senior Frontend Engineer',
        company: 'Acme',
        url: null,
        ready: false,
        hasCover: false,
        addedAt: '2026-10-29T12:00:00.000Z',
        postingStatus: 'active',
        applicationStatus: 'NONE',
        number: 0,
      },
      {
        jobId: OFF_PAGE_JOB_ID,
        title: 'Platform Engineer',
        company: 'Acme',
        url: null,
        ready: false,
        hasCover: false,
        addedAt: '2026-10-29T12:00:00.000Z',
        postingStatus: 'active',
        applicationStatus: 'NONE',
        number: 0,
      },
    );
    const user = userEvent.setup();
    renderDashboard();
    const queue = await openQueue(user, 2);

    // The panel closes and the job opens through /jobs?job=…, on any page.
    await user.click(within(queue).getByRole('button', { name: 'Platform Engineer' }));
    expect(router.push).toHaveBeenCalledWith(`/jobs?job=${OFF_PAGE_JOB_ID}&tab=apply`);
    expect(screen.queryByRole('dialog', { name: 'Quick panel' })).not.toBeInTheDocument();
  });

  it('opens the job a notification links to (/jobs?job=…) and tidies the URL', async () => {
    location.search = new URLSearchParams({ job: OFF_PAGE_JOB_ID });
    try {
      renderDashboard();
      expect(await screen.findByRole('dialog', { name: 'Platform Engineer' })).toBeInTheDocument();
      expect(router.replace).toHaveBeenCalledWith('/jobs', { scroll: false });
    } finally {
      location.search = new URLSearchParams();
    }
  });

  it('opens a job on its People tab from a person\'s "All jobs" view (&tab=people)', async () => {
    location.search = new URLSearchParams({ job: OFF_PAGE_JOB_ID, tab: 'people' });
    try {
      renderDashboard();
      expect(await screen.findByRole('dialog', { name: 'Platform Engineer' })).toBeInTheDocument();
      expect(router.replace).toHaveBeenCalledWith('/jobs', { scroll: false });
    } finally {
      location.search = new URLSearchParams();
    }
  });

  it('opens the job of an outreach note (/jobs?thread=…) on the People tab', async () => {
    server.use(
      api.query('OutreachThread', ({ variables }) =>
        HttpResponse.json({
          data: { outreachThread: { id: variables['id'], jobId: OFF_PAGE_JOB_ID } },
        }),
      ),
    );
    location.search = new URLSearchParams({ thread: '9' });
    try {
      renderDashboard();
      expect(await screen.findByRole('dialog', { name: 'Platform Engineer' })).toBeInTheDocument();
      expect(router.replace).toHaveBeenCalledWith('/jobs', { scroll: false });
    } finally {
      location.search = new URLSearchParams();
    }
  });

  it('numbers the Apply queue on one line per job, and marks queued jobs in the table', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    // Queue two jobs from the table: tick them, then "Add to Apply queue".
    for (const name of ['Senior Frontend Engineer', 'Backend Developer']) {
      const row = screen.getByRole('button', { name }).closest('tr')!;
      await user.click(within(row).getByRole('checkbox'));
    }
    await user.click(screen.getByRole('button', { name: 'Add to Apply queue' }));
    const queue = await openQueue(user, 2);

    const items = within(queue).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent(/^1/);
    // No move arrows any more: the number is the order you added the jobs.
    expect(within(queue).queryByRole('button', { name: /up$/ })).not.toBeInTheDocument();
    expect(within(items[0]!).getByText('Needs Claude’s reply')).toBeInTheDocument();
    const backendRow = within(screen.getByRole('table'))
      .getByRole('button', { name: 'Backend Developer' })
      .closest('tr')!;
    expect(within(backendRow).getByText('Queue #2')).toBeInTheDocument();

    // The panel can show only the queued jobs in the table.
    await user.click(within(queue).getByRole('checkbox', { name: 'Show only these in the table' }));
    await waitFor(() => {
      expect(lastJobsPageVariables()).toMatchObject({ filter: { inApplyQueue: true } });
    });
  });

  it('undoes ✓ Applied, Hide and ✕ from the Undo bar', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('button', { name: 'Senior Frontend Engineer' });
    const row = screen.getByRole('button', { name: 'Senior Frontend Engineer' }).closest('tr')!;
    await user.click(within(row).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Add to Apply queue' }));
    const queue = await openQueue(user, 1);

    // Applied: the job leaves the queue, Undo puts its old status back and queues it again.
    await user.click(
      within(queue).getByRole('button', { name: 'Mark Senior Frontend Engineer Applied' }),
    );
    expect(await within(queue).findByRole('status')).toHaveTextContent(
      '“Senior Frontend Engineer” marked Applied',
    );
    await user.click(within(queue).getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(requests).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: 'job-1', status: 'NONE' },
      });
    });
    expect(
      await within(queue).findByRole('button', { name: 'Hide Senior Frontend Engineer' }),
    ).toBeInTheDocument();

    // Hide: Undo shows the job again.
    await user.click(within(queue).getByRole('button', { name: 'Hide Senior Frontend Engineer' }));
    expect(await within(queue).findByText('“Senior Frontend Engineer” hidden')).toBeInTheDocument();
    await user.click(within(queue).getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(requests).toContainEqual({ operation: 'UnhideJob', variables: { id: 'job-1' } });
    });

    // ✕: the bar can also just be closed.
    await user.click(
      await within(queue).findByRole('button', {
        name: 'Remove Senior Frontend Engineer from the queue',
      }),
    );
    expect(
      await within(queue).findByText('“Senior Frontend Engineer” taken out of the queue'),
    ).toBeInTheDocument();
    await user.click(within(queue).getByRole('button', { name: 'Close' }));
    expect(within(queue).queryByText(/taken out of the queue/)).not.toBeInTheDocument();
  });

  it('opens the People tab from the gold people count', async () => {
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: true } })),
      api.query('JobPeopleCounts', () =>
        HttpResponse.json({ data: { jobPeopleCounts: [{ jobId: 'job-1', count: 2 }] } }),
      ),
      api.query('JobPeople', () =>
        HttpResponse.json({
          data: {
            jobPeople: {
              jobId: 'job-1',
              website: null,
              websiteIsYours: false,
              companyName: 'Acme GmbH',
              websiteFound: false,
              search: null,
              contacts: [],
            },
          },
        }),
      ),
    );
    const user = userEvent.setup();
    renderDashboard();

    await user.click(
      await screen.findByRole('button', { name: '2 people found: open the People tab' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    expect(within(dialog).getByRole('tab', { name: /People/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await within(dialog).findByText('No people looked up for this job yet')).toBeVisible();

    // Picking another tab works as usual afterwards.
    await user.click(within(dialog).getByRole('tab', { name: 'Job ad' }));
    expect(within(dialog).getByRole('tab', { name: 'Job ad' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('keeps the People tab while People is off, with only the messages to copy', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(await screen.findByRole('button', { name: 'Senior Frontend Engineer' }));
    const dialog = screen.getByRole('dialog', { name: 'Senior Frontend Engineer' });
    const names = within(dialog)
      .getAllByRole('tab')
      .map((tab) => tab.textContent.replace('✦', ''));
    expect(names).toEqual(['Fit', 'Apply', 'People', 'Job ad', 'AI score']);
    await user.click(within(dialog).getByRole('tab', { name: /People/ }));
    expect(await within(dialog).findByText('Messages to copy')).toBeInTheDocument();
    expect(within(dialog).queryByText('Find the hiring manager by itself')).not.toBeInTheDocument();
  });
});
