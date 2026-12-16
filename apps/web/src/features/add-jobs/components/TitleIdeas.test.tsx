import { MAX_TITLES, similarTitles, splitTitles } from '@jobsearch/data';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Intl } from '@/test/intl';
import { TitleIdeas } from './TitleIdeas';

function Harness({ start }: { start: string }) {
  const [value, setValue] = useState(start);
  return (
    <Intl locale="en">
      <output aria-label="titles">{value}</output>
      <TitleIdeas value={value} onChange={setValue} />
    </Intl>
  );
}

const titles = () => screen.getByRole('status', { name: 'titles' }).textContent;

describe('similarTitles', () => {
  it('suggests English and German names of the same job, not the ones you have', () => {
    const ideas = similarTitles(['Backend-Entwickler (m/w/d)']);
    expect(ideas).toContain('Backend Developer');
    expect(ideas).toContain('Server-Entwickler');
    expect(ideas).not.toContain('Backend-Entwickler');
  });

  it('finds a group from a longer title when no title matches exactly', () => {
    expect(similarTitles(['Senior Java Developer'])).toContain('Java-Entwickler');
  });

  it('has no ideas for an unknown job', () => {
    expect(similarTitles(['Zookeeper'])).toEqual([]);
  });

  it('splits the field on commas', () => {
    expect(splitTitles(' a, ,b ')).toEqual(['a', 'b']);
  });
});

describe('TitleIdeas', () => {
  it('adds a title with ✓ and hides one with ✕', async () => {
    render(<Harness start="Data Analyst" />);
    await userEvent.click(screen.getByRole('button', { name: '+ Add similar titles' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add “Datenanalyst”' }));
    expect(titles()).toBe('Data Analyst, Datenanalyst');
    await userEvent.click(screen.getByRole('button', { name: 'Skip “BI Analyst”' }));
    expect(screen.queryByText('BI Analyst')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add “Datenanalyst”' })).not.toBeInTheDocument();
  });

  it(`stops adding at ${MAX_TITLES} titles`, async () => {
    render(<Harness start="Recruiter, a, b, c, d" />);
    await userEvent.click(screen.getByRole('button', { name: '+ Add similar titles' }));
    expect(screen.getByRole('button', { name: 'Add “Personalreferent”' })).toBeDisabled();
    expect(screen.getByText(/5 titles is the most/)).toBeInTheDocument();
  });

  it('asks for a title first', async () => {
    render(<Harness start="" />);
    await userEvent.click(screen.getByRole('button', { name: '+ Add similar titles' }));
    expect(screen.getByText(/Type a job title first/)).toBeInTheDocument();
  });
});
