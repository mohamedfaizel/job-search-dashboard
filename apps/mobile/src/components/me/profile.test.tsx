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
