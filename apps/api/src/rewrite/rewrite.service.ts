import { BadRequestException, Injectable } from '@nestjs/common';
import type { AiChoice, AiChoices } from '../api-keys/ai-backup';
import { completeWithBackup } from '../api-keys/ai-backup';
import type { AiUsage } from '../api-keys/ai-providers';
import { AiCallError } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import type { Prisma } from '../generated/prisma/client';
import { InsightsService } from '../insights/insights.service';
import { PrismaService } from '../prisma/prisma.service';
import { questionKey, SavedAnswersService } from '../saved-answers/saved-answers.service';
import { buildAnswerPrompt, factAnswer, MAX_QUESTION } from './answer';
import type { RewriteChange, SavedRewrite } from './rewrite';
import {
  applyChanges,
  buildRewritePrompt,
  checkChanges,
  editLine,
  MAX_LINE,
  parseChanges,
  previewLines,
  resumeLines,
} from './rewrite';
import type { FormAnswerModel, RewriteModel } from './rewrite.model';
import { RewriteActionEnum } from './rewrite.model';

/** The changes list is short JSON: this is plenty, also with the part Gemini spends thinking. */
const REWRITE_MAX_TOKENS = 8_000;
const REWRITE_TIMEOUT_MS = 2 * 60 * 1000;
/** One form answer is a few sentences. */
const ANSWER_MAX_TOKENS = 1_500;
/** A pasted chat reply: a changes list is far shorter than this. */
const MAX_REPLY = 60_000;

/** What is kept with the job: SavedRewrite plus the resume text as it was saved. */
interface StoredRewrite extends SavedRewrite {
  /** The job resume as saved from these changes: another text means the rewrite is out of date. */
  applied: string;
}

/**
 * "Rewrite my resume" for one job, and "Answer a question" on the Apply tab. The rewrite keeps
 * your master resume and changes only some lines; you keep or undo each change.
 */

/** The stored action as the GraphQL enum (same names). */
const ACTION: Record<RewriteChange['action'], RewriteActionEnum> = {
  REWORD: RewriteActionEnum.REWORD,
  MOVE: RewriteActionEnum.MOVE,
  CUT: RewriteActionEnum.CUT,
};
@Injectable()
export class RewriteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly apiKeys: ApiKeysService,
    private readonly insights: InsightsService,
    private readonly savedAnswers: SavedAnswersService,
  ) {}

  /** Your AI key, or the error that asks you to save one. */
  private async ai(userId: number): Promise<AiChoices> {
    const ai = await this.apiKeys.aiChoices(userId);
    if (!ai) {
      throw apiError(BadRequestException, 'AI_KEY_MISSING', 'Save your AI key in Settings first');
    }
    return ai;
  }

  /** The AI's answer, with a known failure turned into AI_CALL_FAILED. */
  private async ask(ai: AiChoices, prompt: string, maxTokens: number): Promise<string> {
    try {
      // Your backup AI takes over when yours hits its limit, is busy or stops too early.
      return (await completeWithBackup(ai, prompt, { maxTokens, timeoutMs: REWRITE_TIMEOUT_MS }))
        .text;
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      throw apiError(BadRequestException, 'AI_CALL_FAILED', error.message, {
        reason: error.message,
      });
    }
  }

  /** What the rewrite starts from, or the error that says why it can't. */
  private async input(userId: number, jobId: string) {
    const input = await this.insights.rewriteInput(userId, jobId);
    if (!input.promptInput.resume.trim()) {
      throw apiError(BadRequestException, 'MASTER_RESUME_FIRST', 'Add your master resume first');
    }
    // Line changes can't translate: a job in another language than your resume needs a new one.
    if (input.promptInput.resumeIn !== input.promptInput.resumeLanguage) {
      throw apiError(
        BadRequestException,
        'REWRITE_OTHER_LANGUAGE',
        'This job needs your resume in another language: use "Write a new one"',
      );
    }
    return input;
  }

  /** The prompt for your own AI chat, when you have no key (or want to use the chat). */
  async prompt(userId: number, jobId: string): Promise<string> {
    return buildRewritePrompt((await this.input(userId, jobId)).promptInput);
  }

  /** Rewrites this job's resume with your AI key. Starts again from your master resume. */
  async rewrite(userId: number, jobId: string): Promise<RewriteModel> {
    const ai = await this.ai(userId);
    const input = await this.input(userId, jobId);
    const reply = await this.ask(ai, buildRewritePrompt(input.promptInput), REWRITE_MAX_TOKENS);
    return this.fromReply(userId, jobId, input, reply);
  }

  /**
   * Autopilot: can this job's resume be rewritten line by line? Not without a master resume,
   * nor when the ad is in another language than your resume (then a new one is written).
   */
  async canRewrite(userId: number, jobId: string): Promise<boolean> {
    try {
      await this.input(userId, jobId);
      return true;
    } catch (error) {
      if (error instanceof BadRequestException) return false;
      throw error;
    }
  }

  /**
   * Autopilot: rewrites with the AI the kit run uses, keeping every change the fact check lets
   * through (you can still undo any line). An AI failure is thrown as it is, for the kit run to
   * count. Returns what the call used, for the cost, and the rewrite.
   */
  async rewriteWith(
    userId: number,
    jobId: string,
    ai: AiChoices,
  ): Promise<{ rewrite: RewriteModel; usage: AiUsage; used: AiChoice }> {
    const input = await this.input(userId, jobId);
    const answer = await completeWithBackup(ai, buildRewritePrompt(input.promptInput), {
      maxTokens: REWRITE_MAX_TOKENS,
      timeoutMs: REWRITE_TIMEOUT_MS,
    });
    const rewrite = await this.fromReply(userId, jobId, input, answer.text);
    return { rewrite, usage: answer.usage, used: answer.used };
  }

  /** Reads a reply you pasted from your AI chat, like the one your key would get. */
  async saveReply(userId: number, jobId: string, reply: string): Promise<RewriteModel> {
    if (reply.length > MAX_REPLY) {
      throw apiError(BadRequestException, 'REWRITE_REPLY_UNREADABLE', 'This reply is too long');
    }
    return this.fromReply(userId, jobId, await this.input(userId, jobId), reply);
  }

  private async fromReply(
    userId: number,
    jobId: string,
    input: Awaited<ReturnType<RewriteService['input']>>,
    reply: string,
  ): Promise<RewriteModel> {
    const base = input.promptInput.resume;
    const lines = resumeLines(base);
    const parsed = parseChanges(reply, lines);
    if (!parsed) {
      throw apiError(
        BadRequestException,
        'REWRITE_REPLY_UNREADABLE',
        'This reply has no changes list. Paste the whole reply.',
      );
    }
    const changes = checkChanges(parsed, input.factSources, lines);
    return this.save(userId, jobId, { base, changes, scoreBefore: Math.round(input.score ?? 0) });
  }

  /** Keeps or undoes one change (by its line), or all of them (line null). */
  async choose(
    userId: number,
    jobId: string,
    line: number | null,
    keep: boolean,
  ): Promise<RewriteModel> {
    const saved = await this.stored(userId, jobId);
    if (!saved) {
      throw apiError(BadRequestException, 'REWRITE_MISSING', 'Rewrite this resume first');
    }
    const changes = saved.changes.map((change) =>
      (line === null || change.line === line) && !change.blocked ? { ...change, keep } : change,
    );
    return this.save(userId, jobId, { ...saved, changes });
  }

  /** Your own wording for one line, written in the resume preview; kept at once. */
  async edit(userId: number, jobId: string, line: number, text: string): Promise<RewriteModel> {
    if (!text.trim() || text.length > MAX_LINE) {
      throw apiError(
        BadRequestException,
        'LINE_LENGTH',
        `A resume line is 1 to ${String(MAX_LINE)} characters`,
        { max: MAX_LINE },
      );
    }
    const saved = await this.stored(userId, jobId);
    if (!saved) {
      throw apiError(BadRequestException, 'REWRITE_MISSING', 'Rewrite this resume first');
    }
    const changes = editLine(saved.changes, resumeLines(saved.base), line, text);
    if (!changes) {
      throw apiError(BadRequestException, 'LINE_MISSING', 'This line is not in your resume');
    }
    return this.save(userId, jobId, { ...saved, changes });
  }

  /** The job's rewrite, or null when there is none or its resume was changed another way since. */
  async forJob(userId: number, jobId: string): Promise<RewriteModel | null> {
    const saved = await this.stored(userId, jobId);
    if (!saved) return null;
    const insights = await this.insights.forJob(userId, jobId);
    return this.model(saved, insights.jobResume?.score ?? saved.scoreBefore);
  }

  private async stored(userId: number, jobId: string): Promise<StoredRewrite | null> {
    const row = await this.prisma.jobResume.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: { text: true, rewrite: true },
    });
    const saved = row?.rewrite as StoredRewrite | null | undefined;
    if (!row || !saved || !Array.isArray(saved.changes)) return null;
    // Pasted, uploaded or edited in the builder since: these changes no longer describe it.
    return saved.applied === row.text ? saved : null;
  }

  /** Saves the resume with the kept changes for this job, and the changes with it. */
  private async save(userId: number, jobId: string, rewrite: SavedRewrite): Promise<RewriteModel> {
    const text = applyChanges(rewrite.base, rewrite.changes);
    // Saved like a resume-only reply, so the job's cover letter and form answers stay.
    const insights = await this.insights.saveJobResume(userId, jobId, text);
    const applied = insights.jobResume?.text ?? text;
    const stored: StoredRewrite = { ...rewrite, applied };
    await this.prisma.jobResume.update({
      where: { userId_jobId: { userId, jobId } },
      data: { rewrite: stored as unknown as Prisma.InputJsonValue },
      select: { userId: true },
    });
    return this.model(stored, insights.jobResume?.score ?? rewrite.scoreBefore);
  }

  private model(saved: StoredRewrite, scoreAfter: number): RewriteModel {
    const touched = new Set(saved.changes.map((c) => c.line));
    const unchanged = resumeLines(saved.base).filter(
      (line, i) => line.trim() && !touched.has(i + 1),
    ).length;
    return {
      changes: saved.changes.map(({ action, mine, ...c }: RewriteChange) => ({
        ...c,
        action: ACTION[action],
        mine: mine === true,
      })),
      scoreBefore: saved.scoreBefore,
      scoreAfter: Math.round(scoreAfter),
      unchanged,
      text: saved.applied,
      preview: previewLines(saved.base, saved.changes),
    };
  }

  /**
   * Answers one question from a real application form. A fixed fact (notice period, salary…)
   * comes from your profile and an answer you saved before is used again, both free; any other
   * question gets one short AI answer, which is saved for next time.
   */
  async answer(userId: number, jobId: string, question: string): Promise<FormAnswerModel> {
    const q = question.trim();
    if (!q || q.length > MAX_QUESTION) {
      throw apiError(
        BadRequestException,
        'QUESTION_LENGTH',
        `A question is 1 to ${String(MAX_QUESTION)} characters`,
        { max: MAX_QUESTION },
      );
    }
    const saved = await this.prisma.savedAnswer.findUnique({
      where: { userId_key: { userId, key: questionKey(q) } },
      select: { answer: true },
    });
    if (saved) return { question: q, answer: saved.answer, source: 'SAVED' };
    const { promptInput } = await this.insights.rewriteInput(userId, jobId);
    const fact = factAnswer(q, promptInput.facts);
    if (fact) return { question: q, answer: fact, source: 'PROFILE' };
    const ai = await this.ai(userId);
    const answer = (await this.ask(ai, buildAnswerPrompt(promptInput, q), ANSWER_MAX_TOKENS))
      .trim()
      .replace(/^["“]|["”]$/g, '');
    if (!answer) {
      throw apiError(BadRequestException, 'ANSWER_EMPTY', 'The AI sent no answer. Try again.');
    }
    // Saved for the next form, and for Claude in Chrome, which fills forms from the same bank.
    await this.savedAnswers.save(userId, q, answer.slice(0, 2000));
    return { question: q, answer, source: 'AI' };
  }
}
