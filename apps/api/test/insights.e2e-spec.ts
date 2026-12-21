import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchScore } from '../src/insights/score';
import { NotificationsService } from '../src/notifications/notifications.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers, listAllJobsFor } from './helpers';

const CREATE_JOB = /* GraphQL */ `
  mutation CreateJob($input: CreateJobInput!) {
    createJob(input: $input) {
      id
      language
    }
  }
`;

const JOB_RESUME = `jobResume {
  text
  fileName
  coverLetter
  formAnswers
  claudeCheck
  skillsCoverage
  keywordsCoverage
  titleMatch
  score
  nowCovered
  stillMissing
  factCheck {
    kind
    text
    where
    context
  }
  addedSkills
}`;

const INSIGHTS = /* GraphQL */ `
  query JobInsights($jobId: ID!) {
    jobInsights(jobId: $jobId) {
      title
      normalizedTitle
      language
      languageDetected
      germanRequired
      germanLevel
      resumeLanguage
      checkedAgainst
      hasResume
      skills {
        term
        inResume
        relatedTo
      }
      keywords {
        term
        inResume
        relatedTo
      }
      removed {
        term
        everywhere
      }
      skillsCoverage
      keywordsCoverage
      titleMatch
      score
      ${JOB_RESUME}
      prompt
      interviewPrompt
      interviewPrep {
        text
        updatedAt
      }
    }
  }
`;

const SET_HAVE = /* GraphQL */ `
  mutation SetHave($jobId: ID!, $term: String!, $have: Boolean) {
    setHaveTerm(jobId: $jobId, term: $term, have: $have) {
      skills {
        term
        inResume
        youHave
      }
      skillsCoverage
      score
      prompt
    }
  }
`;

const SET_HAVE_KEYWORD = /* GraphQL */ `
  mutation SetHaveKeyword($jobId: ID!, $term: String!, $have: Boolean, $keyword: Boolean) {
    setHaveTerm(jobId: $jobId, term: $term, have: $have, keyword: $keyword) {
      skills {
        term
        youHave
      }
      prompt
    }
  }
`;

const SET_LANGUAGES = /* GraphQL */ `
  mutation SetLanguages($jobId: ID!, $languages: String) {
    setJobLanguages(jobId: $jobId, languages: $languages) {
      languages
      languagesCustom
      prompt
    }
  }
`;

const REMOVE = /* GraphQL */ `
  mutation Remove($jobId: ID!, $term: String!, $everywhere: Boolean) {
    removeInsightTerm(jobId: $jobId, term: $term, everywhere: $everywhere) {
      skills {
        term
      }
      keywords {
        term
      }
      removed {
        term
        everywhere
      }
      score
      prompt
    }
  }
`;

const RESTORE = /* GraphQL */ `
  mutation Restore($jobId: ID!, $term: String!) {
    restoreInsightTerm(jobId: $jobId, term: $term) {
      skills {
        term
      }
      removed {
        term
      }
    }
  }
`;

const SAVE_TEXT = /* GraphQL */ `
  mutation Save($jobId: ID!, $text: String!) {
    saveJobResumeText(jobId: $jobId, text: $text) {
      score
      ${JOB_RESUME}
    }
  }
`;

const REMOVE_SKILLS = /* GraphQL */ `
  mutation Remove($jobId: ID!) {
    removeUnsupportedSkills(jobId: $jobId) {
      ${JOB_RESUME}
    }
  }
`;

const EDIT_RESUME = /* GraphQL */ `
  mutation Edit($jobId: ID!, $resume: String!, $coverLetter: String!, $formAnswers: String!) {
    editJobResume(
      jobId: $jobId
      resume: $resume
      coverLetter: $coverLetter
      formAnswers: $formAnswers
    ) {
      ${JOB_RESUME}
    }
  }
`;

const DELETE_RESUME = /* GraphQL */ `
  mutation Delete($jobId: ID!) {
    deleteJobResume(jobId: $jobId) {
      ${JOB_RESUME}
    }
  }
`;

interface JobResume {
  text: string;
  fileName: string | null;
  coverLetter: string;
  claudeCheck: string;
  formAnswers: string;
  skillsCoverage: number | null;
  keywordsCoverage: number | null;
  titleMatch: number | null;
  score: number | null;
  nowCovered: string[];
  stillMissing: string[];
  factCheck: { kind: string; text: string; where: string; context: string }[] | null;
  addedSkills: string[];
}

interface Insights {
  title: string;
  language: string | null;
  languageDetected: boolean;
  germanRequired: boolean;
  germanLevel: string | null;
  resumeLanguage: string;
  checkedAgainst: string;
  hasResume: boolean;
  skills: { term: string; inResume: boolean; relatedTo?: string | null }[];
  keywords: { term: string; inResume: boolean; relatedTo?: string | null }[];
  removed: { term: string; everywhere: boolean }[];
  skillsCoverage: number | null;
  keywordsCoverage: number | null;
  titleMatch: number | null;
  score: number | null;
  jobResume: JobResume | null;
  prompt: string;
}

describe('job insights without AI', () => {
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

  async function addJob(input: Record<string, unknown>) {
    const res = await t.gql<{ createJob: { id: string; language: string | null } }>(CREATE_JOB, {
      input: { companyName: 'Acme', ...input },
    });
    expect(res.errors).toBeUndefined();
    await listAllJobsFor(t.prisma, 2);
    return res.data!.createJob;
  }
  async function insights(jobId: string) {
    const res = await t.asUser<{ jobInsights: Insights }>(INSIGHTS, { jobId });
    expect(res.errors).toBeUndefined();
    return res.data!.jobInsights;
  }

  it('checks the job’s skills and keywords against your resume', async () => {
    const job = await addJob({
      title: 'Backend Engineer',
      skills: ['node.js', 'kafka'],
      description:
        'We are building event streaming with Kafka and Node.js. You will design microservices, ' +
        'own microservices in production and tune Postgres queries. Terraform is a plus.',
    });
    // Other jobs make the common words common, so TF-IDF can spot what is special here.
    await addJob({
      title: 'Frontend Engineer',
      description: 'We are building a design system in React. Production experience required.',
    });
    await t.prisma.profile.create({
      data: { userId: 2, resumeText: 'Five years of NodeJS microservices. Some Terraform.' },
    });

    const result = await insights(job.id);
    expect(result).toMatchObject({ title: 'Backend Engineer', language: 'en', hasResume: true });
    expect(result.skills).toEqual([
      { term: 'node.js', inResume: true, relatedTo: null },
      { term: 'kafka', inResume: false, relatedTo: null },
    ]);
    // Skill tags aren't repeated as keywords, and words in every ad ("building") rank low.
    const keywords = result.keywords.map((k) => k.term);
    // Known phrases and tools first (microservices, Postgres, Terraform).
    expect(keywords.slice(0, 3)).toEqual(['microservices', 'postgres', 'terraform']);
    expect(keywords).not.toContain('kafka');
    expect(result.keywords).toContainEqual({ term: 'terraform', inResume: true, relatedTo: null });
    expect(result.keywords).toContainEqual({ term: 'postgres', inResume: false, relatedTo: null });
  });

  it('detects the language of a hand-added job and says it has no resume yet', async () => {
    const job = await addJob({
      title: 'Frontend Entwickler',
      description: 'Wir suchen einen Frontend Entwickler mit sehr guten Kenntnissen in React.',
    });
    expect(job.language).toBe('de');

    const result = await insights(job.id);
    expect(result).toMatchObject({
      language: 'de',
      languageDetected: false,
      hasResume: false,
      germanRequired: true,
      resumeLanguage: 'de',
    });
  });

  it('scores the resume and builds a prompt with what is missing', async () => {
    const job = await addJob({
      title: 'Backend Engineer',
      skills: ['node.js', 'kafka'],
      description: 'Event streaming with Kafka and Node.js in microservices.',
    });
    await t.prisma.profile.create({ data: { userId: 2, resumeText: 'NodeJS microservices.' } });

    const result = await insights(job.id);
    expect(result.skillsCoverage).toBe(50);
    // "Backend Engineer" isn't in the resume, and neither word is.
    expect(result.titleMatch).toBe(0);
    expect(result.score).toBe(
      matchScore({ keywords: result.keywordsCoverage, skills: 50, title: 0 }),
    );
    expect(result.prompt).toContain('Job: Backend Engineer at Acme');
    expect(result.prompt).toContain('- kafka');
    expect(result.prompt).not.toContain('- node.js');
  });

  it('drops generic words and cities, ranks tools first and hints at related skills', async () => {
    const job = await addJob({
      title: 'Frontend Engineer',
      skills: ['apollo'],
      description:
        'Business impact for our teams: you build microfrontends with Storybook and drive ' +
        'efficiency across platforms. Workshops in Hamburg twice a year.',
    });
    // Another job's city is still a city.
    await addJob({ title: 'Other', city: 'Hamburg', description: 'We hire in Hamburg.' });
    await t.prisma.profile.create({
      data: { userId: 2, resumeText: 'React and GraphQL.', skills: ['Jest', 'Docker'] },
    });

    const result = await insights(job.id);
    const keywords = result.keywords.map((k) => k.term);
    for (const noise of ['business', 'teams', 'efficiency', 'platforms', 'hamburg']) {
      expect(keywords).not.toContain(noise);
    }
    // Known tools come before plain words.
    expect(keywords.slice(0, 2).sort()).toEqual(['microfrontends', 'storybook']);
    expect(result.skills).toEqual([{ term: 'apollo', inResume: false, relatedTo: 'graphql' }]);
    expect(result.prompt).toContain(
      'Other skills I have (not all of them are in my resume):\n- Jest\n- Docker',
    );
  });

  it('asks for a German resume only when the job needs German, with your real level', async () => {
    const german = await addJob({
      title: 'Frontend Engineer',
      description:
        'We build web apps in React for customers across Europe. You speak fluent German (C1).',
    });
    const english = await addJob({
      title: 'Frontend Engineer',
      description:
        'We build web apps in React for customers across Europe. Office language is English.',
      // Same title and company as the first one, on purpose.
      allowDuplicate: true,
    });
    await t.prisma.profile.create({
      data: { userId: 2, resumeText: 'React.', languages: ['German A2', 'English C1'] },
    });

    const needsGerman = await insights(german.id);
    expect(needsGerman).toMatchObject({
      language: 'en',
      germanRequired: true,
      germanLevel: 'C1',
      resumeLanguage: 'de',
    });
    expect(needsGerman.prompt).toContain(
      'Write the whole resume in German: the job asks for German (C1).',
    );
    expect(needsGerman.prompt).toContain('never higher:\n- German A2\n- English C1');

    const englishOnly = await insights(english.id);
    expect(englishOnly).toMatchObject({ germanRequired: false, resumeLanguage: 'en' });
    expect(englishOnly.prompt).toContain(
      "Write the resume in English: the job doesn't ask for German.",
    );
  });

  it('removes a term from one job or from every job, and puts it back', async () => {
    const first = await addJob({ title: 'A', skills: ['kafka', 'react'], description: 'Hamburg.' });
    const second = await addJob({ title: 'B', skills: ['kafka'], description: 'Hamburg office.' });
    await t.prisma.profile.create({ data: { userId: 2, resumeText: 'React.' } });

    const removed = await t.asUser<{ removeInsightTerm: Insights }>(REMOVE, {
      jobId: first.id,
      term: 'Kafka',
    });
    expect(removed.errors).toBeUndefined();
    expect(removed.data!.removeInsightTerm.skills.map((s) => s.term)).toEqual(['react']);
    expect(removed.data!.removeInsightTerm.removed).toEqual([{ term: 'kafka', everywhere: false }]);
    // Only React is left, and it's in the resume.
    expect(removed.data!.removeInsightTerm.prompt).not.toContain('- kafka');
    // The other job still lists it.
    expect((await insights(second.id)).skills.map((s) => s.term)).toEqual(['kafka']);

    // A keyword removed everywhere leaves every job.
    await t.asUser(REMOVE, { jobId: first.id, term: 'hamburg', everywhere: true });
    expect((await insights(second.id)).keywords.map((k) => k.term)).not.toContain('hamburg');
    expect((await insights(second.id)).removed).toEqual([{ term: 'hamburg', everywhere: true }]);

    const restored = await t.asUser<{ restoreInsightTerm: Insights }>(RESTORE, {
      jobId: first.id,
      term: 'kafka',
    });
    expect(restored.data!.restoreInsightTerm.skills.map((s) => s.term)).toEqual(['kafka', 'react']);
    // Other users are not affected.
    const admin = await t.gql<{ jobInsights: Insights }>(INSIGHTS, { jobId: second.id });
    expect(admin.data!.jobInsights.removed).toEqual([]);
  });

  it('refuses terms that are too long and an empty resume, with codes the web app can translate', async () => {
    const job = await addJob({ title: 'Designer', skills: ['figma'], description: '' });
    const tooLong = 'x'.repeat(101);
    const removed = await t.asUser(REMOVE, { jobId: job.id, term: tooLong });
    const have = await t.asUser(SET_HAVE, { jobId: job.id, term: tooLong });
    const empty = await t.asUser(SAVE_TEXT, { jobId: job.id, text: '   ' });

    expect(removed.errors?.[0]?.extensions).toMatchObject({ apiCode: 'TERM_LENGTH' });
    expect(have.errors?.[0]?.extensions).toMatchObject({ apiCode: 'TERM_LENGTH' });
    expect(empty.errors?.[0]?.extensions).toMatchObject({ apiCode: 'RESUME_EMPTY' });
  });

  it('"I have this" adds a missing skill to your profile, counts it and tells Claude to add it', async () => {
    const job = await addJob({ title: 'Designer', skills: ['figma', 'react'], description: '' });
    await t.prisma.profile.create({
      data: { userId: 2, resumeText: 'React.', skills: ['TypeScript'] },
    });
    const before = await insights(job.id);
    expect(before.skillsCoverage).toBe(50);

    type Have = {
      setHaveTerm: Insights & { skills: { term: string; inResume: boolean; youHave: boolean }[] };
    };
    const res = await t.asUser<Have>(SET_HAVE, { jobId: job.id, term: 'figma' });
    expect(res.errors).toBeUndefined();
    const after = res.data!.setHaveTerm;
    expect(after.skills).toEqual([
      { term: 'figma', inResume: false, youHave: true },
      { term: 'react', inResume: true, youHave: false },
    ]);
    expect(after.skillsCoverage).toBe(100);
    expect(after.score).toBeGreaterThan(before.score!);
    expect(after.prompt).toContain('Each MUST be in the new resume');
    expect(after.prompt).toContain('- figma');
    // Saved on your profile, once, next to the skills you had.
    await t.asUser(SET_HAVE, { jobId: job.id, term: 'Figma' });
    const profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: 2 } });
    expect(profile.skills).toEqual(['TypeScript', 'figma']);

    // Undo takes it off again.
    const undone = await t.asUser<Have>(SET_HAVE, { jobId: job.id, term: 'figma', have: false });
    expect(undone.data!.setHaveTerm.skills[0]).toMatchObject({ youHave: false });
    expect(undone.data!.setHaveTerm.prompt).not.toContain('MUST');
    // Another user's skills are their own.
    const admin = await t.gql<Have>(SET_HAVE, { jobId: job.id, term: 'react' });
    expect(admin.errors).toBeUndefined();
    expect((await t.prisma.profile.findUniqueOrThrow({ where: { userId: 2 } })).skills).toEqual([
      'TypeScript',
    ]);
  });

  it('a ticked keyword goes to Keywords, not Skills, and still counts as covered', async () => {
    const job = await addJob({ title: 'Designer', skills: ['wcag'], description: '' });
    await t.prisma.profile.create({
      data: { userId: 2, resumeText: 'Designer.', skills: ['Figma'] },
    });
    type Have = { setHaveTerm: { skills: { term: string; youHave: boolean }[]; prompt: string } };
    const res = await t.asUser<Have>(SET_HAVE_KEYWORD, {
      jobId: job.id,
      term: 'wcag',
      keyword: true,
    });
    expect(res.errors).toBeUndefined();
    expect(res.data!.setHaveTerm.skills).toEqual([{ term: 'wcag', youHave: true }]);
    expect(res.data!.setHaveTerm.prompt).toContain('- wcag');
    let profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: 2 } });
    expect(profile.keywords).toEqual(['wcag']);
    expect(profile.skills).toEqual(['Figma']);
    // Ticking twice keeps one.
    await t.asUser(SET_HAVE_KEYWORD, { jobId: job.id, term: 'WCAG', keyword: true });
    profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: 2 } });
    expect(profile.keywords).toEqual(['wcag']);

    // Removing it takes it off the Keywords list.
    const undone = await t.asUser<Have>(SET_HAVE_KEYWORD, {
      jobId: job.id,
      term: 'wcag',
      have: false,
    });
    expect(undone.data!.setHaveTerm.skills[0]).toMatchObject({ youHave: false });
    profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: 2 } });
    expect(profile.keywords).toEqual([]);
  });

  it('edits the languages line for one job and resets it to your profile’s', async () => {
    const job = await addJob({ title: 'Designer', skills: ['figma'], description: '' });
    await t.prisma.profile.create({
      data: { userId: 2, resumeText: 'Designer.', languages: ['German A2', 'English C1'] },
    });
    type Langs = {
      setJobLanguages: { languages: string; languagesCustom: boolean; prompt: string };
    };
    const before = await insights(job.id);
    expect(before.prompt).toContain('German A2');

    const set = await t.asUser<Langs>(SET_LANGUAGES, {
      jobId: job.id,
      languages: ' German A2 (B1 course), English C2 ',
    });
    expect(set.errors).toBeUndefined();
    expect(set.data!.setJobLanguages).toMatchObject({
      languages: 'German A2 (B1 course), English C2',
      languagesCustom: true,
    });
    expect(set.data!.setJobLanguages.prompt).toContain('German A2 (B1 course)');
    expect(set.data!.setJobLanguages.prompt).not.toContain('English C1');
    // Another job keeps your profile's line.
    const other = await addJob({ title: 'Other', skills: ['figma'], description: '' });
    expect((await insights(other.id)).prompt).toContain('English C1');

    const reset = await t.asUser<Langs>(SET_LANGUAGES, { jobId: job.id, languages: '' });
    expect(reset.data!.setJobLanguages).toMatchObject({
      languages: 'German A2, English C1',
      languagesCustom: false,
    });
    const tooLong = await t.asUser<Langs>(SET_LANGUAGES, {
      jobId: job.id,
      languages: 'x'.repeat(301),
    });
    expect(tooLong.errors?.[0]?.extensions).toMatchObject({ apiCode: 'LANGUAGES_LENGTH' });
    const missing = await t.asUser<Langs>(SET_LANGUAGES, { jobId: '999999', languages: 'x' });
    expect(missing.errors?.[0]?.extensions).toMatchObject({ apiCode: 'JOB_NOT_FOUND' });
  });

  it('checks a German ad against your German resume and starts the prompt from it', async () => {
    const job = await addJob({
      title: 'Frontend Entwickler',
      skills: ['react'],
      description:
        'Wir suchen einen Frontend Entwickler mit sehr guten Deutschkenntnissen (C1). Du entwickelst Benutzeroberflächen und betreust Barrierefreiheit.',
    });
    await t.prisma.profile.create({
      data: { userId: 2, resumeText: 'Frontend developer. React, accessibility, user interfaces.' },
    });
    const english = await insights(job.id);
    expect(english.checkedAgainst).toBe('en');

    await t.prisma.languageResume.create({
      data: {
        userId: 2,
        language: 'de',
        text: 'Frontend Entwickler. React, Barrierefreiheit, Benutzeroberflächen.',
      },
    });
    const german = await insights(job.id);
    expect(german.checkedAgainst).toBe('de');
    expect(german.score!).toBeGreaterThan(english.score!);
    expect(german.keywords.find((k) => k.term === 'barrierefreiheit')).toMatchObject({
      inResume: true,
    });
    expect(german.prompt).toContain('My resume below is already in German');
    expect(german.prompt).toContain('Frontend Entwickler. React, Barrierefreiheit');
  });

  it('says when a job does not exist', async () => {
    const res = await t.asUser(INSIGHTS, { jobId: 'nope' });
    expect(res.errors?.[0]?.message).toBe('Job nope not found');
  });

  describe('the resume you wrote for a job', () => {
    const upload = (jobId: string, file: Buffer, name: string, cookie = t.cookieFor('USER')) =>
      request(t.server)
        .post(`/job-resume/${jobId}`)
        .set('Cookie', cookie)
        .attach('file', file, name);
    const download = (jobId: string, cookie = t.cookieFor('USER')) =>
      request(t.server)
        .get(`/job-resume/${jobId}`)
        .set('Cookie', cookie)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            done(null, Buffer.concat(chunks));
          });
        });

    async function backendJob() {
      const job = await addJob({
        title: 'Backend Engineer',
        skills: ['node.js', 'kafka'],
        description: 'Event streaming with Kafka and Node.js in microservices.',
      });
      await t.prisma.profile.create({ data: { userId: 2, resumeText: 'NodeJS microservices.' } });
      return job;
    }

    it('scores pasted text next to the profile resume', async () => {
      const job = await backendJob();
      expect((await insights(job.id)).jobResume).toBeNull();

      const res = await t.asUser<{ saveJobResumeText: Insights }>(SAVE_TEXT, {
        jobId: job.id,
        text: '  Backend Engineer. Node.js, Kafka and microservices.  ',
      });
      expect(res.errors).toBeUndefined();
      const { score, jobResume } = res.data!.saveJobResumeText;
      expect(jobResume).toMatchObject({
        fileName: null,
        skillsCoverage: 100,
        titleMatch: 100,
        nowCovered: expect.arrayContaining(['kafka']) as string[],
        stillMissing: expect.not.arrayContaining(['kafka']) as string[],
      });
      expect(jobResume!.score).toBeGreaterThan(score!);

      // Downloads as a text file, only for its owner.
      const file = await download(job.id).expect(200);
      expect(file.headers['content-type']).toContain('text/plain');
      expect(file.headers['content-disposition']).toContain('resume.txt');
      expect((file.body as Buffer).toString()).toBe(
        'Backend Engineer. Node.js, Kafka and microservices.',
      );
      await download(job.id, t.cookieFor('ADMIN')).expect(404);
      await request(t.server).get(`/job-resume/${job.id}`).expect(401);
    });

    it('keeps your real language levels, whatever level the reply gives', async () => {
      const job = await addJob({ title: 'Frontend Entwickler', skills: ['react'] });
      await t.prisma.profile.create({
        data: { userId: 2, resumeText: 'React.', languages: ['German A2', 'English C1'] },
      });

      const res = await t.asUser<{ saveJobResumeText: Insights }>(SAVE_TEXT, {
        jobId: job.id,
        text: '=== RESUME ===\n# Ada\n## Sprachen\n- Deutsch C1\n- Englisch C1',
      });

      expect(res.errors).toBeUndefined();
      const file = await download(job.id).expect(200);
      expect((file.body as Buffer).toString()).toBe(
        '# Ada\n## Sprachen\n- Deutsch A2\n- Englisch C1',
      );
    });

    it('flags numbers and skills that are not in your resume or profile', async () => {
      const job = await backendJob();

      const res = await t.asUser<{ saveJobResumeText: Insights }>(SAVE_TEXT, {
        jobId: job.id,
        text: [
          '=== RESUME ===',
          '# Ada',
          '## Skills',
          'Node.js, Rust',
          '## Experience',
          '- Cut costs by 40% with Kafka',
          '=== COVER LETTER ===',
          'I have 12 years of experience.',
        ].join('\n'),
      });

      expect(res.errors).toBeUndefined();
      const found = res.data!.saveJobResumeText.jobResume!.factCheck!;
      expect(found.map((f) => `${f.kind}:${f.where}:${f.text}`)).toEqual(
        expect.arrayContaining([
          'NUMBER:RESUME:40%',
          'NUMBER:COVER_LETTER:12',
          'SKILL:RESUME:Rust',
          'SKILL:RESUME:kafka',
        ]),
      );
      expect(found.find((f) => f.text === '40%')?.context).toBe('Cut costs by 40% with Kafka');
      // Node.js is in your resume as NodeJS.
      expect(found.map((f) => f.text)).not.toContain('Node.js');
    });

    it('lists skills not on My skills, keeps one with ✓ and removes one with ✕', async () => {
      const job = await backendJob();
      await t.prisma.profile.update({ where: { userId: 2 }, data: { skills: ['Node.js'] } });
      await t.asUser(SAVE_TEXT, {
        jobId: job.id,
        text: [
          '=== RESUME ===',
          '# Ada',
          '## Skills',
          '- **Backend:** Node.js, Kafka, Rust',
          '## Experience',
          '- Built services with Kafka',
        ].join('\n'),
      });
      const added = async () => (await insights(job.id)).jobResume!.addedSkills;
      expect(await added()).toEqual(['Kafka', 'Rust']);

      // ✓ Keep: it goes on My skills and is no longer marked.
      const keep = await t.asUser(
        `mutation { setHaveTerm(jobId: "${job.id}", term: "Kafka", have: true) { jobId } }`,
      );
      expect(keep.errors).toBeUndefined();
      expect(await added()).toEqual(['Rust']);

      // ✕ Remove: out of the Skills section, scored again.
      const res = await t.asUser<{ removeResumeSkill: Insights }>(
        `mutation Remove($jobId: ID!, $skill: String!) {
          removeResumeSkill(jobId: $jobId, skill: $skill) { ${JOB_RESUME} }
        }`,
        { jobId: job.id, skill: 'Rust' },
      );
      expect(res.errors).toBeUndefined();
      expect(res.data!.removeResumeSkill.jobResume!.addedSkills).toEqual([]);
      expect(res.data!.removeResumeSkill.jobResume!.text).toContain('Node.js, Kafka');
      expect(res.data!.removeResumeSkill.jobResume!.text).not.toContain('Rust');
    });

    it('removes the flagged skills from the Skills section and leaves the rest', async () => {
      const job = await backendJob();
      await t.asUser(SAVE_TEXT, {
        jobId: job.id,
        text: [
          '=== RESUME ===',
          '# Ada',
          '## Skills',
          '- **Backend:** Node.js, Rust',
          '## Experience',
          '- Built Rust tooling with Kafka',
        ].join('\n'),
      });

      const res = await t.asUser<{ removeUnsupportedSkills: Insights }>(REMOVE_SKILLS, {
        jobId: job.id,
      });

      expect(res.errors).toBeUndefined();
      const found = res.data!.removeUnsupportedSkills.jobResume!.factCheck!;
      // The skills line is clean now; "Rust" inside a sentence is left for you to decide.
      expect(found.filter((f) => f.where === 'RESUME').map((f) => f.context)).not.toContain(
        'Backend: Node.js, Rust',
      );
      const file = await download(job.id).expect(200);
      const text = (file.body as Buffer).toString();
      expect(text).toContain('- **Backend:** Node.js');
      expect(text).not.toContain('Node.js, Rust');
      expect(text).toContain('- Built Rust tooling with Kafka');

      // Nothing saved for another job: no error, no resume.
      const other = await addJob({ title: 'Other', skills: ['go'] });
      const none = await t.asUser<{ removeUnsupportedSkills: Insights }>(REMOVE_SKILLS, {
        jobId: other.id,
      });
      expect(none.errors).toBeUndefined();
      expect(none.data!.removeUnsupportedSkills.jobResume).toBeNull();
    });

    it('has no fact check without a resume of yours to compare with', async () => {
      const job = await addJob({ title: 'Backend Engineer', skills: ['kafka'] });

      const res = await t.asUser<{ saveJobResumeText: Insights }>(SAVE_TEXT, {
        jobId: job.id,
        text: 'Kafka and 40% faster',
      });

      expect(res.data!.saveJobResumeText.jobResume!.factCheck).toBeNull();
    });

    it('reads an uploaded PDF and gives the same file back', async () => {
      const job = await backendJob();
      const pdf = readFileSync(join(__dirname, 'fixtures', 'resume.pdf'));

      const res = await upload(job.id, pdf, 'Ada for Acme.pdf').expect(201);
      expect((res.body as Insights).jobResume).toMatchObject({ fileName: 'Ada for Acme.pdf' });

      const file = await download(job.id).expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
      expect(file.headers['content-disposition']).toContain(
        "filename*=UTF-8''Ada%20for%20Acme.pdf",
      );
      expect(Buffer.compare(file.body as Buffer, pdf)).toBe(0);
    });

    it('takes Markdown from Claude, replaces the old resume and deletes it', async () => {
      const job = await backendJob();
      await t.asUser(SAVE_TEXT, { jobId: job.id, text: 'Old version' });

      const res = await upload(job.id, Buffer.from('# Ada\n\n- Kafka'), 'resume.md').expect(201);
      expect((res.body as Insights).jobResume).toMatchObject({
        fileName: 'resume.md',
        skillsCoverage: 50,
      });

      const deleted = await t.asUser<{ deleteJobResume: Insights }>(DELETE_RESUME, {
        jobId: job.id,
      });
      expect(deleted.data!.deleteJobResume.jobResume).toBeNull();
      await download(job.id).expect(404);
    });

    it('splits an Apply kit reply and builds the Apply kit page from it', async () => {
      const job = await backendJob();
      await t.prisma.profile.update({
        where: { userId: 2 },
        data: {
          phone: '+49 151 0000000',
          languages: ['German A2', 'English C1'],
          workPermit: 'EU Blue Card',
          gender: 'female',
          drivingLicence: 'Class B',
          customFields: [{ label: 'Xing', value: 'https://xing.com/ada' }],
          noticePeriod: '1 month',
        },
      });
      const reply = `=== RESUME ===
Backend Engineer. Node.js, Kafka and microservices.
=== COVER LETTER ===
Dear Acme team, I build event streaming systems.
=== FORM ANSWERS ===
Why Acme: I like your product.
=== CHECK ===
- Related: none`;

      const res = await t.asUser<{ saveJobResumeText: Insights }>(SAVE_TEXT, {
        jobId: job.id,
        text: reply,
      });
      expect(res.errors).toBeUndefined();
      expect(res.data!.saveJobResumeText.jobResume).toMatchObject({
        coverLetter: 'Dear Acme team, I build event streaming systems.',
        formAnswers: 'Why Acme: I like your product.',
        skillsCoverage: 100,
      });
      // Only the resume part is kept as the resume.
      expect(((await download(job.id).expect(200)).body as Buffer).toString()).toBe(
        'Backend Engineer. Node.js, Kafka and microservices.',
      );

      // Both come as PDFs named after the company (and the job for the CV), ready to attach.
      for (const [path, name] of [
        ['resume.pdf', 'CV_Acme_Backend_Engineer.pdf'],
        ['cover-letter.pdf', 'CL_Acme.pdf'],
      ] as const) {
        const pdf = await request(t.server)
          .get(`/job-resume/${job.id}/${path}`)
          .set('Cookie', t.cookieFor('USER'))
          .buffer(true)
          .parse((r, done) => {
            const chunks: Buffer[] = [];
            r.on('data', (c: Buffer) => chunks.push(c));
            r.on('end', () => {
              done(null, Buffer.concat(chunks));
            });
          })
          .expect(200);
        expect(pdf.headers['content-type']).toBe('application/pdf');
        expect(pdf.headers['content-disposition']).toContain(name);
        expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      }
      await request(t.server)
        .get(`/job-resume/${job.id}/resume.pdf`)
        .set('Cookie', t.cookieFor('ADMIN'))
        .expect(404);

      const kit = await request(t.server)
        .get(`/apply-kit/${job.id}`)
        .set('Cookie', t.cookieFor('USER'))
        .expect(200);
      expect(kit.headers['content-type']).toContain('text/plain');
      expect(kit.headers['cache-control']).toBe('no-store');
      expect(kit.text).toContain('APPLY KIT: Backend Engineer at Acme');
      expect(kit.text).toContain('Never click Submit');
      expect(kit.text).toContain('Phone: +49 151 0000000');
      expect(kit.text).toContain('copy exactly): German A2, English C1');
      expect(kit.text).toContain('Work permit: EU Blue Card');
      expect(kit.text).toContain('Gender: Female');
      expect(kit.text).toContain('Driving licence: Class B');
      expect(kit.text).toContain('Xing: https://xing.com/ada');
      expect(kit.text).toContain('Date of birth (YYYY-MM-DD): (not given');
      expect(kit.text).toContain('Salary expectation: (not given: leave this field empty');
      expect(kit.text).toContain('Why Acme: I like your product.');
      expect(kit.text).toContain('Dear Acme team');
      expect(kit.text).toContain(`/job-resume/${job.id}`);
      expect(kit.text).not.toContain('Related: none');

      await request(t.server).get(`/apply-kit/${job.id}`).expect(401);
      await request(t.server).get('/apply-kit/nope').set('Cookie', t.cookieFor('USER')).expect(404);
    });

    it('keeps Claude’s CHECK notes, and a resume-only reply keeps the cover letter and answers', async () => {
      const job = await backendJob();
      await t.asUser(SAVE_TEXT, {
        jobId: job.id,
        text:
          '=== RESUME ===\n# Ada\n- Node.js\n=== COVER LETTER ===\nDear team\n' +
          '=== FORM ANSWERS ===\nNotice period: 1 month\n=== CHECK ===\n- Ask me: your school name?',
      });
      const res = await t.asUser<{ saveJobResumeText: Insights }>(SAVE_TEXT, {
        jobId: job.id,
        text: '# Ada\n- Node.js and Kafka',
      });
      expect(res.data!.saveJobResumeText.jobResume).toMatchObject({
        text: '# Ada\n- Node.js and Kafka',
        coverLetter: 'Dear team',
        formAnswers: 'Notice period: 1 month',
        claudeCheck: '- Ask me: your school name?',
      });
    });

    it('saves your edits from the preview and scores the resume again', async () => {
      const job = await backendJob();
      const none = await t.asUser(EDIT_RESUME, {
        jobId: job.id,
        resume: '# Ada',
        coverLetter: '',
        formAnswers: '',
      });
      expect(none.errors?.[0]?.message).toBe('Save the Apply kit reply for this job first.');

      await t.asUser(SAVE_TEXT, {
        jobId: job.id,
        text: '=== RESUME ===\n# Ada\n- Node.js\n=== COVER LETTER ===\nDear team',
      });
      const res = await t.asUser<{ editJobResume: Insights }>(EDIT_RESUME, {
        jobId: job.id,
        resume: '# Ada\n- Node.js and Kafka',
        coverLetter: ' Dear Acme team ',
        formAnswers: 'Notice period: 1 month',
      });
      expect(res.errors).toBeUndefined();
      expect(res.data!.editJobResume.jobResume).toMatchObject({
        text: '# Ada\n- Node.js and Kafka',
        coverLetter: 'Dear Acme team',
        formAnswers: 'Notice period: 1 month',
        skillsCoverage: 100,
      });

      const empty = await t.asUser(EDIT_RESUME, {
        jobId: job.id,
        resume: '  ',
        coverLetter: '',
        formAnswers: '',
      });
      expect(empty.errors?.[0]?.message).toBe('The resume is empty');
      const long = await t.asUser(EDIT_RESUME, {
        jobId: job.id,
        resume: '# Ada',
        coverLetter: 'x'.repeat(20_001),
        formAnswers: '',
      });
      expect(long.errors?.[0]?.extensions).toMatchObject({ apiCode: 'REPLY_PART_TOO_LONG' });
    });

    it('refuses empty text, other file types and unknown jobs', async () => {
      const job = await backendJob();
      const empty = await t.asUser(SAVE_TEXT, { jobId: job.id, text: ' \n ' });
      expect(empty.errors?.[0]?.message).toBe('The resume is empty');

      const image = await upload(job.id, Buffer.from('png'), 'photo.png').expect(400);
      expect(image.body).toMatchObject({
        message: 'Upload a PDF, Word (.docx), text or Markdown file',
      });

      const missing = await t.asUser(SAVE_TEXT, { jobId: 'nope', text: 'Hi' });
      expect(missing.errors?.[0]?.message).toBe('Job nope not found');
    });
  });

  describe('interview prep', () => {
    const SAVE_PREP = /* GraphQL */ `
      mutation ($jobId: ID!, $text: String!) {
        saveInterviewPrep(jobId: $jobId, text: $text) {
          interviewPrep {
            text
          }
        }
      }
    `;
    const DELETE_PREP = /* GraphQL */ `
      mutation ($jobId: ID!) {
        deleteInterviewPrep(jobId: $jobId) {
          interviewPrep {
            text
          }
        }
      }
    `;
    interface Prep {
      interviewPrep: { text: string } | null;
    }

    async function backendJob() {
      const job = await addJob({
        title: 'Backend Engineer',
        skills: ['node.js', 'kafka'],
        description: 'Event streaming with Kafka and Node.js in microservices.',
      });
      await t.prisma.profile.create({ data: { userId: 2, resumeText: 'NodeJS microservices.' } });
      return job;
    }

    it('gives a prompt built from your resume, and keeps what you paste back', async () => {
      const job = await backendJob();
      const before = await t.asUser<{ jobInsights: { interviewPrompt: string } & Prep }>(INSIGHTS, {
        jobId: job.id,
      });
      expect(before.data!.jobInsights.interviewPrep).toBeNull();
      expect(before.data!.jobInsights.interviewPrompt).toContain('Job: Backend Engineer at');
      expect(before.data!.jobInsights.interviewPrompt).toContain('NodeJS microservices.');
      expect(before.data!.jobInsights.interviewPrompt).toContain('- kafka');

      const saved = await t.asUser<{ saveInterviewPrep: Prep }>(SAVE_PREP, {
        jobId: job.id,
        text: '  1. What they care about\nKafka.  ',
      });
      expect(saved.errors).toBeUndefined();
      expect(saved.data!.saveInterviewPrep.interviewPrep!.text).toBe(
        '1. What they care about\nKafka.',
      );

      // Saving again replaces it, and it is only yours.
      await t.asUser(SAVE_PREP, { jobId: job.id, text: 'Second version' });
      expect(await t.prisma.interviewPrep.count()).toBe(1);
      const other = await t.gql<{ jobInsights: Prep }>(INSIGHTS, { jobId: job.id });
      expect(other.data!.jobInsights.interviewPrep).toBeNull();

      const deleted = await t.asUser<{ deleteInterviewPrep: Prep }>(DELETE_PREP, {
        jobId: job.id,
      });
      expect(deleted.data!.deleteInterviewPrep.interviewPrep).toBeNull();
      expect(await t.prisma.interviewPrep.count()).toBe(0);
      // Deleting again does nothing.
      expect((await t.asUser(DELETE_PREP, { jobId: job.id })).errors).toBeUndefined();
    });

    it('refuses an empty or oversized reply, and an unknown job', async () => {
      const job = await backendJob();

      const empty = await t.asUser(SAVE_PREP, { jobId: job.id, text: '   ' });
      expect(empty.errors?.[0]?.extensions).toMatchObject({ apiCode: 'INTERVIEW_PREP_EMPTY' });
      const long = await t.asUser(SAVE_PREP, { jobId: job.id, text: 'x'.repeat(30_001) });
      expect(long.errors?.[0]?.extensions).toMatchObject({
        apiCode: 'INTERVIEW_PREP_TOO_LONG',
        apiParams: { max: 30_000 },
      });
      const missing = await t.asUser(SAVE_PREP, { jobId: 'nope', text: 'Hello' });
      expect(missing.errors?.[0]?.extensions).toMatchObject({ apiCode: 'JOB_NOT_FOUND' });
    });

    it('keeps your interview date, moves the job to Interviewing and reminds you once', async () => {
      const SET_DATE = /* GraphQL */ `
        mutation ($jobId: ID!, $at: DateTime) {
          setInterviewDate(jobId: $jobId, at: $at) {
            interviewAt
          }
        }
      `;
      const job = await backendJob();
      const now = new Date('2026-11-10T09:00:00.000Z');
      const at = '2026-11-11T08:00:00.000Z';

      const set = await t.asUser<{ setInterviewDate: { interviewAt: string | null } }>(SET_DATE, {
        jobId: job.id,
        at,
      });
      expect(set.errors).toBeUndefined();
      expect(set.data!.setInterviewDate.interviewAt).toBe(at);
      const row = await t.prisma.application.findUniqueOrThrow({
        where: { userId_jobId: { userId: 2, jobId: job.id } },
      });
      expect(row.status).toBe('INTERVIEWING');

      // Within a day: one reminder in the bell, not two.
      const notifications = t.app.get(NotificationsService);
      expect(await notifications.interviewReminders(now)).toBe(1);
      expect(await notifications.interviewReminders(now)).toBe(0);
      const [note] = await t.prisma.notification.findMany({ where: { userId: 2 } });
      expect(note?.kind).toBe('INTERVIEW_SOON');
      expect(note?.data).toMatchObject({ at, jobs: [{ id: job.id, title: 'Backend Engineer' }] });

      // A new date means a new reminder; clearing it keeps the status.
      await t.asUser(SET_DATE, { jobId: job.id, at: '2026-11-11T07:00:00.000Z' });
      expect(await notifications.interviewReminders(now)).toBe(1);
      const cleared = await t.asUser<{ setInterviewDate: { interviewAt: string | null } }>(
        SET_DATE,
        { jobId: job.id, at: null },
      );
      expect(cleared.data!.setInterviewDate.interviewAt).toBeNull();
      expect(
        (
          await t.prisma.application.findUniqueOrThrow({
            where: { userId_jobId: { userId: 2, jobId: job.id } },
          })
        ).status,
      ).toBe('INTERVIEWING');
    });

    it('reminds you once when two runs overlap, and not at all for a half-saved reminder', async () => {
      const job = await backendJob();
      const now = new Date('2026-11-10T09:00:00.000Z');
      await t.prisma.application.create({
        data: {
          userId: 2,
          jobId: job.id,
          status: 'INTERVIEWING',
          interviewAt: new Date('2026-11-11T08:00:00.000Z'),
        },
      });
      const notifications = t.app.get(NotificationsService);
      const reminders = () => t.prisma.notification.count({ where: { kind: 'INTERVIEW_SOON' } });

      // The process stops after the reminder is written but before it is marked: both are undone.
      const real = t.prisma.$transaction.bind(t.prisma);
      const crash = vi.spyOn(t.prisma, '$transaction').mockImplementationOnce(((
        fn: (tx: unknown) => Promise<unknown>,
      ) =>
        real(async (tx) => {
          const broken = new Proxy(tx, {
            get: (target, key) =>
              key === 'notification'
                ? { create: () => Promise.reject(new Error('process stopped')) }
                : (target as unknown as Record<string | symbol, unknown>)[key],
          });
          return fn(broken);
        })) as never);
      expect(await notifications.interviewReminders(now)).toBe(0);
      crash.mockRestore();
      expect(await reminders()).toBe(0);
      expect(
        (
          await t.prisma.application.findUniqueOrThrow({
            where: { userId_jobId: { userId: 2, jobId: job.id } },
          })
        ).interviewRemindedAt,
      ).toBeNull();

      // Two runs at once (two processes): one reminder.
      const made = await Promise.all([
        notifications.interviewReminders(now),
        notifications.interviewReminders(now),
      ]);
      expect(made[0] + made[1]).toBe(1);
      expect(await reminders()).toBe(1);
      expect(await notifications.interviewReminders(now)).toBe(0);
    });
  });

  describe('Apply queue', () => {
    const QUEUE_FIELDS = 'jobId title company url ready';
    const QUEUE = `query { myApplyQueue { ${QUEUE_FIELDS} } }`;
    const ADD = `mutation ($ids: [ID!]!) { addToApplyQueue(jobIds: $ids) { ${QUEUE_FIELDS} } }`;
    const REMOVE = `mutation ($ids: [ID!]!) { removeFromApplyQueue(jobIds: $ids) { ${QUEUE_FIELDS} } }`;
    const STATUS = `mutation ($id: ID!, $status: ApplicationStatus!) { updateJobStatus(id: $id, status: $status) { id } }`;
    interface Item {
      jobId: string;
      title: string;
      company: string;
      url: string | null;
      ready: boolean;
    }

    it('lines up jobs, marks the ones with a Claude reply ready, and lists them for Claude in Chrome', async () => {
      const first = await addJob({ title: 'Backend Engineer', url: 'https://example.com/1' });
      const second = await addJob({ title: 'Frontend Engineer', url: 'https://example.com/2' });
      await t.prisma.profile.create({ data: { userId: 2, resumeText: 'NodeJS' } });
      await t.asUser(SAVE_TEXT, {
        jobId: second.id,
        text: '=== RESUME ===\nReact\n=== COVER LETTER ===\nDear team',
      });

      const added = await t.asUser<{ addToApplyQueue: Item[] }>(ADD, {
        ids: [first.id, second.id, 'nope'],
      });
      expect(added.errors).toBeUndefined();
      // Adding again keeps the order; unknown jobs are ignored.
      await t.asUser(ADD, { ids: [first.id] });
      const queue = (await t.asUser<{ myApplyQueue: Item[] }>(QUEUE)).data!.myApplyQueue;
      expect(queue.map((i) => [i.title, i.ready])).toEqual([
        ['Backend Engineer', false],
        ['Frontend Engineer', true],
      ]);
      // Only yours: the admin's queue is empty.
      expect((await t.gql<{ myApplyQueue: Item[] }>(QUEUE)).data!.myApplyQueue).toEqual([]);

      const page = await request(t.server)
        .get('/apply-queue')
        .set('Cookie', t.cookieFor('USER'))
        .expect(200);
      expect(page.headers['cache-control']).toBe('no-store');
      expect(page.text).toContain('APPLY QUEUE: 2 jobs');
      expect(page.text).toContain('Never click Submit');
      expect(page.text).toContain('1. Backend Engineer at Acme\n   Posting: https://example.com/1');
      expect(page.text).toContain(`/apply-kit/${second.id}`);
      expect(page.text).toContain('no cover letter or form answers saved yet');
      await request(t.server).get('/apply-queue').expect(401);
    });

    it('numbers the queue and moves a job up or down; the job list can show only queued jobs', async () => {
      const a = await addJob({ title: 'Job A' });
      const b = await addJob({ title: 'Job B' });
      const c = await addJob({ title: 'Job C' });
      await t.asUser(ADD, { ids: [a.id, b.id] });
      await t.asUser(ADD, { ids: [c.id] });
      const MOVE = `mutation ($id: ID!, $dir: QueueDirection!) { moveInApplyQueue(jobId: $id, direction: $dir) { title number } }`;
      type Moved = { moveInApplyQueue: { title: string; number: number }[] };

      const up = await t.asUser<Moved>(MOVE, { id: c.id, dir: 'UP' });
      expect(up.errors).toBeUndefined();
      expect(up.data!.moveInApplyQueue).toEqual([
        { title: 'Job A', number: 1 },
        { title: 'Job C', number: 2 },
        { title: 'Job B', number: 3 },
      ]);
      // Already first: nothing changes.
      const top = await t.asUser<Moved>(MOVE, { id: a.id, dir: 'UP' });
      expect(top.data!.moveInApplyQueue.map((i) => i.title)).toEqual(['Job A', 'Job C', 'Job B']);
      const down = await t.asUser<Moved>(MOVE, { id: a.id, dir: 'DOWN' });
      expect(down.data!.moveInApplyQueue.map((i) => i.title)).toEqual(['Job C', 'Job A', 'Job B']);
      // A removed job leaves no gap in the numbers.
      const left = await t.asUser<{ removeFromApplyQueue: { title: string; number: number }[] }>(
        `mutation ($ids: [ID!]!) { removeFromApplyQueue(jobIds: $ids) { title number } }`,
        { ids: [c.id] },
      );
      expect(left.data!.removeFromApplyQueue).toEqual([
        { title: 'Job A', number: 1 },
        { title: 'Job B', number: 2 },
      ]);
      // Not yours: refused.
      expect((await t.gql(MOVE, { id: a.id, dir: 'UP' })).errors?.[0]?.message).toBe(
        'That job is not in your Apply queue',
      );

      const page = await t.asUser<{ jobsPage: { items: { title: string }[] } }>(
        `query { jobsPage(page: 1, pageSize: 50, filter: { inApplyQueue: true }) { items { title } } }`,
      );
      expect(page.data!.jobsPage.items.map((j) => j.title).sort()).toEqual(['Job A', 'Job B']);
    });

    it('drops a job when you remove it or mark it Applied', async () => {
      const first = await addJob({ title: 'Backend Engineer' });
      const second = await addJob({ title: 'Frontend Engineer' });
      await t.asUser(ADD, { ids: [first.id, second.id] });
      const STATUSES = 'query { myApplyQueue { title applicationStatus } }';
      type Statuses = { myApplyQueue: { title: string; applicationStatus: string }[] };
      // Not tracked yet: NONE. Undo in the panel puts this status back after Applied.
      expect((await t.asUser<Statuses>(STATUSES)).data!.myApplyQueue[0]).toEqual({
        title: 'Backend Engineer',
        applicationStatus: 'NONE',
      });

      // Saving it keeps it in the queue; applying takes it out.
      await t.asUser(STATUS, { id: first.id, status: 'SAVED' });
      expect((await t.asUser<Statuses>(STATUSES)).data!.myApplyQueue[0]?.applicationStatus).toBe(
        'SAVED',
      );
      await t.asUser(STATUS, { id: second.id, status: 'APPLIED' });
      let queue = (await t.asUser<{ myApplyQueue: Item[] }>(QUEUE)).data!.myApplyQueue;
      expect(queue.map((i) => i.title)).toEqual(['Backend Engineer']);

      const removed = await t.asUser<{ removeFromApplyQueue: Item[] }>(REMOVE, { ids: [first.id] });
      queue = removed.data!.removeFromApplyQueue;
      expect(queue).toEqual([]);
    });

    it('writes the replies for the waiting jobs with one prompt, and saves each part to its job', async () => {
      const PROMPT = 'query { applyQueuePrompt { prompt jobIds waiting } }';
      const SAVE = `mutation ($text: String!) { saveApplyQueueReply(text: $text) { ${QUEUE_FIELDS} } }`;
      const first = await addJob({ title: 'Backend Engineer', description: 'Kafka and Node.js.' });
      const second = await addJob({ title: 'Frontend Engineer', description: 'React.' });
      await t.prisma.profile.create({
        data: { userId: 2, resumeText: 'NodeJS microservices.', languages: ['German A2'] },
      });
      await t.asUser(ADD, { ids: [first.id, second.id] });

      const res = await t.asUser<{
        applyQueuePrompt: { prompt: string; jobIds: string[]; waiting: number };
      }>(PROMPT);
      expect(res.errors).toBeUndefined();
      const { prompt, jobIds, waiting } = res.data!.applyQueuePrompt;
      expect(jobIds).toEqual([first.id, second.id]);
      expect(waiting).toBe(2);
      expect(prompt).toContain('for each of the 2 jobs below');
      expect(prompt).toContain(`--- JOB 2 of 2: Frontend Engineer at Acme (id ${second.id}) ---`);
      expect(prompt).toContain('- German A2');
      // Your resume goes in once, not once per job.
      expect(prompt.split('NodeJS microservices.')).toHaveLength(2);

      const reply = `Here you go.
=== JOB 1: ${first.id} ===
=== RESUME ===
Backend Engineer. Node.js and Kafka.
=== COVER LETTER ===
Dear Acme team.
=== FORM ANSWERS ===
Why Acme: streaming.
=== CHECK ===
- Related: none
**=== JOB 2: garbled ===**
=== RESUME ===
Frontend Engineer. React.
=== COVER LETTER ===
Hello Acme.`;
      const saved = await t.asUser<{ saveApplyQueueReply: Item[] }>(SAVE, { text: reply });
      expect(saved.errors).toBeUndefined();
      expect(saved.data!.saveApplyQueueReply.map((i) => i.ready)).toEqual([true, true]);
      const stored = await t.prisma.jobResume.findMany({ orderBy: { text: 'asc' } });
      expect(stored.map((r) => [r.jobId, r.text, r.coverLetter])).toEqual([
        [first.id, 'Backend Engineer. Node.js and Kafka.', 'Dear Acme team.'],
        [second.id, 'Frontend Engineer. React.', 'Hello Acme.'],
      ]);

      // Nothing left to write.
      const after = await t.asUser<{
        applyQueuePrompt: { prompt: string; jobIds: string[]; waiting: number };
      }>(PROMPT);
      expect(after.data!.applyQueuePrompt).toEqual({ prompt: '', jobIds: [], waiting: 0 });

      const wrong = await t.asUser(SAVE, { text: 'just a resume' });
      expect(wrong.errors?.[0]?.message).toMatch(/No "=== JOB 1/);
    });
  });
});
