import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import type { Locale } from '@/i18n/config';
import { Intl } from '../test/intl';
import { location, router } from '../test/navigation';
import { ADMIN, api, savedLocales, server, session } from '../test/server';
import { tipOf } from '../test/tips';
import { initialsOf } from './AccountMenu';
import { AppFrame } from './AppFrame';

function renderFrame(locale: Locale = 'en') {
  render(
    // The texts as at the app's root: the frame itself fills {ai}.
    <Intl locale={locale} ai={null}>
      <DataProvider store={makeStore()} queryClient={createQueryClient()}>
        <AppFrame>
          <p>Page content</p>
        </AppFrame>
      </DataProvider>
    </Intl>,
  );
}

describe('AppFrame', () => {
  it('shows the main pages and the phone tabs, with no Job Market (it is on My Jobs now)', async () => {
    session.user = ADMIN;
    location.pathname = '/jobs/add';
    renderFrame();

    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['My Jobs', 'Tracker', 'Resume']);
    // /jobs/add still opens for old links, and counts as part of My Jobs.
    expect(within(nav).getByRole('link', { name: 'My Jobs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: 'Job Market' })).not.toBeInTheDocument();

    const tabs = screen.getByRole('navigation', { name: 'Tabs' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/jobs', '/tracker', '/resume']);
    expect(screen.getByText('Page content')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'M, account menu for Mohamed' }));
    expect(screen.getByText('admin')).toBeInTheDocument();
    // Only admins get the Admin page in their menu.
    expect(
      within(screen.getByRole('navigation', { name: 'Account' })).getByRole('link', {
        name: 'Admin',
      }),
    ).toHaveAttribute('href', '/admin');
  });

  it('has ? and i in the header instead of a footer', async () => {
    session.user = ADMIN;
    location.pathname = '/jobs';
    server.use(
      api.query('MyMessages', () =>
        HttpResponse.json({ data: { myMessages: { items: [], unread: 0 } } }),
      ),
    );
    const user = userEvent.setup();
    renderFrame();

    // The ? is no page of its own: it opens the small message window.
    const help = await screen.findByRole('button', { name: 'Queries and suggestions' });
    expect(tipOf(help)).toBe('Queries and suggestions');
    const about = screen.getByRole('link', { name: 'About us' });
    expect(about).toHaveAttribute('href', '/about');
    expect(tipOf(about)).toBe('About us');
    expect(screen.queryByRole('contentinfo')).toBeNull();
    expect(screen.queryByText('Made by Mohamed Faizel')).toBeNull();

    await user.click(help);
    expect(screen.getByRole('dialog', { name: 'Message Mohamed Faizel' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // The account menu no longer has a Questions? item.
    await user.click(screen.getByRole('button', { name: /account menu/ }));
    const menu = screen.getByRole('navigation', { name: 'Account' });
    expect(within(menu).queryByRole('button', { name: 'Questions?' })).toBeNull();
  });

  it('names the ? and i in German', async () => {
    session.user = { ...ADMIN, locale: 'de' };
    location.pathname = '/jobs';
    renderFrame('de');
    expect(
      await screen.findByRole('button', { name: 'Fragen und Vorschläge' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Über uns' })).toHaveAttribute('href', '/about');
  });

  it('lights up the i on About us', async () => {
    session.user = ADMIN;
    location.pathname = '/about';
    renderFrame();
    expect(await screen.findByRole('link', { name: 'About us' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('opens the avatar menu with My profile and Log out, and no second Settings link', async () => {
    session.user = { ...ADMIN, role: 'USER', name: 'Mohamed Faizel' };
    location.pathname = '/settings';
    const user = userEvent.setup();
    renderFrame();

    const avatar = await screen.findByRole('button', {
      name: 'MF, account menu for Mohamed Faizel',
    });
    expect(avatar).toHaveTextContent('MF');
    // The ⚙ next to the 🔔 opens Settings in one click; it is gold on the Settings page.
    const gear = screen.getByRole('link', { name: 'Settings' });
    expect(gear).toHaveAttribute('href', '/settings');
    expect(gear).toHaveAttribute('aria-current', 'page');

    await user.click(avatar);
    const menu = screen.getByRole('navigation', { name: 'Account' });
    expect(within(menu).getByRole('link', { name: 'My profile' })).toHaveAttribute(
      'href',
      '/profile',
    );
    // The header gear is the only way to Settings, so the menu does not repeat it.
    expect(within(menu).queryByRole('link', { name: 'Settings' })).toBeNull();
    expect(screen.getByText(ADMIN.email)).toBeInTheDocument();
    expect(screen.queryByText('admin')).toBeNull();
    expect(within(menu).queryByRole('link', { name: 'Admin' })).toBeNull();

    // Escape closes it; a link click closes it too.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: 'Account' })).toBeNull();
    await user.click(avatar);
    await user.click(screen.getByRole('link', { name: 'My profile' }));
    expect(screen.queryByRole('navigation', { name: 'Account' })).toBeNull();

    await user.click(avatar);
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/login');
    });
  });

  it('offers Install app in the avatar menu when the browser can install it', async () => {
    session.user = ADMIN;
    const user = userEvent.setup();
    renderFrame();
    const avatar = await screen.findByRole('button', { name: /account menu/ });
    await user.click(avatar);
    expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull();

    const prompt = vi.fn(() => Promise.resolve());
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt'), {
          prompt,
          userChoice: Promise.resolve({ outcome: 'accepted' }),
        }),
      );
    });
    await user.click(screen.getByRole('button', { name: 'Install app' }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole('navigation', { name: 'Account' })).toBeNull();
  });

  it('tells iPhone users how to add the app to the home screen', async () => {
    const agent = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone', configurable: true });
    session.user = ADMIN;
    const user = userEvent.setup();
    renderFrame();
    await user.click(await screen.findByRole('button', { name: /account menu/ }));
    expect(screen.getByText(/tap Share, then "Add to Home Screen"/)).toBeInTheDocument();
    Object.defineProperty(navigator, 'userAgent', { value: agent, configurable: true });
  });

  it('sends a new account to the set-up, once', async () => {
    session.user = { ...ADMIN, role: 'USER', onboarded: false };
    location.pathname = '/jobs';
    renderFrame();
    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/setup');
    });
  });

  it('never sends an admin to the set-up', async () => {
    session.user = { ...ADMIN, onboarded: false };
    location.pathname = '/jobs';
    renderFrame();
    await screen.findByText('Page content');
    expect(router.replace).not.toHaveBeenCalledWith('/setup');
  });

  it('stays on the set-up while you do it', async () => {
    session.user = { ...ADMIN, role: 'USER', onboarded: false };
    location.pathname = '/setup';
    renderFrame();
    await screen.findByText('Page content');
    expect(router.replace).not.toHaveBeenCalledWith('/setup');
  });

  it('sends you to /login when the session has expired', async () => {
    location.pathname = '/tracker';
    renderFrame();

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/login?next=%2Ftracker');
    });
    expect(screen.queryByText('Page content')).toBeNull();
  });

  it('clears an old cookie before /login, so the page never hangs on Loading', async () => {
    // The API says nobody, but the browser still has a cookie (expired, or the account was
    // switched off): without logging out first, the server sends /login straight back here.
    let loggedOut = 0;
    server.use(
      api.mutation('LogOut', () => {
        loggedOut += 1;
        return HttpResponse.json({ data: { logOut: true } });
      }),
    );
    location.pathname = '/jobs';
    renderFrame();

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fjobs');
    });
    expect(loggedOut).toBe(1);
  });

  it('switches to German and saves it on your account', async () => {
    session.user = ADMIN;
    const user = userEvent.setup();
    renderFrame();

    await user.click(await screen.findByRole('button', { name: /account menu/ }));
    const language = screen.getByRole('group', { name: 'Language' });
    expect(within(language).getByRole('button', { name: 'EN English' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(language).getByRole('button', { name: 'DE Deutsch' }));

    expect(document.cookie).toContain('locale=de');
    expect(router.refresh).toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(savedLocales).toEqual(['de']);
    });
  });

  it('shows the top bar in German', async () => {
    session.user = { ...ADMIN, locale: 'de' };
    renderFrame('de');

    const nav = await screen.findByRole('navigation', { name: 'Hauptmenü' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Meine Jobs', 'Bewerbungen', 'Lebenslauf']);
    expect(screen.getByRole('navigation', { name: 'Tabs' })).toHaveTextContent('Meine Jobs');
    // Already in your language: nothing to switch.
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('switches to the language saved on your account', async () => {
    session.user = { ...ADMIN, locale: 'de' };
    renderFrame('en');

    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalled();
    });
    expect(document.cookie).toContain('locale=de');
    expect(savedLocales).toEqual([]);
  });

  it('shows a friendly page when the API is down, and Try again brings the app back', async () => {
    session.user = ADMIN;
    let down = true;
    server.use(
      api.query('Me', () =>
        down ? HttpResponse.error() : HttpResponse.json({ data: { me: session.user } }),
      ),
    );
    renderFrame();

    const card = await screen.findByRole('alert', {}, { timeout: 5000 });
    expect(within(card).getByRole('heading', { name: 'Can’t connect right now' })).toBeVisible();
    expect(card).toHaveTextContent('Your jobs and applications are safe.');
    expect(card).toHaveTextContent('tries again by itself every 30 seconds');
    // Plain words only: no address and no commands.
    expect(card).not.toHaveTextContent(/localhost|graphql|API|pnpm/);
    expect(screen.getByText('Job Search Hunter')).toBeInTheDocument();

    down = false;
    await userEvent.click(within(card).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Page content')).toBeInTheDocument();
  });

  it('says the API is down in German too', async () => {
    server.use(api.query('Me', () => HttpResponse.error()));
    renderFrame('de');
    const card = await screen.findByRole('alert', {}, { timeout: 5000 });
    expect(within(card).getByRole('heading', { name: 'Gerade keine Verbindung' })).toBeVisible();
    expect(within(card).getByRole('button', { name: 'Erneut versuchen' })).toBeEnabled();
  });

  it('moves through the account menu with the arrow keys', async () => {
    session.user = ADMIN;
    renderFrame();
    const avatar = await screen.findByRole('button', { name: /account menu/ });
    avatar.focus();
    await userEvent.keyboard('{ArrowDown}');
    const menu = within(screen.getByRole('navigation', { name: 'Account' }));
    expect(menu.getByRole('link', { name: 'My profile' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(menu.getByRole('link', { name: 'Admin' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(menu.getByRole('link', { name: 'My profile' })).toHaveFocus();
  });

  it('starts with a Skip to content link that jumps to the page', async () => {
    session.user = ADMIN;
    renderFrame();
    await screen.findByText('Page content');
    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#main');
    expect(document.getElementById('main')).toContainElement(screen.getByText('Page content'));
  });

  it('makes initials from a name', () => {
    expect(initialsOf('Mohamed Faizel Jamal')).toBe('MF');
    expect(initialsOf('  anna ')).toBe('A');
    expect(initialsOf('')).toBe('?');
  });

  it('names your AI chat in the Quick panel too', async () => {
    server.use(
      api.query('ApplyQueue', () =>
        HttpResponse.json({
          data: {
            myApplyQueue: [
              {
                jobId: 'job-1',
                title: 'Developer',
                company: 'Acme',
                url: 'https://example.com/ad',
                ready: false,
                addedAt: '2026-12-07T12:00:00.000Z',
                number: 1,
              },
            ],
          },
        }),
      ),
      api.query('ChromeJobs', () =>
        HttpResponse.json({ data: { chromeJobs: { total: 0, batch: [] } } }),
      ),
      api.query('SavedSearches', () => HttpResponse.json({ data: { savedSearches: [] } })),
    );
    session.user = ADMIN;
    renderFrame();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Open the Quick panel, 1 thing to do' }),
    );
    const panel = screen.getByRole('dialog', { name: 'Quick panel' });
    expect(await within(panel).findByText('Needs Claude’s reply')).toBeInTheDocument();
  });
});
