import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_SCOPES,
  AccessRevokedError,
  GmailClient,
  LOGIN_SCOPES,
  SEND_SCOPES,
  SendError,
} from './gmail.client';

const settings: Record<string, string> = {
  GOOGLE_CLIENT_ID: 'id',
  GOOGLE_CLIENT_SECRET: 'secret',
};
const make = (over: Record<string, string> = {}) =>
  new GmailClient({ get: (key: string) => ({ ...settings, ...over })[key] } as ConfigService);

const reply = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GmailClient', () => {
  it('is only configured with both a client id and a secret', () => {
    expect(make().configured).toBe(true);
    expect(make({ GOOGLE_CLIENT_SECRET: '' }).configured).toBe(false);
    expect(make({ GOOGLE_CLIENT_ID: '' }).configured).toBe(false);
  });

  it('builds a read-only, offline sign-in link', () => {
    const url = new URL(make().authUrl('state-1'));
    expect(url.searchParams.get('client_id')).toBe('id');
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/gmail/callback');
    expect(url.searchParams.get('scope')).toContain('gmail.readonly');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(make({ GMAIL_REDIRECT_URI: 'https://x.test/cb' }).redirectUri).toBe('https://x.test/cb');
  });

  it('trades a code for the address and the refresh token', async () => {
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(reply({ access_token: 'a', refresh_token: 'r', scope: 'openid email' }))
      .mockReturnValueOnce(
        reply({ email: 'me@gmail.com', sub: '42', name: 'Me', email_verified: true }),
      );
    vi.stubGlobal('fetch', fetchMock);
    expect(await make().exchangeCode('code')).toEqual({
      email: 'me@gmail.com',
      refreshToken: 'r',
      scopes: ['openid', 'email'],
      sub: '42',
      name: 'Me',
      emailVerified: true,
    });
    // Google leaving out the extras: empty, never a guess.
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(reply({ access_token: 'a' }))
        .mockReturnValueOnce(reply({ email: 'me@gmail.com' })),
    );
    expect(await make().exchangeCode('code')).toEqual({
      email: 'me@gmail.com',
      refreshToken: null,
      scopes: [],
      sub: '',
      name: '',
      emailVerified: false,
    });
    const body = (fetchMock.mock.calls[0]?.[1] as { body: URLSearchParams }).body;
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('code');
  });

  it('fails clearly when Google leaves something out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({})));
    await expect(make().exchangeCode('c')).rejects.toThrow('no access token');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(reply({ access_token: 'a' }))
        .mockReturnValueOnce(reply({}, 401)),
    );
    await expect(make().exchangeCode('c')).rejects.toThrow('which account');
  });

  it('exchanges a refresh token for an access token', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({ access_token: 'fresh' })));
    expect(await make().accessToken('r')).toBe('fresh');
  });

  it('tells a revoked token from other failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({ error: 'invalid_grant' }, 400)));
    await expect(make().accessToken('r')).rejects.toBeInstanceOf(AccessRevokedError);
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({}, 500)));
    await expect(make().accessToken('r')).rejects.toThrow('Google answered 500');
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({})));
    await expect(make().accessToken('r')).rejects.toThrow('no access token');
  });

  it('reads recent mail: sender, subject, snippet and date', async () => {
    const message = (id: string) => ({
      id,
      snippet: `snippet ${id}`,
      internalDate: '1793700000000',
      payload: {
        headers: [
          { name: 'From', value: 'HR <hr@acme.de>' },
          { name: 'Subject', value: `Subject ${id}` },
        ],
      },
    });
    const ids = ['1', '2', '3', '4', '5', '6'];
    const fetchMock = vi.fn((url: string) =>
      url.includes('/messages?')
        ? reply({ messages: ids.map((id) => ({ id })) })
        : reply(message(url.split('/messages/')[1]?.split('?')[0] ?? '')),
    );
    vi.stubGlobal('fetch', fetchMock);
    const mails = await make().recentMail('token', 14, 100);
    expect(mails).toHaveLength(6);
    expect(mails[0]).toEqual({
      id: '1',
      from: 'HR <hr@acme.de>',
      subject: 'Subject 1',
      snippet: 'snippet 1',
      receivedAt: new Date(1793700000000),
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('newer_than%3A14d');
  });

  it('handles an empty inbox, a bare message and a failing Gmail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({})));
    expect(await make().recentMail('t', 14, 10)).toEqual([]);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(reply({ messages: [{ id: 'x' }] }))
        .mockReturnValueOnce(reply({ id: 'x' })),
    );
    const [bare] = await make().recentMail('t', 14, 10);
    expect(bare).toMatchObject({ id: 'x', from: '', subject: '', snippet: '' });
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({}, 403)));
    await expect(make().recentMail('t', 14, 10)).rejects.toThrow('Gmail answered 403');
  });

  it('asks Google to revoke a token', async () => {
    const fetchMock = vi.fn().mockReturnValueOnce(reply({}));
    vi.stubGlobal('fetch', fetchMock);
    await make().revoke('r');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/revoke');
  });

  it('signs in with Google with the basic scopes only, and no lasting access', () => {
    const url = new URL(make().authUrl('login.state', LOGIN_SCOPES));
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('prompt')).toBe('select_account');
    expect(url.searchParams.get('access_type')).toBeNull();
  });

  it('asks for all three permissions in one go for Connect Google', () => {
    const url = new URL(make().authUrl('state', ALL_SCOPES));
    const scope = url.searchParams.get('scope') ?? '';
    expect(scope).toContain('gmail.readonly');
    expect(scope).toContain('gmail.compose');
    expect(scope).toContain('calendar.events');
    expect(url.searchParams.get('include_granted_scopes')).toBe('true');
  });

  it('asks for sending on its own: gmail.compose (it can send too) and nothing to read', () => {
    const url = new URL(make().authUrl('send.state', SEND_SCOPES));
    expect(url.searchParams.get('scope')).toContain('gmail.compose');
    expect(url.searchParams.get('scope')).not.toContain('gmail.send');
    expect(url.searchParams.get('scope')).not.toContain('gmail.readonly');
  });

  it('sends a raw mail and returns its id', async () => {
    const fetchMock = vi.fn().mockReturnValueOnce(reply({ id: 'g1' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await make().sendMail('access', 'To: a@b.de\r\n\r\nHi')).toBe('g1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    const body = JSON.parse(init.body as string) as { raw: string };
    expect(Buffer.from(body.raw, 'base64url').toString()).toBe('To: a@b.de\r\n\r\nHi');
  });

  it('tells a sure refusal (4xx) from an unknown result (5xx, no connection)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({}, 400)));
    await expect(make().sendMail('a', 'x')).rejects.toMatchObject({ refused: true });
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({}, 503)));
    await expect(make().sendMail('a', 'x')).rejects.toMatchObject({ refused: false });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('reset')));
    const lost = make().sendMail('a', 'x');
    await expect(lost).rejects.toBeInstanceOf(SendError);
    await expect(lost).rejects.toMatchObject({ refused: false });
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({})));
    expect(await make().sendMail('a', 'x')).toBe('');
  });

  it('looks for a sent mail by its Message-ID', async () => {
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(reply({ messages: [{ id: 'g9' }] }))
      .mockReturnValueOnce(reply({}));
    vi.stubGlobal('fetch', fetchMock);
    expect(await make().findSent('a', '<jsh.1@gmail.com>')).toBe('g9');
    const url = new URL((fetchMock.mock.calls[0] as [string])[0]);
    expect(url.searchParams.get('q')).toBe('in:sent rfc822msgid:<jsh.1@gmail.com>');
    expect(await make().findSent('a', '<x@y>')).toBeNull();
  });

  it('saves a draft and returns its id, or fails clearly', async () => {
    const fetchMock = vi.fn().mockReturnValueOnce(reply({ id: 'd1' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await make().createDraft('access', 'Subject: Hi\r\n\r\nBody')).toBe('d1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/drafts$/);
    expect(JSON.parse(init.body as string)).toEqual({
      message: { raw: Buffer.from('Subject: Hi\r\n\r\nBody').toString('base64url') },
    });
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({})));
    expect(await make().createDraft('access', 'x')).toBe('');
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(reply({}, 500)));
    await expect(make().createDraft('access', 'x')).rejects.toThrow('Gmail answered 500');
  });
});
