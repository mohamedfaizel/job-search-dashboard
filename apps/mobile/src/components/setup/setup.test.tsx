import type { ApiKey, SavedSearch } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi, profile } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { AchievementOffer } from './AchievementOffer';
import { SetupCard } from './SetupCard';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.push).mockClear();
});

const RESUME = [
  'Ada Lovelace',
  'Cut report run time by 40% for 12 teams with new SQL models',
  'Grew test coverage from 55% to 92% across 3 services',
  'Berlin',
].join('\n');

const search = { id: 7, name: 'Frontend Berlin', autopilot: false } as SavedSearch;

const STORY = {
  id: 1,
  title: 'Cut costs',
  situation: 'S',
  task: 'T',
  action: 'A',
  result: 'R',
  reflection: '',
  tags: [],
  updatedAt: '2026-12-01T08:00:00.000Z',
};

function api({
  keys = [] as Pick<ApiKey, 'kind'>[],
  searches = [] as SavedSearch[],
  resumeText = RESUME,
  achievements = '',
  full = false,
  google = false,
  design = true,
} = {}) {
  const me = profile({
    resumeText,
    achievements,
    ...(full && { phone: '1', address: 'Berlin', workPermit: 'EU' }),
  });
  return fakeApi({
    MyProfile: () => ({ data: { myProfile: me } }),
    MyApiKeys: () => ({ data: { myApiKeys: keys } }),
    MyPoolKey: () => ({ data: { myPoolKey: { state: 'NONE', limit: 0 } } }),
    GmailStatus: () => ({
      data: { gmailStatus: { configured: true, accounts: google ? [{ id: 1 }] : [] } },
    }),
    SavedSearches: () => ({ data: { savedSearches: searches } }),
    DocumentStyle: () => ({ data: { documentStyle: { picked: design } } }),
    Stories: () => ({ data: { stories: full ? [STORY] : [] } }),
    MessageTemplates: () => ({
      data: {
        messageTemplates: full ? [{ kind: 'connect', language: 'en', body: 'Hi {name}' }] : [],
      },
    }),
    UpdateProfile: (vars) => ({
      data: {
        updateProfile: {
          ...me,
          achievements: (vars.input as { achievements: string }).achievements,
        },
      },
    }),
    SetSavedSearchAutopilot: () => ({
      data: { setSavedSearchAutopilot: { ...search, autopilot: true } },
    }),
  });
}

describe('SetupCard', () => {
  it('shows the ring, a green Done per finished step, and Do it opens the right screen', async () => {
    api();
    await renderApp(<SetupCard />);
    expect(await screen.findByText('20%')).toBeOnTheScreen();
    expect(screen.getByText('2 of 10 done')).toBeOnTheScreen();
    expect(screen.getAllByText('Done')).toHaveLength(2);
    expect(screen.getByLabelText('Resume design: Done')).toBeOnTheScreen();
    // The first open step is marked as the next one.
    expect(screen.getByText('Next step')).toBeOnTheScreen();
    expect(screen.getByLabelText('Resume: Done')).toBeOnTheScreen();
    expect(screen.getByLabelText('AI: Not done yet')).toBeOnTheScreen();
    expect(screen.getByText('(0 of 3)')).toBeOnTheScreen();
    const doIt = screen.getAllByRole('button', { name: 'Do it' });
    // Personal details, AI, job sources (My Jobs' search line), achievements, story bank,
    // message templates, Autopilot (saved searches), people, Google.
    await fireEvent.press(doIt[0]!);
    expect(router.push).toHaveBeenCalledWith('/profile');
    await fireEvent.press(doIt[1]!);
    expect(router.push).toHaveBeenCalledWith('/settings');
    await fireEvent.press(doIt[2]!);
    expect(router.push).toHaveBeenCalledWith('/');
    await fireEvent.press(doIt[4]!);
    expect(router.push).toHaveBeenLastCalledWith('/profile');
    await fireEvent.press(doIt[5]!);
    expect(router.push).toHaveBeenLastCalledWith('/profile');
    await fireEvent.press(doIt[6]!);
    expect(router.push).toHaveBeenLastCalledWith('/quick?panel=searches');
    // Google: straight to its own screen, where the permission card is.
    expect(screen.getByLabelText('Google: Not done yet')).toBeOnTheScreen();
    await fireEvent.press(doIt[7]!);
    expect(router.push).toHaveBeenLastCalledWith('/google');
    // Personal details say what is still empty, and how many are filled.
    expect(screen.getByText(/^Still empty: /)).toBeOnTheScreen();
    expect(screen.getByText(/of 6\)/)).toBeOnTheScreen();
  });

  it('offers resume lines with numbers as achievements and saves the ticked ones', async () => {
    const calls = api();
    await renderApp(<SetupCard />);
    const doIt = await screen.findAllByRole('button', { name: 'Do it' });
    await fireEvent.press(doIt[3]!);
    expect(await screen.findByText('Save these to your achievements?')).toBeOnTheScreen();
    const second = screen.getByRole('checkbox', { name: /Grew test coverage/ });
    await fireEvent.press(second);
    expect(second).not.toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Save ticked (1)' }));
    expect(await screen.findByText('1 achievement saved to My profile.')).toBeOnTheScreen();
    const update = calls.find((call) => call.operation === 'UpdateProfile');
    expect((update?.variables.input as { achievements: string }).achievements).toContain(
      'Cut report run time by 40%',
    );
  });

  it('sends you to Resume to pick your design', async () => {
    api({ design: false });
    await renderApp(<SetupCard />);
    expect(await screen.findByLabelText('Resume design: Not done yet')).toBeOnTheScreen();
    const doIt = await screen.findAllByRole('button', { name: 'Do it' });
    await fireEvent.press(doIt[0]!);
    expect(router.push).toHaveBeenCalledWith('/resume');
  });

  it('sends you to Resume when there is no resume text yet', async () => {
    api({ resumeText: '' });
    await renderApp(<SetupCard />);
    const doIt = await screen.findAllByRole('button', { name: 'Do it' });
    // No resume: Resume is the first open step, achievements the second.
    await fireEvent.press(doIt[3]!);
    expect(router.push).toHaveBeenCalledWith('/resume');
    await fireEvent.press(doIt[1]!);
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  it('says so when the resume has no new lines, and closes on Not now', async () => {
    api({ resumeText: 'Ada Lovelace\nBerlin' });
    await renderApp(<SetupCard />);
    const doIt = await screen.findAllByRole('button', { name: 'Do it' });
    await fireEvent.press(doIt[3]!);
    expect(await screen.findByText(/No new lines with numbers/)).toBeOnTheScreen();
  });

  it('switches Autopilot on for a saved search', async () => {
    const calls = api({ searches: [search] });
    await renderApp(<SetupCard />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Frontend Berlin' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetSavedSearchAutopilot',
        variables: expect.objectContaining({
          id: 7,
          input: expect.objectContaining({ autopilot: true }),
        }),
      });
    });
  });

  it('shows only the ring on Welcome', async () => {
    api();
    await renderApp(<SetupCard compact />);
    expect(await screen.findByText(/on the Me tab/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Do it' })).toBeNull();
  });

  it('hides itself at 100%', async () => {
    const calls = api({
      keys: [{ kind: 'GEMINI' }],
      searches: [{ ...search, autopilot: true }],
      achievements: 'Cut costs by 10%\nSaved 5 hours a week\nWon 2 awards',
      full: true,
      google: true,
    });
    await renderApp(<SetupCard />);
    await waitFor(() => {
      expect(calls.map((call) => call.operation)).toEqual(
        expect.arrayContaining(['MyProfile', 'MyApiKeys', 'SavedSearches', 'GmailStatus']),
      );
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText('Finish your set-up')).toBeNull();
  });
});

describe('AchievementOffer', () => {
  it('closes on Not now', async () => {
    fakeApi({});
    const onClose = jest.fn();
    await renderApp(
      <AchievementOffer profile={profile({ resumeText: RESUME })} onClose={onClose} />,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Not now' }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByText('Save these to your achievements?')).toBeNull();
  });

  it('shows a refused save', async () => {
    fakeApi({ UpdateProfile: () => ({ errors: [{ message: 'Profile is locked.' }] }) });
    await renderApp(<AchievementOffer profile={profile({ resumeText: RESUME })} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save ticked (2)' }));
    expect(await screen.findByRole('alert')).toBeOnTheScreen();
  });
});
