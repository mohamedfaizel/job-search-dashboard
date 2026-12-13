import { ClientError } from 'graphql-request';
import { describe, expect, it, vi } from 'vitest';
import {
  API_URL,
  ApiError,
  apiErrorFrom,
  apiRoot,
  getErrorCode,
  graphqlClient,
  setApiUrl,
} from './client';

const failed = (extensions?: Record<string, unknown>) =>
  new ClientError({ status: 200, errors: [{ message: 'English text', extensions }] } as never, {
    query: '',
  });

describe('getErrorCode', () => {
  it('reads the code and values of a failed GraphQL request', () => {
    const error = failed({ apiCode: 'RESUME_TOO_LONG', apiParams: { max: 20000 } });
    expect(getErrorCode(error)).toEqual({ code: 'RESUME_TOO_LONG', params: { max: 20000 } });
  });

  it('uses empty values when the API sent none', () => {
    expect(getErrorCode(failed({ apiCode: 'WRONG_LOGIN' }))).toEqual({
      code: 'WRONG_LOGIN',
      params: {},
    });
  });

  it('reads the code of a failed upload', () => {
    const error = new ApiError('English text', 'PHOTO_TYPE', { a: 1 });
    expect(getErrorCode(error)).toEqual({ code: 'PHOTO_TYPE', params: { a: 1 } });
  });

  it('returns null for errors that have no code', () => {
    expect(getErrorCode(failed({ code: 'INTERNAL_SERVER_ERROR' }))).toBeNull();
    expect(getErrorCode(failed())).toBeNull();
    expect(getErrorCode(new ApiError('English text'))).toBeNull();
    expect(getErrorCode(new Error('Boom'))).toBeNull();
  });
});

describe('apiErrorFrom', () => {
  it('builds an error from the body of a failed upload', () => {
    const error = apiErrorFrom(
      { message: 'Too big', code: 'PHOTO_TOO_BIG', params: { mb: 2 } },
      'x',
    );
    expect(error).toMatchObject({ message: 'Too big', code: 'PHOTO_TOO_BIG', params: { mb: 2 } });
  });

  it('uses the fallback text when the body has no message', () => {
    expect(apiErrorFrom(null, 'Upload failed (500)').message).toBe('Upload failed (500)');
    expect(apiErrorFrom({ message: ['a', 'b'] }, 'Upload failed (400)').message).toBe(
      'Upload failed (400)',
    );
  });
});

describe('setApiUrl', () => {
  it('sends the next requests to the new address', async () => {
    const seen: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      seen.push(String(input instanceof Request ? input.url : input));
      return Promise.resolve(Response.json({ data: { ok: true } }));
    });
    setApiUrl('http://192.168.1.20:3000/graphql');
    await graphqlClient.request('{ ok }');
    expect(seen).toEqual(['http://192.168.1.20:3000/graphql']);
    setApiUrl(API_URL);
    fetchSpy.mockRestore();
  });

  it('moves the plain HTTP routes (uploads, PDFs) along with it', () => {
    setApiUrl('http://192.168.1.20:3000/graphql');
    expect(apiRoot()).toBe('http://192.168.1.20:3000');
    setApiUrl(API_URL);
    expect(apiRoot()).toBe(API_URL.replace(/\/graphql$/, ''));
  });
});
