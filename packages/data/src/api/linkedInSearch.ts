import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import type { AddContactInput, ContactRoleKind } from './people';
import { useAddContact } from './people';

/**
 * People › "Find automatically": the server asks Brave, with your own key, for LinkedIn profiles
 * at the job's company. Brave's terms forbid storing the results, so the list lives only here,
 * in the screen's memory. A person you tick ✓ is saved as a person you added, with the link.
 */

export interface LinkedInPerson {
  name: string;
  /** The job title in the search result, not checked. */
  title: string | null;
  /** The public LinkedIn profile. */
  url: string;
  roleKind: ContactRoleKind;
}

export interface LinkedInSearchUsage {
  /** Automatic searches left today. */
  left: number;
  limit: number;
}

export interface BraveFound extends LinkedInSearchUsage {
  people: LinkedInPerson[];
}

export const FIND_PEOPLE_ON_LINKEDIN = /* GraphQL */ `
  mutation FindPeopleOnLinkedIn($jobId: ID!) {
    findPeopleOnLinkedIn(jobId: $jobId) {
      people {
        name
        title
        url
        roleKind
      }
      left
      limit
    }
  }
`;
export const LINKEDIN_SEARCH_USAGE = /* GraphQL */ `
  query LinkedInSearchUsage {
    linkedInSearchUsage {
      left
      limit
    }
  }
`;

/**
 * The server's answer. Type names after "LinkedIn:" stay short or start with another word:
 * Gitleaks reads "LinkedIn: <14 letters>" as a LinkedIn client id and stops CI.
 */
interface FindAnswer {
  findPeopleOnLinkedIn: BraveFound;
}

export const linkedInUsageKey = ['people', 'linkedInUsage'] as const;

/** "Today: 3 / 10" before you search. */
export function useLinkedInSearchUsage(enabled = true) {
  return useQuery({
    queryKey: linkedInUsageKey,
    queryFn: async () =>
      (
        await graphqlClient.request<{ linkedInSearchUsage: LinkedInSearchUsage }>(
          LINKEDIN_SEARCH_USAGE,
        )
      ).linkedInSearchUsage,
    enabled,
  });
}

/** One Brave search (1 of your daily searches). The answer is never cached on disk. */
export function useFindPeopleOnLinkedIn(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<FindAnswer>(FIND_PEOPLE_ON_LINKEDIN, { jobId }))
        .findPeopleOnLinkedIn,
    onSuccess: ({ left, limit }) => {
      queryClient.setQueryData<LinkedInSearchUsage>(linkedInUsageKey, { left, limit });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: linkedInUsageKey }),
  });
}

/** What ✓ saves: the person as added by you, with the profile link and where it came from. */
export function contactFromSearch(
  jobId: string,
  person: LinkedInPerson,
  note: string,
): AddContactInput {
  return {
    jobId,
    name: person.name,
    title: person.title ?? undefined,
    url: person.url,
    note,
  };
}

/** ✓ on a search result: adds the person to this job like "Add person". */
export function useAddFromSearch(jobId: string) {
  const add = useAddContact();
  return {
    ...add,
    add: (person: LinkedInPerson, note: string) =>
      add.mutateAsync(contactFromSearch(jobId, person, note)),
  };
}
