import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Intl } from '@/test/intl';
import { addLinkFor, ClaudeChromePrompt } from './ClaudeChromePrompt';

const jobs = [
  {
    url: 'https://de.indeed.com/viewjob?jk=1',
    title: 'Frontend Developer',
    company: 'Nordlicht',
    jobId: 'job-1',
  },
  { url: 'https://www.stepstone.de/2', title: 'Data Analyst', company: 'Hafenblick', jobId: 'j 2' },
];

describe('Copy prompt for Claude in Chrome', () => {
  it('copies one prompt for all jobs that never applies or signs in', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(
      <Intl>
        <ClaudeChromePrompt jobs={jobs} />
      </Intl>,
    );
    await user.click(
      screen.getByRole('button', { name: 'Copy prompt for Claude in Chrome (all 2)' }),
    );

    expect(await screen.findByRole('status')).toHaveTextContent('Copied. Open Claude in Chrome');
    const prompt = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(prompt).toContain('Never apply, never sign in, never send anything to the company.');
    expect(prompt).toContain('“Save job”');
    expect(prompt).toContain(
      '1. Frontend Developer · Nordlicht\n   Job ad: https://de.indeed.com/viewjob?jk=1\n   Add: http://localhost:3000/jobs/add?tab=manual&for=job-1',
    );
    expect(prompt).toContain('&for=j%202');
    expect(screen.getByText(/Never apply/, { selector: 'pre' })).toBeInTheDocument();
  });

  it('shows the prompt to copy by hand when the browser blocks copying', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('denied')) },
      configurable: true,
    });
    render(
      <Intl locale="de">
        <ClaudeChromePrompt jobs={[{ url: 'https://www.linkedin.com/jobs/view/1' }]} />
      </Intl>,
    );
    await user.click(screen.getByRole('button', { name: 'Prompt für Claude in Chrome kopieren' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kopieren nicht erlaubt');
    expect(
      screen.getByText(/1\. Anzeige: https:\/\/www\.linkedin\.com/, { selector: 'pre' }),
    ).toBeVisible();
  });

  it('shows nothing without jobs, and links Add to the form', () => {
    const { container } = render(
      <Intl>
        <ClaudeChromePrompt jobs={[]} />
      </Intl>,
    );
    expect(container).toBeEmptyDOMElement();
    expect(addLinkFor('https://a.example')).toBe('https://a.example/jobs/add?tab=manual');
  });
});
