import JSZip from 'jszip';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { queueZipName, uniqueName } from '../src/insights/job-resume.controller';
import { makeDocx } from './docx-fixture';
import type { TestApp } from './helpers';
import { createTestApp, listAllJobsFor, resetDatabase, seedTestUsers } from './helpers';

const RENDERER = 'http://pdf-renderer.test';
const CREATE_JOB = `mutation ($input: CreateJobInput!) { createJob(input: $input) { id } }`;
const SAVE_TEXT = `mutation ($jobId: ID!, $text: String!) { saveJobResumeText(jobId: $jobId, text: $text) { jobId } }`;
const STYLE_FIELDS = 'resumeTemplate coverLetterLayout accentColor font showPhoto hasPhoto picked';
const STYLE = `query { documentStyle { ${STYLE_FIELDS} } }`;
const UPDATE = `mutation ($input: DocumentStyleInput!) { updateDocumentStyle(input: $input) { ${STYLE_FIELDS} } }`;
const TEMPLATES = `query { documentTemplates { resumeTemplates { id name } coverLetterLayouts { id } wordTemplate { fileName usable sections warnings } rendererConfigured rendererAvailable } }`;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const REPLY = `=== RESUME ===
# User Example
Frontend Engineer
Berlin | user@example.com

## Experience
### Frontend Engineer | Acme
Berlin | 01/2020 – today
- Built things.
=== COVER LETTER ===
Sehr geehrte Damen und Herren,

ich bewerbe mich mit großer Freude bei Ihnen, weil ich seit Jahren mit React arbeite und die Arbeit an Ihrer Plattform sehr spannend finde.

Mit freundlichen Grüßen
User Example
=== FORM ANSWERS ===
Why Acme: the product.`;

// Fake pdf-renderer: remembers each .tex it got and answers with a PDF stamped by "xdvipdfmx",
// like the real one, so the test can see the API cleans that off.
let rendered: { tex: string; files: string[] }[];
let converted: Buffer[];
let renderFails = false;
const server = setupServer(
  http.get(`${RENDERER}/health`, () => HttpResponse.json({ ok: true })),
  http.post(`${RENDERER}/render`, async ({ request: req }) => {
    const body = (await req.json()) as { tex: string; files: Record<string, string> };
    rendered.push({ tex: body.tex, files: Object.keys(body.files) });
    if (renderFails) return HttpResponse.json({ message: 'LaTeX failed' }, { status: 422 });
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.setCreator('LaTeX with hyperref');
    doc.setProducer('xdvipdfmx (20240305)');
    return new HttpResponse(await doc.save(), { headers: { 'Content-Type': 'application/pdf' } });
  }),
  http.post(`${RENDERER}/convert`, async ({ request: req }) => {
    converted.push(Buffer.from(await req.arrayBuffer()));
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.setProducer('LibreOffice 24.2');
    return new HttpResponse(await doc.save(), { headers: { 'Content-Type': 'application/pdf' } });
  }),
);

/** 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const binary = (req: request.Test) =>
  req.buffer(true).parse((r, done) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => {
      done(null, Buffer.concat(chunks));
    });
  });

describe('resume and cover letter templates', () => {
  let t: TestApp;
  let jobId: string;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    t = await createTestApp({ PDF_RENDERER_URL: RENDERER });
  });
  afterAll(async () => {
    server.close();
    await t.app.close();
  });
  beforeEach(async () => {
    rendered = [];
    converted = [];
    renderFails = false;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    const job = await t.gql<{ createJob: { id: string } }>(CREATE_JOB, {
      input: {
        title: 'Frontend Entwickler',
        companyName: 'Acme GmbH',
        city: 'Hamburg',
        description: 'Wir suchen einen Frontend Entwickler.',
      },
    });
    jobId = job.data!.createJob.id;
    await listAllJobsFor(t.prisma, 2);
    const saved = await t.asUser(SAVE_TEXT, { jobId, text: REPLY });
    expect(saved.errors).toBeUndefined();
  });

  const pdf = (path: string, role: 'USER' | 'ADMIN' = 'USER') =>
    binary(request(t.server).get(path).set('Cookie', t.cookieFor(role)));

  it('starts with the defaults, saves your choices and keeps them to you', async () => {
    const start = await t.asUser<{ documentStyle: Record<string, unknown> }>(STYLE);
    expect(start.data!.documentStyle).toEqual({
      resumeTemplate: 'resume',
      coverLetterLayout: 'auto',
      accentColor: '1F4E79',
      font: 'auto',
      showPhoto: false,
      hasPhoto: false,
      picked: false,
    });
    const input = {
      resumeTemplate: 'modern',
      coverLetterLayout: 'din',
      accentColor: '#0e7c66',
      font: 'roboto',
      showPhoto: false,
    };
    const saved = await t.asUser<{ updateDocumentStyle: Record<string, unknown> }>(UPDATE, {
      input,
    });
    // Saving once is picking your design: the set-up check item is done.
    expect(saved.data!.updateDocumentStyle).toMatchObject({
      resumeTemplate: 'modern',
      accentColor: '0E7C66',
      font: 'roboto',
      picked: true,
    });
    const admin = await t.gql<{ documentStyle: { resumeTemplate: string } }>(STYLE);
    expect(admin.data!.documentStyle.resumeTemplate).toBe('resume');

    const bad = await t.asUser(UPDATE, { input: { ...input, accentColor: 'red' } });
    expect(bad.errors?.[0]?.message).toContain('six hex digits');
    const badTemplate = await t.asUser(UPDATE, { input: { ...input, resumeTemplate: 'x' } });
    expect(badTemplate.errors?.[0]?.message).toContain('Pick a resume template');
  });

  it('saves the Look tab sliders, uses them for your resume and not for samples', async () => {
    const LAYOUT = `mutation ($input: DocumentStyleInput!) { updateDocumentStyle(input: $input) { fontSize margin lineSpacing compact } }`;
    const base = {
      resumeTemplate: 'classic',
      coverLetterLayout: 'auto',
      accentColor: '1F4E79',
      font: 'auto',
      showPhoto: false,
    };
    const saved = await t.asUser<{ updateDocumentStyle: Record<string, unknown> }>(LAYOUT, {
      input: { ...base, fontSize: 10.5, margin: 15, lineSpacing: 1.15, compact: true },
    });
    expect(saved.data!.updateDocumentStyle).toEqual({
      fontSize: 10.5,
      margin: 15,
      lineSpacing: 1.15,
      compact: true,
    });
    // Left out: kept. Null: back to the template's own.
    const kept = await t.asUser<{ updateDocumentStyle: Record<string, unknown> }>(LAYOUT, {
      input: { ...base, margin: null },
    });
    expect(kept.data!.updateDocumentStyle).toEqual({
      fontSize: 10.5,
      margin: null,
      lineSpacing: 1.15,
      compact: true,
    });
    const tooSmall = await t.asUser(LAYOUT, { input: { ...base, fontSize: 6 } });
    expect(tooSmall.errors).toBeDefined();

    await pdf(`/job-resume/${jobId}/resume.pdf`);
    const resume = rendered.at(-1)!.tex;
    expect(resume).toContain('\\fontsize{10.5}{12.6}');
    expect(resume).toContain('\\linespread{1.15}');
    expect(resume).toContain('itemsep=0pt');

    await pdf('/documents/preview/resume.pdf?template=classic');
    expect(rendered.at(-1)!.tex).not.toContain('\\linespread');

    const templates = await t.asUser<{
      documentTemplates: { resumeTemplates: { id: string; fontSize: number; margin: number }[] };
    }>('query { documentTemplates { resumeTemplates { id fontSize margin } } }');
    // My resume comes first; without a resume file it has Classic's sizes.
    expect(templates.data!.documentTemplates.resumeTemplates.slice(0, 2)).toEqual([
      { id: 'resume', fontSize: 11, margin: 20 },
      { id: 'classic', fontSize: 11, margin: 20 },
    ]);
  });

  it('lists the templates and says the renderer is running', async () => {
    const res = await t.asUser<{
      documentTemplates: { resumeTemplates: { id: string }[]; rendererAvailable: boolean };
    }>(TEMPLATES);
    expect(res.data!.documentTemplates.resumeTemplates.map((r) => r.id)).toEqual([
      'resume',
      'classic',
      'modern',
      'compact',
      'sharp',
      'bold',
      'executive',
      'leadership',
      'jake',
      'ats',
    ]);
    expect(res.data!.documentTemplates.rendererAvailable).toBe(true);
  });

  it('typesets the resume in your template, with clean PDF properties', async () => {
    await t.asUser(UPDATE, {
      input: {
        resumeTemplate: 'modern',
        coverLetterLayout: 'auto',
        accentColor: '#0e7c66',
        font: 'auto',
        showPhoto: false,
      },
    });
    const res = await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(res.headers['content-disposition']).toContain('CV_Acme_');
    expect(rendered[0]?.tex).toContain('\\definecolor{accent}{HTML}{0E7C66}');
    expect(rendered[0]?.tex).toContain(
      '\\textbf{Frontend Engineer} {\\color{muted}\\textbar} Acme',
    );

    const doc = await PDFDocument.load(res.body as Buffer, { updateMetadata: false });
    expect(doc.getTitle()).toBe('User – Resume');
    expect(doc.getAuthor()).toBe('User');
    expect(doc.getCreator()).toBeUndefined();
    expect(doc.getProducer()).toBeUndefined();

    // Another template for this download only.
    await pdf(`/job-resume/${jobId}/resume.pdf?template=compact`).expect(200);
    expect(rendered[1]?.tex).toContain('{\\color{accent}\\bfseries Experience}');
    // Not yours: no file.
    await pdf(`/job-resume/${jobId}/resume.pdf`, 'ADMIN').expect(404);
  });

  it('sends your master resume when the job has no resume of its own', async () => {
    // A kit that kept the master resume only wrote the cover letter.
    await t.prisma.jobResume.update({
      where: { userId_jobId: { userId: 2, jobId } },
      data: { text: '' },
    });
    // No master resume either: nothing to send.
    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(404);

    // A profile with an empty master resume is the same: nothing to send.
    await t.prisma.profile.create({ data: { userId: 2 } });
    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(404);

    await t.prisma.profile.update({
      where: { userId: 2 },
      data: { resumeText: '# Ada Lovelace\n\n## Skills\n- React' },
    });
    const res = await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(rendered.at(-1)?.tex).toContain('Ada Lovelace');
  });

  it('writes a German cover letter as a DIN 5008 letter', async () => {
    await t.prisma.profile.create({
      data: { userId: 2, address: 'Hauptstraße 1, 52062 Aachen', phone: '+49 151 0000000' },
    });
    const res = await pdf(`/job-resume/${jobId}/cover-letter.pdf`).expect(200);
    expect(res.headers['content-disposition']).toContain('CL_Acme.pdf');
    const tex = rendered[0]?.tex ?? '';
    expect(tex).toContain('\\begin{textblock}{85}(25,48)');
    expect(tex).toContain('Acme GmbH\\\\\nHamburg');
    expect(tex).toContain('\\textbf{Bewerbung als Frontend Entwickler}');
    expect(tex).toMatch(/Aachen, \d\d\.\d\d\.\d{4}/);
    const doc = await PDFDocument.load(res.body as Buffer, { updateMetadata: false });
    expect(doc.getTitle()).toBe('User – Anschreiben');
  });

  it('adds your photo when you switch it on, and removes it again', async () => {
    const upload = await request(t.server)
      .post('/documents/photo')
      .set('Cookie', t.cookieFor('USER'))
      .attach('file', PNG, { filename: 'me.png', contentType: 'image/png' })
      .expect(201);
    expect(upload.body).toMatchObject({ hasPhoto: true, showPhoto: true });
    const photo = await pdf('/documents/photo').expect(200);
    expect(photo.headers['content-type']).toBe('image/png');

    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(rendered[0]?.files).toEqual(['photo.png']);
    expect(rendered[0]?.tex).toContain('{photo.png}');

    const gif = await request(t.server)
      .post('/documents/photo')
      .set('Cookie', t.cookieFor('USER'))
      .attach('file', Buffer.from('GIF89a'), { filename: 'me.gif', contentType: 'image/gif' });
    expect(gif.status).toBe(400);

    await request(t.server)
      .delete('/documents/photo')
      .set('Cookie', t.cookieFor('USER'))
      .expect(200);
    await pdf('/documents/photo').expect(404);
  });

  it('sends the plain PDF when LaTeX fails, so the download still works', async () => {
    renderFails = true;
    const res = await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(rendered).toHaveLength(1);
    const doc = await PDFDocument.load(res.body as Buffer, { updateMetadata: false });
    expect(doc.getTitle()).toBe('User – Resume');
    expect(doc.getProducer()).toBeUndefined();
  });

  it('fills your own Word resume, as Word and as PDF', async () => {
    const MINE = `query { documentTemplates { resumeTemplates { id available fontName } myResume { source fileName } } }`;
    type Mine = {
      documentTemplates: {
        resumeTemplates: { id: string; available: boolean; fontName: string | null }[];
        myResume: { source: string; fileName: string | null };
      };
    };
    // No Word master resume yet: My resume has nothing to copy, and no Word download.
    const before = await t.asUser<{
      documentTemplates: { resumeTemplates: { id: string }[]; wordTemplate: unknown };
    }>(TEMPLATES);
    expect(before.data!.documentTemplates.wordTemplate).toBeNull();
    expect(before.data!.documentTemplates.resumeTemplates.map((r) => r.id)).not.toContain('mine');
    const empty = await t.asUser<Mine>(MINE);
    expect(empty.data!.documentTemplates.myResume).toEqual({ source: 'none', fileName: null });
    expect(empty.data!.documentTemplates.resumeTemplates[0]).toEqual({
      id: 'resume',
      available: false,
      fontName: 'Pagella',
    });
    // Without a file My resume is Classic.
    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(rendered.at(-1)?.tex).toContain('TeX Gyre Pagella');
    rendered.length = 0;
    await pdf(`/job-resume/${jobId}/resume.docx`).expect(400);

    await request(t.server)
      .post('/profile/resume')
      .set('Cookie', t.cookieFor('USER'))
      .attach('file', await makeDocx(), { filename: 'Ada-CV.docx', contentType: DOCX })
      .expect(201);
    const after = await t.asUser<{
      documentTemplates: {
        resumeTemplates: { id: string }[];
        wordTemplate: { fileName: string; usable: boolean; sections: string[] };
      };
    }>(TEMPLATES);
    expect(after.data!.documentTemplates.wordTemplate).toMatchObject({
      fileName: 'Ada-CV.docx',
      usable: true,
      sections: ['PROFILE', 'EXPERIENCE', 'SKILLS'],
    });
    // Your Word file is My resume now, with its own fonts.
    const word1 = await t.asUser<Mine>(MINE);
    expect(word1.data!.documentTemplates.myResume).toEqual({
      source: 'word',
      fileName: 'Ada-CV.docx',
    });
    expect(word1.data!.documentTemplates.resumeTemplates[0]).toEqual({
      id: 'resume',
      available: true,
      fontName: null,
    });
    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(converted).toHaveLength(1);
    expect(rendered).toHaveLength(0);
    converted.length = 0;

    const word = await pdf(`/job-resume/${jobId}/resume.docx`).expect(200);
    expect(word.headers['content-type']).toBe(DOCX);
    expect(word.headers['content-disposition']).toContain('CV_Acme_');
    const xml =
      (await JSZip.loadAsync(word.body as Buffer).then((z) =>
        z.file('word/document.xml')?.async('string'),
      )) ?? '';
    expect(xml).toContain('Ada Lovelace'); // your own header
    expect(xml).toContain('Built things.'); // the tailored words
    expect(xml).not.toContain('Built a dashboard used by 40 teams.'); // not your old ones

    // As PDF: the Word file goes through LibreOffice, and the PDF properties are cleaned.
    const res = await pdf(`/job-resume/${jobId}/resume.pdf?template=mine`).expect(200);
    expect(converted).toHaveLength(1);
    expect(rendered).toHaveLength(0);
    const doc = await PDFDocument.load(res.body as Buffer, { updateMetadata: false });
    expect(doc.getTitle()).toBe('User – Resume');
    expect(doc.getProducer()).toBeUndefined();

    // "mine" can be saved as your choice now.
    const saved = await t.asUser(UPDATE, {
      input: {
        resumeTemplate: 'mine',
        coverLetterLayout: 'auto',
        accentColor: '1F4E79',
        font: 'auto',
        showPhoto: false,
      },
    });
    expect(saved.errors).toBeUndefined();
  });

  it("makes My design from Claude's reply, typesets with it and deletes it", async () => {
    const SAVE_DESIGN = `mutation ($reply: String!) { saveMyDesign(reply: $reply) { resumeTemplate myDesign { font accent align headingCase twoColumns } } }`;
    const DELETE_DESIGN = `mutation { deleteMyDesign { resumeTemplate myDesign { font } } }`;
    const LIST = `query { documentTemplates { resumeTemplates { id } designPrompt } }`;

    const before = await t.asUser<{
      documentTemplates: { resumeTemplates: { id: string }[]; designPrompt: string };
    }>(LIST);
    expect(before.data!.documentTemplates.designPrompt).toContain('I attached my resume');
    expect(before.data!.documentTemplates.resumeTemplates.map((r) => r.id)).not.toContain('design');

    const bad = await t.asUser(SAVE_DESIGN, { reply: 'Sorry, I cannot see a file.' });
    expect(bad.errors?.[0]?.message).toBeTruthy();

    const saved = await t.asUser<{
      saveMyDesign: { resumeTemplate: string; myDesign: Record<string, unknown> };
    }>(SAVE_DESIGN, {
      reply:
        'Here it is:\n```json\n{"font":"serif","accent":"#1e3a5f","align":"center","headingCase":"upper","twoColumns":true,"x":"\\\\input{/etc/passwd}"}\n```',
    });
    expect(saved.errors).toBeUndefined();
    expect(saved.data!.saveMyDesign).toEqual({
      resumeTemplate: 'resume',
      myDesign: {
        font: 'serif',
        accent: '1E3A5F',
        align: 'centre',
        headingCase: 'upper',
        twoColumns: true,
      },
    });

    const after = await t.asUser<{ documentTemplates: { resumeTemplates: { id: string }[] } }>(
      LIST,
    );
    expect(after.data!.documentTemplates.resumeTemplates[0]?.id).toBe('resume');

    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(rendered[0]?.tex).toContain('\\definecolor{accent}{HTML}{1E3A5F}');
    expect(rendered[0]?.tex).toContain('TeX Gyre Pagella');
    expect(rendered[0]?.tex).not.toContain('passwd');

    // The Look tab: My design starts the sliders at its own size, and the colour buttons
    // change My design's colour (the built-in templates keep theirs).
    const sizes = await t.asUser<{
      documentTemplates: { resumeTemplates: { id: string; fontSize: number; margin: number }[] };
    }>(`query { documentTemplates { resumeTemplates { id fontSize margin } } }`);
    expect(sizes.data!.documentTemplates.resumeTemplates[0]).toEqual({
      id: 'resume',
      fontSize: 11,
      margin: 19,
    });
    const recoloured = await t.asUser<{
      updateDocumentStyle: { accentColor: string; myDesign: { accent: string } };
    }>(
      `mutation ($input: DocumentStyleInput!) { updateDocumentStyle(input: $input) { accentColor myDesign { accent } } }`,
      {
        input: {
          resumeTemplate: 'resume',
          coverLetterLayout: 'auto',
          accentColor: '#1F4E79',
          designAccent: '#8b1e3f',
          font: 'auto',
          showPhoto: false,
        },
      },
    );
    expect(recoloured.errors).toBeUndefined();
    expect(recoloured.data!.updateDocumentStyle).toEqual({
      accentColor: '1F4E79',
      myDesign: { accent: '8B1E3F' },
    });
    rendered.length = 0;
    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(rendered[0]?.tex).toContain('\\definecolor{accent}{HTML}{8B1E3F}');

    const deleted = await t.asUser<{
      deleteMyDesign: { resumeTemplate: string; myDesign: unknown };
    }>(DELETE_DESIGN);
    expect(deleted.data!.deleteMyDesign).toEqual({ resumeTemplate: 'classic', myDesign: null });
  });

  it('reads the look of your PDF resume for My resume, and again after a new upload', async () => {
    const MINE = `query { documentTemplates { resumeTemplates { id available fontName } myResume { source fileName } } }`;
    const LOOK = `query { documentStyle { myDesign { font accent align headingCase fontName fontId } } }`;
    const upload = (bytes: Uint8Array, name: string) =>
      request(t.server)
        .post('/profile/resume')
        .set('Cookie', t.cookieFor('USER'))
        .attach('file', Buffer.from(bytes), { filename: name, contentType: 'application/pdf' });

    // A resume in navy Times, centred, with capital headings.
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const navy = rgb(0x1f / 255, 0x3a / 255, 0x68 / 255);
    page.drawText('Ada Lovelace', { x: 230, y: 790, size: 26, font: bold, color: navy });
    let y = 740;
    for (const section of ['SUMMARY', 'EXPERIENCE', 'SKILLS']) {
      page.drawText(section, { x: 50, y, size: 13, font: bold, color: navy });
      page.drawText('Analytical engineer who wrote the first program.', {
        x: 50,
        y: y - 20,
        size: 11,
        font,
      });
      page.drawText('01/1842 – 12/1843', { x: 50, y: y - 34, size: 11, font });
      y -= 70;
    }
    await upload(await doc.save(), 'Ada.pdf').expect(201);

    const read = await t.asUser<{
      documentTemplates: {
        resumeTemplates: { id: string; available: boolean; fontName: string }[];
        myResume: { source: string; fileName: string };
      };
    }>(MINE);
    expect(read.data!.documentTemplates.myResume).toEqual({ source: 'pdf', fileName: 'Ada.pdf' });
    expect(read.data!.documentTemplates.resumeTemplates[0]).toEqual({
      id: 'resume',
      available: true,
      fontName: 'Pagella',
    });
    const look = await t.asUser<{ documentStyle: { myDesign: Record<string, unknown> } }>(LOOK);
    expect(look.data!.documentStyle.myDesign).toEqual({
      font: 'serif',
      accent: '1F3A68',
      align: 'centre',
      headingCase: 'upper',
      fontName: 'Times',
      fontId: null,
    });

    // My resume is the default, so the download uses that look.
    await pdf(`/job-resume/${jobId}/resume.pdf`).expect(200);
    expect(rendered.at(-1)?.tex).toContain('\\definecolor{accent}{HTML}{1F3A68}');
    expect(rendered.at(-1)?.tex).toContain('TeX Gyre Pagella');

    // A scanned resume with one line of text: too little to read a look from.
    const scan = await PDFDocument.create();
    scan.addPage().drawText('Ada Lovelace, engineer, London, ada@example.com', {
      x: 50,
      y: 700,
      size: 11,
      font: await scan.embedFont(StandardFonts.Helvetica),
    });
    await upload(await scan.save(), 'Scan.pdf').expect(201);
    const none = await t.asUser<{
      documentTemplates: {
        resumeTemplates: { available: boolean }[];
        myResume: { source: string };
      };
    }>(MINE);
    expect(none.data!.documentTemplates.myResume.source).toBe('unreadable');
    expect(none.data!.documentTemplates.resumeTemplates[0]?.available).toBe(false);

    // Read again: the kept look is replaced from the file (still nothing to read here).
    const again = await t.asUser<{ readResumeLook: { myDesign: unknown } }>(
      'mutation { readResumeLook { myDesign { font } } }',
    );
    expect(again.errors).toBeUndefined();
    expect(again.data!.readResumeLook.myDesign).toBeNull();
  });

  it('checks the finished PDF the way an ATS reads it', async () => {
    const CHECK = `query ($jobId: ID!, $template: String) { resumePdfCheck(jobId: $jobId, template: $template) { template items { code ok detail } } }`;
    // The plain PDF (LaTeX failed) has a real text layer to read.
    renderFails = true;
    const res = await t.asUser<{
      resumePdfCheck: { template: string; items: { code: string; ok: boolean; detail: string }[] };
    }>(CHECK, { jobId, template: 'compact' });
    expect(res.errors).toBeUndefined();
    expect(res.data!.resumePdfCheck.template).toBe('compact');
    const items = Object.fromEntries(res.data!.resumePdfCheck.items.map((i) => [i.code, i]));
    expect(items['PAGES']).toEqual({ code: 'PAGES', ok: true, detail: '1/2' });
    expect(items['DATES']?.ok).toBe(true);
    expect(items['CHARACTERS']?.ok).toBe(true);
    // A short test resume: too few words for an ATS to trust.
    expect(items['TEXT']?.ok).toBe(false);
    expect(rendered[0]?.tex).toBeTruthy();

    const none = await t.gql(CHECK, { jobId });
    expect(none.errors?.[0]?.message).toContain('No resume saved');
  });

  it('packs the Apply queue into one ZIP with no folders', async () => {
    const empty = await request(t.server)
      .get('/job-resume/queue.zip')
      .set('Cookie', t.cookieFor('USER'))
      .expect(400);
    expect(empty.body).toMatchObject({ code: 'QUEUE_NO_KITS' });

    await t.prisma.applyQueueItem.create({ data: { userId: 2, jobId, position: 1 } });
    const res = await pdf('/job-resume/queue.zip').expect(200);
    expect(res.headers['content-disposition']).toMatch(/AQ-[A-Z][a-z]{2}-\d{2}\.zip/);
    const zip = await JSZip.loadAsync(res.body as Buffer);
    const files = Object.keys(zip.files).filter((name) => !zip.files[name]?.dir);
    expect(files).toHaveLength(2);
    expect(files.sort()).toEqual(['CL_Acme.pdf', 'CV_Acme_Frontend_Entwickler.pdf']);

    // A file that can't be made is left out; the other one still arrives.
    await t.prisma.jobResume.updateMany({ where: { jobId }, data: { coverLetter: '' } });
    const partial = await pdf('/job-resume/queue.zip').expect(200);
    const again = await JSZip.loadAsync(partial.body as Buffer);
    expect(Object.values(again.files).filter((f) => !f.dir)).toHaveLength(1);
  });

  it('names the ZIP after the day, and never lets two files share a name', () => {
    expect(queueZipName(new Date('2026-12-20T23:30:00Z'))).toBe('AQ-Dec-21.zip');
    const used = new Set<string>();
    expect(
      ['CL_Winna.pdf', 'CL_Winna.pdf', 'cl_winna.pdf', 'README'].map((n) => uniqueName(n, used)),
    ).toEqual(['CL_Winna.pdf', 'CL_Winna_2.pdf', 'cl_winna_3.pdf', 'README']);
  });

  it('shows a sample in any template, to compare them', async () => {
    const res = await pdf('/documents/preview/resume.pdf?template=compact&accent=AA3300').expect(
      200,
    );
    expect(res.headers['content-disposition']).toMatch(/^inline;/);
    expect(rendered[0]?.tex).toContain('\\definecolor{accent}{HTML}{AA3300}');
    expect(rendered[0]?.tex).toContain('User');
    await pdf('/documents/preview/cover-letter.pdf?layout=din').expect(200);
    expect(rendered[1]?.tex).toContain('textblock');
  });
});
