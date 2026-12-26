import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { act } from 'react';
import { vi } from 'vitest';
import { Intl } from '@/test/intl';
// Before the panel: it mocks Next's router.
import { location, router } from '@/test/navigation';
import { QuickPanel } from '../../components/QuickPanel';
import { EDIT_SAVED_SEARCH, openQuickPanel } from '../../components/quickPanelEvents';
import { ToastProvider } from '../../components/Toasts';
import { tipOf } from '../../test/tips';
import { SAVED } from '../add-jobs/test/server';
import {
  api,
  applyQueue,
  chromeJobs,
  requests,
  savedSearches,
  server,
  skipRules,
} from './test/server';

function renderPanel(locale: 'en' | 'de' = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  const store = makeStore();
  render(
    <Intl locale={locale}>
      <DataProvider store={store} queryClient={queryClient}>
        <ToastProvider>
          <QuickPanel />
        </ToastProvider>
      </DataProvider>
    </Intl>,
  );
  return store;
}

const queued = (jobId: string, title: string) => ({
  jobId,
  title,
  company: 'Acme',
  url: 'https://example.com/ad',
  ready: true,
  hasCover: true,
  addedAt: '2026-12-07T12:00:00.000Z',
  postingStatus: 'active',
  applicationStatus: 'NONE' as const,
  number: 0,
});

describe('QuickPanel', () => {
  it('shows no number with nothing to do, opens at the Apply queue, and One click says so', async () => {
    const user = userEvent.setup();
    renderPanel();
    const button = await screen.findByRole('button', {
      name: 'Open the Quick panel, nothing to do',
    });
    expect(tipOf(button)).toContain('0 need one click');
    await user.click(button);

    const panel = screen.getByRole('dialog', { name: 'Quick panel' });
    // The tabs go Apply queue, One click, Saved searches, and it opens at the Apply queue.
    const tabs = within(panel).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      expect.stringMatching(/^Apply queue/),
      expect.stringMatching(/^One click/),
      expect.stringMatching(/^Saved searches/),
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    await user.click(within(panel).getByRole('tab', { name: /^One click/ }));
    expect(within(panel).getByRole('tabpanel')).toHaveTextContent('No job needs a click');
    await user.click(within(panel).getByRole('button', { name: 'Close the Quick panel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens on the Apply queue even when jobs need a click', async () => {
    applyQueue.push(queued('job-1', 'Senior Frontend Engineer'));
    const user = userEvent.setup();
    renderPanel();
    await user.click(
      await screen.findByRole('button', { name: 'Open the Quick panel, 1 thing to do' }),
    );
    const panel = screen.getByRole('dialog', { name: 'Quick panel' });
    expect(within(panel).getByRole('tab', { name: /^Apply queue/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const queue = within(panel).getByRole('tabpanel', { name: 'Apply queue' });
    expect(within(queue).getByText('Ready')).toBeInTheDocument();
    expect(tipOf(within(queue).getByRole('link', { name: /^Posting for/ }))).toBe(
      'Open the job ad',
    );
    // Every job is ready: the writing step is gone, Claude in Chrome is next.
    expect(queue).not.toHaveTextContent('Cover letter and answers');
    expect(queue).toHaveTextContent('Or let Claude in Chrome fill the forms');

    // Picking a tab sticks.
    await user.click(within(panel).getByRole('tab', { name: /^One click/ }));
    expect(within(panel).getByRole('tabpanel', { name: 'One click' })).toBeInTheDocument();
  });

  it('shows the line changes of a rewritten resume, which open the job', async () => {
    applyQueue.push({
      ...queued('job-1', 'Senior Frontend Engineer'),
      rewriteChanges: 9,
      kitScore: 89,
    });
    const user = userEvent.setup();
    renderPanel();
    await user.click(
      await screen.findByRole('button', { name: 'Open the Quick panel, 1 thing to do' }),
    );
    const queue = screen.getByRole('tabpanel', { name: 'Apply queue' });
    const changes = within(queue).getByRole('button', { name: /9 changes/ });
    expect(changes).toHaveTextContent('· 89%');
    expect(tipOf(changes)).toBe('See what the AI changed and undo any line.');
    await user.click(changes);
  });

  it('hides a job whose page does not open, and it leaves the queue at once', async () => {
    applyQueue.push(queued('job-1', 'Senior Frontend Engineer'), queued('job-2', 'Data Analyst'));
    const user = userEvent.setup();
    renderPanel();
    await user.click(
      await screen.findByRole('button', { name: 'Open the Quick panel, 2 things to do' }),
    );
    const queue = within(screen.getByRole('dialog', { name: 'Quick panel' })).getByRole(
      'tabpanel',
      { name: 'Apply queue' },
    );
    const hide = within(queue).getByRole('button', { name: 'Hide Senior Frontend Engineer' });
    expect(tipOf(hide)).toContain('Hide it');
    await user.click(hide);

    await waitFor(() => {
      expect(within(queue).queryByText('Senior Frontend Engineer')).not.toBeInTheDocument();
    });
    expect(within(queue).getByText('Data Analyst')).toBeInTheDocument();
    expect(requests).toContainEqual({ operation: 'HideJob', variables: { id: 'job-1' } });
  });

  it('shows the queued jobs in the table from another page by going to My Jobs', async () => {
    applyQueue.push(queued('job-1', 'Senior Frontend Engineer'));
    location.pathname = '/tracker';
    try {
      const user = userEvent.setup();
      const store = renderPanel();
      await user.click(await screen.findByRole('button', { name: /^Open the Quick panel, 1/ }));
      await user.click(screen.getByRole('checkbox', { name: 'Show only these in the table' }));
      expect(store.getState().jobsTable.queueOnly).toBe(true);
      expect(router.push).toHaveBeenCalledWith('/jobs');
    } finally {
      location.pathname = '/jobs';
    }
  });

  it('counts one-click jobs and queued jobs together, in German too', async () => {
    chromeJobs.push(chromeJob(1, 'job-9', 'Developer', 'Acme'));
    applyQueue.push(queued('job-1', 'Senior Frontend Engineer'));
    renderPanel('de');
    const button = await screen.findByRole('button', {
      name: 'Schnellleiste öffnen, 2 Aufgaben',
    });
    expect(button).toHaveTextContent('2');
  });

  it('lists your saved searches on any page, and Edit opens them in the search line on My Jobs', async () => {
    savedSearches.push(SAVED);
    location.pathname = '/tracker';
    const user = userEvent.setup();
    renderPanel();
    const button = await screen.findByRole('button', { name: /^Open the Quick panel/ });
    await waitForSaved(button);
    await user.click(button);
    const panel = screen.getByRole('dialog', { name: 'Quick panel' });
    await user.click(within(panel).getByRole('tab', { name: /^Saved searches\s*1$/ }));
    const tab = within(panel).getByRole('tabpanel', { name: 'Saved searches' });
    // No Hide button in the panel: it has its own close.
    expect(within(tab).queryByRole('button', { name: 'Hide' })).not.toBeInTheDocument();

    await user.click(await within(tab).findByRole('button', { name: 'Edit Frontend in Berlin' }));
    expect(router.push).toHaveBeenCalledWith('/jobs?edit=1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    location.pathname = '/jobs';
  });

  it('hands the search straight to the search line when My Jobs is open', async () => {
    savedSearches.push(SAVED);
    const heard: unknown[] = [];
    const listen = (event: Event) => heard.push((event as CustomEvent).detail);
    window.addEventListener(EDIT_SAVED_SEARCH, listen);
    try {
      const user = userEvent.setup();
      renderPanel();
      await screen.findByRole('button', { name: /^Open the Quick panel/ });
      act(() => {
        openQuickPanel('saved');
      });
      const tab = screen.getByRole('tabpanel', { name: 'Saved searches' });
      await user.click(await within(tab).findByRole('button', { name: 'Edit Frontend in Berlin' }));
      expect(heard).toEqual([expect.objectContaining({ id: 1 })]);
      expect(router.push).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(EDIT_SAVED_SEARCH, listen);
      location.pathname = '/jobs';
    }
  });

  it('removes a one-click job with ✕, then offers to skip such titles from now on', async () => {
    chromeJobs.push(
      chromeJob(1, 'job-9', 'Werkstudent Web', 'Acme'),
      chromeJob(2, 'job-8', 'Developer', 'Beta'),
    );
    skipRules.words = ['senior'];
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Open the Quick panel, 2/ }));
    await user.click(screen.getByRole('tab', { name: /^One click/ }));
    const tab = screen.getByRole('tabpanel', { name: 'One click' });
    await user.click(
      within(tab).getByRole('button', { name: 'Remove Werkstudent Web. It won’t come back.' }),
    );
    expect(requests).toContainEqual({ operation: 'DeleteJobs', variables: { ids: ['job-9'] } });
    const offer = await within(tab).findByRole('status');
    expect(offer).toHaveTextContent('Removed “Werkstudent Web”.');
    await waitFor(() => {
      expect(within(tab).queryByText('Werkstudent Web')).not.toBeInTheDocument();
    });

    await user.type(
      within(offer).getByRole('textbox', { name: 'Skip titles with' }),
      'Werkstudent',
    );
    await user.click(within(offer).getByRole('button', { name: 'Add rule' }));
    expect(
      await within(offer).findByText(/Titles with “Werkstudent” are skipped/),
    ).toBeInTheDocument();
    expect(skipRules.words).toEqual(['senior', 'Werkstudent']);
    expect(within(offer).getByRole('link', { name: 'Edit in Profile' })).toHaveAttribute(
      'href',
      '/profile?tab=never',
    );
    await user.click(within(offer).getByRole('button', { name: 'Close' }));
    expect(within(tab).queryByRole('status')).not.toBeInTheDocument();
  });

  it('opens the skip box from Skip title, above the job list, and closes it again', async () => {
    chromeJobs.push(chromeJob(1, 'job-9', 'Developer', 'Acme'));
    skipRules.words = [];
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Open the Quick panel, 1/ }));
    await user.click(screen.getByRole('tab', { name: /^One click/ }));
    const tab = screen.getByRole('tabpanel', { name: 'One click' });
    const skip = within(tab).getByRole('button', { name: 'Skip title' });
    expect(skip).toHaveAttribute('aria-expanded', 'false');
    expect(within(tab).queryByRole('status')).not.toBeInTheDocument();

    await user.click(skip);
    expect(skip).toHaveAttribute('aria-expanded', 'true');
    const offer = within(tab).getByRole('status');
    expect(offer).toHaveTextContent('Alert jobs with this word in the title are skipped');
    const box = within(offer).getByRole('textbox', { name: 'Skip titles with' });
    expect(box).toHaveFocus();
    // The box sits before the job list, so it is easy to find.
    const firstJob = within(tab).getByRole('link', { name: /Get it now/ });
    expect(offer.compareDocumentPosition(firstJob) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.type(box, 'werkstudent{Enter}');
    expect(await within(offer).findByText(/Titles with “werkstudent” are skipped/)).toBeVisible();
    expect(skipRules.words).toEqual(['werkstudent']);

    await user.click(skip);
    expect(within(tab).queryByRole('status')).not.toBeInTheDocument();
    expect(skip).toHaveAttribute('aria-expanded', 'false');
  });

  it('says when a one-click job could not be removed', async () => {
    chromeJobs.push(chromeJob(1, 'job-9', 'Developer', 'Acme'));
    server.use(
      api.mutation('DeleteJobs', () => HttpResponse.json({ errors: [{ message: 'boom' }] })),
    );
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Open the Quick panel, 1/ }));
    await user.click(screen.getByRole('tab', { name: /^One click/ }));
    await user.click(screen.getByRole('button', { name: /^Remove Developer/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('says when a queued job could not be hidden, and keeps it in the queue', async () => {
    applyQueue.push(queued('job-1', 'Senior Frontend Engineer'));
    server.use(api.mutation('HideJob', () => HttpResponse.json({ errors: [{ message: 'boom' }] })));
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Open the Quick panel, 1/ }));
    await user.click(screen.getByRole('button', { name: 'Hide Senior Frontend Engineer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not change the queue');
    expect(screen.getByText('Senior Frontend Engineer')).toBeInTheDocument();
  });

  it('says when the skip rule could not be saved', async () => {
    chromeJobs.push(
      chromeJob(1, 'job-9', 'Developer', 'Acme'),
      chromeJob(2, 'job-8', 'Tester', 'Beta'),
    );
    server.use(
      api.mutation('SetSkipRules', () => HttpResponse.json({ errors: [{ message: 'boom' }] })),
    );
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Open the Quick panel, 2/ }));
    await user.click(screen.getByRole('tab', { name: /^One click/ }));
    await user.click(screen.getByRole('button', { name: /^Remove Developer/ }));
    const offer = await screen.findByRole('status');
    await user.type(within(offer).getByRole('textbox', { name: 'Skip titles with' }), 'dev{Enter}');
    expect(await within(offer).findByRole('alert')).toBeInTheDocument();
  });

  it('writes a missing cover letter when you click CL, then downloads it', async () => {
    let written = false;
    server.use(
      api.mutation('WriteCoverLetter', ({ variables }) => {
        requests.push({ operation: 'WriteCoverLetter', variables });
        written = true;
        return HttpResponse.json({ data: { writeCoverLetter: true } });
      }),
      api.query('ApplyQueue', () =>
        HttpResponse.json({
          data: {
            myApplyQueue: [
              { ...queued('job-1', 'Senior Frontend Engineer'), hasCover: written, number: 1 },
            ],
          },
        }),
      ),
    );
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      (input instanceof Request ? input.url : input.toString()).includes('/job-resume/')
        ? Promise.resolve(new Response('%PDF'))
        : realFetch(input, init),
    );
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Open the Quick panel/ }));
    const write = await screen.findByRole('button', {
      name: 'Write and download a cover letter for Senior Frontend Engineer',
    });
    expect(tipOf(write)).toContain('No cover letter yet');
    await user.click(write);
    await waitFor(() => {
      expect(click).toHaveBeenCalledTimes(1);
    });
    expect(requests).toContainEqual({
      operation: 'WriteCoverLetter',
      variables: { jobId: 'job-1' },
    });
    // Now it has a letter: the button just downloads it.
    expect(
      await screen.findByRole('button', {
        name: 'Download cover letter for Senior Frontend Engineer',
      }),
    ).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('says why no cover letter came, e.g. without an AI key', async () => {
    applyQueue.push({ ...queued('job-1', 'Senior Frontend Engineer'), hasCover: false });
    server.use(
      api.mutation('WriteCoverLetter', () =>
        HttpResponse.json({
          errors: [{ message: 'No key', extensions: { apiCode: 'AI_KEY_MISSING' } }],
        }),
      ),
    );
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole('button', { name: /^Open the Quick panel/ }));
    await user.click(
      await screen.findByRole('button', {
        name: 'Write and download a cover letter for Senior Frontend Engineer',
      }),
    );
    expect(await screen.findByText(/copy its Apply kit prompt/)).toHaveTextContent(
      'Settings › API keys',
    );
  });
});

/** A one-click job: alert job n, with its email link. */
function chromeJob(n: number, jobId: string, title: string, company: string) {
  return { ref: `js-${n}`, jobId, url: `https://click.stepstone.de/${n}`, title, company };
}

/** The saved-search count arrives with the button's hint. */
async function waitForSaved(button: HTMLElement) {
  // Polls (vi.waitFor): reading the tip changes the page, which would wake RTL's waitFor forever.
  await vi.waitFor(() => {
    expect(tipOf(button)).toContain('1 saved search');
  });
}
