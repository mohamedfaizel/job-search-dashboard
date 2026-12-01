import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as AiProviders from '../api-keys/ai-providers';
import type { ApiKeysService } from '../api-keys/api-keys.service';
import type { PrismaService } from '../prisma/prisma.service';
import { JobPageService } from './job-page.service';
import type * as SafeFetch from './safe-fetch';

const ai = vi.hoisted(() => {
  const state: { answer: string | Error } = { answer: '' };
  return state;
});
vi.mock('../api-keys/ai-providers', async (load) => {
  const real = await load<typeof AiProviders>();
  return {
    ...real,
    completeWithKey: () =>
      ai.answer instanceof Error ? Promise.reject(ai.answer) : Promise.resolve(ai.answer),
  };
});
const pages = vi.hoisted(() => new Map<string, string>());
vi.mock('./safe-fetch', async (load) => {
  const real = await load<typeof SafeFetch>();
  return {
    ...real,
    fetchPage: (link: string) => {
      const html = pages.get(link);
      return html === undefined
        ? Promise.reject(new real.PageError('PAGE_UNREACHABLE'))
        : Promise.resolve({ html, url: link });
    },
  };
});

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return (error as { getResponse(): { code: string } }).getResponse().code;
  }
  return null;
};

describe('JobPageService', () => {
  let key: { key: string; model: string | null } | null;
  let service: JobPageService;
  const text = `<html><body><h1>BI Developer</h1><p>${'Build reports. '.repeat(30)}</p></body></html>`;

  beforeEach(() => {
    pages.clear();
    key = { key: 'sk-ant-x', model: null };
    const prisma = {
      user: { findUniqueOrThrow: () => Promise.resolve({ aiProvider: 'ANTHROPIC' }) },
    } as unknown as PrismaService;
    const apiKeys = { aiKey: () => Promise.resolve(key) } as unknown as ApiKeysService;
    service = new JobPageService(prisma, apiKeys);
    ai.answer = new AiProviders.AiCallError('unused');
  });

  it('reads a page without job info with your AI key', async () => {
    pages.set('https://x.example/1', text);
    ai.answer = '{"title":"BI Developer","company":"Acme","description":"Build reports."}';
    await expect(service.read(1, 'https://x.example/1')).resolves.toMatchObject({
      via: 'AI',
      draft: { title: 'BI Developer', companyName: 'Acme', url: 'https://x.example/1' },
    });
  });

  it('says why when the AI or the page has no job', async () => {
    pages.set('https://x.example/1', text);
    pages.set('https://x.example/short', '<p>hi</p>');
    ai.answer = '{"title": null}';
    expect(await code(service.read(1, 'https://x.example/1'))).toBe('NO_JOB_FOUND');
    expect(await code(service.read(1, 'https://x.example/short'))).toBe('NO_JOB_FOUND');
    ai.answer = new AiProviders.AiCallError('Your key was refused');
    expect(await code(service.read(1, 'https://x.example/1'))).toBe('AI_CALL_FAILED');
    expect(await code(service.read(1, 'https://x.example/missing'))).toBe('PAGE_UNREACHABLE');
    key = null;
    expect(await code(service.read(1, 'https://x.example/1'))).toBe('NO_JOB_INFO');
  });

  it('reads text the + Job Hunter button sent, and knows when you have a key', async () => {
    ai.answer = '{"title":"BI Developer","company":"Acme","description":"Build reports."}';
    await expect(service.hasAiKey(1)).resolves.toBe(true);
    await expect(
      service.fromText(1, 'https://www.linkedin.com/jobs/view/1', 'Build reports. '.repeat(30)),
    ).resolves.toMatchObject({
      title: 'BI Developer',
      url: 'https://www.linkedin.com/jobs/view/1',
    });
    key = null;
    await expect(service.hasAiKey(1)).resolves.toBe(false);
  });

  it('stops after 40 links an hour for one user', async () => {
    for (let i = 0; i < 40; i++) await code(service.read(7, 'https://x.example/missing'));
    expect(await code(service.read(7, 'https://x.example/missing'))).toBe('TOO_MANY_PAGES');
    expect(await code(service.read(8, 'https://x.example/missing'))).toBe('PAGE_UNREACHABLE');
  });
});
