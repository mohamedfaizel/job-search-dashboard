import { render, screen } from '@testing-library/react';
import { useState } from 'react';
import { location } from '../test/navigation';
import { useUrlTab } from './use-url-tab';

type Tab = 'keys' | 'gmail';
const pick = (params: URLSearchParams): Tab | null =>
  params.get('tab') === 'gmail' ? 'gmail' : params.get('tab') === 'keys' ? 'keys' : null;

function Page() {
  const [tab, setTab] = useState<Tab>('keys');
  useUrlTab(pick, setTab);
  return (
    <>
      <output>{tab}</output>
      <button
        type="button"
        onClick={() => {
          setTab('keys');
        }}
      >
        keys
      </button>
    </>
  );
}

describe('useUrlTab', () => {
  it('opens the tab a link asks for while the page stays open', () => {
    const view = render(<Page />);
    expect(screen.getByRole('status')).toHaveTextContent('keys');
    // A link to the same page with ?tab=gmail: Next keeps the page and changes the address.
    location.search = new URLSearchParams('tab=gmail');
    view.rerender(<Page />);
    expect(screen.getByRole('status')).toHaveTextContent('gmail');
    // The same address again changes nothing: your own tab click stays.
    screen.getByRole('button', { name: 'keys' }).click();
    view.rerender(<Page />);
    expect(screen.getByRole('status')).toHaveTextContent('keys');
    // An address without a tab leaves the tab alone.
    location.search = new URLSearchParams('');
    view.rerender(<Page />);
    expect(screen.getByRole('status')).toHaveTextContent('keys');
  });
});
