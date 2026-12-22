import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { api, PROFILE, requests, server, stories } from '../../profile/test/server';
import { AchievementsTab, skillsIn } from './AchievementsTab';

const BANK = 'Cut load from 4 h to 40 min with React\nTrained new people\nLed 12 reports';

/** The profile with these achievements saved. */
function withBank(achievements: string) {
  server.use(
    api.query('MyProfile', () =>
      HttpResponse.json({ data: { myProfile: { ...PROFILE, otherResumes: [], achievements } } }),
    ),
  );
}

/** What the last save sent as the bank. */
const lastSaved = () =>
  (
    requests.filter((r) => r.operation === 'UpdateProfile').at(-1)?.variables['input'] as
      { achievements: string } | undefined
  )?.achievements;

describe('Achievements tab', () => {
  it('adds a fact, and pasted lines one per fact, saving at once', async () => {
    const user = userEvent.setup();
    renderWithData(<AchievementsTab />);
    expect(await screen.findByText(/No achievements yet/)).toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: 'New achievement' }),
      'Cut page load time by 40% at Acme (2023)',
    );
    await user.click(screen.getByRole('button', { name: 'Add achievement' }));
    await waitFor(() => {
      expect(lastSaved()).toBe('Cut page load time by 40% at Acme (2023)');
    });
    expect(screen.getByText('40%')).toBeInTheDocument();

    fireEvent.paste(screen.getByRole('textbox', { name: 'New achievement' }), {
      clipboardData: {
        getData: () => '- Led 4 people\n• Cut page load time by 40% at Acme (2023)',
      },
    });
    await waitFor(() => {
      expect(lastSaved()).toBe('Cut page load time by 40% at Acme (2023)\nLed 4 people');
    });
    // One line pasted is just typed.
    fireEvent.paste(screen.getByRole('textbox', { name: 'New achievement' }), {
      clipboardData: { getData: () => 'one line' },
    });
  });

  it('shows numbers, weak lines, skills and stories, and filters them', async () => {
    const user = userEvent.setup();
    withBank(BANK);
    stories.push({
      id: 1,
      title: 'Reports',
      situation: '',
      task: '',
      action: '',
      result: 'Led 12 reports',
      reflection: '',
      tags: [],
      updatedAt: '2026-11-09T12:00:00.000Z',
    });
    renderWithData(<AchievementsTab onMakeStory={vi.fn()} />);
    expect(await screen.findByText('4 h · 40 min')).toBeInTheDocument();
    expect(screen.getByText('add a number')).toBeInTheDocument();
    expect(screen.getByText('React')).toBeInTheDocument();
    expect(await screen.findByText('3 facts · 2 with a number · 1 already a story')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'No number 1' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Not a story yet 2' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'All 3' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('edits, deletes with Undo, moves and makes a story', async () => {
    const user = userEvent.setup();
    const makeStory = vi.fn();
    withBank(BANK);
    renderWithData(<AchievementsTab onMakeStory={makeStory} />);

    await user.click(await screen.findByRole('button', { name: 'Edit Trained new people' }));
    const box = screen.getByRole('textbox', { name: 'Achievement text' });
    await user.clear(box);
    await user.type(box, 'Trained 5 new people');
    await user.click(screen.getByRole('button', { name: 'Save change' }));
    await waitFor(() => {
      expect(lastSaved()).toBe(
        'Cut load from 4 h to 40 min with React\nTrained 5 new people\nLed 12 reports',
      );
    });

    await user.click(screen.getByRole('button', { name: 'Edit Led 12 reports' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Delete Led 12 reports' }));
    await waitFor(() => {
      expect(lastSaved()).toBe('Cut load from 4 h to 40 min with React\nTrained 5 new people');
    });
    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(lastSaved()).toContain('Led 12 reports');
    });

    screen.getByRole('button', { name: 'Move Led 12 reports' }).focus();
    await user.keyboard('{ArrowUp}');
    await waitFor(() => {
      expect(lastSaved()).toBe(
        'Cut load from 4 h to 40 min with React\nLed 12 reports\nTrained 5 new people',
      );
    });
    // The first row can't go higher; other keys do nothing.
    screen.getByRole('button', { name: /^Move Cut load/ }).focus();
    await user.keyboard('{ArrowUp}{Enter}');

    const rows = screen.getAllByRole('listitem');
    fireEvent.dragStart(rows[2]!);
    fireEvent.dragOver(rows[0]!);
    fireEvent.drop(rows[0]!);
    await waitFor(() => {
      expect(lastSaved()).toBe(
        'Trained 5 new people\nCut load from 4 h to 40 min with React\nLed 12 reports',
      );
    });

    await user.click(screen.getAllByRole('button', { name: 'Make story' })[0]!);
    expect(makeStory).toHaveBeenCalledWith('Trained 5 new people');
  });

  it('says when saving fails', async () => {
    const user = userEvent.setup();
    server.use(
      api.mutation('UpdateProfile', () =>
        HttpResponse.json({ errors: [{ message: 'down', extensions: {} }] }),
      ),
    );
    renderWithData(<AchievementsTab />);
    await user.type(await screen.findByRole('textbox', { name: 'New achievement' }), 'Led 4');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  });

  it('finds whole-word skills only', () => {
    expect(skillsIn('Built in React and C++', ['React', 'C', 'Java', 'C++'])).toEqual([
      'React',
      'C++',
    ]);
  });
});
