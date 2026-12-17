import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { graphqlClient } from './client';

/** People Intelligence: the people behind a job (People tab), admins first. */

export type ContactRoleKind = 'JOB_AD' | 'HIRING_LEAD' | 'RECRUITER' | 'HR' | 'LEGAL' | 'OTHER';
export type ContactJobState = 'NEW' | 'KEPT' | 'NOT_RELEVANT';
export type ContactSource =
  'JOB_AD' | 'IMPRESSUM' | 'TEAM_PAGE' | 'CAREER_PAGE' | 'USER_ADDED' | 'HUNTER';
export type EmailState =
  | 'PUBLISHED'
  | 'USER_ADDED'
  | 'MX_FOUND'
  | 'MX_MISSING'
  | 'BOUNCED'
  | 'PROVIDER_VALID'
  | 'PROVIDER_RISKY';
export type PeopleSearchStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'PARTIAL' | 'FAILED';
export type IndicatorLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type FreshnessLevel = 'FRESH' | 'AGING' | 'OLD';

export type RoleDetail =
  | 'HIRING_MANAGER'
  | 'ENGINEERING_MANAGER'
  | 'HEAD_OF_ENGINEERING'
  | 'HEAD_OF_TEAM'
  | 'CTO'
  | 'TEAM_LEAD'
  | 'TECH_RECRUITER'
  | 'TALENT_ACQUISITION'
  | 'RECRUITER'
  | 'HR_GENERAL'
  | 'LEGAL_REP'
  | 'OTHER';
export type TeamMatch = 'SAME' | 'RELATED' | 'OTHER' | 'UNKNOWN';
export type ContactReasonCode =
  | 'AD_HIRING_MANAGER'
  | 'AD_CONTACT'
  | 'TEAM_LEADER'
  | 'LEADER_RELATED_TEAM'
  | 'LEADER_OTHER_TEAM'
  | 'SENIOR_TECH'
  | 'TECH_RECRUITER'
  | 'RECRUITER'
  | 'GENERAL'
  | 'OLD_EVIDENCE'
  | 'UNCHECKED'
  | 'YOU_SAID';

/** Why a person is suggested, or a warning about their proof. The words come from the app. */
export interface ContactReason {
  code: ContactReasonCode;
  /** The proof this reason rests on ("See proof"). */
  evidenceId: number | null;
  team: string | null;
  days: number | null;
}

export type OutreachPurpose =
  | 'HIRING_MANAGER_INTRO'
  | 'RECRUITER_INTRO'
  | 'LINKEDIN_CONNECT'
  | 'LINKEDIN_MESSAGE'
  | 'REFERRAL_REQUEST'
  | 'APPLICATION_FOLLOW_UP'
  | 'INTERVIEW_THANK_YOU';
export type OutreachChannel = 'EMAIL' | 'LINKEDIN' | 'OTHER';
export type OutreachStatus =
  | 'DRAFTED'
  | 'READY'
  | 'SENT'
  | 'FOLLOW_UP_DUE'
  | 'FOLLOW_UP_SENT'
  | 'REPLIED'
  | 'NO_RESPONSE'
  | 'CANCELLED';

/** The short form of a saved message on a person's card. */
export interface OutreachThreadSummary {
  id: number;
  purpose: OutreachPurpose;
  channel: OutreachChannel;
  status: OutreachStatus;
  followUpAt: string | null;
  /** When you noted that you sent it. */
  sentAt: string | null;
}

/** You wrote to this person about another job lately (a soft warning, never a block). */
export interface RecentOutreach {
  jobId: string;
  jobTitle: string;
  sentAt: string;
}

export interface ContactEvidence {
  id: number;
  source: ContactSource;
  url: string;
  quote: string;
  quoteMatched: boolean;
  byAi: boolean;
  readAt: string;
}

export interface JobContact {
  id: number;
  name: string;
  title: string | null;
  email: string | null;
  roleKind: ContactRoleKind;
  state: ContactJobState;
  roleRelevance: IndicatorLevel;
  evidenceConfidence: IndicatorLevel;
  freshness: FreshnessLevel;
  freshnessDays: number;
  evidence: ContactEvidence[];
  emailChecks: { state: EmailState; url: string; checkedAt: string }[];
  otherJobs: number;
  possiblySame: number;
  sameNameIds: number[];
  keptUntil: string | null;
  sentAt: string | null;
  /** Your correction of their role for this job; null = what the proof says. */
  roleKindByUser: ContactRoleKind | null;
  roleDetail: RoleDetail;
  teamMatch: TeamMatch;
  /** Main reason first. */
  reasons: ContactReason[];
  /** Gold "Recommended": at most 2 per job. */
  recommended: boolean;
  /** Your saved messages to them about this job; empty when Outreach is off. */
  threads: OutreachThreadSummary[];
  /** You wrote to them about another job in the last 14 days. */
  wroteRecently: RecentOutreach | null;
}

/** One person on one of your jobs, in the "all jobs" view. */
export interface ContactJobDetail {
  jobId: string;
  jobTitle: string;
  company: string;
  roleKind: ContactRoleKind;
  roleKindByUser: ContactRoleKind | null;
  roleDetail: RoleDetail;
  roleRelevance: IndicatorLevel;
  teamMatch: TeamMatch;
  reasons: ContactReason[];
  state: ContactJobState;
  applicationStatus: string | null;
  sentAt: string | null;
  threads: OutreachThreadSummary[];
}

/** One person across all your jobs: shared proof, and relevance per job. */
export interface ContactDetail {
  id: number;
  name: string;
  title: string | null;
  email: string | null;
  company: string | null;
  evidenceConfidence: IndicatorLevel;
  freshness: FreshnessLevel;
  freshnessDays: number;
  evidence: ContactEvidence[];
  jobs: ContactJobDetail[];
  keptUntil: string | null;
}

/** Settings › Account: what People keeps for you. Readable even when People is off for you. */
export interface PeopleSummary {
  contacts: number;
  jobs: number;
  blocked: number;
  /** True when anything is kept: people, searches, typed websites or blocked entries. */
  hasData: boolean;
}

export interface SearchedPage {
  source: string;
  url: string;
  found: number;
  skipped: string | null;
}

export interface JobPeople {
  jobId: string;
  companyName: string;
  website: string | null;
  websiteIsYours: boolean;
  /** Found by the search (from the job page); waits for your tick or X. */
  websiteFound: boolean;
  search: {
    status: PeopleSearchStatus;
    error: string | null;
    finishedAt: string | null;
    pages: SearchedPage[];
  } | null;
  contacts: JobContact[];
}

/** Legal endings that only make a search miss ("Acme GmbH & Co. KG" -> "Acme"). */
const LEGAL_ENDING =
  /(?:[\s,]+(?:gmbh|ag|se|kg|kgaa|mbh|ug|e\.?\s?v\.?|inc\.?|ltd\.?|llc|plc|co\.?|&|und|haftungsbeschränkt|\(haftungsbeschränkt\)))+\s*$/iu;

/** The roles that hire: recruiters and the team's leads, in English and German. */
const HIRING_ROLES =
  '(recruiter OR "talent acquisition" OR "hiring manager" OR "head of" OR "team lead" OR teamleiter OR personalreferent)';

/** The roles you can look for on LinkedIn, one short search each. */
export const LINKEDIN_ROLES = ['recruiter', 'hr', 'teamLead', 'hiringManager'] as const;
export type LinkedInRole = (typeof LINKEDIN_ROLES)[number];

/**
 * What LinkedIn's own search box understands. It finds nothing for a long OR list (it showed
 * "No results"), so each role is its own short search: the company name and one or two words.
 */
const LINKEDIN_WORDS: Record<LinkedInRole, string> = {
  recruiter: 'recruiter',
  hr: 'HR',
  teamLead: 'team lead',
  hiringManager: 'hiring manager',
};

/**
 * Ready searches for the people who hire at this company. They open in your own browser: you
 * look yourself, and the app never reads LinkedIn or Google (their terms forbid it). Google
 * handles the long OR list well; LinkedIn gets one short search per role.
 */
export function peopleSearchLinks(companyName: string): {
  linkedin: string;
  linkedinByRole: Record<LinkedInRole, string>;
  google: string;
} {
  const company = companyName.replace(LEGAL_ENDING, '').replace(/"/g, '').trim() || companyName;
  const words = `"${company}" ${HIRING_ROLES}`;
  const linkedInFor = (role: LinkedInRole) =>
    `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
      `${company} ${LINKEDIN_WORDS[role]}`,
    )}`;
  const linkedinByRole = Object.fromEntries(
    LINKEDIN_ROLES.map((role) => [role, linkedInFor(role)]),
  ) as Record<LinkedInRole, string>;
  return {
    linkedin: linkedinByRole.recruiter,
    linkedinByRole,
    google: `https://www.google.com/search?q=${encodeURIComponent(`site:linkedin.com/in ${words}`)}`,
  };
}

export interface AddContactInput {
  jobId: string;
  name: string;
  title?: string | undefined;
  email?: string | undefined;
  url: string;
  note?: string | undefined;
}

const JOB_PEOPLE_FIELDS = /* GraphQL */ `
  jobId
  companyName
  website
  websiteIsYours
  websiteFound
  search { status error finishedAt pages { source url found skipped } }
  contacts {
    id name title email roleKind state roleRelevance evidenceConfidence freshness freshnessDays
    otherJobs possiblySame sameNameIds keptUntil sentAt
    roleKindByUser roleDetail teamMatch recommended
    reasons { code evidenceId team days }
    threads { id purpose channel status followUpAt sentAt }
    wroteRecently { jobId jobTitle sentAt }
    evidence { id source url quote quoteMatched byAi readAt }
    emailChecks { state url checkedAt }
  }
`;

export const CONTACT_DETAIL = /* GraphQL */ `
  query ContactDetail($id: Int!) {
    contactDetail(contactId: $id) {
      id
      name
      title
      email
      company
      evidenceConfidence
      freshness
      freshnessDays
      keptUntil
      evidence {
        id
        source
        url
        quote
        quoteMatched
        byAi
        readAt
      }
      jobs {
        jobId
        jobTitle
        company
        roleKind
        roleKindByUser
        roleDetail
        roleRelevance
        teamMatch
        reasons {
          code
          evidenceId
          team
          days
        }
        state
        applicationStatus
        sentAt
        threads {
          id
          purpose
          channel
          status
          followUpAt
          sentAt
        }
      }
    }
  }
`;

export const PEOPLE_ENABLED = /* GraphQL */ `
  query PeopleEnabled {
    peopleEnabled
  }
`;
export const JOB_PEOPLE = /* GraphQL */ `
  query JobPeople($jobId: ID!) { jobPeople(jobId: $jobId) { ${JOB_PEOPLE_FIELDS} } }
`;
export const FIND_PEOPLE = /* GraphQL */ `
  mutation FindPeople($jobId: ID!) { findPeople(jobId: $jobId) { ${JOB_PEOPLE_FIELDS} } }
`;
export const SET_COMPANY_WEBSITE = /* GraphQL */ `
  mutation SetCompanyWebsite($jobId: ID!, $website: String!) {
    setCompanyWebsite(jobId: $jobId, website: $website) { ${JOB_PEOPLE_FIELDS} }
  }
`;
export const REJECT_FOUND_WEBSITE = /* GraphQL */ `
  mutation RejectFoundWebsite($jobId: ID!) {
    rejectFoundWebsite(jobId: $jobId) { ${JOB_PEOPLE_FIELDS} }
  }
`;
export const SET_CONTACT_STATE = /* GraphQL */ `
  mutation SetContactState($input: SetContactStateInput!) {
    setContactState(input: $input)
  }
`;
export const ADD_CONTACT = /* GraphQL */ `
  mutation AddContact($input: AddContactInput!) {
    addContact(input: $input) {
      id
    }
  }
`;
export const DELETE_CONTACT = /* GraphQL */ `
  mutation DeleteContact($contactId: Int!) {
    deleteContact(contactId: $contactId)
  }
`;
export const BLOCK_CONTACT = /* GraphQL */ `
  mutation BlockContact($contactId: Int!) {
    blockContact(contactId: $contactId)
  }
`;
export const MERGE_CONTACTS = /* GraphQL */ `
  mutation MergeContacts($keepId: Int!, $mergeId: Int!) {
    mergeContacts(keepId: $keepId, mergeId: $mergeId)
  }
`;
export const KEEP_CONTACTS_SEPARATE = /* GraphQL */ `
  mutation KeepContactsSeparate($contactId: Int!) {
    keepContactsSeparate(contactId: $contactId)
  }
`;
export const UNBLOCK_EMAIL = /* GraphQL */ `
  mutation UnblockEmail($email: String!) {
    unblockEmail(email: $email)
  }
`;
export const CLEAR_BLOCKED_CONTACTS = /* GraphQL */ `
  mutation ClearBlockedContacts {
    clearBlockedContacts
  }
`;
export const JOB_PEOPLE_COUNTS = /* GraphQL */ `
  query JobPeopleCounts {
    jobPeopleCounts {
      jobId
      count
    }
  }
`;
export const PEOPLE_SUMMARY = /* GraphQL */ `
  query PeopleSummary {
    peopleSummary {
      contacts
      jobs
      blocked
      hasData
    }
  }
`;
export const DELETE_ALL_CONTACTS = /* GraphQL */ `
  mutation DeleteAllContacts {
    deleteAllContacts
  }
`;

export interface OutreachDraftInput {
  jobId: string;
  contactId: number;
  /** "en" or "de"; empty = the ad's language. */
  language?: string | undefined;
}

export interface OutreachDraft {
  to: string | null;
  subject: string;
  body: string;
  sourceLine: string;
  language: string;
  facts: string[];
  sentAt: string | null;
  emailBounced: boolean;
  /** "Improve with my AI key" uses left today, and the daily limit. */
  aiLeftToday: number;
  aiDailyLimit: number;
}

export interface ImprovedDraft {
  subject: string;
  body: string;
  sourceLine: string;
  removed: string[];
  /** Uses left today after this one. */
  aiLeftToday: number;
}

export const OUTREACH_DRAFT = /* GraphQL */ `
  query OutreachDraft($input: OutreachDraftInput!) {
    outreachDraft(input: $input) {
      to
      subject
      body
      sourceLine
      language
      facts
      sentAt
      emailBounced
      aiLeftToday
      aiDailyLimit
    }
  }
`;
export const IMPROVE_OUTREACH_DRAFT = /* GraphQL */ `
  mutation ImproveOutreachDraft($input: OutreachDraftInput!) {
    improveOutreachDraft(input: $input) {
      subject
      body
      sourceLine
      removed
      aiLeftToday
    }
  }
`;
export const MARK_OUTREACH_SENT = /* GraphQL */ `
  mutation MarkOutreachSent($input: OutreachDraftInput!, $sent: Boolean!) {
    markOutreachSent(input: $input, sent: $sent)
  }
`;

export const SET_CONTACT_ROLE = /* GraphQL */ `
  mutation SetContactRole($input: SetContactRoleInput!) {
    setContactRole(input: $input) {
      id
    }
  }
`;

export const peopleKeys = {
  all: ['people'] as const,
  enabled: ['people', 'enabled'] as const,
  job: (jobId: string) => ['people', 'job', jobId] as const,
  counts: ['people', 'counts'] as const,
  summary: ['people', 'summary'] as const,
  contact: (id: number) => ['people', 'contact', id] as const,
  draft: (input: OutreachDraftInput) =>
    ['people', 'draft', input.jobId, input.contactId, input.language ?? ''] as const,
};

/** One person across all your jobs (the "All jobs" view). */
export function useContactDetail(id: number | null) {
  return useQuery({
    queryKey: peopleKeys.contact(id ?? 0),
    queryFn: async () =>
      (
        await graphqlClient.request<{ contactDetail: ContactDetail }>(CONTACT_DETAIL, {
          id: id ?? 0,
        })
      ).contactDetail,
    enabled: id !== null,
  });
}

/** While a search runs, the People tab asks again this often. */
export const PEOPLE_POLL_MS = 2000;

/** True when People Intelligence is on for you (admins first). */
export function usePeopleEnabled() {
  return useQuery({
    queryKey: peopleKeys.enabled,
    queryFn: async () =>
      (await graphqlClient.request<{ peopleEnabled: boolean }>(PEOPLE_ENABLED)).peopleEnabled,
    staleTime: 5 * 60_000,
  });
}

function searching(people: JobPeople | undefined): boolean {
  const status = people?.search?.status;
  return status === 'QUEUED' || status === 'RUNNING';
}

/** The People tab stops asking after waiting this long for one search (L10). */
export const PEOPLE_POLL_LIMIT_MS = 3 * 60_000;

/**
 * The People tab of one job; asked again every 2 seconds while a search runs. After 3 minutes
 * it stops asking and says so (`waitedTooLong`), so a stuck search does not keep the phone or
 * browser busy forever. `checkAgain` asks once more and waits another 3 minutes.
 */
export function useJobPeople(jobId: string, enabled = true) {
  const [wait, setWait] = useState({ round: 0, stopped: false });
  const query = useQuery({
    queryKey: peopleKeys.job(jobId),
    queryFn: async () =>
      (await graphqlClient.request<{ jobPeople: JobPeople }>(JOB_PEOPLE, { jobId })).jobPeople,
    enabled,
    refetchInterval: (q) => (searching(q.state.data) && !wait.stopped ? PEOPLE_POLL_MS : false),
  });
  const running = enabled && searching(query.data);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setTimeout(() => {
      setWait((w) => ({ ...w, stopped: true }));
    }, PEOPLE_POLL_LIMIT_MS);
    return () => {
      clearTimeout(timer);
      // The search ended or you asked again: the next wait starts fresh.
      setWait((w) => (w.stopped ? { ...w, stopped: false } : w));
    };
  }, [running, wait.round]);
  const { refetch } = query;
  const checkAgain = useCallback(() => {
    setWait((w) => ({ round: w.round + 1, stopped: false }));
    void refetch();
  }, [refetch]);
  return { ...query, waitedTooLong: running && wait.stopped, checkAgain };
}

/** Saves the answer of a mutation that returns the whole People tab. */
function useTabMutation<V>(jobId: string, run: (vars: V) => Promise<JobPeople>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (people) => {
      queryClient.setQueryData(peopleKeys.job(jobId), people);
    },
  });
}

/** "Find people": starts the search in the background. */
export function useFindPeople(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ findPeople: JobPeople }>(FIND_PEOPLE, { jobId })).findPeople,
    onSuccess: (people) => {
      queryClient.setQueryData(peopleKeys.job(jobId), people);
    },
  });
}

export const FIND_PEOPLE_WITH_HUNTER = /* GraphQL */ `
  mutation FindPeopleWithHunter($jobId: ID!) { findPeopleWithHunter(jobId: $jobId) { ${JOB_PEOPLE_FIELDS} } }
`;
export const HUNTER_SEARCH_USAGE = /* GraphQL */ `
  query HunterSearchUsage {
    hunterSearchUsage {
      left
      limit
    }
  }
`;
export const hunterUsageKey = ['people', 'hunterUsage'] as const;

/** "Today: 3 / 20" Hunter searches left, before you press Find with Hunter. */
export function useHunterSearchUsage(enabled = true) {
  return useQuery({
    queryKey: hunterUsageKey,
    queryFn: async () =>
      (
        await graphqlClient.request<{ hunterSearchUsage: { left: number; limit: number } }>(
          HUNTER_SEARCH_USAGE,
        )
      ).hunterSearchUsage,
    enabled,
  });
}

/**
 * "Find with Hunter": asks Hunter now, with your own key. The answer is the whole People tab,
 * with Hunter's line in "Where we looked" and anyone it found.
 */
export function useFindWithHunter(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (
        await graphqlClient.request<{ findPeopleWithHunter: JobPeople }>(FIND_PEOPLE_WITH_HUNTER, {
          jobId,
        })
      ).findPeopleWithHunter,
    onSuccess: (people) => {
      queryClient.setQueryData(peopleKeys.job(jobId), people);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: hunterUsageKey }),
  });
}

/** Saves the company website for you only; an empty value removes it. */
export function useSetCompanyWebsite(jobId: string) {
  return useTabMutation<string>(jobId, async (website) => {
    const res = await graphqlClient.request<{ setCompanyWebsite: JobPeople }>(SET_COMPANY_WEBSITE, {
      jobId,
      website,
    });
    return res.setCompanyWebsite;
  });
}

/** "Wrong website": forgets the one the search found, and it does not look again. */
export function useRejectFoundWebsite(jobId: string) {
  return useTabMutation<null>(jobId, async () => {
    const res = await graphqlClient.request<{ rejectFoundWebsite: JobPeople }>(
      REJECT_FOUND_WEBSITE,
      { jobId },
    );
    return res.rejectFoundWebsite;
  });
}

/** After a change to people: this job's tab, the counts on My Jobs and the summary. */
export function usePeopleChanged() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] === 'people' && q.queryKey[1] !== 'enabled',
    });
}

/** Keep, Not relevant, or back to New for one person on this job. */
export function useSetContactState(jobId: string) {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async (input: { contactId: number; state: ContactJobState }) =>
      graphqlClient.request<unknown>(SET_CONTACT_STATE, { input: { ...input, jobId } }),
    onSuccess: changed,
  });
}

/** Your correction of a person's role for this job only; null goes back to the proof. */
export function useSetContactRole(jobId: string) {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async (input: { contactId: number; roleKind: ContactRoleKind | null }) =>
      graphqlClient.request<unknown>(SET_CONTACT_ROLE, { input: { ...input, jobId } }),
    onSuccess: changed,
  });
}

/** Adds a person you found yourself, with the link. */
export function useAddContact() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async (input: AddContactInput) =>
      (await graphqlClient.request<{ addContact: { id: number } }>(ADD_CONTACT, { input }))
        .addContact,
    onSuccess: changed,
  });
}

/** Delete one person, or "do not contact" (deleted and never shown again). */
export function useRemoveContact() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async ({ contactId, block }: { contactId: number; block: boolean }) =>
      graphqlClient.request<unknown>(block ? BLOCK_CONTACT : DELETE_CONTACT, { contactId }),
    onSuccess: changed,
  });
}

/** You say two people are one person. */
export function useMergeContacts() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async (vars: { keepId: number; mergeId: number }) =>
      graphqlClient.request<unknown>(MERGE_CONTACTS, vars),
    onSuccess: changed,
  });
}

/** "Keep separate": saved, so "Possibly the same person" stays gone after a reload. */
export function useKeepContactsSeparate() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async (contactId: number) =>
      (
        await graphqlClient.request<{ keepContactsSeparate: number }>(KEEP_CONTACTS_SEPARATE, {
          contactId,
        })
      ).keepContactsSeparate,
    onSuccess: changed,
  });
}

/** Takes one email off your "do not contact" list; returns how many entries went (0 = none). */
export function useUnblockEmail() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async (email: string) =>
      (await graphqlClient.request<{ unblockEmail: number }>(UNBLOCK_EMAIL, { email }))
        .unblockEmail,
    onSuccess: changed,
  });
}

/** Empties your "do not contact" list. */
export function useClearBlockedContacts() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ clearBlockedContacts: number }>(CLEAR_BLOCKED_CONTACTS))
        .clearBlockedContacts,
    onSuccess: changed,
  });
}

/** People per job, for the gold count on My Jobs. Empty when People is off. */
export function useJobPeopleCounts(enabled = true) {
  return useQuery({
    queryKey: peopleKeys.counts,
    queryFn: async () => {
      const res = await graphqlClient.request<{
        jobPeopleCounts: { jobId: string; count: number }[];
      }>(JOB_PEOPLE_COUNTS);
      return new Map(res.jobPeopleCounts.map((row) => [row.jobId, row.count]));
    },
    enabled,
  });
}

/** Settings › Account: how many people you keep. */
export function usePeopleSummary(enabled = true) {
  return useQuery({
    queryKey: peopleKeys.summary,
    queryFn: async () =>
      (await graphqlClient.request<{ peopleSummary: PeopleSummary }>(PEOPLE_SUMMARY)).peopleSummary,
    enabled,
  });
}

/** Deletes all your people, searches and typed websites (your do-not-contact list stays). */
export function useDeleteAllContacts() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ deleteAllContacts: number }>(DELETE_ALL_CONTACTS))
        .deleteAllContacts,
    onSuccess: changed,
  });
}

/** The message draft to one person (template, no AI). Nothing is ever sent by the app. */
export function useOutreachDraft(input: OutreachDraftInput) {
  return useQuery({
    queryKey: peopleKeys.draft(input),
    queryFn: async () =>
      (await graphqlClient.request<{ outreachDraft: OutreachDraft }>(OUTREACH_DRAFT, { input }))
        .outreachDraft,
  });
}

/** "Improve with my AI key": uses your own key; sentences with unknown facts are dropped. */
export function useImproveOutreachDraft() {
  return useMutation({
    mutationFn: async (input: OutreachDraftInput) =>
      (
        await graphqlClient.request<{ improveOutreachDraft: ImprovedDraft }>(
          IMPROVE_OUTREACH_DRAFT,
          { input },
        )
      ).improveOutreachDraft,
  });
}

/** "I sent it" (or undo). Only a note of the date. */
export function useMarkOutreachSent() {
  const changed = usePeopleChanged();
  return useMutation({
    mutationFn: async (vars: { input: OutreachDraftInput; sent: boolean }) =>
      (await graphqlClient.request<{ markOutreachSent: string | null }>(MARK_OUTREACH_SENT, vars))
        .markOutreachSent,
    onSuccess: changed,
  });
}
