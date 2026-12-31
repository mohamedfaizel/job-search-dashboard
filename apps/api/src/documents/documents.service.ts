import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { Prisma } from '../generated/prisma/client';
import { germanRequirement } from '../insights/german';
import { kitFileName, pdfFileName, textToPdf } from '../insights/pdf';
import { detectLanguage } from '../insights/text';
import { PrismaService } from '../prisma/prisma.service';
import { resumeFor } from '../profile/resumes';
import type {
  DocumentStyleInput,
  DocumentStyleModel,
  DocumentTemplatesModel,
  WordTemplateModel,
} from './documents.model';
import { analyseDocx, DocxTemplateError, fillDocx } from './docx-template';
import { buildDesignPrompt, DesignReplyError, parseDesign, toDesign } from './my-design';
import type { MyDesign } from './my-design';
import { cleanPdf } from './pdf-metadata';
import { DOCX_TYPE, PdfRendererClient, RenderError } from './pdf-renderer.client';
import type { ResumeDoc } from './resume-doc';
import { letterParagraphs, parseResume } from './resume-doc';
import { readResumeLook } from './resume-look';
import type {
  DocumentLook,
  FontChoice,
  LetterLayoutId,
  ResumeChoice,
  ResumeTemplateId,
} from './templates';
import {
  isFont,
  coverLetterTex,
  hexColor,
  isLetterLayout,
  isResumeChoice,
  LETTER_LAYOUTS,
  MY_DESIGN,
  MY_RESUME,
  MY_WORD_FILE,
  RESUME_TEMPLATES,
  resumeTex,
  templateFont,
  templateSizes,
  toLayout,
} from './templates';

/** The My design column as a design, or null when none is saved. */
function storedDesign(value: Prisma.JsonValue | null | undefined): MyDesign | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? toDesign(value) : null;
}

/** A file to download. */
export interface DocumentFile {
  name: string;
  type: string;
  bytes: Buffer;
  /** False when the PDF box was not running (or failed) and this is the plain PDF. */
  styled?: boolean;
}

export type DocumentKind = 'resume' | 'cover-letter';

/** Your master resume as a Word file, to use as the template. */
interface WordFile {
  language: string;
  fileName: string;
  bytes: Buffer;
  /** The text of that resume and your profile headline, to find the headline in the file. */
  text: string;
  headline: string;
}

const isDocx = (fileName: string | null, type: string | null) =>
  type === DOCX_TYPE || /\.docx$/i.test(fileName ?? '');
const isPdf = (fileName: string | null, type: string | null) =>
  type === 'application/pdf' || /\.pdf$/i.test(fileName ?? '');

/** Where "My resume" takes its look from, and the look itself when it is read from a PDF. */
interface MyResume {
  source: 'word' | 'pdf' | 'unreadable' | 'none';
  fileName: string | null;
  design: MyDesign | null;
}

/**
 * The sliders the input sets: a value left out stays as saved, null goes back to the
 * template's own, and numbers are kept inside the limits.
 */
function layoutUpdate(input: DocumentStyleInput) {
  const layout = toLayout(input);
  return {
    ...(input.fontSize !== undefined ? { fontSize: layout.fontSize } : {}),
    ...(input.margin !== undefined ? { margin: layout.margin } : {}),
    ...(input.lineSpacing !== undefined && input.lineSpacing !== null
      ? { lineSpacing: layout.lineSpacing }
      : {}),
    ...(input.compact !== undefined && input.compact !== null ? { compact: input.compact } : {}),
    ...(input.skillsStyle ? { skillsStyle: layout.skillsStyle } : {}),
    ...(input.skillsBold !== undefined && input.skillsBold !== null
      ? { skillsBold: input.skillsBold }
      : {}),
    ...(input.headingStyle ? { headingStyle: layout.headingStyle } : {}),
    ...(input.datesSide ? { datesSide: layout.datesSide } : {}),
    ...(input.bulletStyle ? { bulletStyle: layout.bulletStyle } : {}),
  };
}

/** What the PDF looks like before anything is saved. */
const DEFAULT_STYLE = {
  // My resume: the look of the master resume you uploaded (Classic until there is one).
  resumeTemplate: MY_RESUME.id,
  coverLetterLayout: 'auto',
  accentColor: '1F4E79',
  font: 'auto',
  showPhoto: false,
} as const;

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const PHOTO_TYPES: Record<string, 'jpg' | 'png'> = { 'image/jpeg': 'jpg', 'image/png': 'png' };

/** Last part of an address without the postcode: "Hauptstraße 1, 52062 Aachen" → "Aachen". */
export function cityOf(address: string): string | null {
  const parts = address
    .split(/[,\n]/)
    .map((p) => p.replace(/\b\d{4,5}\b/g, '').trim())
    .filter(Boolean)
    .filter((p) => !/^(germany|deutschland|österreich|austria|schweiz|switzerland)$/i.test(p));
  return parts[parts.length - 1] ?? null;
}

/** A short resume for the template preview, with your name in it. */
const sampleResume = (name: string) => `# ${name}
Senior Frontend Engineer
Berlin, Germany | +49 151 0000000 | you@example.com | linkedin.com/in/you

## Summary
Frontend engineer with eight years of React and TypeScript, building design systems and data-heavy dashboards that thousands of people use every day.

## Skills
- **Frontend:** React, TypeScript, Next.js, Tailwind CSS, Figma
- **Testing:** Vitest, Playwright, Storybook
- **Ways of working:** Kanban, Scrum, code review

## Experience
### Senior Frontend Engineer | Example GmbH
Berlin | 01/2021 – today
- Built a micro-frontend dashboard with Module Federation, used by 40 teams.
- Cut page load time by 35% with code splitting and caching.

### Frontend Developer | Sample AG
Hamburg | 03/2017 – 12/2020
- Shipped a design system in React used across five products.

## Education
### B.Sc. Computer Science | Example University
2012 – 2016

## Languages
- English: C1
- German: A2
`;

const SAMPLE_LETTER = `Dear hiring team,

I am applying for the Senior Frontend Engineer role. For eight years I have built React and TypeScript products, most recently a dashboard used by 40 teams.

I would bring the same care for performance and accessibility to your team.

I look forward to hearing from you.

Kind regards`;

/**
 * Turns the resume and cover letter you saved for a job into PDFs in your template. LaTeX does
 * the typesetting (in the pdf-renderer container); when that isn't running, the plain PDF is
 * sent instead, so downloads always work. Either way the PDF properties name only you.
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly renderer: PdfRendererClient,
  ) {}

  async style(userId: number): Promise<DocumentStyleModel> {
    const row = await this.prisma.documentStyle.findUnique({
      where: { userId },
      omit: { photo: true },
    });
    // My resume's look is read from your PDF when it isn't kept yet (after an upload).
    const design = storedDesign(row?.myDesign) ?? (await this.myResume(userId)).design;
    return {
      resumeTemplate: row?.resumeTemplate ?? DEFAULT_STYLE.resumeTemplate,
      coverLetterLayout: row?.coverLetterLayout ?? DEFAULT_STYLE.coverLetterLayout,
      accentColor: row?.accentColor ?? DEFAULT_STYLE.accentColor,
      font: row?.font ?? DEFAULT_STYLE.font,
      showPhoto: row?.showPhoto ?? DEFAULT_STYLE.showPhoto,
      hasPhoto: !!row?.photoType,
      myDesign: design,
      picked: !!row,
      ...toLayout(row ?? {}),
    };
  }

  /**
   * Saves Claude's reply to the design prompt as My design and makes it your default resume
   * template, so the next download already uses it.
   */
  async saveMyDesign(userId: number, reply: string): Promise<DocumentStyleModel> {
    let design: MyDesign;
    try {
      design = parseDesign(reply);
    } catch (error) {
      if (error instanceof DesignReplyError) {
        throw apiError(
          BadRequestException,
          'DESIGN_REPLY',
          'Paste Claude’s whole reply: it should be one JSON object with the design settings',
        );
      }
      throw error;
    }
    const data = { myDesign: { ...design }, resumeTemplate: MY_RESUME.id };
    await this.prisma.documentStyle.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
      select: { userId: true },
    });
    return this.style(userId);
  }

  /** Deletes My design; a default of "design" goes back to Classic. Deleting again does nothing. */
  async deleteMyDesign(userId: number): Promise<DocumentStyleModel> {
    const row = await this.prisma.documentStyle.findUnique({
      where: { userId },
      select: { resumeTemplate: true },
    });
    if (row) {
      await this.prisma.documentStyle.update({
        where: { userId },
        data: {
          myDesign: Prisma.DbNull,
          ...(row.resumeTemplate === MY_DESIGN.id || row.resumeTemplate === MY_RESUME.id
            ? { resumeTemplate: 'classic' }
            : {}),
        },
        select: { userId: true },
      });
    }
    return this.style(userId);
  }

  /** My design with a new colour, when one was sent and you have My design. */
  private async designColour(
    userId: number,
    accent: string | null | undefined,
  ): Promise<{ myDesign?: { [K in keyof MyDesign]: MyDesign[K] } }> {
    if (!accent) return {};
    const row = await this.prisma.documentStyle.findUnique({
      where: { userId },
      select: { myDesign: true },
    });
    const design = storedDesign(row?.myDesign);
    return design ? { myDesign: { ...design, accent: hexColor(accent) } } : {};
  }

  async updateStyle(userId: number, input: DocumentStyleInput): Promise<DocumentStyleModel> {
    const data = {
      resumeTemplate: input.resumeTemplate,
      coverLetterLayout: input.coverLetterLayout,
      accentColor: hexColor(input.accentColor),
      font: input.font,
      showPhoto: input.showPhoto,
      ...layoutUpdate(input),
      ...(await this.designColour(userId, input.designAccent)),
    };
    await this.prisma.documentStyle.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
      select: { userId: true },
    });
    return this.style(userId);
  }

  async templates(userId: number): Promise<DocumentTemplatesModel> {
    const [rendererAvailable, wordTemplate, mine] = await Promise.all([
      this.renderer.isReachable(),
      this.wordTemplate(userId),
      this.myResume(userId),
    ]);
    const design = mine.design;
    // My resume first: your Word file keeps its own fonts; a read look shows its own type.
    const resume =
      mine.source === 'word'
        ? { fontName: null }
        : design
          ? { ...templateSizes(MY_DESIGN.id, design), fontName: templateFont(MY_DESIGN.id, design) }
          : { ...templateSizes('classic'), fontName: templateFont('classic', null) };
    return {
      resumeTemplates: [
        { ...MY_RESUME, ...resume, available: mine.source === 'word' || !!design },
        ...RESUME_TEMPLATES.map((t) => ({
          ...t,
          ...templateSizes(t.id),
          fontName: templateFont(t.id, null),
        })),
      ],
      coverLetterLayouts: LETTER_LAYOUTS.map((l) => ({ ...l })),
      myResume: { source: mine.source, fileName: mine.fileName },
      wordTemplate,
      designPrompt: buildDesignPrompt(),
      rendererConfigured: this.renderer.isConfigured,
      rendererAvailable,
    };
  }

  /**
   * Where My resume takes its look from. A PDF master resume is read the first time it is
   * needed (after an upload the look is cleared, so the new file is read), and the look is kept.
   */
  private async myResume(userId: number): Promise<MyResume> {
    const [profile, row] = await Promise.all([
      this.prisma.profile.findUnique({
        where: { userId },
        select: { resumeFileName: true, resumeFileType: true },
      }),
      this.prisma.documentStyle.findUnique({ where: { userId }, select: { myDesign: true } }),
    ]);
    const fileName = profile?.resumeFileName ?? null;
    const type = profile?.resumeFileType ?? null;
    const design = storedDesign(row?.myDesign);
    if (fileName && isDocx(fileName, type)) return { source: 'word', fileName, design };
    if (design) return { source: 'pdf', fileName, design };
    if (!fileName || !isPdf(fileName, type)) return { source: 'none', fileName, design: null };
    const file = await this.prisma.profile.findUnique({
      where: { userId },
      select: { resumeFile: true },
    });
    const look = file?.resumeFile ? await readResumeLook(file.resumeFile) : null;
    if (!look) return { source: 'unreadable', fileName, design: null };
    await this.prisma.documentStyle.upsert({
      where: { userId },
      create: { userId, myDesign: { ...look } },
      update: { myDesign: { ...look } },
      select: { userId: true },
    });
    return { source: 'pdf', fileName, design: look };
  }

  /** Reads the look of your PDF master resume again, replacing the one kept. */
  async readResumeLookAgain(userId: number): Promise<DocumentStyleModel> {
    await this.prisma.documentStyle.updateMany({
      where: { userId },
      data: { myDesign: Prisma.DbNull },
    });
    await this.myResume(userId);
    return this.style(userId);
  }

  /** What in your Word master resume can be used as a template; null without one. */
  async wordTemplate(userId: number): Promise<WordTemplateModel | null> {
    const file = await this.wordFile(userId, null);
    if (!file) return null;
    return { language: file.language, fileName: file.fileName, ...(await analyseDocx(file.bytes)) };
  }

  /**
   * Your Word master resume for a language: the one in that language, else your main resume,
   * else any. The layout carries over to every language; the words come from Claude.
   */
  private async wordFile(userId: number, language: string | null): Promise<WordFile | null> {
    const [profile, others] = await Promise.all([
      this.prisma.profile.findUnique({
        where: { userId },
        select: {
          headline: true,
          resumeText: true,
          resumeLanguage: true,
          resumeFileName: true,
          resumeFileType: true,
          resumeFile: true,
        },
      }),
      this.prisma.languageResume.findMany({
        where: { userId, file: { not: null } },
        select: { language: true, text: true, fileName: true, fileType: true, file: true },
        orderBy: { language: 'asc' },
      }),
    ]);
    const files: WordFile[] = [];
    if (profile?.resumeFile && isDocx(profile.resumeFileName, profile.resumeFileType)) {
      files.push({
        language: profile.resumeLanguage,
        fileName: profile.resumeFileName ?? 'resume.docx',
        bytes: Buffer.from(profile.resumeFile),
        text: profile.resumeText,
        headline: profile.headline,
      });
    }
    for (const r of others) {
      if (r.file && isDocx(r.fileName, r.fileType)) {
        files.push({
          language: r.language,
          fileName: r.fileName ?? 'resume.docx',
          bytes: Buffer.from(r.file),
          text: r.text,
          headline: profile?.headline ?? '',
        });
      }
    }
    return files.find((f) => f.language === language) ?? files[0] ?? null;
  }

  /** The tailored resume in your own Word file. */
  private async fillWordFile(
    userId: number,
    resume: ResumeDoc,
    props: { title: string; author: string; language: string },
  ): Promise<Buffer> {
    const file = await this.wordFile(userId, props.language);
    if (!file) {
      throw apiError(
        BadRequestException,
        'DOCX_TEMPLATE_FIRST',
        'Upload your master resume as a Word (.docx) file on “My profile” to use it as the template',
      );
    }
    try {
      return await fillDocx(file.bytes, resume, {
        ...props,
        knownHeadlines: [file.headline, parseResume(file.text, '').headline ?? ''],
      });
    } catch (error) {
      if (error instanceof DocxTemplateError) {
        throw apiError(BadRequestException, 'DOCX_NOT_WORD', error.message);
      }
      throw error;
    }
  }

  /** The tailored resume for a job as an editable Word file, in your own Word layout. */
  async jobDocx(userId: number, jobId: string): Promise<DocumentFile> {
    const { text, language, company, me, job } = await this.jobText(userId, jobId, 'resume');
    const name = me.name.trim() || 'Resume';
    const label = language === 'de' ? 'Lebenslauf' : 'Resume';
    const resume = parseResume(text, name);
    if (!resume.contact.length) resume.contact = me.contact;
    return {
      name: kitFileName('CV', company, job.title, 'docx'),
      type: DOCX_TYPE,
      bytes: await this.fillWordFile(userId, resume, {
        title: `${name} – ${label}`,
        author: name,
        language,
      }),
    };
  }

  async savePhoto(userId: number, type: string, bytes: Buffer): Promise<DocumentStyleModel> {
    if (!PHOTO_TYPES[type])
      throw apiError(BadRequestException, 'PHOTO_TYPE', 'Upload a JPEG or PNG photo');
    if (bytes.length > MAX_PHOTO_BYTES)
      throw apiError(BadRequestException, 'PHOTO_TOO_BIG', 'The photo is over 2 MB');
    const data = { photo: new Uint8Array(bytes), photoType: type };
    await this.prisma.documentStyle.upsert({
      where: { userId },
      // A new photo is shown, unless you switch it off again.
      create: { userId, ...data, showPhoto: true },
      update: data,
      select: { userId: true },
    });
    return this.style(userId);
  }

  async deletePhoto(userId: number): Promise<DocumentStyleModel> {
    await this.prisma.documentStyle.updateMany({
      where: { userId },
      data: { photo: null, photoType: null, showPhoto: false },
    });
    return this.style(userId);
  }

  private async photoBytes(userId: number): Promise<Uint8Array | null> {
    const row = await this.prisma.documentStyle.findUnique({
      where: { userId },
      select: { photo: true },
    });
    return row?.photo ?? null;
  }

  async photo(userId: number): Promise<DocumentFile> {
    const row = await this.prisma.documentStyle.findUnique({
      where: { userId },
      select: { photo: true, photoType: true },
    });
    if (!row?.photo || !row.photoType)
      throw apiError(NotFoundException, 'PHOTO_MISSING', 'No photo uploaded');
    return {
      name: `photo.${PHOTO_TYPES[row.photoType] ?? 'jpg'}`,
      type: row.photoType,
      bytes: Buffer.from(row.photo),
    };
  }

  /**
   * The resume or cover letter saved for a job as a PDF. `template` picks another resume
   * template for this download only.
   */
  async jobPdf(
    userId: number,
    jobId: string,
    kind: DocumentKind,
    template?: string,
  ): Promise<DocumentFile> {
    const { text, language, company, me, job } = await this.jobText(userId, jobId, kind);
    return this.makePdf(userId, me, {
      kind,
      text,
      language,
      template,
      company,
      companyCity: job.city,
      jobTitle: job.title,
    });
  }

  /**
   * The text of your master resume for a job ad's language: the one in that language when you
   * have it, else your main one. Null when you have none.
   */
  private async masterResumeText(userId: number, language: string | null): Promise<string | null> {
    const [profile, others] = await Promise.all([
      this.prisma.profile.findUnique({
        where: { userId },
        select: { resumeText: true, resumeLanguage: true },
      }),
      this.prisma.languageResume.findMany({
        where: { userId },
        select: { language: true, text: true },
      }),
    ]);
    if (!profile) return null;
    return resumeFor(
      {
        language: profile.resumeLanguage,
        text: profile.resumeText,
        others: new Map(others.map((r) => [r.language, r.text])),
      },
      language,
    ).text;
  }

  /** The resume or cover letter saved for a job, and the language it is written in. */
  private async jobText(userId: number, jobId: string, kind: DocumentKind) {
    const [row, me, job] = await Promise.all([
      this.prisma.jobResume.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { text: true, coverLetter: true },
      }),
      this.me(userId),
      this.prisma.job.findUnique({
        where: { id: jobId },
        select: {
          title: true,
          city: true,
          description: true,
          language: true,
          company: { select: { name: true } },
        },
      }),
    ]);
    let text: string | null | undefined = kind === 'resume' ? row?.text : row?.coverLetter;
    const jobLanguage = job ? (job.language ?? detectLanguage(job.description)) : null;
    // A job whose master resume already fitted has no copy of its own (the kit only wrote the
    // cover letter), so the resume you send is the master one, in the ad's language if you have it.
    if (kind === 'resume' && !text?.trim()) text = await this.masterResumeText(userId, jobLanguage);
    if (!text?.trim() || !job) {
      throw kind === 'resume'
        ? apiError(NotFoundException, 'JOB_RESUME_MISSING', 'No resume saved for this job')
        : apiError(NotFoundException, 'COVER_LETTER_MISSING', 'No cover letter saved for this job');
    }
    // The language it is written in; a text too short to tell is in the job's resume language.
    const language =
      detectLanguage(text) ??
      (germanRequirement(job.description, jobLanguage).required ? 'de' : 'en');
    return { text, language, company: job.company.name, me, job };
  }

  /** A sample resume or cover letter in a template, with your name, to compare templates. */
  async preview(
    userId: number,
    kind: DocumentKind,
    overrides: { template?: string; accent?: string; font?: string; layout?: string },
  ): Promise<DocumentFile> {
    const me = await this.me(userId);
    const name = me.name || 'Your Name';
    return this.makePdf(userId, me, {
      kind,
      text: kind === 'resume' ? sampleResume(name) : `${SAMPLE_LETTER}\n${name}`,
      language: overrides.layout === 'din' ? 'de' : 'en',
      template: overrides.template,
      accent: overrides.accent,
      font: overrides.font,
      layout: overrides.layout,
      company: 'Example GmbH',
      companyCity: 'Berlin',
      jobTitle: 'Senior Frontend Engineer',
      preview: true,
    });
  }

  /**
   * A resume in the Markdown layout as a PDF in your template: the Resume builder's preview and
   * download. The file is named after you and the resume's language.
   */
  async resumePdf(userId: number, text: string, language: string): Promise<DocumentFile> {
    const me = await this.me(userId);
    return this.makePdf(userId, me, {
      kind: 'resume',
      text,
      language,
      company: language.toUpperCase(),
      companyCity: null,
      jobTitle: '',
    });
  }

  /**
   * Your cover letter template as a PDF: {company} and {job} stay as they are, and the letter
   * head shows them too, so you see where the job's details will go.
   */
  async letterTemplatePdf(userId: number, text: string, language: string): Promise<DocumentFile> {
    const me = await this.me(userId);
    return this.makePdf(userId, me, {
      kind: 'cover-letter',
      text,
      language,
      company: '{company}',
      companyCity: null,
      jobTitle: '{job}',
    });
  }

  /** Your name and the contact details a resume header and a letter need. */
  private async me(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        profile: {
          select: {
            phone: true,
            address: true,
            linkedinUrl: true,
            githubUrl: true,
            websiteUrl: true,
          },
        },
      },
    });
    const p = user.profile;
    return {
      name: user.name,
      address: p?.address ?? '',
      contact: [p?.address, p?.phone, user.email, p?.linkedinUrl, p?.githubUrl, p?.websiteUrl]
        .map((c) => (c ?? '').trim())
        .filter(Boolean),
    };
  }

  private async makePdf(
    userId: number,
    me: { name: string; address: string; contact: string[] },
    doc: {
      kind: DocumentKind;
      text: string;
      language: string;
      template?: string | undefined;
      accent?: string | undefined;
      font?: string | undefined;
      layout?: string | undefined;
      company: string;
      companyCity: string | null;
      jobTitle: string;
      preview?: boolean;
    },
  ): Promise<DocumentFile> {
    const german = doc.language === 'de';
    const label =
      doc.kind === 'resume'
        ? german
          ? 'Lebenslauf'
          : 'Resume'
        : german
          ? 'Anschreiben'
          : 'Cover letter';
    const name = me.name.trim() || 'Resume';
    // A preview is named after its template; the real file after the job (CV_Acme_Developer.pdf).
    const fileName = doc.preview
      ? pdfFileName(me.name, label.replace(/\s+/g, '-'), doc.template ?? 'Preview')
      : kitFileName(doc.kind === 'resume' ? 'CV' : 'CL', doc.company, doc.jobTitle);
    const props = { title: `${name} – ${label}`, author: name, language: doc.language };

    // The photo (up to 2 MB) is read below, only when the resume shows it.
    const style = await this.prisma.documentStyle.findUnique({
      where: { userId },
      omit: { photo: true },
    });
    let choice = (
      doc.template && isResumeChoice(doc.template)
        ? doc.template
        : (style?.resumeTemplate ?? DEFAULT_STYLE.resumeTemplate)
    ) as ResumeChoice;
    // My resume is your Word file, or the look read from your PDF, or Classic without either.
    let design = storedDesign(style?.myDesign);
    if (choice === MY_RESUME.id) {
      const mine = await this.myResume(userId);
      design = mine.design;
      choice = mine.source === 'word' ? MY_WORD_FILE.id : design ? MY_DESIGN.id : 'classic';
    }
    // Your Word file sets the resume's look; the cover letter then uses Classic. My design
    // without a saved design falls back to Classic too.
    const template: ResumeTemplateId | typeof MY_DESIGN.id =
      choice === MY_WORD_FILE.id || (choice === MY_DESIGN.id && !design) ? 'classic' : choice;
    const photoType = style?.showPhoto && style.photoType ? PHOTO_TYPES[style.photoType] : null;
    const ownColour = template === MY_DESIGN.id && design ? design.accent : null;
    const look: DocumentLook = {
      template,
      design,
      // My design keeps its own colour; the colour setting is for the built-in templates.
      accent: hexColor(ownColour ?? doc.accent ?? style?.accentColor ?? DEFAULT_STYLE.accentColor),
      font: doc.font && isFont(doc.font) ? doc.font : ((style?.font ?? 'auto') as FontChoice),
      photo: photoType ? `photo.${photoType}` : null,
      language: doc.language,
      // Samples show the template itself; your resume uses your sliders.
      layout: doc.preview || !style ? null : toLayout(style),
    };

    let pdf: Uint8Array | null = null;
    if (await this.renderer.isReachable()) {
      try {
        if (doc.kind === 'resume') {
          const resume = parseResume(doc.text, name);
          if (!resume.contact.length) resume.contact = me.contact;
          if (choice === MY_WORD_FILE.id) {
            try {
              pdf = await this.renderer.convert(await this.fillWordFile(userId, resume, props));
            } catch (error) {
              // No usable Word file (any more), or LibreOffice failed: Classic instead.
              this.logger.warn(`Word template failed, using Classic: ${String(error)}`);
            }
          }
          const photo = look.photo ? await this.photoBytes(userId) : null;
          const files: Record<string, Buffer> =
            look.photo && photo ? { [look.photo]: Buffer.from(photo) } : {};
          pdf ??= await this.renderer.render(resumeTex(resume, look), files);
        } else {
          const chosen = (
            doc.layout && isLetterLayout(doc.layout)
              ? doc.layout
              : (style?.coverLetterLayout ?? 'auto')
          ) as LetterLayoutId;
          const layout = chosen === 'auto' ? (german ? 'din' : 'modern') : chosen;
          const tex = coverLetterTex(
            {
              name,
              contact: me.contact.slice(0, 3),
              city: cityOf(me.address),
              company: doc.company,
              companyCity: doc.companyCity,
              jobTitle: doc.jobTitle,
              paragraphs: letterParagraphs(doc.text),
              date: new Date(),
            },
            look,
            layout,
          );
          pdf = await this.renderer.render(tex);
        }
      } catch (error) {
        // A reply LaTeX can't typeset still downloads, as the plain PDF.
        const detail = error instanceof RenderError ? error.log : String(error);
        this.logger.warn(`Template PDF failed, sending the plain one: ${detail.slice(-400)}`);
      }
    }
    const styled = pdf !== null;
    pdf ??= await textToPdf(doc.text, props.title);
    return {
      name: fileName,
      type: 'application/pdf',
      bytes: Buffer.from(await cleanPdf(pdf, props)),
      styled,
    };
  }
}
