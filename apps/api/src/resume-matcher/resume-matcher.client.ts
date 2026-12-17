import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  RmHealthResponse,
  RmCoverLetterResponse,
  RmImprovePreviewResponse,
  RmImproveResponse,
  RmJobUploadResponse,
  RmResumeUploadResponse,
  RmStatusResponse,
} from './resume-matcher.types';

/** The health check is instant; the status check waits for one small AI call. */
const HEALTH_TIMEOUT_MS = 5_000;
const STATUS_TIMEOUT_MS = 30_000;
/** An upload waits while Resume-Matcher's AI reads the resume into sections. */
const UPLOAD_TIMEOUT_MS = 180_000;
const DELETE_TIMEOUT_MS = 15_000;
const JOB_UPLOAD_TIMEOUT_MS = 15_000;
/** Resume-Matcher gives up on its own after 240 s, so wait a little longer than that. */
const PREVIEW_TIMEOUT_MS = 270_000;
const COVER_LETTER_TIMEOUT_MS = 120_000;
/** Resume-Matcher prints the PDF in a headless browser, which takes a few seconds. */
const PDF_TIMEOUT_MS = 60_000;

/** Resume-Matcher answered, but with an error status. `detail` is its own message. */
export class ResumeMatcherHttpError extends ServiceUnavailableException {
  constructor(
    readonly path: string,
    readonly rmStatus: number,
    readonly detail: string | null,
  ) {
    super(`Resume-Matcher ${path} failed: ${rmStatus}${detail ? ` (${detail})` : ''}`);
  }
}

/**
 * Talks to Resume-Matcher's REST API. Resume-Matcher has no logins of its own, so only this
 * server calls it: the browser never sees its address, and every request has already passed
 * our own login check.
 */
@Injectable()
export class ResumeMatcherClient {
  constructor(private readonly config: ConfigService) {}

  /** False when RESUME_MATCHER_URL is not set, so the feature can stay switched off. */
  get isConfigured(): boolean {
    return this.baseUrl !== null;
  }

  health(): Promise<RmHealthResponse> {
    return this.request<RmHealthResponse>('GET', '/health', HEALTH_TIMEOUT_MS);
  }

  status(): Promise<RmStatusResponse> {
    return this.request<RmStatusResponse>('GET', '/status', STATUS_TIMEOUT_MS);
  }

  /** Sends a PDF or Word file; Resume-Matcher stores it as a master resume and reads it. */
  uploadResume(file: { name: string; type: string; bytes: Uint8Array }) {
    const body = new FormData();
    body.append('file', new Blob([file.bytes], { type: file.type }), file.name);
    return this.request<RmResumeUploadResponse>('POST', '/resumes/upload', UPLOAD_TIMEOUT_MS, body);
  }

  async deleteResume(resumeId: string): Promise<void> {
    await this.request('DELETE', `/resumes/${encodeURIComponent(resumeId)}`, DELETE_TIMEOUT_MS);
  }

  /**
   * Puts one key into Resume-Matcher's key store; an empty string removes it. Resume-Matcher
   * keeps one key per provider, for everyone, so the AI queue sets the right one per run.
   */
  async setApiKeys(keys: { anthropic?: string; openai?: string; google?: string }): Promise<void> {
    await this.request('POST', '/config/api-keys', HEALTH_TIMEOUT_MS, keys);
  }

  /** Picks the provider and model Resume-Matcher's next AI calls use (on their own endpoint). */
  async setLlm(provider: string, model: string, apiKey: string): Promise<void> {
    await this.request('PUT', '/config/llm-api-key', HEALTH_TIMEOUT_MS, {
      provider,
      model,
      // Proves we know the key; it is not stored by this call.
      api_key: apiKey,
      // Null clears any custom endpoint, so the key only ever goes to the provider itself.
      api_base: null,
    });
  }

  /** Stores a job description (no AI yet) and returns Resume-Matcher's id for it. */
  async uploadJob(description: string, resumeId: string): Promise<string> {
    const res = await this.request<RmJobUploadResponse>(
      'POST',
      '/jobs/upload',
      JOB_UPLOAD_TIMEOUT_MS,
      { job_descriptions: [description], resume_id: resumeId },
    );
    const jobId = res.job_id[0];
    if (!jobId) throw new ServiceUnavailableException('Resume-Matcher returned no job id');
    return jobId;
  }

  /**
   * Tailors the resume to the job without saving it, and scores the result. Several AI calls,
   * so it takes a minute or two. The "nudge" prompt asks for minimal edits: the score stays
   * close to your resume as it is, and fewer rewrites mean fewer tokens.
   */
  improvePreview(resumeId: string, jobId: string): Promise<RmImprovePreviewResponse> {
    return this.request<RmImprovePreviewResponse>(
      'POST',
      '/resumes/improve/preview',
      PREVIEW_TIMEOUT_MS,
      { resume_id: resumeId, job_id: jobId, prompt_id: 'nudge' },
    );
  }

  /**
   * Tailors the resume to the job and saves the result in Resume-Matcher as a new resume
   * (with the default prompt, which edits more than the "nudge" used for matching).
   */
  improve(resumeId: string, jobId: string): Promise<RmImproveResponse> {
    return this.request<RmImproveResponse>('POST', '/resumes/improve', PREVIEW_TIMEOUT_MS, {
      resume_id: resumeId,
      job_id: jobId,
    });
  }

  /** Writes a cover letter for a tailored resume (one AI call) and saves it with that resume. */
  async generateCoverLetter(tailoredResumeId: string): Promise<string> {
    const res = await this.request<RmCoverLetterResponse>(
      'POST',
      `/resumes/${encodeURIComponent(tailoredResumeId)}/generate-cover-letter`,
      COVER_LETTER_TIMEOUT_MS,
      {},
    );
    return res.content;
  }

  /** The resume as a PDF, printed by Resume-Matcher. */
  resumePdf(resumeId: string): Promise<Uint8Array> {
    return this.requestBytes(`/resumes/${encodeURIComponent(resumeId)}/pdf`);
  }

  /** The cover letter saved with a tailored resume, as a PDF. */
  coverLetterPdf(resumeId: string): Promise<Uint8Array> {
    return this.requestBytes(`/resumes/${encodeURIComponent(resumeId)}/cover-letter/pdf`);
  }

  private async requestBytes(path: string): Promise<Uint8Array> {
    const res = await this.send('GET', path, PDF_TIMEOUT_MS);
    return new Uint8Array(await res.arrayBuffer());
  }

  private get baseUrl(): string | null {
    const url = this.config.get<string>('RESUME_MATCHER_URL')?.trim();
    return url ? url.replace(/\/+$/, '') : null;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    timeoutMs: number,
    body?: FormData | Record<string, unknown>,
  ): Promise<T> {
    const res = await this.send(method, path, timeoutMs, body);
    return (await res.json()) as T;
  }

  /** Sends one request; throws a message for the user unless the answer is 2xx. */
  private async send(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    timeoutMs: number,
    body?: FormData | Record<string, unknown>,
  ): Promise<Response> {
    const baseUrl = this.baseUrl;
    if (!baseUrl) {
      throw new ServiceUnavailableException('RESUME_MATCHER_URL is not set in .env');
    }

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api/v1${path}`, {
        method,
        ...encodeBody(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // Connection refused (container stopped) or the timeout fired.
      const reason =
        error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : 'is not reachable';
      throw new ServiceUnavailableException(`Resume-Matcher at ${baseUrl} ${reason}`);
    }

    if (!res.ok) {
      throw new ResumeMatcherHttpError(path, res.status, await readDetail(res));
    }
    return res;
  }
}

/** A Resume-Matcher failure as one sentence for the user, saying what to do next. */
export function describeError(error: unknown): string {
  if (error instanceof ResumeMatcherHttpError) return error.detail ?? error.message;
  const text = error instanceof Error ? error.message : String(error);
  return text.includes('not reachable') ? `${text}. Start it with pnpm rm:up.` : text;
}

/** What every user sees when Resume-Matcher is off or down; the setup hint is for admins only. */
export const RM_UNAVAILABLE = 'Resume-Matcher is not available right now. Please try again later.';

/**
 * Like describeError, for a message saved for the user to read. Server setup (the address,
 * how to start it) stays in the logs and in the admin's Settings: users get RM_UNAVAILABLE.
 */
export function describeForUser(error: unknown): string {
  const http = error instanceof ResumeMatcherHttpError;
  if (error instanceof ServiceUnavailableException && !http) return RM_UNAVAILABLE;
  return describeError(error);
}

/** Like describeForUser, for a run on a job: a 404 there means its copy of your resume is gone. */
export function describeRunError(error: unknown): string {
  if (error instanceof ResumeMatcherHttpError && error.rmStatus === 404) {
    return 'Resume-Matcher no longer has your resume. Send it again on My profile, then try again.';
  }
  return describeForUser(error);
}

/** With a FormData body, fetch sets the multipart Content-Type (and its boundary) itself. */
function encodeBody(body: FormData | Record<string, unknown> | undefined): RequestInit {
  if (!body) return {};
  if (body instanceof FormData) return { body };
  return { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } };
}

/** FastAPI puts its error message in `detail`. Anything else is left out. */
async function readDetail(res: Response): Promise<string | null> {
  const json = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  return typeof json?.detail === 'string' ? json.detail : null;
}
