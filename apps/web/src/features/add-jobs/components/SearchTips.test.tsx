import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../test/render';
import { api, requests, searchTips, server } from '../test/server';
import { SearchTips } from './SearchTips';

describe('SearchTips', () => {
  it('shows nothing while there is no tip', async () => {
    const { container } = renderWithData(<SearchTips />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container).toBeEmptyDOMElement();
  });

  it('asks about a title word and fluent German, and sends the answer', async () => {
    searchTips.push(
      { kind: 'FLUENT_GERMAN', value: '', hidden: 6, total: 7 },
      { kind: 'TITLE_WORD', value: 'senior', hidden: 5, total: 5 },
    );
    const user = userEvent.setup();
    renderWithData(<SearchTips />);
    const box = within(await screen.findByRole('region', { name: 'Tips from the jobs you hid' }));
    expect(box.getByText('Skip jobs that need more German than you have?')).toBeVisible();
    expect(box.getByText('You hid 6 of 7 such jobs.')).toBeVisible();
    expect(box.getByText('Skip titles with "senior"?')).toBeVisible();

    await user.click(
      box.getByRole('button', {
        name: 'Yes: skip "senior" in Jobs I never want and every saved search',
      }),
    );
    expect(requests).toContainEqual({
      operation: 'AnswerSearchTip',
      variables: { input: { kind: 'TITLE_WORD', value: 'senior', accept: true } },
    });
    await user.click(await box.findByRole('button', { name: "No, don't ask again" }));
    expect(requests).toContainEqual({
      operation: 'AnswerSearchTip',
      variables: { input: { kind: 'FLUENT_GERMAN', value: '', accept: false } },
    });
  });

  it('shows the yes for German and an error when saving fails', async () => {
    searchTips.push({ kind: 'FLUENT_GERMAN', value: '', hidden: 5, total: 5 });
    server.use(
      api.mutation('AnswerSearchTip', () => HttpResponse.json({ errors: [{ message: 'nope' }] })),
    );
    const user = userEvent.setup();
    renderWithData(<SearchTips />);
    await user.click(
      await screen.findByRole('button', {
        name: 'Yes: skip jobs that need more German, in every source',
      }),
    );
    expect(await screen.findByRole('alert')).toBeVisible();
  });
});
