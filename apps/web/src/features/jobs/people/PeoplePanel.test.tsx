import type { JobContact, JobPeople } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { api, requests, server } from '../test/server';
import { PeoplePanel } from './PeoplePanel';

const NOW = '2026-12-01T10:00:00.000Z';

function contact(overrides: Partial<JobContact> = {}): JobContact {
  return {
    id: 1,
    name: 'Anna Schmidt',
    title: 'Head of Engineering',
    email: 'anna@acme.example',
    roleKind: 'HIRING_LEAD',
    state: 'NEW',
    roleRelevance: 'HIGH',
    evidenceConfidence: 'MEDIUM',
    freshness: 'FRESH',
    freshnessDays: 1,
    evidence: [
      {
        id: 11,
        source: 'TEAM_PAGE',
        url: 'https://acme.example/team',
        quote: 'Anna Schmidt – Head of Engineering',
        quoteMatched: true,
        byAi: false,
        readAt: NOW,
      },
    ],
    emailChecks: [{ state: 'PUBLISHED', url: 'https://acme.example/team', checkedAt: NOW }],
    otherJobs: 0,
    possiblySame: 0,
    sameNameIds: [],
    keptUntil: '2027-03-01T10:00:00.000Z',
    ...overrides,
  };
}

function tab(overrides: Partial<JobPeople> = {}): JobPeople {
  return {
    jobId: 'job-1',
    website: 'https://acme.example',
    websiteIsYours: false,
    search: { status: 'DONE', error: null, finishedAt: NOW, pages: [] },
    contacts: [],
    ...overrides,
  };
}

/** The fake API: the People tab, and every People mutation recorded in `requests`. */
function answers(start: JobPeople, afterFind?: JobPeople) {
  let current = start;
  const ok = (name: string, data: Record<string, unknown>) =>
    api.mutation(name, ({ variables }) => {
      requests.push({ operation: name, variables });
      return HttpResponse.json({ data });
    });
  server.use(
    api.query('JobPeople', () => HttpResponse.json({ data: { jobPeople: current } })),
    api.mutation('FindPeople', ({ variables }) => {
      requests.push({ operation: 'FindPeople', variables });
      current = afterFind ?? current;
      return HttpResponse.json({ data: { findPeople: current } });
    }),
    api.mutation('SetCompanyWebsite', ({ variables }) => {
      requests.push({ operation: 'SetCompanyWebsite', variables });
      current = { ...current, website: String(variables['website']), websiteIsYours: true };
      return HttpResponse.json({ data: { setCompanyWebsite: current } });
    }),
    ok('SetContactState', { setContactState: true }),
    ok('AddContact', { addContact: { id: 99 } }),
    ok('DeleteContact', { deleteContact: true }),
    ok('BlockContact', { blockContact: true }),
    ok('MergeContacts', { mergeContacts: true }),
    api.query('JobPeopleCounts', () => HttpResponse.json({ data: { jobPeopleCounts: [] } })),
    api.query('PeopleSummary', () =>
      HttpResponse.json({ data: { peopleSummary: { contacts: 0, jobs: 0, blocked: 0 } } }),
    ),
  );
}

function renderPanel(locale: 'en' | 'de' = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <PeoplePanel jobId="job-1" active />
      </DataProvider>
    </Intl>,
  );
}

const sent = (operation: string) => requests.filter((r) => r.operation === operation);

describe('PeoplePanel', () => {
  it('offers a search before the first one, then shows it running', async () => {
    answers(
      tab({ search: null }),
      tab({ search: { status: 'RUNNING', error: null, finishedAt: null, pages: [] } }),
    );
    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText('No people looked up for this job yet')).toBeVisible();
    expect(screen.getByText('No AI key needed')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Find people' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Looking for people…');
    expect(sent('FindPeople')[0]?.variables).toEqual({ jobId: 'job-1' });
    expect(screen.getByRole('button', { name: 'Look again' })).toBeDisabled();
  });

  it('groups people: best first, others, legal contacts folded away', async () => {
    answers(
      tab({
        contacts: [
          contact(),
          contact({ id: 2, name: 'Ben Weber', title: 'HR', roleKind: 'HR', roleRelevance: 'LOW' }),
          contact({
            id: 3,
            name: 'Max Muster',
            title: 'Geschäftsführer',
            roleKind: 'LEGAL',
            roleRelevance: 'LOW',
            email: null,
            emailChecks: [],
          }),
        ],
      }),
    );
    renderPanel();

    expect(await screen.findByRole('heading', { name: 'Best to contact · 1' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Others · 1' })).toBeVisible();
    expect(screen.getByText('Legal contacts (Impressum) · 1')).toBeVisible();
    // Folded: the legal person is in the page but not shown until you open the group.
    expect(screen.getByRole('article', { name: 'Max Muster' })).not.toBeVisible();

    const anna = screen.getByRole('article', { name: 'Anna Schmidt' });
    expect(within(anna).getByText('anna@acme.example')).toBeVisible();
    expect(within(anna).getByText('on the page')).toBeVisible();
    // The three indicators are separate and said in words.
    expect(anna).toHaveTextContent(
      'Role relevance: close to this job. Evidence confidence: one source, quote matches. Evidence freshness: newest proof 1 day old.',
    );
  });

  it('keeps a person, or hides them as not relevant', async () => {
    answers(tab({ contacts: [contact()] }));
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(
      within(anna).getByRole('button', { name: 'Keep: add to my contacts for this job' }),
    );
    await user.click(within(anna).getByRole('button', { name: 'Not relevant: hide for this job' }));

    await waitFor(() => {
      expect(sent('SetContactState')).toHaveLength(2);
    });
    expect(sent('SetContactState').map((r) => r.variables)).toEqual([
      { input: { contactId: 1, state: 'KEPT', jobId: 'job-1' } },
      { input: { contactId: 1, state: 'NOT_RELEVANT', jobId: 'job-1' } },
    ]);
  });

  it('shows the proof, and asks before "do not contact"', async () => {
    answers(tab({ contacts: [contact()] }));
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: /1 proof/ }));
    expect(within(anna).getByText('Anna Schmidt – Head of Engineering')).toBeVisible();
    expect(within(anna).getByText(/Exact quote found on the page/)).toBeVisible();
    expect(within(anna).getByRole('link', { name: 'https://acme.example/team' })).toHaveAttribute(
      'rel',
      'noopener noreferrer nofollow',
    );
    expect(within(anna).getByText(/Kept until Mar 1, 2027/)).toBeVisible();

    await user.click(within(anna).getByRole('button', { name: 'Do not contact' }));
    expect(within(anna).getByText('Delete this person and never show them again?')).toBeVisible();
    expect(sent('BlockContact')).toHaveLength(0);
    await user.click(within(anna).getByRole('button', { name: 'Do not contact' }));
    await waitFor(() => {
      expect(sent('BlockContact')[0]?.variables).toEqual({ contactId: 1 });
    });
  });

  it('asks about two people with the same name, and never merges by itself', async () => {
    answers(
      tab({
        contacts: [
          contact({ possiblySame: 1, sameNameIds: [7] }),
          contact({ id: 7, title: 'Recruiter', roleKind: 'RECRUITER', sameNameIds: [1] }),
        ],
      }),
    );
    const user = userEvent.setup();
    renderPanel();

    const [first] = await screen.findAllByRole('article', { name: 'Anna Schmidt' });
    if (!first) throw new Error('no card');
    expect(screen.getAllByText('Possibly the same person')).toHaveLength(2);
    expect(sent('MergeContacts')).toHaveLength(0);

    await user.click(within(first).getByRole('button', { name: 'Keep separate' }));
    expect(screen.queryByText('Possibly the same person')).not.toBeInTheDocument();
    expect(sent('MergeContacts')).toHaveLength(0);
  });

  it('merges two people when you say they are one', async () => {
    answers(tab({ contacts: [contact({ possiblySame: 1, sameNameIds: [7] })] }));
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: 'Merge' }));
    await waitFor(() => {
      expect(sent('MergeContacts')[0]?.variables).toEqual({ keepId: 1, mergeId: 7 });
    });
  });

  it('adds a person you found yourself, with the link', async () => {
    answers(tab());
    const user = userEvent.setup();
    renderPanel();

    await user.click(await screen.findByRole('button', { name: '+ Add a person myself' }));
    const form = screen.getByRole('form', { name: 'Add a person you found' });
    await user.type(within(form).getByLabelText('Name'), 'Clara Hoffmann');
    await user.type(within(form).getByLabelText('Link where you found them'), 'https://x.example');
    await user.click(within(form).getByRole('button', { name: 'Add person' }));

    await waitFor(() => {
      expect(sent('AddContact')[0]?.variables).toEqual({
        input: { jobId: 'job-1', name: 'Clara Hoffmann', url: 'https://x.example' },
      });
    });
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('says which pages were skipped and why', async () => {
    answers(
      tab({
        search: {
          status: 'PARTIAL',
          error: null,
          finishedAt: NOW,
          pages: [
            { source: 'JOB_AD', url: '', found: 1, skipped: null },
            { source: 'TEAM_PAGE', url: 'https://acme.example/team', found: 0, skipped: 'ROBOTS' },
          ],
        },
      }),
    );
    renderPanel();

    expect(
      await screen.findByText('Found what we could, but not every page could be read.'),
    ).toBeVisible();
    expect(screen.getByText(/skipped: robots.txt asks apps not to read it/)).toBeVisible();
    expect(screen.getByText(/· 1 person/)).toBeVisible();
  });

  it('saves a company website you type, for you only', async () => {
    answers(tab({ website: null }));
    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText('not known')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.type(screen.getByLabelText('Company website:'), 'acme.example');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('(typed by you)')).toBeVisible();
    expect(sent('SetCompanyWebsite')[0]?.variables).toEqual({
      jobId: 'job-1',
      website: 'acme.example',
    });
  });

  it('speaks German', async () => {
    answers(tab({ search: null }));
    renderPanel('de');
    expect(await screen.findByRole('button', { name: 'Personen finden' })).toBeVisible();
    expect(screen.getByText('Kein KI-Schlüssel nötig')).toBeVisible();
  });
});
