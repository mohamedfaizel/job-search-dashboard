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

/** 2-step login in the fake API. */
export const twoStep = { on: false };

/** A finished log-in step. */
const done = (user: User) => ({ next: 'DONE', user, ticket: null, sentTo: null, resendIn: null });

/** The API's "That code is not right". */
const wrongCode = (): Response =>
  HttpResponse.json({
    errors: [{ message: 'Wrong code', extensions: { apiCode: 'CODE_WRONG' } }],
  });

/**
 * The code screen in the fake API: 123456 is right. An email ticket "t-email-2" still needs the
 * 2-step code after the email one.
 */
function codeReply(field: string, variables: Record<string, unknown>): Response {
  if (variables['code'] !== '123456' && variables['code'] !== 'abcd-efgh') return wrongCode();
  if (variables['ticket'] === 't-email-2') {
    return HttpResponse.json({
      data: {
        [field]: { next: 'TWO_STEP', user: null, ticket: 't-two', sentTo: null, resendIn: null },
      },
    });
  }
  session.user = ADMIN;
  return HttpResponse.json({ data: { [field]: done(ADMIN) } });
}

/** The fake API's session: who the cookie says is logged in. */
export const session: { user: User | null } = { user: null };

/** What the fake API says the sign-up page can do; `invites` holds codes that work. */
export const signup: { mode: 'OPEN' | 'INVITE' | 'CLOSED'; invites: string[]; sent: unknown[] } = {
  mode: 'OPEN',
  invites: [],
  sent: [],
};

export const server = setupServer(
  api.query('Stories', () => HttpResponse.json({ data: { stories: [] } })),
  api.query('MessageTemplates', () => HttpResponse.json({ data: { messageTemplates: [] } })),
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
    // "new device": the email isn't proven yet, so the API emails a code first.
    const ticket = { 'new device': 't-email', 'new device 2fa': 't-email-2', 'app code': 't-two' }[
      input.password
    ];
    if (ticket) {
      const email = ticket.startsWith('t-email');
      return HttpResponse.json({
        data: {
          logIn: {
            next: email ? 'EMAIL_CODE' : 'TWO_STEP',
            user: null,
            ticket,
            sentTo: email ? 'mo…@example.com' : null,
            resendIn: email ? 2 : null,
          },
        },
      });
    }
    if (input.password !== 'correct horse') {
      return HttpResponse.json({ errors: [{ message: 'Wrong email or password' }] });
    }
    session.user = ADMIN;
    return HttpResponse.json({ data: { logIn: done(ADMIN) } });
  }),
  api.mutation('ConfirmEmailCode', ({ variables }) => codeReply('confirmEmailCode', variables)),
  api.mutation('ConfirmTwoStepCode', ({ variables }) => codeReply('confirmTwoStepCode', variables)),
  api.mutation('ResendEmailCode', () =>
    HttpResponse.json({
      data: {
        resendEmailCode: {
          next: 'EMAIL_CODE',
          user: null,
          ticket: 't-new',
          sentTo: 'mo…@example.com',
          resendIn: 45,
        },
      },
    }),
  ),
  api.query('TwoStepStatus', () =>
    HttpResponse.json({
      data: {
        twoStepStatus: {
          on: twoStep.on,
          since: twoStep.on ? '2026-12-16T10:00:00.000Z' : null,
          backupLeft: twoStep.on ? 10 : 0,
        },
      },
    }),
  ),
  api.mutation('StartTwoStep', () =>
    HttpResponse.json({
      data: {
        startTwoStep: {
          secret: 'JBSWY3DPEHPK3PXP',
          link: 'otpauth://totp/Job%20Search%20Hunter:me?secret=JBSWY3DPEHPK3PXP',
          qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        },
      },
    }),
  ),
  api.mutation('ConfirmTwoStep', ({ variables }) => {
    if (variables['code'] !== '123456') return wrongCode();
    twoStep.on = true;
    return HttpResponse.json({
      data: { confirmTwoStep: Array.from({ length: 10 }, (_, i) => `code-000${String(i)}`) },
    });
  }),
  api.mutation('StopTwoStep', ({ variables }) => {
    if (variables['code'] !== '123456') return wrongCode();
    twoStep.on = false;
    return HttpResponse.json({ data: { stopTwoStep: true } });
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
    return HttpResponse.json({ data: { signUp: done(session.user) } });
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
  // No video guides unless a test adds some (About us and Admin › Videos).
  api.query('VideoGuides', () => HttpResponse.json({ data: { videoGuides: [] } })),
  api.query('PhoneAppLinks', () =>
    HttpResponse.json({ data: { phoneApp: { android: null, ios: null } } }),
  ),
  api.query('AdminVideoGuides', () => HttpResponse.json({ data: { adminVideoGuides: [] } })),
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
