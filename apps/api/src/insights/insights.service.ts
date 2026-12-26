import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { centsIn, currencyFor, type Currency } from '../api-keys/ai-cost';
import { CalendarService } from '../calendar/calendar.service';
import { apiError } from '../common/api-error';
import { DocumentsService } from '../documents/documents.service';
import { parseResume } from '../documents/resume-doc';
import { ApplicationStatus, JobMatchStatus } from '../generated/prisma/enums';
import { listedFor } from '../jobs/listed-for';
import { PrismaService } from '../prisma/prisma.service';
import { customFieldsOf } from '../profile/custom-fields';
import { capLanguageLevels } from '../profile/resume-review';
import { cleanResume, tidy } from '../profile/resume-text';
import type { MasterResumes } from '../profile/resumes';
import { resumeFor } from '../profile/resumes';
import { jobStories, pickStories, storyText } from '../stories/story-prompt';
import { buildApplyKit } from './apply-kit';
import type { ApplyQueueItemModel, ApplyQueuePromptModel } from './apply-queue';
import { buildQueuePage } from './apply-queue';
import { CorpusService } from './corpus.service';
import type { FactCheckInput } from './fact-check';
import { addedSkills, factCheck, removeSkillItems } from './fact-check';
import { germanRequirement } from './german';
import type {
  JobInsightsModel,
  JobResumeModel,
  PdfCheckModel,
  RemovedTermModel,
  TermCheckModel,
} from './insights.model';
import { buildInterviewPrompt, buildMockInterviewPrompt } from './interview-prompt';
import { checkPdf, readPdf } from './pdf-check';
import type { KitParts, PromptInput } from './prompt';
import {
  achievementLines,
  DEFAULT_RESUME_SETTINGS,
  applicationFacts,
  SAVED_ANSWERS_IN_PROMPT,
  savedAnswersText,
  buildQueuePrompt,
  buildResumePrompt,
  kitPromptParts,
  buildReviewPrompt,
  QUEUE_PROMPT_MAX,
  splitQueueReply,
  splitReply,
} from './prompt';
import type { ResumeCheck } from './score';
import { checkResume } from './score';
import { mentions, relatedTo } from './skills';
import { jobTerms } from './terms';

/** Claude's interview prep is long (questions, answers, plans), but it is still text for reading. */
/** "German A2, English C1" as the list the prompt uses. */
export function splitLanguages(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

const MAX_INTERVIEW_PREP_CHARS = 30_000;
const MAX_REPLY_PART_CHARS = 20_000;

/** A resume file: what was uploaded, or what a download sends. */
export interface JobResumeFile {
  name: string;
  type: string;
  bytes: Buffer;
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/**
 * How many line changes of a saved rewrite are kept, or null when the resume was not rewritten
 * or was changed another way since (then the changes no longer describe it).
 */
function keptChanges(text: string, rewrite: unknown): number | null {
  const saved = rewrite as {
    applied?: string;
    changes?: { keep?: boolean; blocked?: string | null }[];
  } | null;
  if (!saved || saved.applied !== text || !Array.isArray(saved.changes)) return null;
  return saved.changes.filter((c) => c.keep && !c.blocked).length;
}
@Injectable()
export class InsightsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(InsightsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly corpora: CorpusService,
    private readonly documents: DocumentsService,
    private readonly calendar: CalendarService,
  ) {}

  /**
   * Replies saved before the Apply kit score was kept on the row get it now, so the Job posts
   * table doesn't show a dash until each job is opened. Runs once at start, in the background.
   */
  async onApplicationBootstrap(): Promise<void> {
    await this.backfillScores();
  }

  async backfillScores(): Promise<number> {
    const rows = await this.prisma.jobResume.findMany({
      where: { score: null },
      select: { userId: true, jobId: true },
    });
    for (const { userId, jobId } of rows) {
      await this.forJob(userId, jobId).catch((e: unknown) => {
        this.logger.warn(`Could not score the reply of ${userId}:${jobId}: ${String(e)}`);
      });
    }
    return rows.length;
  }

  /**
   * Turns "Use my stories in the cover letter" on or off for one of your jobs. Returns the job's
   * insights, with the prompts built again.
   */
  async setJobStories(userId: number, jobId: string, on: boolean): Promise<JobInsightsModel> {
    const { count } = await this.prisma.userJob.updateMany({
      where: { userId, jobId },
      data: { storiesOff: !on },
    });
    if (count === 0)
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });
    return this.forJob(userId, jobId);
  }

  async forJob(userId: number, jobId: string): Promise<JobInsightsModel> {
    const { insights } = await this.analyse(userId, jobId);
    // The Job posts table shows the Apply kit score, so it is kept on the row. It is worked out
    // again here because it moves with your skills list, and rows from before it was stored.
    const now = insights.jobResume?.score ?? null;
    if (insights.jobResume && now !== null) {
      await this.prisma.jobResume.updateMany({
        where: { userId, jobId, OR: [{ score: null }, { score: { not: now } }] },
        data: { score: now },
      });
    }
    return insights;
  }

  /**
   * What Apply kits written with your AI key send: the kit prompt in its two parts (see
   * kitPromptParts), and how well your master resume already fits the job. `masterScore` is null
   * when the master resume can't be used as it is: there is none, or it is in another language
   * than the one the job needs.
   */
  async kitPrompt(
    userId: number,
    jobId: string,
    parts: KitParts,
  ): Promise<{ fixed: string; job: string; masterScore: number | null; master: string }> {
    const { insights, promptInput } = await this.analyse(userId, jobId);
    const usable =
      insights.hasResume &&
      promptInput.resumeIn === promptInput.resumeLanguage &&
      insights.checkedAgainst === promptInput.resumeIn;
    return {
      ...kitPromptParts(promptInput, parts),
      masterScore: usable ? insights.score : null,
      master: promptInput.resume,
    };
  }

  /**
   * What "Rewrite my resume" needs: the prompt input (your master resume in the job's language),
   * what the fact check trusts, and the master resume's Kit score.
   */
  async rewriteInput(userId: number, jobId: string) {
    const { insights, promptInput, factSources } = await this.analyse(userId, jobId);
    return {
      promptInput,
      factSources: factSources ?? { sources: [promptInput.resume], jobSkills: [] },
      score: insights.score,
    };
  }

  /** The job's insights, and what its Apply kit prompt is built from. */
  private async analyse(
    userId: number,
    jobId: string,
  ): Promise<{
    insights: JobInsightsModel;
    promptInput: PromptInput;
    factSources: { sources: string[]; jobSkills: string[] } | null;
  }> {
    const [
      job,
      profile,
      removedRows,
      jobResume,
      languageResumes,
      interviewPrep,
      jobLanguages,
      answerBank,
      application,
      storyRows,
      userJob,
    ] = await Promise.all([
      this.prisma.job.findFirst({
        where: { id: jobId, ...listedFor(userId) },
        select: {
          title: true,
          description: true,
          language: true,
          skills: true,
          city: true,
          raw: true,
          company: { select: { name: true } },
        },
      }),
      this.prisma.profile.findUnique({
        where: { userId },
        select: {
          resumeText: true,
          resumeLanguage: true,
          headline: true,
          skills: true,
          keywords: true,
          languages: true,
          yearsExperience: true,
          address: true,
          workPermit: true,
          noticePeriod: true,
          salaryExpectation: true,
          relocation: true,
          applicationNotes: true,
          achievements: true,
          resumeMaxPages: true,
          keepMySections: true,
        },
      }),
      this.prisma.removedTerm.findMany({
        where: { userId, OR: [{ jobId }, { jobId: null }] },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.jobResume.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: {
          text: true,
          fileName: true,
          coverLetter: true,
          formAnswers: true,
          claudeCheck: true,
          claudeAnswers: true,
          updatedAt: true,
          score: true,
          aiStatus: true,
          aiScore: true,
          aiError: true,
          aiMissing: true,
          aiTips: true,
          usedMaster: true,
          costMicroUsd: true,
        },
      }),
      this.prisma.languageResume.findMany({
        where: { userId },
        select: { language: true, text: true },
      }),
      this.prisma.interviewPrep.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { text: true, updatedAt: true },
      }),
      this.prisma.jobLanguages.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { text: true },
      }),
      this.savedAnswerBank(userId),
      this.prisma.application.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { interviewAt: true, calendarEventId: true },
      }),
      this.prisma.story.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' } }),
      this.prisma.userJob.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { storiesOff: true },
      }),
    ]);
    if (!job)
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });

    const resumes: MasterResumes = {
      language: profile?.resumeLanguage ?? 'en',
      text: profile?.resumeText ?? '',
      others: new Map(languageResumes.map((r) => [r.language, r.text])),
    };
    const otherSkills = profile?.skills ?? [];
    // Skills and ticked keywords both count as "you have it".
    const haveList = [...otherSkills, ...(profile?.keywords ?? [])];
    // The languages line of the prompt: edited for this job, else your profile's.
    const languageList = jobLanguages
      ? splitLanguages(jobLanguages.text)
      : (profile?.languages ?? []);

    // Terms you removed with × leave both lists. One removed everywhere wins over this job's.
    const removed = new Map<string, RemovedTermModel>();
    for (const row of removedRows) {
      const everywhere = row.jobId === null || removed.get(row.term)?.everywhere === true;
      removed.set(row.term, { term: row.term, everywhere });
    }

    const { normalizedTitle, ...terms } = jobTerms(
      job,
      new Set(removed.keys()),
      await this.corpora.corpus(),
    );
    const language = terms.language;
    const german = germanRequirement(job.description, language);
    // The ad is checked against your resume in its own language when you have one, so German
    // words in a German ad can be found. The kit is written in that language too and starts from
    // that resume; with no resume in the ad's language, your master resume (in English unless
    // the job needs German).
    const scored = resumeFor(resumes, language);
    const resumeLanguage = german.required
      ? 'de'
      : language && scored.language === language && scored.text.trim()
        ? language
        : 'en';
    const forPrompt = resumeFor(resumes, resumeLanguage);
    const resume = scored.text;
    const before = checkResume(resume, terms, haveList);
    // A missing term next to a skill you have ("apollo" with "graphql") gets a hint.
    const yourSkills = [resume, ...haveList].join('\n');
    const withHint = (checks: TermCheckModel[]) =>
      checks.map(({ term, inResume, youHave }) => ({
        term,
        inResume,
        youHave,
        relatedTo: inResume || youHave ? null : relatedTo(term, yourSkills),
      }));
    const hasResume = resume.trim().length > 0;
    const missing = (checks: TermCheckModel[]) =>
      checks.filter((t) => !t.youHave && (!hasResume || !t.inResume)).map((t) => t.term);

    const jobTermList = [...terms.skills, ...terms.keywords];
    // The stories shown on the job, and used in its cover letter unless you turned that off.
    const bestStories = jobStories(storyRows, jobTermList);
    const storiesInLetter = !userJob?.storiesOff;
    const promptInput: PromptInput = {
      title: job.title,
      company: job.company.name,
      city: job.city,
      resumeLanguage,
      // "about C1" when the ad only says "fluent": Claude should know it is a reading.
      germanLevel: german.level && german.levelEstimated ? `about ${german.level}` : german.level,
      languages: languageList,
      missingSkills: missing(before.skillChecks),
      missingKeywords: missing(before.keywordChecks),
      mustAdd: [...before.skillChecks, ...before.keywordChecks]
        .filter((t) => t.youHave)
        .map((t) => t.term),
      otherSkills,
      resume: forPrompt.text,
      resumeIn: forPrompt.language,
      description: job.description,
      facts: applicationFacts(profile),
      savedAnswers: savedAnswersText(
        profile?.applicationNotes ?? '',
        answerBank,
        job.description ?? '',
      ),
      achievements: achievementLines(profile?.achievements ?? ''),
      stories: pickStories(storyRows, jobTermList).map(storyText),
      letterStories: storiesInLetter ? bestStories.map((s) => storyText(s.story)) : [],
      settings: profile
        ? { maxPages: profile.resumeMaxPages, keepSections: profile.keepMySections }
        : DEFAULT_RESUME_SETTINGS,
    };
    // What you have told us about yourself: the fact check looks for anything beyond it.
    const factTexts = [resumes.text, ...resumes.others.values()];
    const factSources = factTexts.some((text) => text.trim())
      ? {
          sources: [
            ...factTexts,
            ...haveList,
            profile?.achievements ?? '',
            ...storyRows.map(storyText),
            ...(profile?.languages ?? []),
            profile?.headline ?? '',
            profile?.yearsExperience ? `${String(profile.yearsExperience)} years` : '',
          ],
          jobSkills: terms.skills,
        }
      : null;
    const insights: JobInsightsModel = {
      jobId,
      title: job.title,
      normalizedTitle,
      language,
      languageDetected: !job.language && !!language,
      germanRequired: german.required,
      germanLevel: german.level,
      germanLevelEstimated: german.levelEstimated,
      resumeLanguage,
      checkedAgainst: scored.language,
      hasResume,
      languages: languageList.join(', '),
      languagesCustom: !!jobLanguages,
      skills: withHint(before.skillChecks),
      keywords: withHint(before.keywordChecks),
      removed: [...removed.values()],
      skillsCoverage: before.skills,
      keywordsCoverage: before.keywords,
      titleMatch: before.title,
      score: before.score,
      jobResume:
        jobResume &&
        this.afterScore(jobResume, terms, before, factSources, haveList, {
          currency: currencyFor(profile?.address ?? ''),
        }),
      prompt: buildResumePrompt(promptInput),
      reviewPrompt: jobResume?.text.trim()
        ? buildReviewPrompt(promptInput, {
            resume: jobResume.text,
            coverLetter: jobResume.coverLetter,
            formAnswers: jobResume.formAnswers,
          })
        : null,
      interviewAt: application?.interviewAt ?? null,
      interviewInCalendar: Boolean(application?.interviewAt && application.calendarEventId),
      interviewPrompt: buildInterviewPrompt(promptInput),
      mockInterviewPrompt: buildMockInterviewPrompt(promptInput, 'en'),
      mockInterviewPromptDe: buildMockInterviewPrompt(promptInput, 'de'),
      interviewPrep,
      stories: bestStories.map(({ story, matches }) => ({
        id: story.id,
        title: story.title,
        matches,
      })),
      storiesInLetter,
    };
    return { insights, promptInput, factSources };
  }

  /**
   * Removes a skill or keyword from a job's insights: from this job only, or from every job.
   * Removing it again does nothing.
   */
  async removeTerm(userId: number, jobId: string, term: string, everywhere: boolean) {
    const clean = term.trim().toLowerCase();
    if (!clean || clean.length > 100) {
      throw apiError(BadRequestException, 'TERM_LENGTH', 'A term is 1 to 100 characters');
    }
    const scope = everywhere ? null : jobId;
    await this.assertJob(userId, jobId);
    const existing = await this.prisma.removedTerm.findFirst({
      where: { userId, jobId: scope, term: clean },
    });
    if (!existing) {
      await this.prisma.removedTerm.create({ data: { userId, jobId: scope, term: clean } });
    }
    return this.forJob(userId, jobId);
  }

  /**
   * "I have this": adds a missing skill or keyword to the Skills list of My profile, so it counts
   * as covered in every job's score and the prompt tells Claude to put it in the resume.
   * `have: false` takes it off the list again. Saving it twice keeps one.
   */
  async setHaveTerm(userId: number, jobId: string, term: string, have: boolean, keyword = false) {
    const clean = term.trim();
    if (!clean || clean.length > 100) {
      throw apiError(BadRequestException, 'TERM_LENGTH', 'A term is 1 to 100 characters');
    }
    await this.assertJob(userId, jobId);
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { skills: true, keywords: true },
    });
    const same = (a: string) => a.trim().toLowerCase() === clean.toLowerCase();
    const without = (list: string[]) => list.filter((item) => !same(item));
    const skills = profile?.skills ?? [];
    const keywords = profile?.keywords ?? [];
    // Ticked keywords go to Keywords, skills to Skills. Undo takes it off both.
    const add = (list: string[]) => (list.some(same) ? list : [...list, clean]);
    const data = have
      ? keyword
        ? { keywords: add(keywords) }
        : { skills: add(skills) }
      : { skills: without(skills), keywords: without(keywords) };
    await this.prisma.profile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
      select: { userId: true },
    });
    return this.forJob(userId, jobId);
  }

  /**
   * Edits the languages line of one job's prompt ("German A2, English C1"). Empty or equal to
   * nothing new = back to your profile's Languages.
   */
  async setJobLanguages(userId: number, jobId: string, text: string | null) {
    await this.assertJob(userId, jobId);
    const clean = (text ?? '').trim();
    if (clean.length > 300) {
      throw apiError(
        BadRequestException,
        'LANGUAGES_LENGTH',
        'The languages line is up to 300 characters',
      );
    }
    if (clean) {
      await this.prisma.jobLanguages.upsert({
        where: { userId_jobId: { userId, jobId } },
        create: { userId, jobId, text: clean },
        update: { text: clean },
      });
    } else {
      await this.prisma.jobLanguages.deleteMany({ where: { userId, jobId } });
    }
    return this.forJob(userId, jobId);
  }

  /** Puts a removed term back, both for this job and everywhere. */
  async restoreTerm(userId: number, jobId: string, term: string) {
    await this.prisma.removedTerm.deleteMany({
      where: { userId, term: term.trim().toLowerCase(), OR: [{ jobId }, { jobId: null }] },
    });
    return this.forJob(userId, jobId);
  }

  /**
   * Saves the resume you wrote for a job, replacing the one before. Pasted text comes without a
   * file; an upload keeps its file so it can be downloaded again.
   */
  async saveJobResume(userId: number, jobId: string, text: string, file?: JobResumeFile) {
    // An Apply kit reply has the cover letter and form answers after the resume: keep them apart,
    // so only the resume is scored and downloaded.
    const reply = splitReply(text);
    await this.assertJob(userId, jobId);
    const clean = capLanguageLevels(
      cleanResume(reply.resume),
      await this.languagesFor(userId, jobId),
    );
    // A reply with only a resume (a file, or Claude's answer to a follow-up question) keeps the
    // cover letter, form answers and notes saved before, instead of wiping them.
    const resumeOnly = !reply.coverLetter && !reply.formAnswers && !reply.check;
    const data = {
      text: clean,
      fileName: file?.name ?? null,
      file: file ? new Uint8Array(file.bytes) : null,
      fileType: file?.type ?? null,
      ...(resumeOnly
        ? {}
        : {
            coverLetter: reply.coverLetter,
            formAnswers: reply.formAnswers,
            claudeCheck: reply.check,
            claudeAnswers: '{}',
          }),
      // A new resume has not been checked by Resume-Matcher yet.
      aiStatus: null,
      aiScore: null,
      aiError: null,
      aiMissing: [],
      aiTips: [],
      aiStartedAt: null,
      // A pasted or uploaded reply was not written with your key: no cost to show.
      usedMaster: false,
      costMicroUsd: null,
      savedMicroUsd: null,
    };
    await this.prisma.jobResume.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId, ...data },
      update: data,
      select: { userId: true },
    });
    return this.forJob(userId, jobId);
  }

  /** Your languages with real levels for this job: its own languages line, else My profile's. */
  private async languagesFor(userId: number, jobId: string): Promise<string[]> {
    const [custom, profile] = await Promise.all([
      this.prisma.jobLanguages.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { text: true },
      }),
      this.prisma.profile.findUnique({ where: { userId }, select: { languages: true } }),
    ]);
    return custom ? splitLanguages(custom.text) : (profile?.languages ?? []);
  }

  /**
   * Saves your edits to the reply you saved for a job: the resume, cover letter and form answers
   * as you changed them in the preview. The uploaded file (if any) stays as the original; the
   * resume is scored again, and the old Resume-Matcher check no longer fits, so it is cleared.
   */
  /**
   * Saves your edits to this job's cover letter only. The resume and its score stay as they are,
   * so a "Rewrite my resume" of this job stays valid.
   */
  async saveCoverLetter(userId: number, jobId: string, coverLetter: string) {
    const text = coverLetter.trim();
    if (!text || text.length > MAX_REPLY_PART_CHARS) {
      throw apiError(
        BadRequestException,
        'REPLY_PART_TOO_LONG',
        `A cover letter or form answers are at most ${String(MAX_REPLY_PART_CHARS)} characters`,
        { max: MAX_REPLY_PART_CHARS },
      );
    }
    const { count } = await this.prisma.jobResume.updateMany({
      where: { userId, jobId },
      data: { coverLetter: text },
    });
    if (count === 0) {
      throw apiError(
        BadRequestException,
        'JOB_RESUME_MISSING',
        'Save the Apply kit reply for this job first.',
      );
    }
    return this.forJob(userId, jobId);
  }

  async editJobResume(
    userId: number,
    jobId: string,
    edit: { resume: string; coverLetter: string; formAnswers: string },
  ) {
    const text = capLanguageLevels(
      cleanResume(edit.resume),
      await this.languagesFor(userId, jobId),
    );
    for (const part of [edit.coverLetter, edit.formAnswers]) {
      if (part.length > MAX_REPLY_PART_CHARS) {
        throw apiError(
          BadRequestException,
          'REPLY_PART_TOO_LONG',
          `A cover letter or form answers are at most ${String(MAX_REPLY_PART_CHARS)} characters`,
          { max: MAX_REPLY_PART_CHARS },
        );
      }
    }
    const { count } = await this.prisma.jobResume.updateMany({
      where: { userId, jobId },
      data: {
        text,
        coverLetter: edit.coverLetter.trim(),
        formAnswers: edit.formAnswers.trim(),
        aiStatus: null,
        aiScore: null,
        aiError: null,
        aiMissing: [],
        aiTips: [],
        aiStartedAt: null,
      },
    });
    if (count === 0) {
      throw apiError(
        BadRequestException,
        'JOB_RESUME_MISSING',
        'Save the Apply kit reply for this job first.',
      );
    }
    return this.forJob(userId, jobId);
  }

  /**
   * Takes the skills the fact check flagged (not in your resume, profile skills or the job ad's
   * own list of what it needs) out of the Skills section of the resume you saved for this job,
   * and saves it again. Only list items are removed, never words inside a sentence, so the rest
   * of the resume stays as it was.
   */
  async removeUnsupportedSkills(userId: number, jobId: string) {
    const { insights } = await this.analyse(userId, jobId);
    const flagged = (insights.jobResume?.factCheck ?? [])
      .filter((f) => f.kind === 'SKILL' && f.where === 'RESUME')
      .map((f) => f.text);
    return this.removeSkills(userId, jobId, flagged);
  }

  /**
   * Apply step 3 ✕: takes one skill out of the Skills section of the resume you saved for this
   * job and scores it again. A skill named inside a sentence stays: edit that line yourself.
   */
  async removeResumeSkill(userId: number, jobId: string, skill: string) {
    await this.assertJob(userId, jobId);
    return this.removeSkills(userId, jobId, [skill]);
  }

  private async removeSkills(userId: number, jobId: string, skills: string[]) {
    const row = await this.prisma.jobResume.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: { text: true },
    });
    if (!row) return this.forJob(userId, jobId);
    const { text, removed } = removeSkillItems(row.text, skills);
    if (removed.length > 0) {
      await this.prisma.jobResume.update({
        where: { userId_jobId: { userId, jobId } },
        data: {
          text,
          aiStatus: null,
          aiScore: null,
          aiError: null,
          aiMissing: [],
          aiTips: [],
          aiStartedAt: null,
        },
        select: { userId: true },
      });
    }
    return this.forJob(userId, jobId);
  }

  /**
   * Makes the resume PDF for a job in your template (or `template`) and checks what an ATS reads
   * from it: page count, readable text with your name and e-mail, plain dates, no broken
   * characters, and every job skill your resume names still in the text.
   */
  async pdfCheck(userId: number, jobId: string, template?: string): Promise<PdfCheckModel> {
    const [{ insights }, row, user, style] = await Promise.all([
      this.analyse(userId, jobId),
      this.prisma.jobResume.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { text: true },
      }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { name: true, email: true, profile: { select: { resumeMaxPages: true } } },
      }),
      this.prisma.documentStyle.findUnique({
        where: { userId },
        select: { resumeTemplate: true },
      }),
    ]);
    const file = await this.documents.jobPdf(userId, jobId, 'resume', template);
    const { text, pages } = await readPdf(new Uint8Array(file.bytes));
    const resumeText = row?.text ?? '';
    // Check what the resume itself says: its own name line and contact e-mail, which can differ
    // from your account ("Mohamed Faizel M", a second address). A resume without an e-mail gets
    // your account's one from the template, so that is the one to find then.
    const doc = parseResume(resumeText, user.name);
    const emails = doc.contact.flatMap((c) => c.match(EMAIL) ?? []);
    return {
      jobId,
      template: template ?? style?.resumeTemplate ?? 'classic',
      items: checkPdf({
        text,
        pages,
        name: doc.name || user.name,
        emails: emails.length ? emails : [user.email],
        maxPages: user.profile?.resumeMaxPages ?? DEFAULT_RESUME_SETTINGS.maxPages,
        skills: insights.skills.map((s) => s.term).filter((term) => mentions(resumeText, term)),
      }),
    };
  }

  /** Deletes the resume you wrote for a job. Deleting again does nothing. */
  async deleteJobResume(userId: number, jobId: string) {
    await this.prisma.jobResume.deleteMany({ where: { userId, jobId } });
    return this.forJob(userId, jobId);
  }

  /**
   * Saves what Claude answered to the interview prep prompt, replacing the one before. The text
   * is kept as pasted (it is for reading, not scored).
   */
  async saveInterviewPrep(userId: number, jobId: string, text: string) {
    const clean = tidy(text);
    if (!clean) {
      throw apiError(BadRequestException, 'INTERVIEW_PREP_EMPTY', 'The interview prep is empty');
    }
    if (clean.length > MAX_INTERVIEW_PREP_CHARS) {
      throw apiError(
        BadRequestException,
        'INTERVIEW_PREP_TOO_LONG',
        `Interview prep is at most ${String(MAX_INTERVIEW_PREP_CHARS)} characters`,
        { max: MAX_INTERVIEW_PREP_CHARS },
      );
    }
    await this.assertJob(userId, jobId);
    await this.prisma.interviewPrep.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId, text: clean },
      update: { text: clean },
    });
    // The calendar event carries your prep notes: keep them current.
    await this.calendar.syncInterview(userId, jobId);
    return this.forJob(userId, jobId);
  }

  /**
   * Sets (or clears, with null) when your interview for a job is. A job not yet at Interviewing
   * moves there, and a new date means a new reminder the day before.
   */
  async setInterviewDate(userId: number, jobId: string, at: Date | null) {
    await this.assertJob(userId, jobId);
    const current = await this.prisma.application.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: { status: true },
    });
    const before: ApplicationStatus[] = [
      ApplicationStatus.NONE,
      ApplicationStatus.SAVED,
      ApplicationStatus.APPLIED,
      ApplicationStatus.NO_REPLY,
    ];
    if (!current) {
      if (at) {
        await this.prisma.$transaction([
          this.prisma.application.create({
            data: { userId, jobId, status: ApplicationStatus.INTERVIEWING, interviewAt: at },
          }),
          this.prisma.applicationEvent.create({
            data: { userId, jobId, status: ApplicationStatus.INTERVIEWING },
          }),
        ]);
      }
    } else {
      const moves = at !== null && before.includes(current.status);
      await this.prisma.application.update({
        where: { userId_jobId: { userId, jobId } },
        data: {
          interviewAt: at,
          interviewRemindedAt: null,
          ...(moves ? { status: ApplicationStatus.INTERVIEWING, statusChangedAt: new Date() } : {}),
        },
      });
      if (moves) {
        await this.prisma.applicationEvent.create({
          data: { userId, jobId, status: ApplicationStatus.INTERVIEWING },
        });
      }
    }
    await this.calendar.syncInterview(userId, jobId);
    return this.forJob(userId, jobId);
  }

  /** Deletes the interview prep for a job. Deleting again does nothing. */
  async deleteInterviewPrep(userId: number, jobId: string) {
    await this.prisma.interviewPrep.deleteMany({ where: { userId, jobId } });
    return this.forJob(userId, jobId);
  }

  /** The resume you wrote for a job, as a file: the uploaded one, or the pasted text as .txt. */
  async jobResumeFile(userId: number, jobId: string): Promise<JobResumeFile> {
    const row = await this.prisma.jobResume.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: { text: true, fileName: true, file: true, fileType: true },
    });
    if (!row)
      throw apiError(NotFoundException, 'JOB_RESUME_MISSING', 'No resume saved for this job');
    if (row.file && row.fileName) {
      return {
        name: row.fileName,
        type: row.fileType ?? 'application/octet-stream',
        bytes: Buffer.from(row.file),
      };
    }
    return {
      name: 'resume.txt',
      type: 'text/plain; charset=utf-8',
      bytes: Buffer.from(row.text, 'utf8'),
    };
  }

  /** Your answers to Claude's earlier questions (Profile > Applications), newest first. */
  private savedAnswerBank(userId: number) {
    return this.prisma.savedAnswer.findMany({
      where: { userId },
      select: { question: true, answer: true },
      orderBy: { updatedAt: 'desc' },
      // More than go into a prompt: only those that fit the job are kept.
      take: SAVED_ANSWERS_IN_PROMPT * 5,
    });
  }

  /** The Apply kit page for one job: your details, the form answers, cover letter and resume. */
  async applyKit(userId: number, jobId: string, resumeUrl: string): Promise<string> {
    const [job, user, jobResume, answerBank] = await Promise.all([
      this.prisma.job.findFirst({
        where: { id: jobId, ...listedFor(userId) },
        select: { title: true, url: true, company: { select: { name: true } } },
      }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { name: true, email: true, profile: { omit: { resumeFile: true } } },
      }),
      this.prisma.jobResume.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { text: true, coverLetter: true, formAnswers: true },
      }),
      this.savedAnswerBank(userId),
    ]);
    if (!job)
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });
    const p = user.profile;
    return buildApplyKit({
      job: { title: job.title, company: job.company.name, url: job.url },
      me: {
        name: user.name,
        firstName: p?.firstName ?? '',
        lastName: p?.lastName ?? '',
        gender: p?.gender ?? '',
        dateOfBirth: p?.dateOfBirth ?? '',
        nationality: p?.nationality ?? '',
        email: user.email,
        phone: p?.phone ?? '',
        address: p?.address ?? '',
        linkedinUrl: p?.linkedinUrl ?? null,
        githubUrl: p?.githubUrl ?? null,
        websiteUrl: p?.websiteUrl ?? null,
        yearsExperience: p?.yearsExperience ?? null,
        languages: p?.languages ?? [],
        workPermit: p?.workPermit ?? '',
        noticePeriod: p?.noticePeriod ?? '',
        salaryExpectation: p?.salaryExpectation ?? '',
        relocation: p?.relocation ?? '',
        employmentType: p?.employmentType ?? '',
        workplacePreference: p?.workplacePreference ?? '',
        drivingLicence: p?.drivingLicence ?? '',
        applicationNotes: savedAnswersText(p?.applicationNotes ?? '', answerBank),
        customFields: customFieldsOf(p?.customFields),
      },
      jobResume,
      resumeUrl,
    });
  }

  /** Your Apply queue in your order (oldest first), numbered from 1. */
  async applyQueue(userId: number): Promise<ApplyQueueItemModel[]> {
    const rows = await this.prisma.applyQueueItem.findMany({
      where: { userId },
      orderBy: [{ position: 'asc' }, { addedAt: 'asc' }],
      select: {
        addedAt: true,
        job: {
          select: {
            id: true,
            title: true,
            url: true,
            postingStatus: true,
            company: { select: { name: true } },
            jobResumes: {
              where: { userId },
              select: {
                coverLetter: true,
                formAnswers: true,
                text: true,
                score: true,
                rewrite: true,
              },
            },
            applications: { where: { userId }, select: { status: true } },
          },
        },
      },
    });
    return rows.map(({ addedAt, job }, index) => {
      const reply = job.jobResumes[0];
      return {
        number: index + 1,
        jobId: job.id,
        title: job.title,
        company: job.company.name,
        url: job.url,
        ready: !!reply && (reply.coverLetter !== '' || reply.formAnswers !== ''),
        hasCover: !!reply && reply.coverLetter !== '',
        rewriteChanges: reply ? keptChanges(reply.text, reply.rewrite) : null,
        kitScore: reply?.score == null ? null : Math.round(reply.score),
        addedAt,
        postingStatus: job.postingStatus,
        applicationStatus: job.applications[0]?.status ?? 'NONE',
      };
    });
  }

  /** Adds jobs to the end of your Apply queue. Jobs already in it keep their place. */
  async addToApplyQueue(userId: number, jobIds: string[]): Promise<ApplyQueueItemModel[]> {
    const jobs = await this.prisma.job.findMany({
      where: { id: { in: jobIds }, ...listedFor(userId) },
      select: { id: true },
    });
    const last = await this.prisma.applyQueueItem.aggregate({
      where: { userId },
      _max: { position: true },
    });
    const start = (last._max.position ?? 0) + 1;
    await this.prisma.applyQueueItem.createMany({
      // In the order you picked them.
      data: jobIds
        .filter((id) => jobs.some((job) => job.id === id))
        .map((jobId, i) => ({ userId, jobId, position: start + i })),
      skipDuplicates: true,
    });
    return this.applyQueue(userId);
  }

  /**
   * Moves a job one place up (earlier) or down (later) in your queue by swapping it with its
   * neighbour. The whole queue is renumbered 1, 2, 3… in the same transaction, so old gaps and
   * equal positions can't make a move do nothing.
   */
  async moveInApplyQueue(
    userId: number,
    jobId: string,
    direction: 'UP' | 'DOWN',
  ): Promise<ApplyQueueItemModel[]> {
    await this.prisma.$transaction(async (tx) => {
      const order = (
        await tx.applyQueueItem.findMany({
          where: { userId },
          orderBy: [{ position: 'asc' }, { addedAt: 'asc' }],
          select: { jobId: true },
        })
      ).map((row) => row.jobId);
      const from = order.indexOf(jobId);
      if (from === -1)
        throw apiError(NotFoundException, 'NOT_IN_QUEUE', 'That job is not in your Apply queue');
      const to = direction === 'UP' ? from - 1 : from + 1;
      if (to < 0 || to >= order.length) return;
      order.splice(to, 0, ...order.splice(from, 1));
      await Promise.all(
        order.map((id, i) =>
          tx.applyQueueItem.update({
            where: { userId_jobId: { userId, jobId: id } },
            data: { position: i + 1 },
          }),
        ),
      );
    });
    return this.applyQueue(userId);
  }

  async removeFromApplyQueue(userId: number, jobIds: string[]): Promise<ApplyQueueItemModel[]> {
    await this.prisma.applyQueueItem.deleteMany({ where: { userId, jobId: { in: jobIds } } });
    return this.applyQueue(userId);
  }

  /**
   * One Claude prompt for the queued jobs that have no reply yet (the oldest few), so a single
   * chat writes all their resumes, cover letters and form answers.
   */
  async applyQueuePrompt(userId: number): Promise<ApplyQueuePromptModel> {
    const waiting = (await this.applyQueue(userId)).filter((item) => !item.ready);
    const jobIds = waiting.slice(0, QUEUE_PROMPT_MAX).map((item) => item.jobId);
    const inputs = await Promise.all(
      jobIds.map(async (jobId) => ({ jobId, ...(await this.analyse(userId, jobId)).promptInput })),
    );
    return { prompt: buildQueuePrompt(inputs), jobIds, waiting: waiting.length };
  }

  /**
   * Saves Claude's reply to the queue prompt: each job's part goes to that job, as if pasted in
   * its own Apply kit. Returns the queue, now with those jobs ready.
   */
  async saveApplyQueueReply(userId: number, text: string): Promise<ApplyQueueItemModel[]> {
    const queued = (await this.applyQueue(userId)).map((item) => item.jobId);
    const replies = splitQueueReply(text, queued);
    if (replies.size === 0) {
      throw apiError(
        BadRequestException,
        'QUEUE_REPLY_EMPTY',
        'No "=== JOB 1: … ===" lines found. Paste Claude’s whole reply to the queue prompt.',
      );
    }
    for (const [jobId, reply] of replies) await this.saveJobResume(userId, jobId, reply);
    return this.applyQueue(userId);
  }

  /** The queue page for Claude in Chrome. `kitUrl` makes each job's Apply kit link. */
  async applyQueuePage(userId: number, kitUrl: (jobId: string) => string): Promise<string> {
    const items = await this.applyQueue(userId);
    return buildQueuePage(
      items.map(({ jobId, title, company, url, ready }) => ({
        title,
        company,
        url,
        ready,
        kitUrl: kitUrl(jobId),
      })),
    );
  }

  /** This job is on your list; someone else's job is "not found", like a wrong id. */
  private async assertJob(userId: number, jobId: string) {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, ...listedFor(userId) },
      select: { id: true },
    });
    if (!job) {
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });
    }
  }

  /**
   * Keeps your decisions on Claude's questions for a job (keep, soften or drop per stretch, an
   * answer per question) as JSON text, so they survive a reload. Needs a saved reply.
   */
  async saveClaudeAnswers(userId: number, jobId: string, answers: string) {
    let valid = answers.length <= MAX_REPLY_PART_CHARS;
    if (valid) {
      try {
        const parsed: unknown = JSON.parse(answers);
        valid = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
      } catch {
        valid = false;
      }
    }
    if (!valid) {
      throw apiError(BadRequestException, 'ANSWERS_INVALID', 'The answers are not valid JSON');
    }
    await this.assertJob(userId, jobId);
    const { count } = await this.prisma.jobResume.updateMany({
      where: { userId, jobId },
      data: { claudeAnswers: answers },
    });
    if (count === 0) {
      throw apiError(NotFoundException, 'JOB_RESUME_MISSING', 'No resume is saved for this job');
    }
    return this.forJob(userId, jobId);
  }

  /** Scores the resume you wrote for the job, and what changed from your profile resume. */
  private afterScore(
    jobResume: {
      text: string;
      fileName: string | null;
      coverLetter: string;
      formAnswers: string;
      claudeCheck: string;
      claudeAnswers: string;
      updatedAt: Date;
      aiStatus: JobMatchStatus | null;
      aiScore: number | null;
      aiError: string | null;
      aiMissing: string[];
      aiTips: string[];
      usedMaster?: boolean;
      costMicroUsd?: number | null;
    },
    terms: Parameters<typeof checkResume>[1],
    before: ResumeCheck,
    facts: Pick<FactCheckInput, 'sources' | 'jobSkills'> | null,
    mySkills: string[],
    money: { currency: Currency },
  ): JobResumeModel {
    const after = checkResume(jobResume.text, terms);
    const beforeChecks = [...before.skillChecks, ...before.keywordChecks];
    const afterChecks = [...after.skillChecks, ...after.keywordChecks];
    return {
      text: jobResume.text,
      fileName: jobResume.fileName,
      coverLetter: jobResume.coverLetter,
      claudeCheck: jobResume.claudeCheck,
      claudeAnswers: jobResume.claudeAnswers,
      formAnswers: jobResume.formAnswers,
      updatedAt: jobResume.updatedAt,
      skillsCoverage: after.skills,
      keywordsCoverage: after.keywords,
      titleMatch: after.title,
      score: after.score,
      aiStatus: jobResume.aiStatus,
      aiScore: jobResume.aiScore,
      aiError: jobResume.aiError,
      aiMissing: jobResume.aiMissing,
      aiTips: jobResume.aiTips,
      usedMaster: jobResume.usedMaster ?? false,
      costCents:
        jobResume.costMicroUsd == null ? null : centsIn(jobResume.costMicroUsd, money.currency),
      currency: money.currency,
      nowCovered: afterChecks
        .filter((t, i) => t.inResume && !beforeChecks[i]?.inResume)
        .map((t) => t.term),
      stillMissing: afterChecks.filter((t) => !t.inResume).map((t) => t.term),
      factCheck:
        facts &&
        factCheck({
          resume: jobResume.text,
          coverLetter: jobResume.coverLetter,
          ...facts,
        }),
      addedSkills: addedSkills(jobResume.text, mySkills, terms.skills),
    };
  }
}
