import type { JobPeople, OutreachMessage, OutreachThread } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { contact, NOW, tab } from '../test/people';
import { api, requests, server } from '../test/server';
import { PeoplePanel } from './PeoplePanel';

function message(over: Partial<OutreachMessage> = {}): OutreachMessage {
  return {
    id: 100,
    step: 0,
    revision: 1,
    subject: 'Senior Frontend Engineer at Acme',
    body: 'Hello Anna Schmidt,',
    sourceLine: 'Where I found your details: the team page of Acme.',
    origin: 'TEMPLATE',
    removed: [],
    createdAt: NOW,
    sentAt: null,
    ...over,
  };
}

function thread(over: Partial<OutreachThread> = {}): OutreachThread {
  return {
    id: 7,
    contactId: 1,
    jobId: 'job-1',
    purpose: 'HIRING_MANAGER_INTRO',
    channel: 'EMAIL',
    status: 'DRAFTED',
    language: 'en',
    relationNote: null,
    followUpAt: null,
    followUpCount: 0,
    sentAt: null,
    repliedAt: null,
    createdAt: NOW,
    steps: [{ step: 0, revisions: 1, latest: message() }],
    events: [{ id: 1, type: 'CREATED', at: NOW, status: 'DRAFTED' }],
    allowedStatuses: ['READY', 'SENT', 'CANCELLED'],
    allowedActions: ['EDIT', 'REGENERATE'],
    replyHint: null,
    noResponseHint: false,
    ...over,
  };
}

/** The fake API with Outreach on; every outreach mutation is recorded in `requests`. */
function answers(people: JobPeople, current: OutreachThread = thread()) {
  let shown = current;
  const record = (name: string, variables: Record<string, unknown>) => {
    requests.push({ operation: name, variables });
  };
  server.use(
    api.query('JobPeople', () => HttpResponse.json({ data: { jobPeople: people } })),
    api.query('OutreachEnabled', () => HttpResponse.json({ data: { outreachEnabled: true } })),
    api.query('OutreachThread', () => HttpResponse.json({ data: { outreachThread: shown } })),
    api.query('OutreachRevisions', () =>
      HttpResponse.json({
        data: {
          outreachRevisions: [
            message({ id: 101, revision: 2, origin: 'USER', body: 'Hello, mine.' }),
            message(),
          ],
        },
      }),
    ),
    api.mutation('StartOutreach', ({ variables }) => {
      record('StartOutreach', variables);
      return HttpResponse.json({ data: { startOutreach: { existing: false, thread: shown } } });
    }),
    api.mutation('SaveOutreachRevision', ({ variables }) => {
      record('SaveOutreachRevision', variables);
      const input = variables['input'] as { body: string; subject: string };
      const saved = message({ id: 102, revision: 2, origin: 'USER', ...input });
      shown = { ...shown, steps: [{ step: 0, revisions: 2, latest: saved }] };
      return HttpResponse.json({ data: { saveOutreachRevision: saved } });
    }),
    api.mutation('ImproveOutreachRevision', ({ variables }) => {
      record('ImproveOutreachRevision', variables);
      const better = message({ id: 103, revision: 3, origin: 'AI', removed: ['I led 12 people.'] });
      shown = { ...shown, steps: [{ step: 0, revisions: 3, latest: better }] };
      return HttpResponse.json({
        data: {
          improveOutreachRevision: { removed: better.removed, aiLeftToday: 17, revision: better },
        },
      });
    }),
    api.mutation('SetOutreachStatus', ({ variables }) => {
      record('SetOutreachStatus', variables);
      const input = variables['input'] as { status: OutreachThread['status'] };
      shown = {
        ...shown,
        status: input.status,
        followUpAt: input.status === 'SENT' ? '2026-12-08T10:00:00.000Z' : null,
        allowedStatuses: ['FOLLOW_UP_SENT', 'REPLIED', 'NO_RESPONSE', 'CANCELLED'],
        allowedActions: ['SET_FOLLOW_UP', 'START_FOLLOW_UP', 'UNDO'],
      };
      return HttpResponse.json({ data: { setOutreachStatus: shown } });
    }),
    api.mutation('SetOutreachFollowUp', ({ variables }) => {
      record('SetOutreachFollowUp', variables);
      return HttpResponse.json({ data: { setOutreachFollowUp: shown } });
    }),
    api.mutation('SetContactRole', ({ variables }) => {
      record('SetContactRole', variables);
      return HttpResponse.json({ data: { setContactRole: { id: 1 } } });
    }),
    api.query('JobPeopleCounts', () => HttpResponse.json({ data: { jobPeopleCounts: [] } })),
  );
}

function renderPanel(openThread: { threadId: number; n: number } | null = null) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(
    <Intl locale="en">
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <PeoplePanel jobId="job-1" active openThread={openThread} />
      </DataProvider>
    </Intl>,
  );
}

const sent = (operation: string) => requests.filter((r) => r.operation === operation);

describe('People › Outreach (Phase 2)', () => {
  it('shows why a person is suggested, links the proof, and lets you correct the role', async () => {
    answers(
      tab({
        contacts: [
          contact({
            recommended: true,
            teamMatch: 'SAME',
            reasons: [
              { code: 'AD_HIRING_MANAGER', evidenceId: 11, team: null, days: null },
              { code: 'OLD_EVIDENCE', evidenceId: null, team: null, days: 140 },
            ],
          }),
        ],
      }),
    );
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    expect(within(anna).getByText(/Recommended/)).toBeVisible();
    expect(within(anna).getByText('Same team')).toBeVisible();
    expect(anna).toHaveTextContent('The job ad names them as the manager for this role.');
    expect(anna).toHaveTextContent('The newest proof is 140 days old.');
    await user.click(within(anna).getByRole('button', { name: 'See proof' }));
    expect(within(anna).getByText('Anna Schmidt – Head of Engineering')).toBeVisible();

    await user.click(within(anna).getByRole('button', { name: /Role/ }));
    await user.click(screen.getByRole('menuitemradio', { name: /Recruiter/ }));
    await waitFor(() => {
      expect(sent('SetContactRole')[0]?.variables).toEqual({
        input: { contactId: 1, roleKind: 'RECRUITER', jobId: 'job-1' },
      });
    });
  });

  it('starts a message: greys channels that do not fit, and asks how you know them for a referral', async () => {
    answers(tab({ contacts: [contact({ state: 'KEPT', email: null, emailChecks: [] })] }));
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: /Write a message/ }));
    expect(
      await screen.findByRole('heading', { name: 'New message to Anna Schmidt' }),
    ).toBeVisible();
    // No published address: email cannot be picked.
    expect(screen.getByRole('radio', { name: 'Email' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'LinkedIn' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: /Referral request/ }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    await user.type(
      screen.getByRole('textbox', { name: /How do you know Anna Schmidt/ }),
      'We studied together.',
    );
    await user.click(screen.getByRole('button', { name: 'Start' }));

    expect(await screen.findByRole('heading', { name: 'Message to Anna Schmidt' })).toBeVisible();
    expect(sent('StartOutreach')[0]?.variables).toEqual({
      input: {
        jobId: 'job-1',
        contactId: 1,
        purpose: 'REFERRAL_REQUEST',
        channel: 'LINKEDIN',
        relationNote: 'We studied together.',
      },
    });
  });

  it('saves your text as a version, improves it with a tone, and notes "I sent it"', async () => {
    answers(
      tab({
        contacts: [
          contact({
            state: 'KEPT',
            threads: [
              {
                id: 7,
                purpose: 'HIRING_MANAGER_INTRO',
                channel: 'EMAIL',
                status: 'DRAFTED',
                followUpAt: null,
                sentAt: null,
              },
            ],
          }),
        ],
      }),
    );
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: /Hiring manager intro · Drafted/ }));
    const body = await screen.findByLabelText('Message');
    expect(screen.getByText('Version 1 · template')).toBeVisible();
    expect(screen.getByText('Where I found your details: the team page of Acme.')).toBeVisible();

    await user.clear(body);
    await user.type(body, 'Hello Anna, mine.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Version 2 · edited by you')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Warmer' }));
    expect(await screen.findByText('I led 12 people.')).toBeVisible();
    expect(screen.getByText('AI improvements left today: 17')).toBeVisible();
    expect(sent('ImproveOutreachRevision')[0]?.variables).toEqual({
      input: { step: 0, tone: 'WARMER', threadId: 7 },
    });

    await user.click(screen.getByRole('button', { name: /I sent it/ }));
    expect(await screen.findByRole('button', { name: /Write follow-up 1 of 2/ })).toBeVisible();
    expect(sent('SetOutreachStatus')[0]?.variables).toEqual({
      input: { status: 'SENT', threadId: 7 },
    });
    expect(screen.getByLabelText('Next follow-up')).toHaveValue('2026-12-08');
    expect(
      screen.getByText(
        'The app never sends anything. You copy the text or open your own mail app.',
      ),
    ).toBeVisible();
  });

  it('shows a due follow-up at the top, opens it from the bell, and offers the reply hint', async () => {
    const due = thread({
      status: 'FOLLOW_UP_DUE',
      sentAt: NOW,
      followUpAt: NOW,
      allowedStatuses: ['FOLLOW_UP_SENT', 'REPLIED', 'NO_RESPONSE', 'CANCELLED'],
      allowedActions: ['SET_FOLLOW_UP', 'START_FOLLOW_UP'],
      replyHint: { receivedAt: '2026-12-05T09:00:00.000Z', subject: 'Re: Senior Frontend' },
      noResponseHint: true,
    });
    answers(
      tab({
        contacts: [
          contact({
            state: 'KEPT',
            threads: [
              {
                id: 7,
                purpose: 'HIRING_MANAGER_INTRO',
                channel: 'EMAIL',
                status: 'FOLLOW_UP_DUE',
                followUpAt: NOW,
                sentAt: null,
              },
            ],
          }),
        ],
      }),
      due,
    );
    const user = userEvent.setup();
    renderPanel({ threadId: 7, n: 1 });

    // The bell asked for this message: it opens by itself.
    expect(await screen.findByRole('heading', { name: 'Message to Anna Schmidt' })).toBeVisible();
    expect(screen.getByText(/Looks like Anna Schmidt replied/)).toHaveTextContent(
      'Re: Senior Frontend',
    );
    expect(screen.getByText(/No answer 14 days after your last message/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Yes, mark as replied' }));
    await waitFor(() => {
      expect(sent('SetOutreachStatus')[0]?.variables).toEqual({
        input: { status: 'REPLIED', at: '2026-12-05T09:00:00.000Z', threadId: 7 },
      });
    });

    await user.click(screen.getByRole('button', { name: /Back to people/ }));
    expect(await screen.findByText(/Follow-up due: your message to Anna Schmidt/)).toBeVisible();
  });
  it('opens one person across all jobs: relevance per job, shared proof and history', async () => {
    answers(tab({ contacts: [contact({ state: 'KEPT', otherJobs: 1 })] }));
    server.use(
      api.query('ContactDetail', () =>
        HttpResponse.json({
          data: {
            contactDetail: {
              id: 1,
              name: 'Anna Schmidt',
              title: 'Head of Engineering',
              email: null,
              company: 'Acme',
              evidenceConfidence: 'MEDIUM',
              freshness: 'FRESH',
              freshnessDays: 2,
              keptUntil: null,
              evidence: contact().evidence,
              jobs: [
                {
                  jobId: 'job-1',
                  jobTitle: 'Senior Frontend Engineer',
                  company: 'Acme',
                  roleKind: 'HIRING_LEAD',
                  roleKindByUser: null,
                  roleDetail: 'HEAD_OF_TEAM',
                  roleRelevance: 'HIGH',
                  teamMatch: 'SAME',
                  reasons: [{ code: 'AD_HIRING_MANAGER', evidenceId: 11, team: null, days: null }],
                  state: 'KEPT',
                  applicationStatus: 'APPLIED',
                  sentAt: null,
                  threads: [],
                },
                {
                  jobId: 'job-2',
                  jobTitle: 'Data Engineer (Platform)',
                  company: 'Acme',
                  roleKind: 'HIRING_LEAD',
                  roleKindByUser: null,
                  roleDetail: 'HEAD_OF_TEAM',
                  roleRelevance: 'LOW',
                  teamMatch: 'OTHER',
                  reasons: [
                    { code: 'LEADER_OTHER_TEAM', evidenceId: null, team: null, days: null },
                  ],
                  state: 'NEW',
                  applicationStatus: 'SAVED',
                  sentAt: null,
                  threads: [
                    {
                      id: 9,
                      purpose: 'HIRING_MANAGER_INTRO',
                      channel: 'EMAIL',
                      status: 'SENT',
                      followUpAt: null,
                      sentAt: '2026-11-26T10:00:00.000Z',
                    },
                  ],
                },
              ],
            },
          },
        }),
      ),
    );
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: 'Anna Schmidt' }));
    await user.click(within(anna).getByRole('button', { name: 'All jobs (2)' }));
    const other = (await screen.findByRole('link', { name: 'Data Engineer (Platform)' })).closest(
      'tr',
    )!;
    expect(screen.getByRole('link', { name: 'Data Engineer (Platform)' })).toHaveAttribute(
      'href',
      '/jobs?job=job-2&tab=people',
    );
    expect(other).toHaveTextContent('not in the hiring team');
    expect(other).toHaveTextContent('Leads another team, not the one for this job.');
    expect(other).toHaveTextContent('Sent');
    expect(screen.getByText('This job')).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Proof (1)' }));
    expect(screen.getByText(/Proof used by all jobs/)).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'History' }));
    expect(screen.getByText(/Data Engineer \(Platform\) · sent/)).toBeVisible();
  });

  it('warns softly before writing again soon about another job', async () => {
    const sixDaysAgo = new Date(Date.now() - 6 * 86_400_000).toISOString();
    answers(
      tab({
        contacts: [
          contact({
            state: 'KEPT',
            wroteRecently: { jobId: 'job-2', jobTitle: 'Data Engineer', sentAt: sixDaysAgo },
          }),
        ],
      }),
    );
    const user = userEvent.setup();
    renderPanel();

    const anna = await screen.findByRole('article', { name: 'Anna Schmidt' });
    await user.click(within(anna).getByRole('button', { name: /Write a message/ }));
    expect(
      await screen.findByText(
        'You wrote to Anna Schmidt about another job 6 days ago (Data Engineer). Writing again so soon can feel pushy.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Write anyway' }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
  });
});
