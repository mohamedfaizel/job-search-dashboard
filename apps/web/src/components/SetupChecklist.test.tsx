import type { SetupStep } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen } from '@testing-library/react';
import { Intl } from '../test/intl';
import { SetupChecklist, stepLink } from './SetupChecklist';

function renderList(steps: SetupStep[]) {
  render(
    <Intl>
      <DataProvider store={makeStore()} queryClient={createQueryClient()}>
        <SetupChecklist steps={steps} />
      </DataProvider>
    </Intl>,
  );
}

describe('SetupChecklist', () => {
  it('says which personal details are empty and opens the first one', () => {
    const personal: SetupStep = {
      id: 'personal',
      done: false,
      filled: 4,
      of: 6,
      missing: ['phone', 'languages'],
    };
    renderList([personal, { id: 'people', done: false }]);
    expect(screen.getByText('(4 of 6)')).toBeInTheDocument();
    expect(screen.getByText('Still empty: phone, a language.')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /Do it/ });
    // Phone is on the Application answers tab, not on Personal.
    expect(links[0]).toHaveAttribute('href', '/profile?tab=applications&field=phone');
    // The People finder step goes to the API keys.
    expect(screen.getByText('People finder')).toBeInTheDocument();
    expect(links[1]).toHaveAttribute('href', '/settings?tab=keys');
  });

  it('links each step to its own place', () => {
    expect(stepLink({ id: 'personal', done: false, missing: ['firstName'] })).toBe(
      '/profile?tab=personal&field=firstName',
    );
    expect(stepLink({ id: 'personal', done: false, missing: [] })).toBe('/profile?tab=personal');
    expect(stepLink({ id: 'google', done: false })).toBe('/settings?tab=gmail');
  });
});
