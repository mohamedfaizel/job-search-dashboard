import type { Profile, SavedSearch } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { useState } from 'react';
import type { Locale } from '@/i18n/config';
import { Intl } from '../test/intl';
import { api, server } from '../test/server';
import { ChipField } from './ChipField';
import { ExportMenu, saveBase64 } from './ExportMenu';
import { SetupBar, SetupRing } from './SetupRing';

function renderWithData(ui: ReactElement, locale: Locale = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  return render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={queryClient}>
        {ui}
      </DataProvider>
    </Intl>,
  );
}

describe('ChipField', () => {
  function Harness({ start }: { start: string }) {
    const [value, setValue] = useState(start);
    return (
      <Intl>
        <output aria-label="value">{value}</output>
        <ChipField value={value} onChange={setValue} label="Titles" morePlaceholder="more" />
        <button
          type="button"
          onClick={() => {
            setValue('');
          }}
        >
          reset
        </button>
      </Intl>
    );
  }
  const value = () => screen.getByRole('status', { name: 'value' }).textContent;

  it('turns Enter and commas into chips, and still reports one comma list', async () => {
    const user = userEvent.setup();
    render(<Harness start="frontend" />);
    const box = screen.getByRole('textbox', { name: 'Titles' });
    expect(box).toHaveAttribute('placeholder', 'more');
    await user.type(box, 'react{Enter}');
    expect(value()).toBe('frontend, react');
    await user.type(box, 'vue, svelte');
    expect(value()).toBe('frontend, react, vue, svelte');
    expect(screen.getByRole('button', { name: 'Remove vue' })).toBeInTheDocument();
  });

  it('removes chips with ✕ and Backspace, and follows a reset from outside', async () => {
    const user = userEvent.setup();
    render(<Harness start="a, b, c" />);
    await user.click(screen.getByRole('button', { name: 'Remove b' }));
    expect(value()).toBe('a, c');
    await user.type(screen.getByRole('textbox', { name: 'Titles' }), '{Backspace}');
    expect(value()).toBe('a');
    // Enter in an empty box does nothing.
    await user.type(screen.getByRole('textbox', { name: 'Titles' }), '{Enter}');
    expect(value()).toBe('a');
    await user.click(screen.getByRole('button', { name: 'reset' }));
    expect(screen.queryByRole('button', { name: 'Remove a' })).toBeNull();
  });
});

describe('ExportMenu', () => {
  const file = (format: string) => ({
    fileName: `my-jobs-2026-12-16.${format.toLowerCase()}`,
    mimeType: 'text/plain',
    base64: btoa('Job title\tCompany'),
    rows: 3,
    capped: format === 'CSV',
  });

  it('downloads Excel with the filters, columns and language', async () => {
    const user = userEvent.setup();
    const sent: Record<string, unknown>[] = [];
    server.use(
      api.query('ExportJobs', ({ variables }) => {
        sent.push(variables);
        return HttpResponse.json({ data: { exportJobs: file(variables['format'] as string) } });
      }),
    );
    const createUrl = vi.fn(() => 'blob:x');
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderWithData(
      <ExportMenu
        filter={{ search: 'react' }}
        sort={{ field: 'POSTED_AT', direction: 'DESC' }}
        columns={['status']}
      />,
      'de',
    );
    await user.click(screen.getByRole('button', { name: 'Tabelle herunterladen oder teilen' }));
    await user.click(screen.getByRole('button', { name: /Excel/ }));
    expect(await screen.findByRole('status')).toHaveTextContent('3 Jobs gespeichert');
    expect(sent[0]).toMatchObject({
      filter: { search: 'react' },
      columns: ['status'],
      format: 'XLSX',
      kind: 'MY_JOBS',
      language: 'de',
    });
    expect(click).toHaveBeenCalled();
    expect(createUrl).toHaveBeenCalled();

    // CSV says when the list was too long for one file.
    await user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Nur die ersten 2.000 Jobs');
    });
    // Esc closes the menu.
    await user.keyboard('{Escape}');
    expect(
      screen.getByRole('button', { name: 'Tabelle herunterladen oder teilen' }),
    ).toHaveAttribute('aria-expanded', 'false');
  });

  it('copies the table as text, and shows an error', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    server.use(
      api.query('ExportJobs', () => HttpResponse.json({ data: { exportJobs: file('TSV') } })),
    );
    renderWithData(<ExportMenu kind="TRACKER" columns={[]} />);
    await user.click(screen.getByRole('button', { name: 'Download or share this table' }));
    await user.click(screen.getByRole('button', { name: 'Copy as table' }));
    expect(await screen.findByRole('status')).toHaveTextContent('3 jobs copied');
    expect(writeText).toHaveBeenCalledWith('Job title\tCompany');

    server.use(
      api.query('ExportJobs', () =>
        HttpResponse.json({ errors: [{ message: 'boom', extensions: { code: 'INTERNAL' } }] }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Copy as table' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).not.toHaveTextContent('copied');
    });
    // A click outside closes it.
    await user.click(document.body);
    expect(screen.getByRole('button', { name: 'Download or share this table' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('saves base64 as a file', () => {
    URL.createObjectURL = vi.fn(() => 'blob:y');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    saveBase64(btoa('a'), 'a.csv', 'text/csv');
    expect(click).toHaveBeenCalled();
  });
});

describe('set-up ring and bar', () => {
  const profile = {
    resumeFileName: 'cv.pdf',
    resumeText: '',
    achievements: 'one 1',
    firstName: 'Ada',
    lastName: 'L',
    phone: '1',
    address: 'Berlin',
    workPermit: 'EU',
    languages: ['German A2'],
  } as unknown as Profile;
  const search = { id: 7, name: 'Frontend Berlin', autopilot: false } as SavedSearch;

  function fakeApi(
    searches: SavedSearch[],
    keys = [{ kind: 'GEMINI' }],
    google = true,
    picked = true,
  ) {
    const autopilot: unknown[] = [];
    server.use(
      api.query('DocumentStyle', () => HttpResponse.json({ data: { documentStyle: { picked } } })),
      api.query('GmailStatus', () =>
        HttpResponse.json({
          data: {
            gmailStatus: {
              configured: true,
              accounts: google ? [{ id: 1, email: 'me@g.com' }] : [],
            },
          },
        }),
      ),
      api.query('MyProfile', () => HttpResponse.json({ data: { myProfile: profile } })),
      api.query('MyApiKeys', () => HttpResponse.json({ data: { myApiKeys: keys } })),
      api.query('MyPoolKey', () =>
        HttpResponse.json({ data: { myPoolKey: { state: 'NONE', limit: 0 } } }),
      ),
      api.query('SavedSearches', () => HttpResponse.json({ data: { savedSearches: searches } })),
      api.mutation('SetSavedSearchAutopilot', ({ variables }) => {
        autopilot.push(variables);
        return HttpResponse.json({
          data: { setSavedSearchAutopilot: { ...search, autopilot: true } },
        });
      }),
    );
    return autopilot;
  }

  it('shows the % and lists the steps, with Autopilot on for a saved search', async () => {
    const user = userEvent.setup();
    const autopilot = fakeApi([search]);
    renderWithData(<SetupRing />);
    const ring = await screen.findByRole('button', { name: 'Set-up 60% done' });
    await user.click(ring);
    const panel = screen.getByText('Finish your set-up').closest('div')!;
    expect(within(panel).getByText('6 of 10')).toBeInTheDocument();
    expect(within(panel).getByText('(1 of 3)')).toBeInTheDocument();
    expect(within(panel).getAllByRole('link', { name: 'Do it' })[0]).toHaveAttribute(
      'href',
      '/profile?tab=achievements',
    );
    await user.click(within(panel).getByRole('button', { name: 'Frontend Berlin' }));
    await waitFor(() => {
      expect(autopilot).toHaveLength(1);
    });
    expect(autopilot[0]).toMatchObject({ id: 7, input: { autopilot: true } });
    // Following a link closes the pop-up; so do Esc and a click outside.
    await user.click(within(panel).getAllByRole('link', { name: 'Do it' })[0]!);
    expect(ring).toHaveAttribute('aria-expanded', 'false');
    await user.click(ring);
    await user.keyboard('{Escape}');
    expect(ring).toHaveAttribute('aria-expanded', 'false');
    await user.click(ring);
    await user.click(document.body);
    expect(ring).toHaveAttribute('aria-expanded', 'false');
  });

  it('sends you to My Jobs for job boards, and to Autopilot set-up with no saved search', async () => {
    const user = userEvent.setup();
    fakeApi([], [], false, false);
    renderWithData(<SetupRing />);
    await user.click(await screen.findByRole('button', { name: /Set-up \d+% done/ }));
    const links = screen.getAllByRole('link', { name: 'Do it' }).map((a) => a.getAttribute('href'));
    expect(links).toEqual([
      '/resume',
      '/settings?tab=keys',
      '/jobs',
      '/profile?tab=achievements',
      '/profile?tab=stories',
      '/profile?tab=templates',
      '/jobs/add?setup=autopilot',
      '/settings?tab=gmail',
    ]);
  });

  it('hides the ring at 100%', async () => {
    fakeApi([{ ...search, autopilot: true }]);
    server.use(
      api.query('MyProfile', () =>
        HttpResponse.json({ data: { myProfile: { ...profile, achievements: 'a 1\nb 2\nc 3' } } }),
      ),
      api.query('Stories', () => HttpResponse.json({ data: { stories: [{ id: 1 }] } })),
      api.query('MessageTemplates', () =>
        HttpResponse.json({ data: { messageTemplates: [{ kind: 'connect' }] } }),
      ),
    );
    const { container } = renderWithData(<SetupRing />);
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
    // Give the queries time to answer: still nothing.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the next step in a bar, which ✕ hides until next time', async () => {
    const user = userEvent.setup();
    fakeApi([search]);
    renderWithData(<SetupBar />);
    const bar = await screen.findByRole('region', { name: 'Finish your set-up' });
    expect(bar).toHaveTextContent(
      '4 steps left: Achievements, Story bank, Message templates, Autopilot',
    );
    await user.click(within(bar).getByRole('button', { name: 'Hide until next time' }));
    expect(screen.queryByRole('region')).toBeNull();
    expect(window.sessionStorage.getItem('jobsearch.setupBar.hidden')).toBe('1');
    window.sessionStorage.clear();
  });
});
