import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const LIST = 'query { messageTemplates { kind language body } }';
const SAVE = `mutation ($input: MessageTemplateInput!) {
  saveMessageTemplate(input: $input) { kind language body }
}`;

interface Template {
  kind: string;
  language: string;
  body: string;
}

describe('message templates', () => {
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

  it('saves, changes and clears your templates, for you only', async () => {
    const input = { kind: 'connect', language: 'en', body: '  Hi {name}, I saw {title}.  ' };
    const saved = await t.asUser<{ saveMessageTemplate: Template[] }>(SAVE, { input });
    expect(saved.errors).toBeUndefined();
    expect(saved.data!.saveMessageTemplate).toEqual([
      { kind: 'connect', language: 'en', body: 'Hi {name}, I saw {title}.' },
    ]);

    await t.asUser(SAVE, { input: { ...input, body: 'Hello {name}' } });
    await t.asUser(SAVE, { input: { kind: 'thanks', language: 'de', body: 'Danke' } });
    const list = await t.asUser<{ messageTemplates: Template[] }>(LIST);
    expect(list.data!.messageTemplates).toEqual([
      { kind: 'thanks', language: 'de', body: 'Danke' },
      { kind: 'connect', language: 'en', body: 'Hello {name}' },
    ]);

    // Another user sees none of them.
    expect((await t.gql<{ messageTemplates: Template[] }>(LIST)).data!.messageTemplates).toEqual(
      [],
    );

    // An empty text brings back the app's own wording.
    const cleared = await t.asUser<{ saveMessageTemplate: Template[] }>(SAVE, {
      input: { ...input, body: ' ' },
    });
    expect(cleared.data!.saveMessageTemplate).toEqual([
      { kind: 'thanks', language: 'de', body: 'Danke' },
    ]);
  });

  it('refuses an unknown kind, language or a text that is too long', async () => {
    for (const input of [
      { kind: 'spam', language: 'en', body: 'x' },
      { kind: 'connect', language: 'fr', body: 'x' },
      { kind: 'connect', language: 'en', body: 'x'.repeat(3001) },
    ]) {
      const res = await t.asUser(SAVE, { input });
      expect(res.errors?.[0]?.extensions).toMatchObject({ apiCode: 'TEMPLATE_INVALID' });
    }
  });

  it('comes with the account export', async () => {
    await t.asUser(SAVE, { input: { kind: 'recruiter', language: 'en', body: 'Dear {name}' } });
    const res = await t.asUser<{ myData: string }>('query { myData }');
    const data = JSON.parse(res.data!.myData) as { messageTemplates: Template[] };
    expect(data.messageTemplates).toEqual([
      expect.objectContaining({ kind: 'recruiter', language: 'en', body: 'Dear {name}' }),
    ]);
  });
});
