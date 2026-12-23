import type { VideoGuide } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { act, fireEvent, render as rtlRender, screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import type { Locale } from '@/i18n/config';
import { api, server } from '@/test/server';
import { Intl } from '../../test/intl';
import { SLIDE_MS } from './FeatureSlider';
import { IntroContent, IntroPage } from './IntroPage';

/** Videos the fake API gives About us, and the page language each request asked for. */
let videos: VideoGuide[] = [];
const asked: unknown[] = [];

beforeEach(() => {
  videos = [];
  asked.length = 0;
  server.use(
    api.query('VideoGuides', ({ variables }) => {
      asked.push(variables['locale']);
      return HttpResponse.json({ data: { videoGuides: videos } });
    }),
  );
});

/** The page reads the video list, so it needs the data layer as in the app. */
function render(ui: ReactElement) {
  return rtlRender(
    <DataProvider store={makeStore()} queryClient={createQueryClient()}>
      {ui}
    </DataProvider>,
  );
}

const video = (id: number, title: string): VideoGuide => ({
  id,
  youtubeId: String(id).padStart(11, 'x'),
  title,
  language: 'ALL',
  visible: true,
});

function renderIntro({
  loggedIn = false,
  locale = 'en',
}: { loggedIn?: boolean; locale?: Locale } = {}) {
  render(
    <Intl locale={locale}>
      <IntroPage loggedIn={loggedIn} />
    </Intl>,
  );
}

describe('IntroPage', () => {
  it('opens with the maker welcome from About us, and ends with Sign up', () => {
    renderIntro();
    const headings = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(headings[0]).toBe("One person's job search, now shared with everyone");
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      "One person's job search, now shared with everyone",
    );
    const welcome = screen.getByRole('region', { name: /One person's job search/ });
    expect(
      within(welcome).getByRole('img', { name: 'Mohamed Faizel at his desk with a laptop' }),
    ).toBeInTheDocument();
    expect(within(welcome).getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/mohamedfaizel',
    );
    // A visitor logs in first, then comes back with the message window open.
    expect(within(welcome).getByRole('link', { name: 'Message Mohamed Faizel' })).toHaveAttribute(
      'href',
      '/login?next=%2Fabout%3Fmessage%3D1',
    );
    // The Bismillah sits above the title with its meaning, and the dedication under the buttons,
    // parents on the left and wife on the right.
    expect(within(welcome).getByText('\uFDFD')).toHaveAttribute('lang', 'ar');
    expect(
      within(welcome).getByText('In the name of Allah, the Most Gracious, the Most Merciful'),
    ).toBeInTheDocument();
    expect(within(welcome).getByText('Dedicated to')).toBeInTheDocument();
    expect(within(welcome).getByText('For my parents,')).toBeInTheDocument();
    expect(within(welcome).getByText('who taught me to keep going.')).toBeInTheDocument();
    expect(within(welcome).getByText('For my wife,')).toBeInTheDocument();
    expect(within(welcome).getByText('who walked every step with me.')).toBeInTheDocument();
    // The old big title and the story, values and technology cards are gone.
    expect(screen.queryByText(/Apply faster/)).not.toBeInTheDocument();
    expect(screen.queryByText('The story')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create my account' })).toHaveAttribute(
      'href',
      '/signup',
    );
  });

  it('marks About us as the page you are on when opened from /about', () => {
    render(
      <Intl>
        <IntroPage loggedIn={false} current="about" />
      </Intl>,
    );
    expect(screen.getByRole('link', { name: 'About us', current: 'page' })).toBeInTheDocument();
  });

  it('says the account was deleted when Settings sent you here', () => {
    render(
      <Intl>
        <IntroPage loggedIn={false} current="about" deleted />
      </Intl>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Your account and all its data were deleted.',
    );
  });

  it('inside the app, opens the message window and ends with My Jobs', () => {
    render(
      <Intl>
        <IntroContent loggedIn />
      </Intl>,
    );
    expect(screen.getByRole('button', { name: 'Message Mohamed Faizel' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open My Jobs' })).toHaveAttribute('href', '/jobs');
    expect(screen.queryByRole('link', { name: 'Create my account' })).not.toBeInTheDocument();
  });

  it('shows Log in and Sign up to visitors, and My Jobs when logged in', () => {
    renderIntro();
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(within(header).getByRole('link', { name: 'Sign up' })).toHaveAttribute(
      'href',
      '/signup',
    );
  });

  it('shows My Jobs instead of Log in when you are logged in', () => {
    renderIntro({ loggedIn: true });
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Open My Jobs' })).toHaveAttribute(
      'href',
      '/jobs',
    );
    expect(within(header).queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
  });

  it('shows the five main parts as tabs, two lines each', () => {
    renderIntro();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      '1Find jobs',
      '2Apply',
      '3Autopilot',
      '4Resume',
      '5Tracker',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel');
    expect(
      within(panel).getByRole('heading', { name: 'Live jobs from 40+ sources' }),
    ).toBeVisible();
    expect(within(panel).getAllByRole('listitem')).toHaveLength(2);
    expect(
      within(panel).getByRole('img', { name: 'Job search form with its sources' }),
    ).toBeVisible();
  });

  it('moves on by itself, waits under the pointer, and stops once you pick a slide', () => {
    vi.useFakeTimers();
    try {
      renderIntro();
      act(() => {
        vi.advanceTimersByTime(SLIDE_MS);
      });
      expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true');
      const slider = screen.getByRole('tablist').parentElement as HTMLElement;
      fireEvent.mouseEnter(slider);
      act(() => {
        vi.advanceTimersByTime(SLIDE_MS * 2);
      });
      expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true');
      fireEvent.mouseLeave(slider);
      act(() => {
        vi.advanceTimersByTime(SLIDE_MS);
      });
      expect(screen.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true');
      expect(
        screen.getByText('It never applies or sends anything for you.', { exact: false }),
      ).toBeVisible();
      fireEvent.click(screen.getByRole('tab', { name: /Tracker/ }));
      expect(screen.getByRole('img', { name: 'Tracker board with the funnel' })).toBeVisible();
      act(() => {
        vi.advanceTimersByTime(SLIDE_MS * 2);
      });
      expect(screen.getAllByRole('tab')[4]).toHaveAttribute('aria-selected', 'true');
      // Arrows wrap around; ← and → move between tabs.
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
      expect(screen.getAllByRole('tab')[4]).toHaveAttribute('aria-selected', 'true');
      fireEvent.keyDown(screen.getAllByRole('tab')[4] as HTMLElement, { key: 'ArrowRight' });
      expect(screen.getAllByRole('tab')[0]).toHaveFocus();
      fireEvent.keyDown(screen.getAllByRole('tab')[0] as HTMLElement, { key: 'Home' });
      fireEvent.keyDown(screen.getAllByRole('tab')[0] as HTMLElement, { key: 'ArrowLeft' });
      expect(screen.getAllByRole('tab')[4]).toHaveAttribute('aria-selected', 'true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps still for people who asked for less motion', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    try {
      renderIntro();
      act(() => {
        vi.advanceTimersByTime(SLIDE_MS * 2);
      });
      expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('puts the slider right after the welcome; the long sections are gone', () => {
    renderIntro();
    const h2s = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(h2s[0]).toBe('Everything in one place');
    for (const gone of ['What makes it different', 'It works while you sleep', 'Job boards']) {
      expect(screen.queryByText(gone)).not.toBeInTheDocument();
    }
    // With no video guides, that section is not there.
    expect(screen.queryByText('See how it works')).not.toBeInTheDocument();
  });

  it('has no footer', () => {
    renderIntro();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  });

  it('speaks German', () => {
    renderIntro({ locale: 'de' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Die Jobsuche einer Person, jetzt für alle',
    );
    expect(screen.getAllByRole('link', { name: 'Konto erstellen' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Weiter' })).toBeInTheDocument();
  });
});

describe('IntroPage video guides', () => {
  it('shows the first 3 videos in the page language, and the rest behind Show all', async () => {
    videos = [1, 2, 3, 4].map((n) => video(n, `Guide ${String(n)}`));
    render(
      <Intl>
        <IntroContent loggedIn={false} />
      </Intl>,
    );
    const section = await screen.findByRole('region', { name: 'See how it works' });
    expect(asked).toContain('en');
    expect(within(section).getAllByRole('listitem')).toHaveLength(3);
    expect(within(section).getByText('Video guide 3 · YouTube')).toBeInTheDocument();
    fireEvent.click(within(section).getByRole('button', { name: 'Show all 4 videos' }));
    expect(within(section).getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(within(section).getByRole('button', { name: 'Show fewer' }));
    expect(within(section).getAllByRole('listitem')).toHaveLength(3);
    // Nothing loads from YouTube until a video is clicked; then its player plays in the page.
    expect(section.querySelector('iframe')).toBeNull();
    fireEvent.click(within(section).getByRole('button', { name: 'Play video 2: Guide 2' }));
    const player = within(section).getByTitle('Guide 2');
    expect(player).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/xxxxxxxxxx2?autoplay=1&rel=0',
    );
  });

  it('asks for the German videos on the German page, with no Show all for 3 or fewer', async () => {
    videos = [video(1, 'Erste Schritte')];
    render(
      <Intl locale="de">
        <IntroContent loggedIn />
      </Intl>,
    );
    const section = await screen.findByRole('region', { name: 'So funktioniert es' });
    expect(asked).toContain('de');
    expect(
      within(section).getByRole('button', { name: 'Video 1 abspielen: Erste Schritte' }),
    ).toBeVisible();
    expect(within(section).queryByRole('button', { name: /Alle/ })).not.toBeInTheDocument();
  });

  it('hides the demo button while no video link is set', () => {
    render(
      <Intl>
        <IntroContent loggedIn={false} />
      </Intl>,
    );
    expect(screen.queryByRole('button', { name: /Watch the 2-min demo/ })).not.toBeInTheDocument();
  });
});
