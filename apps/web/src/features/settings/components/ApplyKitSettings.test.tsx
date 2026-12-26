import type { SavedSearch } from '@jobsearch/data';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { api, requests, server } from '../../profile/test/server';
import { ApplyKitSettings } from './ApplyKitSettings';

function answers(searches: Partial<SavedSearch>[], saveError = '') {
  let current = searches;
  server.use(
    api.query('SavedSearches', () => HttpResponse.json({ data: { savedSearches: current } })),
    api.mutation('SetKitWrites', ({ variables }) => {
      requests.push({ operation: 'SetKitWrites', variables });
      if (saveError) {
        return HttpResponse.json({
          data: null,
          errors: [{ message: 'no', extensions: { apiCode: saveError } }],
        });
      }
      const v = variables as { cover?: boolean; answers?: boolean };
      current = current.map((s) => ({
        ...s,
        ...(v.cover === undefined ? {} : { kitWriteCover: v.cover }),
        ...(v.answers === undefined ? {} : { kitWriteAnswers: v.answers }),
      }));
      return HttpResponse.json({ data: { setKitWrites: current } });
    }),
  );
}

describe('Settings › Apply kits', () => {
  beforeEach(() => {
    requests.length = 0;
  });

  it('switches cover letters on for all saved searches', async () => {
    const user = userEvent.setup();
    answers([
      { id: 1, kitWriteCover: false, kitWriteAnswers: true },
      { id: 2, kitWriteCover: false, kitWriteAnswers: false },
    ]);
    renderWithData(<ApplyKitSettings />);
    const cover = await screen.findByRole('checkbox', { name: 'Cover letter' });
    expect(cover).not.toBeChecked();
    expect(screen.getByText('Always: rewritten from your master resume')).toBeInTheDocument();
    // Form answers are on in one search and off in the other.
    expect(screen.getByText('Differs per saved search')).toBeInTheDocument();
    await user.click(cover);
    expect(await screen.findByRole('checkbox', { name: 'Cover letter' })).toBeChecked();
    expect(requests).toContainEqual({ operation: 'SetKitWrites', variables: { cover: true } });
    await user.click(screen.getByRole('checkbox', { name: 'Form answers' }));
    expect(requests).toContainEqual({ operation: 'SetKitWrites', variables: { answers: true } });
  });

  it('says a saved search is needed first', async () => {
    answers([]);
    renderWithData(<ApplyKitSettings />);
    expect(await screen.findByRole('link', { name: 'Add a saved search' })).toHaveAttribute(
      'href',
      '/jobs/add?setup=autopilot',
    );
    expect(screen.getByRole('checkbox', { name: 'Cover letter' })).toBeDisabled();
  });

  it('says why saving failed', async () => {
    const user = userEvent.setup();
    answers([{ id: 1, kitWriteCover: false, kitWriteAnswers: true }], 'KIT_PARTS_EMPTY');
    renderWithData(<ApplyKitSettings />);
    await user.click(await screen.findByRole('checkbox', { name: 'Cover letter' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
