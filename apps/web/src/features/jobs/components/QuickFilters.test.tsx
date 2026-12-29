import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Intl } from '@/test/intl';
import { LanguageSelect } from './QuickFilters';

describe('LanguageSelect', () => {
  it('stays away while no language is picked', () => {
    render(
      <Intl locale="en">
        <LanguageSelect languages={[]} available={['en']} onToggle={vi.fn()} onClear={vi.fn()} />
      </Intl>,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('names the picked languages, ticks them, and clears with Any language', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const onClear = vi.fn();
    render(
      <Intl locale="en">
        <LanguageSelect
          languages={['en', 'de']}
          available={['de', 'fr']}
          onToggle={onToggle}
          onClear={onClear}
        />
      </Intl>,
    );
    await user.click(screen.getByRole('button', { name: 'Language: English, German' }));
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'French' })).toHaveAttribute('aria-pressed', 'false');
    // A tick changes one language and keeps the list open for the next.
    await user.click(screen.getByRole('button', { name: 'French' }));
    expect(onToggle).toHaveBeenCalledWith('fr');
    await user.click(screen.getByRole('button', { name: 'Any language' }));
    expect(onClear).toHaveBeenCalled();
  });
});
