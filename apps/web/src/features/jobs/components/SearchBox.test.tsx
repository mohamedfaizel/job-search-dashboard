import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Intl } from '@/test/intl';
import { tipOf } from '../../../test/tips';
import { SearchBox } from './SearchBox';

describe('SearchBox', () => {
  it('sends chips as one search, and adds similar titles with ✨', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    const { rerender } = render(
      <Intl>
        <SearchBox search="" onSearch={onSearch} />
      </Intl>,
    );
    const box = screen.getByRole('searchbox', { name: 'Search jobs' });
    expect(box).toHaveAttribute('placeholder', 'Job title or company');
    await user.type(box, 'Data Analyst{Enter}');
    await vi.waitFor(() => {
      expect(onSearch).toHaveBeenLastCalledWith('Data Analyst');
    });
    expect(box).toHaveAttribute('placeholder', 'Add title…');

    const similar = screen.getByRole('button', { name: 'Add similar titles' });
    expect(tipOf(similar)).toContain('Datenanalyst');
    await user.click(similar);
    await vi.waitFor(() => {
      expect(onSearch.mock.lastCall?.[0]).toMatch(/^Data Analyst, .*Datenanalyst/);
    });

    // A search set from elsewhere (a saved table setting, "Clear all") replaces the chips.
    rerender(
      <Intl>
        <SearchBox search="Frontend" onSearch={onSearch} />
      </Intl>,
    );
    expect(screen.getByRole('button', { name: 'Remove Frontend' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Data Analyst' })).toBeNull();
  });

  it('offers no similar titles for an unknown job', async () => {
    const user = userEvent.setup();
    render(
      <Intl>
        <SearchBox search="" onSearch={vi.fn()} />
      </Intl>,
    );
    await user.type(screen.getByRole('searchbox', { name: 'Search jobs' }), 'Zookeeper{Enter}');
    expect(screen.queryByRole('button', { name: 'Add similar titles' })).toBeNull();
  });
});
