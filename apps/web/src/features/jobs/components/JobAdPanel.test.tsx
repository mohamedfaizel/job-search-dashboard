import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { tipOf, withTip } from '../../../test/tips';
import { api, server } from '../test/server';
import { BROWSER_WAIT_MS, translateInBrowser } from './AdTranslate';
import { highlight, JobAdPanel } from './JobAdPanel';

const TITLES = {
  inResume: 'In your resume',
  youHave: 'You have it',
  missing: 'Missing from your resume',
};

describe('highlight', () => {
  const terms = [
    { term: 'react', inResume: true, youHave: false, relatedTo: null },
    { term: 'java', inResume: false, youHave: false, relatedTo: null },
  ];

  it('marks whole words: green for what you have, red for what you miss', () => {
    render(<p>{highlight('React and Java, but not JavaScript.', terms, true, TITLES)}</p>);

    const marks = withTip(document, 'mark', /resume/);
    expect(marks.map((m) => [m.textContent, tipOf(m)])).toEqual([
      ['React', 'In your resume'],
      ['Java', 'Missing from your resume'],
    ]);
  });

  it('counts everything as missing without a resume', () => {
    render(<p>{highlight('React', terms, false, TITLES)}</p>);
    expect(withTip(document, 'mark', 'Missing from your resume')[0]).toHaveTextContent('React');
  });
});

function renderAd(adLanguage: string | null = 'de', locale: 'en' | 'de' = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <JobAdPanel
          jobId="job-1"
          description={'Wir suchen dich.\n\nReact'}
          adLanguage={adLanguage}
        />
      </DataProvider>
    </Intl>,
  );
}

const noSaved = () =>
  api.query('JobTranslation', () => HttpResponse.json({ data: { jobTranslation: null } }));

describe('Translate on the Ad tab', () => {
  afterEach(() => {
    delete (globalThis as { Translator?: unknown }).Translator;
  });

  it('hides when the ad is already in the app language', () => {
    renderAd('en');
    expect(screen.queryByRole('button', { name: 'Translate' })).toBeNull();
  });

  it('uses Chrome’s own translator first, then shows the original again', async () => {
    const translate = vi.fn((line: string) => Promise.resolve(`EN:${line}`));
    (globalThis as { Translator?: unknown }).Translator = {
      availability: vi.fn(() => Promise.resolve('available')),
      create: vi.fn(() => Promise.resolve({ translate })),
    };
    server.use(noSaved());
    renderAd();

    await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
    expect(await screen.findByText('Translated into English by your browser')).toBeInTheDocument();
    expect(screen.getByText(/EN:Wir suchen dich\./)).toBeInTheDocument();
    // Empty lines are kept, not sent.
    expect(translate).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Highlight skills and keywords')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Show original' }));
    expect(screen.getByText(/Wir suchen dich\./)).not.toHaveTextContent('EN:');
  });

  it('asks your AI when the browser can’t, and keeps the result', async () => {
    (globalThis as { Translator?: unknown }).Translator = {
      availability: vi.fn(() => Promise.resolve('unavailable')),
      create: vi.fn(),
    };
    server.use(
      noSaved(),
      api.mutation('TranslateJob', ({ variables }) =>
        HttpResponse.json({
          data: {
            translateJob: {
              jobId: variables['jobId'],
              language: variables['language'],
              text: 'We want you.',
            },
          },
        }),
      ),
    );
    renderAd();

    await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
    expect(await screen.findByText('We want you.')).toBeInTheDocument();
    expect(screen.getByText('Translated into English by your AI')).toBeInTheDocument();
  });

  it('shows a saved translation without asking again', async () => {
    server.use(
      api.query('JobTranslation', () =>
        HttpResponse.json({
          data: { jobTranslation: { jobId: 'job-1', language: 'de', text: 'Gespeichert.' } },
        }),
      ),
      api.mutation('TranslateJob', () =>
        HttpResponse.json({
          data: { translateJob: { jobId: 'job-1', language: 'de', text: 'Neu.' } },
        }),
      ),
    );
    renderAd('en', 'de');

    await userEvent.click(screen.getByRole('button', { name: 'Übersetzen' }));
    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument();
    expect(screen.getByText('Von deiner KI ins Deutsche übersetzt')).toBeInTheDocument();
  });

  it('offers Google Translate when there is no AI key', async () => {
    server.use(
      noSaved(),
      api.mutation('TranslateJob', () =>
        HttpResponse.json({
          errors: [{ message: 'no key', extensions: { apiCode: 'AI_KEY_MISSING' } }],
        }),
      ),
    );
    renderAd(null);

    await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Settings › API keys');
    const link = screen.getByRole('link', { name: /Open in Google Translate/ });
    expect(link.getAttribute('href')).toContain('translate.google.com');
  });

  it('falls back when Chrome’s translator breaks', async () => {
    (globalThis as { Translator?: unknown }).Translator = {
      availability: vi.fn(() => Promise.reject(new Error('no'))),
      create: vi.fn(),
    };
    server.use(
      noSaved(),
      api.mutation('TranslateJob', () =>
        HttpResponse.json({
          data: { translateJob: { jobId: 'job-1', language: 'en', text: 'AI text.' } },
        }),
      ),
    );
    renderAd();
    await userEvent.click(screen.getByRole('button', { name: 'Translate' }));
    expect(await screen.findByText('AI text.')).toBeInTheDocument();
  });
});

describe('Chrome’s translator taking too long', () => {
  afterEach(() => {
    delete (globalThis as { Translator?: unknown }).Translator;
    BROWSER_WAIT_MS.check = 3_000;
  });

  it('gives up waiting and asks your AI instead', async () => {
    BROWSER_WAIT_MS.check = 20;
    (globalThis as { Translator?: unknown }).Translator = {
      availability: vi.fn(() => new Promise(() => undefined)),
      create: vi.fn(),
    };
    expect(await translateInBrowser('Hallo', 'de', 'en')).toBeNull();
  });
});
