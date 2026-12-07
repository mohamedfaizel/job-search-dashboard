import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Intl } from '@/test/intl';
// Before the panel: it mocks Next's router.
import { location, router } from '@/test/navigation';
import { QuickPanel } from '../../components/QuickPanel';
import { applyQueue, chromeJobs } from './test/server';

function renderPanel(locale: 'en' | 'de' = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  const store = makeStore();
  render(
    <Intl locale={locale}>
      <DataProvider store={store} queryClient={queryClient}>
        <QuickPanel />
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
  addedAt: '2026-12-07T12:00:00.000Z',
  number: 0,
});

describe('QuickPanel', () => {
  it('shows no number with nothing to do, and says so in the One click tab', async () => {
    const user = userEvent.setup();
    renderPanel();
    const button = await screen.findByRole('button', {
      name: 'Open the Quick panel, nothing to do',
    });
    expect(button).toHaveAttribute('title', expect.stringContaining('0 need one click'));
    await user.click(button);

    const panel = screen.getByRole('dialog', { name: 'Quick panel' });
    expect(within(panel).getByRole('tab', { name: /^One click/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(panel).getByRole('tabpanel')).toHaveTextContent('No job needs a click');
    await user.click(within(panel).getByRole('button', { name: 'Close the Quick panel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens on the Apply queue when no job needs a click', async () => {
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
    expect(within(queue).getByRole('link', { name: /^Posting for/ })).toHaveAttribute(
      'title',
      'Open the job ad',
    );
    // Every job is ready: the writing step is gone, Claude in Chrome is next.
    expect(queue).not.toHaveTextContent('Cover letter and answers');
    expect(queue).toHaveTextContent('Or let Claude in Chrome fill the forms');

    // Picking a tab sticks.
    await user.click(within(panel).getByRole('tab', { name: /^One click/ }));
    expect(within(panel).getByRole('tabpanel', { name: 'One click' })).toBeInTheDocument();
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
    chromeJobs.push({
      ref: 'js-1',
      jobId: 'job-9',
      url: 'https://click.stepstone.de/1',
      title: 'Developer',
      company: 'Acme',
    });
    applyQueue.push(queued('job-1', 'Senior Frontend Engineer'));
    renderPanel('de');
    const button = await screen.findByRole('button', {
      name: 'Schnellleiste öffnen, 2 Aufgaben',
    });
    expect(button).toHaveTextContent('2');
  });
});
