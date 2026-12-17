import type { JobPeople } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { vi } from 'vitest';
import { Intl } from '@/test/intl';
import { contact, NOW, tab } from '../test/people';
import { api, requests, server } from '../test/server';
import { PeoplePanel } from './PeoplePanel';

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
    api.query('OutreachEnabled', () => HttpResponse.json({ data: { outreachEnabled: false } })),
    api.mutation('FindPeople', ({ variables }) => {
      requests.push({ operation: 'FindPeople', variables });
      current = afterFind ?? current;
      return HttpResponse.json({ data: { findPeople: current } });
    }),
    api.mutation('SetCompanyWebsite', ({ variables }) => {
      requests.push({ operation: 'SetCompanyWebsite', variables });
      current = {
        ...current,
        website: String(variables['website']),
        websiteIsYours: true,
        websiteFound: false,
      };
      return HttpResponse.json({ data: { setCompanyWebsite: current } });
    }),
    api.mutation('RejectFoundWebsite', ({ variables }) => {
      requests.push({ operation: 'RejectFoundWebsite', variables });
      current = { ...current, website: null, websiteIsYours: false, websiteFound: false };
      return HttpResponse.json({ data: { rejectFoundWebsite: current } });
    }),
    ok('SetContactState', { setContactState: true }),
    ok('AddContact', { addContact: { id: 99 } }),
    ok('DeleteContact', { deleteContact: true }),
    ok('BlockContact', { blockContact: true }),
    ok('MergeContacts', { mergeContacts: true }),
    ok('KeepContactsSeparate', { keepContactsSeparate: 1 }),
    api.query('OutreachDraft', ({ variables }) => {
      const input = variables['input'] as { language?: string };
      const de = input.language === 'de';
      return HttpResponse.json({
        data: {
          outreachDraft: {
            to: 'anna@acme.example',
            subject: de ? 'Data Analyst bei Acme' : 'Data Analyst at Acme',
            body: de ? 'Guten Tag Anna Schmidt,' : 'Hello Anna Schmidt,',
            sourceLine: 'Where I found your details: the team page.',
            language: de ? 'de' : 'en',
            facts: ['Name: Ada'],
            sentAt: null,
            emailBounced: false,
            aiLeftToday: 20,
            aiDailyLimit: 20,
          },
        },
      });
    }),
    ok('ImproveOutreachDraft', {
      improveOutreachDraft: {
        subject: 'Better subject',
        body: 'Hello Anna, better.',
        sourceLine: 'Where I found your details: the team page.',
        removed: ['I grew sales by 40%.'],
        aiLeftToday: 19,
      },
    }),
    ok('MarkOutreachSent', { markOutreachSent: NOW }),
    api.query('JobPeopleCounts', () => HttpResponse.json({ data: { jobPeopleCounts: [] } })),
    api.query('PeopleSummary', () =>
      HttpResponse.json({
        data: { peopleSummary: { contacts: 0, jobs: 0, blocked: 0, hasData: false } },
      }),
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

  it('stops checking after 3 minutes and offers to check again (L10)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      answers(tab({ search: { status: 'RUNNING', error: null, finishedAt: null, pages: [] } }));
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      renderPanel();
      expect(await screen.findByText('Looking for people…')).toBeVisible();

      await act(() => vi.advanceTimersByTimeAsync(3 * 60_000 + 100));
      expect(await screen.findByText('Still waiting for the search.')).toBeVisible();
      expect(screen.queryByText('Looking for people…')).not.toBeInTheDocument();

      answers(tab({ contacts: [contact()] }));
      await user.click(screen.getByRole('button', { name: 'Check again' }));
      expect(await screen.findByText('Anna Schmidt')).toBeVisible();
      expect(screen.queryByText('Still waiting for the search.')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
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
    // Saved on the server (L1), so it stays after a reload.
    await waitFor(() => {
      expect(sent('KeepContactsSeparate')).toHaveLength(1);
    });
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

  it('offers LinkedIn and Google searches for the company, opened in your browser', async () => {
    answers(tab());
    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText('Not the right people?')).toBeVisible();
    // One short LinkedIn search per role: LinkedIn finds nothing for a long OR list.
    expect(screen.getByText('Search LinkedIn for:')).toBeVisible();
    const linkedin = screen.getByRole('link', { name: /^Recruiter:/ });
    expect(linkedin).toHaveAttribute('target', '_blank');
    expect(linkedin).toHaveAttribute('rel', 'noopener noreferrer');
    expect(linkedin.getAttribute('href')).toBe(
      'https://www.linkedin.com/search/results/people/?keywords=Acme%20recruiter',
    );
    expect(screen.getByRole('link', { name: /^Team lead:/ }).getAttribute('href')).toContain(
      'keywords=Acme%20team%20lead',
    );
    expect(screen.getByRole('link', { name: /^Search Google/ }).getAttribute('href')).toMatch(
      /^https:\/\/www\.google\.com\/search\?q=site%3Alinkedin\.com%2Fin/,
    );
    await user.click(screen.getByRole('button', { name: '+ Add person' }));
    expect(await screen.findByText('Add a person you found')).toBeVisible();
  });

  it('asks you to tick or reject a website the search found', async () => {
    answers(tab({ website: 'https://acme.example', websiteFound: true }));
    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText('found by the search')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Right website: keep it for this company' }),
    );
    await waitFor(() => {
      expect(sent('SetCompanyWebsite')[0]?.variables).toEqual({
        jobId: 'job-1',
        website: 'https://acme.example',
      });
    });
    expect(await screen.findByText('(typed by you)')).toBeVisible();
    expect(screen.queryByText('found by the search')).toBeNull();
  });

  it('forgets a found website you say is wrong', async () => {
    answers(tab({ website: 'https://wrong.example', websiteFound: true }));
    const user = userEvent.setup();
    renderPanel();

    await user.click(
      await screen.findByRole('button', {
        name: 'Wrong website: forget it. You can type the right one with Change',
      }),
    );
    await waitFor(() => {
      expect(sent('RejectFoundWebsite')[0]?.variables).toEqual({ jobId: 'job-1' });
    });
    expect(await screen.findByText('not known')).toBeVisible();
  });

  it('speaks German', async () => {
    answers(tab({ search: null }));
    renderPanel('de');
    expect(await screen.findByRole('button', { name: 'Personen finden' })).toBeVisible();
    expect(screen.getByText('Kein KI-Schlüssel nötig')).toBeVisible();
  });

  it('drafts a message to a kept person, and never sends it', async () => {
    answers(tab({ contacts: [contact({ state: 'KEPT' })] }));
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: /Draft message/ }));

    expect(await screen.findByRole('heading', { name: 'Message to Anna Schmidt' })).toBeVisible();
    expect(screen.getByLabelText('Subject')).toHaveValue('Data Analyst at Acme');
    expect(screen.getByLabelText('Message')).toHaveValue('Hello Anna Schmidt,');
    expect(screen.getByText('Where I found your details: the team page.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open in my mail app' })).toHaveAttribute(
      'href',
      `mailto:anna@acme.example?subject=Data%20Analyst%20at%20Acme&body=${encodeURIComponent(
        'Hello Anna Schmidt,\n\n--\nWhere I found your details: the team page.',
      )}`,
    );
    expect(
      screen.getByText('The app never sends anything. You copy it or open your own mail app.'),
    ).toBeVisible();

    expect(screen.getByText('20 of 20 AI improvements left today')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Improve with my AI key' }));
    expect(await screen.findByText('I grew sales by 40%.')).toBeVisible();
    expect(screen.getByText('19 of 20 AI improvements left today')).toBeVisible();
    expect(screen.getByLabelText('Subject')).toHaveValue('Better subject');

    await user.click(
      screen.getByRole('button', { name: "I sent it: note today's date (the app sends nothing)" }),
    );
    expect(await screen.findByText(/You sent it on Dec 1, 2026/)).toBeVisible();
    expect(sent('MarkOutreachSent')[0]?.variables).toEqual({
      input: { jobId: 'job-1', contactId: 1 },
      sent: true,
    });

    await user.click(screen.getByRole('button', { name: /Back to people/ }));
    expect(await screen.findByRole('article', { name: 'Anna Schmidt' })).toBeVisible();
  });

  it('switches the draft to German', async () => {
    answers(tab({ contacts: [contact({ state: 'KEPT' })] }));
    const user = userEvent.setup();
    renderPanel();
    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: /Draft message/ }));
    await user.selectOptions(await screen.findByLabelText('Language'), 'de');
    expect(await screen.findByDisplayValue('Guten Tag Anna Schmidt,')).toBeVisible();
  });

  it('shows who you already wrote to', async () => {
    answers(tab({ contacts: [contact({ state: 'KEPT', sentAt: NOW })] }));
    renderPanel();
    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    expect(within(anna).getByText('Sent')).toBeVisible();
  });
});

describe('PeoplePanel › Find automatically (Brave)', () => {
  const ANNA = {
    name: 'Anna Beispiel',
    title: 'Talent Acquisition Partner – Acme',
    url: 'https://de.linkedin.com/in/anna',
    roleKind: 'RECRUITER',
  };
  const people = (count: number) => [
    ANNA,
    ...Array.from({ length: count - 1 }, (_, i) => ({
      name: `Person ${String(i)}`,
      title: null,
      url: `https://www.linkedin.com/in/p${String(i)}`,
      roleKind: 'OTHER',
    })),
  ];
  function brave(keys: string[], answer: () => Response) {
    let used = 3;
    server.use(
      api.query('MyApiKeys', () =>
        HttpResponse.json({
          data: {
            myApiKeys: keys.map((kind) => ({
              kind,
              last4: 'abcd',
              model: null,
              credits: null,
              updatedAt: NOW,
            })),
          },
        }),
      ),
      api.query('LinkedInSearchUsage', () =>
        HttpResponse.json({ data: { linkedInSearchUsage: { left: 10 - used, limit: 10 } } }),
      ),
      api.mutation('FindPeopleOnLinkedIn', ({ variables }) => {
        requests.push({ operation: 'FindPeopleOnLinkedIn', variables });
        used += 1;
        return answer();
      }),
    );
  }
  const found = (list: unknown[]) =>
    HttpResponse.json({ data: { findPeopleOnLinkedIn: { people: list, left: 6, limit: 10 } } });

  it('without a Brave key the button is greyed out and points to Settings', async () => {
    answers(tab());
    brave([], () => found([]));
    renderPanel();
    expect(await screen.findByText('Not the right people?')).toBeVisible();
    const button = screen.getByRole('button', { name: /^Find automatically/ });
    expect(button).toBeDisabled();
    // The guide: steps, Settings › API keys and Brave's own page.
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add key' }));
    const guide = await screen.findByRole('dialog');
    expect(within(guide).getByText('Find people automatically')).toBeVisible();
    expect(within(guide).getByRole('link', { name: /Open Settings › API keys/ })).toHaveAttribute(
      'href',
      '/settings?tab=keys',
    );
    expect(within(guide).getByRole('link', { name: /Get a Brave key/ })).toHaveAttribute(
      'href',
      'https://api-dashboard.search.brave.com/app/keys',
    );
  });

  it('shows what Brave found; ✓ adds the person as added by you, ✕ hides them', async () => {
    answers(tab());
    brave(['BRAVE'], () => found(people(7)));
    const user = userEvent.setup();
    renderPanel();
    const button = await screen.findByRole('button', { name: /^Find automatically/ });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    // Gold now belongs to Find automatically, not to the LinkedIn link.
    expect(screen.queryByRole('button', { name: 'Add key' })).not.toBeInTheDocument();
    await user.click(button);

    const list = await screen.findByRole('region', { name: '7 people found' });
    expect(sent('FindPeopleOnLinkedIn')[0]?.variables).toEqual({ jobId: 'job-1' });
    expect(within(list).getByText('Recruiter')).toBeVisible();
    expect(within(list).getByRole('link', { name: 'de.linkedin.com/in/anna' })).toHaveAttribute(
      'href',
      ANNA.url,
    );
    expect(within(list).getByText(/Today: 4 \/ 10/)).toBeVisible();
    // 5 at first, then all.
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    await user.click(within(list).getByRole('button', { name: 'Show all 7' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);

    const items = within(list).getAllByRole('listitem');
    await user.click(within(items[0]!).getByRole('button', { name: 'Add as my contact' }));
    await waitFor(() => {
      expect(sent('AddContact')[0]?.variables).toEqual({
        input: {
          jobId: 'job-1',
          name: 'Anna Beispiel',
          title: 'Talent Acquisition Partner – Acme',
          url: 'https://de.linkedin.com/in/anna',
          note: 'From a search result',
        },
      });
    });
    expect(await screen.findByRole('region', { name: '6 people found' })).toBeVisible();
    await user.click(screen.getAllByRole('button', { name: 'Not this person' })[0]!);
    expect(await screen.findByRole('region', { name: '5 people found' })).toBeVisible();
    expect(sent('AddContact')).toHaveLength(1);
  });

  it('says when nothing was found', async () => {
    answers(tab());
    brave(['BRAVE'], () => found([]));
    const user = userEvent.setup();
    renderPanel();
    const button = await screen.findByRole('button', { name: /^Find automatically/ });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    expect(await screen.findByText('No people found')).toBeVisible();
  });

  it('shows the daily limit error in German', async () => {
    answers(tab());
    brave(['BRAVE'], () =>
      HttpResponse.json({
        data: null,
        errors: [
          {
            message: 'limit',
            extensions: { apiCode: 'WEB_SEARCH_DAILY_LIMIT', apiParams: { limit: 10 } },
          },
        ],
      }),
    );
    const user = userEvent.setup();
    renderPanel('de');
    const button = await screen.findByRole('button', { name: /^Automatisch suchen/ });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    expect(
      await screen.findByText('Tageslimit erreicht: 10 / 10. Versuche es morgen wieder.'),
    ).toBeVisible();
  });
});
