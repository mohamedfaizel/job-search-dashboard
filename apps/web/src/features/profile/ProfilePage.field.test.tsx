import { screen, waitFor } from '@testing-library/react';
import { ProfilePage } from './ProfilePage';
import { renderWithData } from './test/render';

// "Do it" in the set-up list links to /profile?tab=applications&field=phone.
const search = { current: new URLSearchParams() };
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/profile',
  useSearchParams: () => search.current,
}));

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('profile page opened from the set-up list', () => {
  it('opens the right tab and puts the cursor in the empty box', async () => {
    search.current = new URLSearchParams('tab=applications&field=phone');
    // The first render reads the tab from the address itself.
    window.history.replaceState(null, '', '/profile?tab=applications&field=phone');
    renderWithData(<ProfilePage />);

    const phone = await screen.findByRole('textbox', { name: /Phone/ });
    await waitFor(() => {
      expect(phone).toHaveFocus();
    });
  });

  it('does nothing for a box it cannot find', async () => {
    search.current = new URLSearchParams('field=nothing');
    renderWithData(<ProfilePage />);

    await screen.findByRole('textbox', { name: 'Headline' });
    expect(document.body).toHaveFocus();
  });
});
