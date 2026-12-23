import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { fakeApi, profile } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { splitList } from './form';
import { ProfileScreen } from './ProfileScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
});

const RULES = { words: ['senior'], skipGerman: false };

describe('splitList', () => {
  it('turns "a, b, ," into a list without empty parts', () => {
    expect(splitList(' SQL, Python , ,')).toEqual(['SQL', 'Python']);
  });
});

describe('ProfileScreen', () => {
  it('saves the changed fields and sends the rest back as it was', async () => {
    const calls = fakeApi({
      MyProfile: () => ({ data: { myProfile: profile() } }),
      SkipRules: () => ({ data: { skipRules: RULES } }),
      UpdateProfile: () => ({ data: { updateProfile: profile({ headline: 'Analyst' }) } }),
    });
    await renderApp(<ProfileScreen />);
    expect(await screen.findByDisplayValue('Data engineer')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('SQL, Python')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Headline'), ' Analyst ');
    await fireEvent.changeText(screen.getByLabelText('Skills'), 'SQL, dbt,');
    await fireEvent.changeText(screen.getByLabelText('Phone'), '0151');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeOnTheScreen();
    const sent = calls.find((c) => c.operation === 'UpdateProfile')?.variables['input'] as Record<
      string,
      unknown
    >;
    expect(sent).toMatchObject({
      firstName: 'Ada',
      headline: 'Analyst',
      skills: ['SQL', 'dbt'],
      phone: '0151',
      languages: ['German A2'],
      resumeMaxPages: 2,
    });
    expect(sent).not.toHaveProperty('resumeText');
    expect(sent).not.toHaveProperty('briefingOn');
  });

  it('shows the error when saving failed', async () => {
    fakeApi({
      MyProfile: () => ({ data: { myProfile: profile() } }),
      SkipRules: () => ({ data: { skipRules: RULES } }),
      UpdateProfile: () => ({ errors: [{ message: 'Name is too long.' }] }),
    });
    await renderApp(<ProfileScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Name is too long/);
  });

  it('shows the error when the profile could not load', async () => {
    fakeApi({
      MyProfile: () => ({ errors: [{ message: 'Server is down.' }] }),
      SkipRules: () => ({ errors: [{ message: 'Server is down.' }] }),
    });
    await renderApp(<ProfileScreen />);
    expect(await screen.findAllByText(/Server is down/)).toHaveLength(2);
  });
});

describe('Jobs I never want', () => {
  it('adds a word, removes one and turns on the German rule', async () => {
    const calls = fakeApi({
      MyProfile: () => ({ data: { myProfile: profile() } }),
      SkipRules: () => ({ data: { skipRules: RULES } }),
      SetSkipRules: ({ input }) => ({ data: { setSkipRules: input } }),
    });
    await renderApp(<ProfileScreen />);
    expect(await screen.findByText('senior')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Skip titles with'), ' Werkstudent ');
    await fireEvent.press(screen.getByRole('button', { name: 'Add word' }));
    expect(await screen.findByText('werkstudent')).toBeOnTheScreen();
    expect(screen.getByLabelText('Skip titles with')).toHaveDisplayValue('');

    await fireEvent.press(screen.getByRole('button', { name: 'Remove “senior”' }));
    await waitFor(() => {
      expect(screen.queryByText('senior')).not.toBeOnTheScreen();
    });
    await fireEvent(
      screen.getByLabelText('Skip jobs that ask for more German than I speak'),
      'valueChange',
      true,
    );
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetSkipRules',
        variables: { input: { words: ['werkstudent'], skipGerman: true } },
      });
    });
  });

  it('says when there is no word yet, and shows a failed save', async () => {
    fakeApi({
      MyProfile: () => ({ data: { myProfile: profile() } }),
      SkipRules: () => ({ data: { skipRules: { words: [], skipGerman: false } } }),
      SetSkipRules: () => ({ errors: [{ message: 'Too many words.' }] }),
    });
    await renderApp(<ProfileScreen />);
    expect(await screen.findByText(/No words yet/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Skip titles with'), 'intern');
    await fireEvent.press(screen.getByRole('button', { name: 'Add word' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many words/);
  });
});

const idea = (line: string, over: Record<string, unknown> = {}) => ({
  line,
  title: line,
  situation: '',
  task: '',
  action: '',
  result: line,
  reflection: '',
  tags: [],
  missing: ['situation', 'task', 'action'],
  ai: false,
  ...over,
});

describe('Achievements and Story bank on the phone', () => {
  it('adds, edits, deletes with Undo, and makes a story from an achievement', async () => {
    const calls = fakeApi({
      MyProfile: () => ({
        data: { myProfile: profile({ achievements: 'Led 12 reports\nTrained new people' }) },
      }),
      SkipRules: () => ({ data: { skipRules: RULES } }),
      UpdateProfile: ({ input }) => ({
        data: { updateProfile: profile(input as Partial<ReturnType<typeof profile>>) },
      }),
      DraftStory: ({ line }) => ({ data: { draftStory: idea(line as string) } }),
      SaveStory: ({ input }) => ({
        data: { saveStory: { ...(input as object), id: 5, updatedAt: '2026-12-22T00:00:00Z' } },
      }),
    });
    const saved = () =>
      (
        calls.filter((c) => c.operation === 'UpdateProfile').at(-1)?.variables['input'] as {
          achievements: string;
        }
      ).achievements;
    await renderApp(<ProfileScreen />);
    expect(await screen.findByText('12')).toBeOnTheScreen();
    expect(screen.getByText('add a number')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('New achievement'), '- Cut costs by 20%');
    await fireEvent.press(screen.getByRole('button', { name: 'Add achievement' }));
    await waitFor(() => {
      expect(saved()).toBe('Led 12 reports\nTrained new people\nCut costs by 20%');
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Edit Trained new people' }));
    await fireEvent.changeText(screen.getByLabelText('Achievement text'), 'Trained 5 people');
    await fireEvent.press(screen.getByRole('button', { name: 'Save change' }));
    await waitFor(() => {
      expect(saved()).toBe('Led 12 reports\nTrained 5 people\nCut costs by 20%');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Led 12 reports' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Delete Cut costs by 20%' }));
    await waitFor(() => {
      expect(saved()).toBe('Led 12 reports\nTrained 5 people');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(saved()).toBe('Led 12 reports\nTrained 5 people\nCut costs by 20%');
    });

    await fireEvent.press(screen.getAllByRole('button', { name: 'Make story' })[0]!);
    expect(await screen.findByText(/Started from your line/)).toBeOnTheScreen();
    expect(screen.getAllByText('Please add')).toHaveLength(3);
    await fireEvent.changeText(screen.getByLabelText('Situation'), 'Sales used Excel.');
    expect(screen.getAllByText('Please add')).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Save story' }));
    await waitFor(() => {
      expect(calls.find((c) => c.operation === 'SaveStory')?.variables['input']).toMatchObject({
        title: 'Led 12 reports',
        situation: 'Sales used Excel.',
        result: 'Led 12 reports',
      });
    });
  });

  it('suggests stories, hides one, opens one written by AI, and deletes a saved story', async () => {
    const calls = fakeApi({
      MyProfile: () => ({ data: { myProfile: profile() } }),
      SkipRules: () => ({ data: { skipRules: RULES } }),
      Stories: () => ({
        data: {
          stories: [
            {
              id: 3,
              title: 'Faster load',
              situation: '',
              task: '',
              action: '',
              result: 'It ran in 40 min.',
              reflection: '',
              tags: [],
              updatedAt: '2026-12-22T00:00:00Z',
            },
          ],
        },
      }),
      StoryDrafts: ({ dismissed }) => ({
        data: {
          storyDrafts: [idea('Shipped 3 apps'), idea('Led 4 people')].filter(
            (d) => !(dismissed as string[]).includes(d.line.toLowerCase()),
          ),
        },
      }),
      DraftStory: ({ line }) => ({
        data: { draftStory: idea(line as string, { ai: true, missing: [] }) },
      }),
      DeleteStory: ({ id }) => ({ data: { deleteStory: id } }),
    });
    await renderApp(<ProfileScreen />);
    expect(await screen.findByText('Shipped 3 apps')).toBeOnTheScreen();
    expect(screen.getByText('It ran in 40 min.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Hide Shipped 3 apps' }));
    await waitFor(() => {
      expect(screen.queryByText('Shipped 3 apps')).not.toBeOnTheScreen();
    });

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Write a story from Led 4 people' }),
    );
    expect(await screen.findByText(/Your AI wrote this/)).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
    await waitFor(() => {
      expect(screen.queryByText(/Your AI wrote this/)).not.toBeOnTheScreen();
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Delete story Faster load' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'DeleteStory', variables: { id: 3 } });
    });
  });
});
