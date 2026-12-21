import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import {
  MESSAGE_TEMPLATES,
  messageTemplatesKey,
  SAVE_MESSAGE_TEMPLATE,
  useMessageTemplates,
  useSaveMessageTemplate,
} from './messageTemplates';

afterEach(() => {
  vi.restoreAllMocks();
});

const mine = { kind: 'connect' as const, language: 'en', body: 'Hi {name}' };

function wrap() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('message templates', () => {
  it('loads your templates', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ messageTemplates: [mine] });
    const { wrapper } = wrap();
    const { result } = renderHook(() => useMessageTemplates(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual([mine]);
    });
    expect(request).toHaveBeenCalledWith(MESSAGE_TEMPLATES);
  });

  it('saves one and keeps the new list', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ saveMessageTemplate: [mine] });
    const { queryClient, wrapper } = wrap();
    const { result } = renderHook(() => useSaveMessageTemplate(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(mine);
    });
    expect(request).toHaveBeenCalledWith(SAVE_MESSAGE_TEMPLATE, { input: mine });
    expect(queryClient.getQueryData(messageTemplatesKey)).toEqual([mine]);
  });
});
