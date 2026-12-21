import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as SafeFetch from '../src/job-page/safe-fetch';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

// YouTube's oEmbed answer, faked: one known video has a title, the rest fail.
vi.mock('../src/job-page/safe-fetch', async (load) => {
  const real = await load<typeof SafeFetch>();
  return {
    ...real,
    fetchPage: (link: string) =>
      link.includes('AAAAAAAAAAA')
        ? Promise.resolve({ html: '{"title":"Sign up in 3 steps"}', url: link })
        : Promise.reject(new real.PageError('PAGE_UNREACHABLE')),
  };
});

const FIELDS = 'id youtubeId title language visible';
const LIST = `query ($locale: String!) { videoGuides(filter: { locale: $locale }) { ${FIELDS} } }`;
const ADMIN_LIST = `query { adminVideoGuides { ${FIELDS} } }`;
const ADD = `mutation ($input: AddVideoGuideInput!) { addVideoGuide(input: $input) { ${FIELDS} } }`;
const UPDATE = `mutation ($input: UpdateVideoGuideInput!) { updateVideoGuide(input: $input) { ${FIELDS} } }`;
const DELETE = 'mutation ($id: Int!) { deleteVideoGuide(id: $id) }';
const ORDER = `mutation ($ids: [Int!]!) { orderVideoGuides(input: { ids: $ids }) { id } }`;

type Video = { id: number; youtubeId: string; title: string; language: string; visible: boolean };

describe('video guides', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  const add = (url: string, title?: string, language = 'ALL') =>
    t.gql<{ addVideoGuide: Video }>(ADD, { input: { url, language, ...(title ? { title } : {}) } });
  const code = (res: { errors?: { extensions?: Record<string, unknown> }[] }) =>
    res.errors?.[0]?.extensions?.['apiCode'];

  it('adds links in order, reads the title from YouTube, and shows each page its language', async () => {
    const first = await add('https://youtu.be/AAAAAAAAAAA');
    expect(first.data?.addVideoGuide).toMatchObject({
      youtubeId: 'AAAAAAAAAAA',
      title: 'Sign up in 3 steps',
      language: 'ALL',
      visible: true,
    });
    await add('https://www.youtube.com/watch?v=BBBBBBBBBBB', 'Find jobs', 'EN');
    await add('https://www.youtube.com/shorts/CCCCCCCCCCC', 'Jobs finden', 'DE');

    const en = await t.anonymous<{ videoGuides: Video[] }>(LIST, { locale: 'en' });
    expect(en.data?.videoGuides.map((v) => v.title)).toEqual(['Sign up in 3 steps', 'Find jobs']);
    const de = await t.asUser<{ videoGuides: Video[] }>(LIST, { locale: 'de' });
    expect(de.data?.videoGuides.map((v) => v.title)).toEqual(['Sign up in 3 steps', 'Jobs finden']);
    const wrong = await t.anonymous(LIST, { locale: 'fr' });
    expect(wrong.errors).toBeDefined();
  });

  it('refuses bad links, repeats and missing titles', async () => {
    expect(code(await add('https://vimeo.com/1'))).toBe('VIDEO_LINK');
    await add('https://youtu.be/AAAAAAAAAAA');
    expect(code(await add('https://www.youtube.com/watch?v=AAAAAAAAAAA'))).toBe('VIDEO_EXISTS');
    expect(code(await add('https://youtu.be/DDDDDDDDDDD'))).toBe('VIDEO_TITLE');
  });

  it('stops at 50 videos', async () => {
    await t.prisma.videoGuide.createMany({
      data: Array.from({ length: 50 }, (_, i) => ({
        youtubeId: `v${String(i).padStart(10, '0')}`,
        title: `Video ${String(i)}`,
        position: i,
      })),
    });
    expect(code(await add('https://youtu.be/AAAAAAAAAAA'))).toBe('VIDEO_LIST_FULL');
  });

  it('hides, renames, reorders and deletes', async () => {
    const a = (await add('https://youtu.be/AAAAAAAAAAA')).data?.addVideoGuide;
    const b = (await add('https://youtu.be/BBBBBBBBBBB', 'Second')).data?.addVideoGuide;
    if (!a || !b) throw new Error('not added');

    const hidden = await t.gql<{ updateVideoGuide: Video }>(UPDATE, {
      input: { id: a.id, visible: false, title: ' Start here ', language: 'DE' },
    });
    expect(hidden.data?.updateVideoGuide).toMatchObject({
      title: 'Start here',
      visible: false,
      language: 'DE',
    });
    const shown = await t.anonymous<{ videoGuides: Video[] }>(LIST, { locale: 'de' });
    expect(shown.data?.videoGuides.map((v) => v.id)).toEqual([b.id]);
    expect(code(await t.gql(UPDATE, { input: { id: a.id, title: '  ' } }))).toBe('VIDEO_TITLE');
    expect(code(await t.gql(UPDATE, { input: { id: 999, visible: true } }))).toBe(
      'VIDEO_NOT_FOUND',
    );

    const ordered = await t.gql<{ orderVideoGuides: { id: number }[] }>(ORDER, {
      ids: [b.id, a.id],
    });
    expect(ordered.data?.orderVideoGuides.map((v) => v.id)).toEqual([b.id, a.id]);
    const all = await t.gql<{ adminVideoGuides: Video[] }>(ADMIN_LIST);
    expect(all.data?.adminVideoGuides.map((v) => v.id)).toEqual([b.id, a.id]);
    expect(code(await t.gql(ORDER, { ids: [b.id] }))).toBe('VIDEO_ORDER');
    expect(code(await t.gql(ORDER, { ids: [b.id, b.id] }))).toBe('VIDEO_ORDER');
    expect(code(await t.gql(ORDER, { ids: [b.id, 999] }))).toBe('VIDEO_ORDER');

    expect((await t.gql(DELETE, { id: a.id })).data).toEqual({ deleteVideoGuide: a.id });
    expect(code(await t.gql(DELETE, { id: a.id }))).toBe('VIDEO_NOT_FOUND');
  });

  it('lets only admins change the list', async () => {
    expect(code(await t.asUser(ADMIN_LIST))).toBe('ADMIN_ONLY');
    expect(
      code(
        await t.asUser(ADD, { input: { url: 'https://youtu.be/AAAAAAAAAAA', language: 'ALL' } }),
      ),
    ).toBe('ADMIN_ONLY');
    expect(code(await t.anonymous(DELETE, { id: 1 }))).toBe('LOGIN_REQUIRED');
  });
});
