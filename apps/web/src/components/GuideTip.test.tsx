import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Intl } from '@/test/intl';
import { GuideTip } from './GuideTip';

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
