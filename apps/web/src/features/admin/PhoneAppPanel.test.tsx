import type { PhoneAppLinks } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { api, server } from '@/test/server';
import { PhoneAppPanel } from './components/PhoneAppPanel';

let links: PhoneAppLinks = { android: null, ios: null };
const sent: { operation: string; variables: Record<string, unknown> }[] = [];
let fail: string | null = null;

const link = (version: string, url: string, savedAt: string | null) => ({
  version,
  url,
  qrSvg: '<svg/>',
  savedAt,
});

beforeEach(() => {
  links = {
    android: link('0.2.0', 'https://expo.dev/old.apk', null),
    ios: null,
  };
  sent.length = 0;
  fail = null;
  server.use(
    api.query('PhoneAppLinks', () => HttpResponse.json({ data: { phoneApp: links } })),
    api.mutation('SetPhoneAppLink', ({ variables }) => {
      sent.push({ operation: 'set', variables });
      if (fail) {
        return HttpResponse.json({
          errors: [{ message: 'no', extensions: { apiCode: fail, apiParams: {} } }],
        });
      }
      const input = variables['input'] as { platform: string; version: string; url: string };
      const saved = link(input.version, input.url, '2026-12-26T00:05:00.000Z');
      links =
        input.platform === 'ANDROID' ? { ...links, android: saved } : { ...links, ios: saved };
      return HttpResponse.json({ data: { setPhoneAppLink: links } });
    }),
    api.mutation('ClearPhoneAppLink', ({ variables }) => {
      sent.push({ operation: 'clear', variables });
      links =
        variables['platform'] === 'ANDROID' ? { ...links, android: null } : { ...links, ios: null };
      return HttpResponse.json({ data: { clearPhoneAppLink: links } });
    }),
  );
});

function renderPanel() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <Intl locale="en">
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <PhoneAppPanel />
      </DataProvider>
    </Intl>,
  );
}

const box = (name: string) =>
  screen.getByRole('heading', { name }).closest('div.rounded-xl') as HTMLElement;

describe('Admin › Phone app', () => {
  it('shows the .env link for Android and "Coming later" for iPhone', async () => {
    renderPanel();
    expect(await screen.findByText(/From the server’s \.env file/)).toBeInTheDocument();
    const android = box('Android');
    expect(within(android).getByRole('textbox', { name: 'Version' })).toHaveValue('0.2.0');
    expect(within(android).getByText(/Shown/)).toBeInTheDocument();
    const ios = box('iPhone');
    expect(within(ios).getByText(/Coming later/)).toBeInTheDocument();
    expect(within(ios).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(within(ios).getByRole('button', { name: 'Clear and hide the download' })).toBeDisabled();
  });

  it('saves a new iPhone link and clears the Android one', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText(/From the server/);
    const ios = box('iPhone');
    await user.type(within(ios).getByRole('textbox', { name: 'Version' }), '1.0.0');
    await user.type(within(ios).getByRole('textbox', { name: 'Link' }), 'https://apps.apple.com/x');
    await user.click(within(ios).getByRole('button', { name: 'Save' }));
    expect(await within(ios).findByText('Saved.')).toBeInTheDocument();
    expect(within(ios).getByText(/^Saved Dec/)).toBeInTheDocument();
    expect(sent[0]).toEqual({
      operation: 'set',
      variables: { input: { platform: 'IOS', version: '1.0.0', url: 'https://apps.apple.com/x' } },
    });

    const android = box('Android');
    await user.click(within(android).getByRole('button', { name: 'Clear and hide the download' }));
    expect(await within(android).findByText('Cleared.')).toBeInTheDocument();
    expect(within(android).getByRole('textbox', { name: 'Version' })).toHaveValue('');
    expect(sent[1]).toEqual({ operation: 'clear', variables: { platform: 'ANDROID' } });
  });

  it('shows the error in plain words', async () => {
    fail = 'PHONE_APP_LINK';
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText(/From the server/);
    const android = box('Android');
    await user.click(within(android).getByRole('button', { name: 'Save' }));
    expect(await within(android).findByRole('alert')).toHaveTextContent(
      'The link must start with https://.',
    );
  });

  it('says when the links could not be read', async () => {
    server.use(
      api.query('PhoneAppLinks', () =>
        HttpResponse.json({ errors: [{ message: 'down', extensions: { apiCode: 'ADMIN_ONLY' } }] }),
      ),
    );
    renderPanel();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
