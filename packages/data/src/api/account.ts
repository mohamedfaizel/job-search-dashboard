import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { AM_LAST_ADMIN, DELETE_MY_ACCOUNT, MY_DATA } from './operations';

/** The file name "Download my data" saves under. */
export const MY_DATA_FILE = 'my-data.json';

/** Everything the app keeps about you, as the JSON text of my-data.json. */
export function useDownloadMyData() {
  return useMutation({
    mutationFn: async () => (await graphqlClient.request<{ myData: string }>(MY_DATA)).myData,
  });
}

/** True when you are the only admin left: then you can't delete your own account. */
export function useAmLastAdmin() {
  return useQuery({
    queryKey: ['account', 'lastAdmin'] as const,
    queryFn: async () =>
      (await graphqlClient.request<{ amLastAdmin: boolean }>(AM_LAST_ADMIN)).amLastAdmin,
  });
}

/**
 * Deletes your account and all its data at once (email and password typed again). Afterwards
 * nothing of it stays cached. `me` stays as it was until the screen moves away, so the app frame
 * doesn't jump to the login page first.
 */
export function useDeleteMyAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      await graphqlClient.request(DELETE_MY_ACCOUNT, { input });
    },
    onSuccess: () => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    },
  });
}
