import type { SourceCount } from '@jobsearch/data';
import { screen } from '@testing-library/react';
import { renderWithData } from '../test/render';
import { SourceCounts } from './SourceCounts';

const skipped = (source: SourceCount['source'], code: string): SourceCount => ({
  source,
  fetched: 0,
  created: 0,
  merged: 0,
  skipped: code,
  hasMore: false,
});

describe('SourceCounts', () => {
  it('fills in the source name when a source is not answering (EN and DE)', () => {
    const counts = [skipped('ADZUNA', 'SOURCE_DOWN')];
    const { unmount } = renderWithData(<SourceCounts counts={counts} />);
    expect(
      screen.getByText(/skipped: Adzuna isn’t answering right now\. Try again in a few minutes\./),
    ).toBeInTheDocument();
    unmount();

    renderWithData(<SourceCounts counts={counts} />, 'de');
    expect(screen.getByText(/Adzuna antwortet gerade nicht\./)).toBeInTheDocument();
  });

  it('shows found and new counts, plain reasons, and the code for a sentence it cannot fill', () => {
    renderWithData(
      <SourceCounts
        counts={[
          { source: 'ARBEITNOW', fetched: 5, created: 2, merged: 0, skipped: null, hasMore: false },
          skipped('ADZUNA', 'ADZUNA_BUSY'),
          // Needs {entry}, which a skipped source doesn't send: show the code, never a broken sentence.
          skipped('COMPANY_BOARDS', 'INVALID_BOARD'),
          skipped('JSEARCH', 'SOMETHING_NEW'),
        ]}
      />,
    );
    expect(screen.getByText(/5 found, 2 new/)).toBeInTheDocument();
    expect(screen.getByText(/skipped: Adzuna says you made too many calls/)).toBeInTheDocument();
    expect(screen.getByText(/skipped: INVALID_BOARD/)).toBeInTheDocument();
    expect(screen.getByText(/skipped: SOMETHING_NEW/)).toBeInTheDocument();
  });
});
