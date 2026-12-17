import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { NOW, tab } from '../test/people';
import { api, requests, server } from '../test/server';
import { FindWithHunter } from './FindWithHunter';

function keys(kinds: string[]) {
  server.use(
    api.query('MyApiKeys', () =>
      HttpResponse.json({
        data: {
          myApiKeys: kinds.map((kind) => ({
            kind,
            last4: 'abcd',
            model: null,
            credits: null,
            updatedAt: NOW,
          })),
        },
      }),
    ),
  );
}

function renderHunter() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <Intl locale="en">
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <FindWithHunter jobId="job-1" />
      </DataProvider>
    </Intl>,
  );
}

describe('FindWithHunter', () => {
  it('without a Hunter key says where to get one', async () => {
    keys([]);
    renderHunter();
    expect(
      await screen.findByText(/Add a Hunter key to find people with their work email/),
    ).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add Hunter key' }));
    const guide = await screen.findByRole('dialog');
    expect(within(guide).getByRole('link', { name: /Get a Hunter key/ })).toHaveAttribute(
      'href',
      'https://hunter.io/api',
    );
  });

  it('asks Hunter now, shows the day count and what Hunter said', async () => {
    keys(['HUNTER']);
    let used = 2;
    let skipped: string | null = 'RATE_LIMIT';
    server.use(
      api.query('HunterSearchUsage', () =>
        HttpResponse.json({ data: { hunterSearchUsage: { left: 20 - used, limit: 20 } } }),
      ),
      api.mutation('FindPeopleWithHunter', ({ variables }) => {
        requests.push({ operation: 'FindPeopleWithHunter', variables });
        used += 1;
        const page = {
          source: 'HUNTER',
          url: 'https://hunter.io/search/acme.de',
          found: 2,
          skipped,
        };
        skipped = null;
        const people = tab({
          search: { status: 'DONE', error: null, finishedAt: NOW, pages: [page] },
        });
        return HttpResponse.json({ data: { findPeopleWithHunter: people } });
      }),
    );
    const user = userEvent.setup();
    renderHunter();
    expect(await screen.findByText('Hunter today: 2 / 20')).toBeVisible();
    const button = screen.getByRole('button', { name: /^Find with Hunter/ });
    await user.click(button);
    expect(await screen.findByRole('status')).toHaveTextContent(/Hunter is busy/);
    expect(await screen.findByText('Hunter today: 3 / 20')).toBeVisible();
    await user.click(button);
    expect(await screen.findByText('Hunter found 2 people: see the list above')).toBeVisible();
    expect(requests.filter((r) => r.operation === 'FindPeopleWithHunter')[0]?.variables).toEqual({
      jobId: 'job-1',
    });
  });

  it('shows the error with the way to fix it', async () => {
    keys(['HUNTER']);
    server.use(
      api.query('HunterSearchUsage', () =>
        HttpResponse.json({ data: { hunterSearchUsage: { left: 20, limit: 20 } } }),
      ),
      api.mutation('FindPeopleWithHunter', () =>
        HttpResponse.json({
          errors: [{ message: 'x', extensions: { apiCode: 'HUNTER_KEY_MISSING' } }],
        }),
      ),
    );
    renderHunter();
    await userEvent.setup().click(await screen.findByRole('button', { name: /^Find with Hunter/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Add your Hunter key/);
    expect(screen.getByRole('link', { name: /Get a Hunter key/ })).toBeVisible();
  });
});
