import type { AdminQueues, KeyPool, Notifications, User } from '@jobsearch/data';
import { API_URL } from '@jobsearch/data';
import { HttpResponse } from 'msw';
import { graphql } from 'msw/graphql';
import { setupServer } from 'msw/node';

export const api = graphql.link(API_URL);

export const ADMIN: User = {
  id: 1,
  email: 'mohamed@example.com',
  name: 'Mohamed',
  role: 'ADMIN',
  locale: 'en',
  aiProvider: 'ANTHROPIC',
  aiBackup: null,
  onboarded: true,
};

/** Languages saved with setLocale, in order. */
export const savedLocales: string[] = [];

/** The fake API's bell list. Tests put notifications in it. */
export const bell: Notifications = { items: [], unread: 0 };

/** The fake API's Key pool (Admin › Key pool). Tests change it; `sent` records each change. */
/** Admin › Queues as the API answers it; tests change it, and see retry/remove calls in `sent`. */
export const queuesState: { data: AdminQueues; sent: { operation: string; id: unknown }[] } = {
  data: {
    driver: 'bullmq',
    redisOk: true,
    redisMemory: 12,
    lagSeconds: 0,
    workers: 1,
    lastBeatAt: null,
    alarm: false,
    queues: [],
    failed: [],
  },
  sent: [],
};

export const keyPool: { pool: KeyPool; sent: { operation: string; variables: unknown }[] } = {
  pool: {
    free: 0,
    assigned: 0,
    empty: 0,
    limit: 500,
    autoApprove: true,
    waitHours: 24,
    keys: [],
    requests: [],
  },
  sent: [],
};

const poolChange = (operation: string, field: string) =>
  api.mutation(operation, ({ variables }) => {
    keyPool.sent.push({ operation, variables });
    return HttpResponse.json({ data: { [field]: keyPool.pool } });
  });

/** The fake API's session: who the cookie says is logged in. */
export const session: { user: User | null } = { user: null };

/** What the fake API says the sign-up page can do; `invites` holds codes that work. */
export const signup: { mode: 'OPEN' | 'INVITE' | 'CLOSED'; invites: string[]; sent: unknown[] } = {
  mode: 'OPEN',
  invites: [],
  sent: [],
};

export const server = setupServer(
  api.query('SignupState', ({ variables }) => {
    const invite = variables['invite'] as string | null;
    const state =
      signup.mode === 'OPEN'
        ? 'OPEN'
        : signup.mode === 'CLOSED'
          ? 'CLOSED'
          : !invite
            ? 'NEEDS_INVITE'
            : signup.invites.includes(invite)
              ? 'INVITED'
              : 'INVITE_INVALID';
    return HttpResponse.json({ data: { signupState: state } });
  }),
  api.query('Me', () => HttpResponse.json({ data: { me: session.user } })),
  api.mutation('LogIn', ({ variables }) => {
    const input = variables['input'] as { email: string; password: string };
    if (input.password !== 'correct horse') {
      return HttpResponse.json({ errors: [{ message: 'Wrong email or password' }] });
    }
    session.user = ADMIN;
    return HttpResponse.json({ data: { logIn: ADMIN } });
  }),
  api.mutation('SignUp', ({ variables }) => {
    const input = variables['input'] as { name: string; email: string; locale?: string };
    signup.sent.push(input);
    session.user = {
      id: 2,
      email: input.email,
      name: input.name,
      role: 'USER',
      // Like the API: the account keeps the language the sign-up page was in.
      locale: input.locale ?? 'en',
      aiProvider: 'ANTHROPIC',
      aiBackup: null,
      // A new account starts with the first-login steps.
      onboarded: false,
    };
    return HttpResponse.json({ data: { signUp: session.user } });
  }),
  api.mutation('SetLocale', ({ variables }) => {
    const locale = variables['locale'] as string;
    savedLocales.push(locale);
    if (session.user) session.user = { ...session.user, locale };
    return HttpResponse.json({ data: { setLocale: session.user } });
  }),
  api.mutation('FinishOnboarding', () => {
    if (session.user) session.user = { ...session.user, onboarded: true };
    return HttpResponse.json({ data: { finishOnboarding: session.user } });
  }),
  api.query('KeyPool', () => HttpResponse.json({ data: { keyPool: keyPool.pool } })),
  api.query('AdminQueues', () => HttpResponse.json({ data: { adminQueues: queuesState.data } })),
  api.mutation('RetryFailedJob', ({ variables }) => {
    queuesState.sent.push({ operation: 'RetryFailedJob', id: variables['id'] });
    return HttpResponse.json({ data: { retryFailedJob: true } });
  }),
  api.mutation('RemoveFailedJob', ({ variables }) => {
    queuesState.sent.push({ operation: 'RemoveFailedJob', id: variables['id'] });
    return HttpResponse.json({ data: { removeFailedJob: true } });
  }),
  poolChange('ApproveKeyRequest', 'approveKeyRequest'),
  poolChange('DenyKeyRequest', 'denyKeyRequest'),
  poolChange('TakeBackPoolKey', 'takeBackPoolKey'),
  poolChange('RemovePoolKey', 'removePoolKey'),
  api.mutation('AddPoolKeys', ({ variables }) => {
    keyPool.sent.push({ operation: 'AddPoolKeys', variables });
    return HttpResponse.json({ data: { addPoolKeys: { added: 2, duplicates: 1, invalid: 0 } } });
  }),
  api.query('Notifications', () => HttpResponse.json({ data: { notifications: bell } })),
  api.mutation('UndoAutopilot', ({ variables }) => {
    keyPool.sent.push({ operation: 'UndoAutopilot', variables });
    bell.items = bell.items.map((item) =>
      item.id === variables['notificationId'] ? { ...item, undone: true } : item,
    );
    return HttpResponse.json({ data: { undoAutopilot: true } });
  }),
  api.mutation('SetSavedSearchSchedule', ({ variables }) => {
    keyPool.sent.push({ operation: 'SetSavedSearchSchedule', variables });
    return HttpResponse.json({ data: { setSavedSearchSchedule: { id: variables['id'] } } });
  }),
  api.mutation('UndoNoReply', ({ variables }) => {
    keyPool.sent.push({ operation: 'UndoNoReply', variables });
    bell.items = bell.items.map((item) =>
      item.id === variables['notificationId'] ? { ...item, undone: true } : item,
    );
    return HttpResponse.json({ data: { undoNoReply: true } });
  }),
  api.mutation('UndoMailAuto', ({ variables }) => {
    keyPool.sent.push({ operation: 'UndoMailAuto', variables });
    bell.items = bell.items.map((item) =>
      item.id === variables['notificationId'] ? { ...item, undone: true } : item,
    );
    return HttpResponse.json({ data: { undoMailAuto: true } });
  }),
  api.mutation('MarkNotificationsRead', () => {
    const count = bell.unread;
    bell.items = bell.items.map((item) => ({ ...item, readAt: item.readAt ?? 'now' }));
    bell.unread = 0;
    return HttpResponse.json({ data: { markNotificationsRead: count } });
  }),
  api.mutation('LogOut', () => {
    session.user = null;
    return HttpResponse.json({ data: { logOut: true } });
  }),
);
