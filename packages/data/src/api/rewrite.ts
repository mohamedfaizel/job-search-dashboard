import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { savedAnswersKey } from './answers';
import { graphqlClient } from './client';
import { jobInsightsKey } from './insights';

/** What one change does: new wording, moved higher up, or left out. */
export type RewriteAction = 'REWORD' | 'MOVE' | 'CUT';

/** One line "Rewrite my resume" would change. */
export interface RewriteChange {
  /** The line it changes, counted from 1. */
  line: number;
  action: RewriteAction;
  /** The line as it is in your master resume. */
  old: string;
  /** The new wording; empty for a move or a cut. */
  text: string;
  /** A move: the line it now goes before. */
  before: number | null;
  why: string;
  /** Kept (ticked). A blocked change is never kept. */
  keep: boolean;
  /** Why the fact check stopped it, or null. */
  blocked: string | null;
  /** You wrote this line yourself, in the resume preview. */
  mine: boolean;
}

/** One line of the resume as saved for the job, for the preview. */
export interface RewritePreviewLine {
  /** Its line in your master resume: the line an edit names. */
  line: number;
  text: string;
  /** Reworded or moved by a kept change. */
  changed: boolean;
  /** You wrote it yourself. */
  mine: boolean;
}

/** "Rewrite my resume" for one job: your master resume with only some lines changed. */
export interface Rewrite {
  changes: RewriteChange[];
  scoreBefore: number;
  scoreAfter: number;
  /** Lines that stay as they are. */
  unchanged: number;
  /** The resume with the kept changes, as saved for the job. */
  text: string;
  /** The same resume line by line, with the changed lines marked. */
  preview: RewritePreviewLine[];
}

/** The answer to one question of a real application form. */
export interface FormAnswer {
  question: string;
  answer: string;
  /** PROFILE (your facts, free), SAVED (answered before) or AI. */
  source: 'PROFILE' | 'SAVED' | 'AI';
}

const FIELDS = /* GraphQL */ `
  changes {
    line
    action
    old
    text
    before
    why
    keep
    blocked
    mine
  }
  scoreBefore
  scoreAfter
  unchanged
  text
  preview {
    line
    text
    changed
    mine
  }
`;

export const JOB_REWRITE = /* GraphQL */ `
  query JobRewrite($jobId: ID!) {
    jobRewrite(jobId: $jobId) {
      ${FIELDS}
    }
  }
`;

export const REWRITE_PROMPT = /* GraphQL */ `
  query RewritePrompt($jobId: ID!) {
    rewritePrompt(jobId: $jobId)
  }
`;

export const REWRITE_RESUME = /* GraphQL */ `
  mutation RewriteResume($jobId: ID!) {
    rewriteResume(jobId: $jobId) {
      ${FIELDS}
    }
  }
`;

export const SAVE_REWRITE_REPLY = /* GraphQL */ `
  mutation SaveRewriteReply($jobId: ID!, $text: String!) {
    saveRewriteReply(jobId: $jobId, text: $text) {
      ${FIELDS}
    }
  }
`;

export const CHOOSE_REWRITE = /* GraphQL */ `
  mutation ChooseRewrite($jobId: ID!, $keep: Boolean!, $line: Int) {
    chooseRewrite(jobId: $jobId, keep: $keep, line: $line) {
      ${FIELDS}
    }
  }
`;

export const EDIT_REWRITE_LINE = /* GraphQL */ `
  mutation EditRewriteLine($jobId: ID!, $line: Int!, $text: String!) {
    editRewriteLine(jobId: $jobId, line: $line, text: $text) {
      ${FIELDS}
    }
  }
`;

export const ANSWER_FORM_QUESTION = /* GraphQL */ `
  mutation AnswerFormQuestion($jobId: ID!, $question: String!) {
    answerFormQuestion(jobId: $jobId, question: $question) {
      question
      answer
      source
    }
  }
`;

export const jobRewriteKey = (jobId: string) => ['jobRewrite', jobId] as const;

/** The job's rewrite, or null when it has none yet. */
export function useJobRewrite(jobId: string) {
  return useQuery({
    queryKey: jobRewriteKey(jobId),
    queryFn: async () =>
      (await graphqlClient.request<{ jobRewrite: Rewrite | null }>(JOB_REWRITE, { jobId }))
        .jobRewrite,
  });
}

/** The prompt for your own AI chat; asked for only when you need it (no key). */
export function useRewritePrompt(jobId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...jobRewriteKey(jobId), 'prompt'],
    enabled,
    queryFn: async () =>
      (await graphqlClient.request<{ rewritePrompt: string }>(REWRITE_PROMPT, { jobId }))
        .rewritePrompt,
  });
}

/** After a change: the rewrite is shown at once, and the job's resume and score load again. */
function useSaved(jobId: string) {
  const queryClient = useQueryClient();
  return (rewrite: Rewrite) => {
    queryClient.setQueryData(jobRewriteKey(jobId), rewrite);
    void queryClient.invalidateQueries({ queryKey: jobInsightsKey(jobId) });
  };
}

/** Rewrites the job's resume with your AI key. */
export function useRewriteResume(jobId: string) {
  const saved = useSaved(jobId);
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ rewriteResume: Rewrite }>(REWRITE_RESUME, { jobId }))
        .rewriteResume,
    onSuccess: saved,
  });
}

/** Reads the changes list you pasted from your AI chat. */
export function useSaveRewriteReply(jobId: string) {
  const saved = useSaved(jobId);
  return useMutation({
    mutationFn: async (text: string) =>
      (
        await graphqlClient.request<{ saveRewriteReply: Rewrite }>(SAVE_REWRITE_REPLY, {
          jobId,
          text,
        })
      ).saveRewriteReply,
    onSuccess: saved,
  });
}

/** ✓ / ✕ on one change (by its line), or on all of them (line null). */
export function useChooseRewrite(jobId: string) {
  const saved = useSaved(jobId);
  return useMutation({
    mutationFn: async ({ line, keep }: { line: number | null; keep: boolean }) =>
      (
        await graphqlClient.request<{ chooseRewrite: Rewrite }>(CHOOSE_REWRITE, {
          jobId,
          keep,
          line,
        })
      ).chooseRewrite,
    onSuccess: saved,
  });
}

/** ✎ in the resume preview: your own wording for one line, kept at once. */
export function useEditRewriteLine(jobId: string) {
  const saved = useSaved(jobId);
  return useMutation({
    mutationFn: async ({ line, text }: { line: number; text: string }) =>
      (
        await graphqlClient.request<{ editRewriteLine: Rewrite }>(EDIT_REWRITE_LINE, {
          jobId,
          line,
          text,
        })
      ).editRewriteLine,
    onSuccess: saved,
  });
}

/** Answers one form question; a new answer joins your saved answers. */
export function useAnswerFormQuestion(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (question: string) =>
      (
        await graphqlClient.request<{ answerFormQuestion: FormAnswer }>(ANSWER_FORM_QUESTION, {
          jobId,
          question,
        })
      ).answerFormQuestion,
    onSuccess: (answer) => {
      if (answer.source === 'AI') void queryClient.invalidateQueries({ queryKey: savedAnswersKey });
    },
  });
}
