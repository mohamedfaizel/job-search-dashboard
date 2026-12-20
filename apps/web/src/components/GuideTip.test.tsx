import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Intl } from '@/test/intl';
import { GuideActions, GuideBody, GuideTip } from './GuideTip';
import { OPEN_QUICK_PANEL } from './quickPanelEvents';

describe('GuideTip', () => {
  it('opens the steps on a click and closes once you follow the link', async () => {
    const user = userEvent.setup();
    render(
      <Intl>
        <GuideTip id="braveKey" />
      </Intl>,
    );

    await user.click(screen.getByRole('button', { name: 'How to do it' }));
    const go = await screen.findByRole('link', { name: /Open Settings › API keys/ });
    expect(go).toHaveAttribute('href', '/settings?tab=keys');
    expect(screen.getByRole('link', { name: /Brave/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\//) as unknown,
    );
    await user.click(go);
    expect(screen.queryByRole('link', { name: /Open Settings › API keys/ })).toBeNull();
  });
});

describe('GuideActions', () => {
  it('opens the Quick panel for a place that is one of its tabs', async () => {
    const user = userEvent.setup();
    const opened: string[] = [];
    const listen = (event: Event) => {
      opened.push((event as CustomEvent<string>).detail);
    };
    window.addEventListener(OPEN_QUICK_PANEL, listen);
    render(
      <Intl>
        <GuideActions id="applyQueue" />
      </Intl>,
    );
    await user.click(screen.getByRole('button', { name: /Open Quick panel › Apply queue/ }));
    expect(opened).toEqual(['queue']);
    window.removeEventListener(OPEN_QUICK_PANEL, listen);
  });

  it('shows only the outside links when a guide has no place in the app', () => {
    render(
      <Intl>
        <GuideActions id="claudeChrome" />
      </Intl>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      'https://claude.com/claude-in-chrome',
      'https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn',
    ]);
  });

  it('fills the place names into the steps, in German too', () => {
    render(
      <Intl locale="de">
        <GuideBody id="twoStep" />
      </Intl>,
    );
    expect(
      screen.getByText('Einstellungen › Konto öffnen und den QR-Code scannen'),
    ).toBeInTheDocument();
  });
});
