import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { shareMyData } from '../lib/my-data';
import { fakeApi, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { AccountPanel, AFTER_DELETE } from './AccountPanel';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), dismissAll: jest.fn() } }));
jest.mock('../lib/my-data', () => ({ shareMyData: jest.fn(() => Promise.resolve()) }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.replace).mockClear();
});

function api({ lastAdmin = false, deleteError = '' } = {}) {
  return fakeApi({
    Me: () => ({ data: { me: user } }),
    AmLastAdmin: () => ({ data: { amLastAdmin: lastAdmin } }),
    MyData: () => ({ data: { myData: '{"id":1}' } }),
    DeleteMyAccount: () =>
      deleteError
        ? { errors: [{ message: 'no', extensions: { apiCode: deleteError } }] }
        : { data: { deleteMyAccount: true } },
  });
}

async function openDelete(email: string, password: string) {
  await fireEvent.press(await screen.findByRole('button', { name: 'Delete my account…' }));
  await fireEvent.changeText(screen.getByLabelText('Type your email'), email);
  await fireEvent.changeText(screen.getByLabelText('Your password'), password);
}

describe('AccountPanel', () => {
  it('shares my-data.json', async () => {
    api();
    await renderApp(<AccountPanel />);
    await fireEvent.press(await screen.findByRole('button', { name: '⬇ Download my-data.json' }));
    await waitFor(() => {
      expect(shareMyData).toHaveBeenCalledWith('{"id":1}', 'Download my data');
    });
  });

  it('says when sharing failed', async () => {
    api();
    jest.mocked(shareMyData).mockRejectedValueOnce(new Error('no share sheet'));
    await renderApp(<AccountPanel />);
    await fireEvent.press(await screen.findByRole('button', { name: '⬇ Download my-data.json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The file could not be shared. Try again.',
    );
  });

  it('deletes after your email and password, then goes to the login', async () => {
    const calls = api();
    await renderApp(<AccountPanel />);
    await openDelete('someone@else.com', 'pw');
    expect(screen.getByRole('button', { name: 'Delete for good' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Type your email'), 'Ada@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete for good' }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith(AFTER_DELETE);
    });
    expect(calls).toContainEqual({
      operation: 'DeleteMyAccount',
      variables: { input: { email: 'Ada@example.com', password: 'pw' } },
    });
  });

  it('shows a wrong password and Cancel closes the question', async () => {
    api({ deleteError: 'WRONG_LOGIN' });
    await renderApp(<AccountPanel />);
    await openDelete('ada@example.com', 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete for good' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.');
    expect(router.replace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Your password')).toBeNull();
  });

  it('keeps the last admin', async () => {
    api({ lastAdmin: true });
    await renderApp(<AccountPanel />);
    expect(
      await screen.findByText('Make someone else admin first: the app needs at least one admin.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Delete my account…' })).toBeDisabled();
  });
});
