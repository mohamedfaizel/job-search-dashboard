import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Locale } from '@/i18n/config';
import { Intl } from '@/test/intl';
import { ADMIN, session } from '@/test/server';
import { GuidesPage } from './GuidesPage';

function renderPage(locale: Locale = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <GuidesPage />
      </DataProvider>
    </Intl>,
  );
}

afterEach(() => {
  session.user = null;
});

describe('GuidesPage', () => {
  it('lists the guides by group, and a guide opens with its steps and links', async () => {
    session.user = { ...ADMIN, role: 'USER' };
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByRole('heading', { name: 'All guides' })).toBeInTheDocument();
    const keys = screen.getByRole('region', { name: 'Keys and AI' });
    expect(within(keys).getByText('Add your Claude key')).toBeInTheDocument();
    // Users never see the admin guides.
    expect(screen.queryByRole('region', { name: 'Admin' })).toBeNull();

    await user.click(screen.getByText('Connect Google'));
    const item = within(screen.getByText('Connect Google').closest('details')!);
    expect(screen.getByText('Connect Google').closest('details')).toHaveAttribute('open');
    expect(item.getByRole('link', { name: /Open Settings › Google/ })).toHaveAttribute(
      'href',
      '/settings?tab=gmail',
    );
    expect(item.getByRole('link', { name: /See or remove Google access/ })).toHaveAttribute(
      'href',
      'https://myaccount.google.com/permissions',
    );
  });

  it('shows the admin guides to admins', async () => {
    session.user = ADMIN;
    renderPage();
    expect(await screen.findByRole('region', { name: 'Admin' })).toBeInTheDocument();
  });

  it('finds guides by their words, and says when none match', async () => {
    const user = userEvent.setup();
    renderPage();
    const search = screen.getByRole('searchbox', { name: 'Search guides' });

    await user.type(search, 'autopilot');
    expect(screen.getByText('Let Autopilot work for you')).toBeInTheDocument();
    expect(screen.queryByText('Add your Claude key')).toBeNull();

    await user.clear(search);
    await user.type(search, 'zzz');
    expect(screen.getByRole('status')).toHaveTextContent('No guide matches “zzz”.');
  });

  it('speaks German', () => {
    renderPage('de');
    expect(screen.getByRole('heading', { name: 'Alle Anleitungen' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Schlüssel und KI' })).toBeInTheDocument();
  });
});
