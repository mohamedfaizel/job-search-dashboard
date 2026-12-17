import { fireEvent, screen } from '@testing-library/react-native';
import * as Updates from 'expo-updates';
import { Linking, Platform } from 'react-native';
import { fakeApi } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { UpdateBanner } from './UpdateBanner';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const mockUpdates = { isUpdatePending: false };
jest.mock('expo-updates', () => ({
  runtimeVersion: '0.2.0',
  useUpdates: () => mockUpdates,
  reloadAsync: jest.fn(() => Promise.resolve()),
}));

const phoneApp = (latestVersion: string | null) =>
  fakeApi({
    PhoneApp: () => ({
      data: {
        phoneApp: {
          latestVersion,
          downloadUrl: latestVersion ? 'https://expo.dev/a.apk' : null,
        },
      },
    }),
  });

afterEach(() => {
  jest.restoreAllMocks();
  mockUpdates.isUpdatePending = false;
  Platform.OS = 'ios';
});

describe('UpdateBanner', () => {
  it('offers the new install file when the server has a newer app, until Later', async () => {
    phoneApp('0.3.0');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(<UpdateBanner />);

    expect(await screen.findByText('New app version 0.3.0')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Download APK' }));
    expect(open).toHaveBeenCalledWith('https://expo.dev/a.apk');
    await fireEvent.press(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByText('New app version 0.3.0')).toBeNull();
  });

  it('restarts with a downloaded update', async () => {
    phoneApp('0.2.0');
    mockUpdates.isUpdatePending = true;
    await renderApp(<UpdateBanner />);

    expect(await screen.findByText('Update ready')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Restart now' }));
    expect(Updates.reloadAsync).toHaveBeenCalled();
  });

  it('shows nothing when the app is up to date, or in the web preview', async () => {
    phoneApp(null);
    const { rerender } = await renderApp(<UpdateBanner />);
    expect(screen.queryByText('Update ready')).toBeNull();
    Platform.OS = 'web';
    await rerender(<UpdateBanner />);
    expect(screen.queryByRole('summary')).toBeNull();
  });
});
