import type { Profile } from '@jobsearch/data';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { api, PROFILE, requests, server } from '../../profile/test/server';
import { AchievementOffer } from './AchievementOffer';

const resume = [
  'Ada Lovelace',
  '• Cut page load time by 40% with lazy loading',
  '• Led a team of 6 developers',
  '2019 – 2022',
].join('\n');

describe('AchievementOffer', () => {
  it('offers resume lines with numbers, ticked, and saves the ticked ones', async () => {
    const user = userEvent.setup();
    renderWithData(
      <AchievementOffer profile={{ ...PROFILE, resumeText: resume, achievements: '' }} />,
    );
    expect(
      screen.getByRole('heading', { name: 'Save these to your achievements?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Led a team of 6 developers' }));
    await user.click(screen.getByRole('button', { name: 'Save ticked (1)' }));
    expect(await screen.findByRole('status')).toHaveTextContent('1 achievement saved');
    const sent = requests.find((r) => r.operation === 'UpdateProfile');
    expect((sent?.variables['input'] as Profile).achievements).toBe(
      'Cut page load time by 40% with lazy loading',
    );
  });

  it('closes with Not now, ticks a line back on, and shows an error', async () => {
    const user = userEvent.setup();
    server.use(
      api.mutation('UpdateProfile', () =>
        HttpResponse.json({ errors: [{ message: 'nope', extensions: { code: 'INTERNAL' } }] }),
      ),
    );
    const { unmount } = renderWithData(
      <AchievementOffer profile={{ ...PROFILE, resumeText: resume, achievements: '' }} />,
    );
    const line = screen.getByRole('checkbox', { name: 'Led a team of 6 developers' });
    await user.click(line);
    await user.click(line);
    expect(line).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save ticked (2)' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('heading')).toBeNull();
    unmount();
  });

  it('shows nothing when the resume has no such line', () => {
    const { container } = renderWithData(
      <AchievementOffer profile={{ ...PROFILE, resumeText: 'Ada', achievements: '' }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
