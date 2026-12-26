import type { PhoneAppLinks } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import type { Locale } from '@/i18n/config';
import { api, server } from '@/test/server';
import { Intl } from '../../test/intl';
import { GetApp } from './GetApp';

const link = (version: string, url: string) => ({ version, url, qrSvg: '<svg/>', savedAt: null });

function renderGetApp(links: PhoneAppLinks, locale: Locale = 'en') {
  server.use(api.query('PhoneAppLinks', () => HttpResponse.json({ data: { phoneApp: links } })));
  render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={createQueryClient()}>
        <GetApp />
      </DataProvider>
    </Intl>,
  );
}

const userAgent = navigator.userAgent;
afterEach(() => {
  Object.defineProperty(navigator, 'userAgent', { value: userAgent, configurable: true });
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('About us › Get the app', () => {
  it('offers the Android download with its QR code, and iPhone "Coming later"', async () => {
    renderGetApp({ android: link('0.3.0', 'https://expo.dev/a.apk'), ios: null });
    const download = await screen.findByRole('link', { name: /Download for Android/ });
    expect(download).toHaveAttribute('href', 'https://expo.dev/a.apk');
    expect(screen.getByText(/Version 0\.3\.0/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR code of the download link' })).toBeInTheDocument();
    expect(screen.getByText('Coming later')).toBeInTheDocument();
    expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument();
    expect(document.getElementById('get-app')).not.toBeNull();
  });

  it('shows the iPhone button once a link is saved, and Android "Coming later" without one', async () => {
    renderGetApp({ android: null, ios: link('1.0', 'https://testflight.apple.com/join/x') }, 'de');
    expect(await screen.findByRole('link', { name: /iPhone-App holen/ })).toHaveAttribute(
      'href',
      'https://testflight.apple.com/join/x',
    );
    expect(screen.getByText('Die Android-App kommt bald.')).toBeInTheDocument();
  });

  it('installs the website as an app when the browser offers it', async () => {
    const user = userEvent.setup();
    renderGetApp({ android: null, ios: null });
    expect(screen.getByText(/open the browser menu/)).toBeInTheDocument();
    const prompt = vi.fn(() => Promise.resolve());
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          prompt,
          userChoice: Promise.resolve({ outcome: 'accepted' }),
        }),
      );
    });
    await user.click(screen.getByRole('button', { name: /Install app/ }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(await screen.findByText('Already installed on this device.')).toBeInTheDocument();
  });
});
