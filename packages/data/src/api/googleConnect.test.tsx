import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import {
  gmailStatusKey,
  googleCalendarKey,
  useFinishGoogleConnect,
  useGoogleConnectUrl,
} from './gmail';

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('Google sign-in from the phone app', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for the sign-in page of Gmail or Calendar', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ googleConnectUrl: 'https://accounts.google.com/x' });
    const { wrapper } = setup();
    const { result } = renderHook(() => useGoogleConnectUrl(), { wrapper });
    let url: string | null = null;
    await act(async () => {
      url = await result.current.mutateAsync(true);
    });
    expect(url).toBe('https://accounts.google.com/x');
    expect(request).toHaveBeenCalledWith(expect.stringContaining('googleConnectUrl'), {
      calendar: true,
    });
  });

  it('finishes the sign-in and refreshes Gmail and Calendar', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ finishGoogleConnect: 'connected' });
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useFinishGoogleConnect(), { wrapper });
    let answer = '';
    await act(async () => {
      answer = await result.current.mutateAsync({ code: 'abc', state: 'app.x' });
    });
    expect(answer).toBe('connected');
    expect(refresh).toHaveBeenCalledWith({ queryKey: gmailStatusKey });
    expect(refresh).toHaveBeenCalledWith({ queryKey: googleCalendarKey });
  });
});
