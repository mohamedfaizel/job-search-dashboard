import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meKey, useConfirmCode, useGoogleLogIn, useLogIn, useResendCode, useSignUp } from './auth';
import { graphqlClient } from './client';
import {
  googleLogInUrl,
  useConfirmTwoStep,
  useStartTwoStep,
  useStopTwoStep,
  useTwoStepStatus,
} from './twoStep';
import type { AuthStep, User } from './types';

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

const ada = { id: 1, email: 'ada@x.de', name: 'Ada' } as User;
const done: AuthStep = { next: 'DONE', user: ada, ticket: null, sentTo: null, resendIn: null };
const code: AuthStep = {
  next: 'EMAIL_CODE',
  user: null,
  ticket: 't1',
  sentTo: 'ad…@x.de',
  resendIn: 45,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('log-in steps', () => {
  it('logs in at once when the answer is DONE', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ logIn: done });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useLogIn(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ email: 'ada@x.de', password: 'p' });
    });
    expect(queryClient.getQueryData(meKey)).toEqual(ada);
  });

  it('waits for the emailed code after sign-up', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ signUp: code });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useSignUp(), { wrapper });
    let step: AuthStep | undefined;
    await act(async () => {
      step = await result.current.mutateAsync({ name: 'A', email: 'a@x.de', password: 'p' });
    });
    expect(step).toEqual(code);
    expect(queryClient.getQueryData(meKey)).toBeUndefined();
  });

  it('sends the email code or the 2-step code to the right mutation', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValueOnce({ confirmEmailCode: { ...code, next: 'TWO_STEP' } })
      .mockResolvedValueOnce({ confirmTwoStepCode: done });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useConfirmCode(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ step: 'EMAIL_CODE', ticket: 't1', code: '123456' });
    });
    expect(request.mock.calls[0]?.[0]).toContain('confirmEmailCode');
    await act(async () => {
      await result.current.mutateAsync({ step: 'TWO_STEP', ticket: 't2', code: '654321' });
    });
    expect(request.mock.calls[1]?.[0]).toContain('confirmTwoStepCode');
    expect(request).toHaveBeenLastCalledWith(expect.any(String), { ticket: 't2', code: '654321' });
    expect(queryClient.getQueryData(meKey)).toEqual(ada);
  });

  it('asks for a new email code', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ resendEmailCode: code });
    const { wrapper } = setup();
    const { result } = renderHook(() => useResendCode(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync('t1');
    });
    expect(request).toHaveBeenCalledWith(expect.stringContaining('resendEmailCode'), {
      ticket: 't1',
    });
  });

  it('finishes Sign in with Google on the phone', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ googleLogIn: done });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useGoogleLogIn(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ code: 'c', state: 'app.login.x' });
    });
    expect(queryClient.getQueryData(meKey)).toEqual(ada);
  });

  it('asks for the Google sign-in page, with the invite', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ googleLogInUrl: { url: 'https://accounts.google.com/x' } });
    expect(await googleLogInUrl(true, 'k7')).toBe('https://accounts.google.com/x');
    expect(request).toHaveBeenCalledWith(expect.stringContaining('googleLogInUrl'), {
      app: true,
      invite: 'k7',
    });
    await googleLogInUrl(false);
    expect(request).toHaveBeenLastCalledWith(expect.any(String), { app: false, invite: null });
  });
});

describe('2-step login', () => {
  it('reads the status, starts, confirms and stops, refreshing the status', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValueOnce({ twoStepStatus: { on: false, since: null, backupLeft: 0 } })
      .mockResolvedValueOnce({ startTwoStep: { secret: 'S', link: 'otpauth://x', qrSvg: '' } })
      .mockResolvedValueOnce({ confirmTwoStep: ['a', 'b'] })
      .mockResolvedValue({ stopTwoStep: true });
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const status = renderHook(() => useTwoStepStatus(), { wrapper });
    await waitFor(() => {
      expect(status.result.current.data).toEqual({ on: false, since: null, backupLeft: 0 });
    });
    const start = renderHook(() => useStartTwoStep(), { wrapper });
    const confirm = renderHook(() => useConfirmTwoStep(), { wrapper });
    const stop = renderHook(() => useStopTwoStep(), { wrapper });
    await act(async () => {
      expect((await start.result.current.mutateAsync()).secret).toBe('S');
      expect(await confirm.result.current.mutateAsync('123456')).toEqual(['a', 'b']);
      expect(await stop.result.current.mutateAsync('123456')).toBe(true);
    });
    expect(request).toHaveBeenCalledWith(expect.stringContaining('confirmTwoStep'), {
      code: '123456',
    });
    expect(refresh).toHaveBeenCalledWith({ queryKey: ['twoStep'] });
  });
});
