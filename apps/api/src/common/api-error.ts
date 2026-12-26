import { HttpException } from '@nestjs/common';
import type { GraphQLFormattedError } from 'graphql';

/**
 * Every error the screens can show has a code. The web app turns the code into a sentence in
 * the language you picked (messages/*.json, "Errors"); the English `message` is only the fallback
 * for a code the web app doesn't know yet, and what logs and API clients read.
 */
export const API_ERROR_CODES = [
  'LOGIN_REQUIRED',
  'ADMIN_ONLY',
  'SIGNUP_CLOSED',
  'INVITE_NEEDED',
  'INVITE_INVALID',
  'INVITE_NOT_FOUND',
  'POOL_HAS_OWN_KEY',
  'POOL_ASK_LATER',
  'POOL_EMPTY',
  'POOL_NO_REQUEST',
  'POOL_KEY_NOT_FOUND',
  'POOL_LIMIT_REACHED',
  'KEY_REQUEST_NOT_FOUND',
  'KEY_REQUEST_DONE',
  'SAVED_SEARCHES_FULL',
  'EMAIL_TAKEN',
  'WRONG_LOGIN',
  'TOO_MANY_TRIES',
  'LOCALE_UNKNOWN',
  'JOB_NOT_FOUND',
  'SALARY_ORDER',
  'FILE_REQUIRED',
  'PHOTO_REQUIRED',
  'RESUME_FILE_TYPE',
  'RESUME_NO_TEXT',
  'RESUME_EMPTY',
  'RESUME_TOO_LONG',
  'INTERVIEW_PREP_EMPTY',
  'INTERVIEW_PREP_TOO_LONG',
  'MASTER_RESUME_FIRST',
  'LANGUAGE_UNKNOWN',
  'LANGUAGE_IS_MASTER',
  'JOB_RESUME_FILE_TYPE',
  'JOB_RESUME_MISSING',
  'REPLY_PART_TOO_LONG',
  'COVER_LETTER_MISSING',
  'TERM_LENGTH',
  'LANGUAGES_LENGTH',
  'ANSWER_LENGTH',
  'ANSWER_NOT_FOUND',
  'STORY_INVALID',
  'STORY_NOT_FOUND',
  'STORIES_FULL',
  'TEMPLATE_INVALID',
  'ANSWERS_INVALID',
  'NOT_IN_QUEUE',
  'QUEUE_REPLY_EMPTY',
  'SAVED_SEARCH_NOT_FOUND',
  'SYNC_RUN_NOT_FOUND',
  'SAVED_SEARCH_NAME_TAKEN',
  'NOTHING_TO_CONTINUE',
  'NO_BOARD_FOR_COUNTRY',
  'INVALID_BOARD',
  'NO_BOARDS',
  'TAILOR_FIRST',
  'NO_COVER_LETTER',
  'QUEUE_NO_KITS',
  'JOB_NO_DESCRIPTION',
  'MATCHER_RESUME_FIRST',
  'MATCHER_FILE_FIRST',
  'MATCHER_BUSY',
  'PHOTO_TYPE',
  'PHOTO_TOO_BIG',
  'PHOTO_MISSING',
  'DOCX_TEMPLATE_FIRST',
  'DOCX_NOT_WORD',
  'GMAIL_NOT_CONFIGURED',
  'GMAIL_ACCOUNT_NOT_FOUND',
  'SUGGESTION_NOT_FOUND',
  'SUGGESTION_ANSWERED',
  'DESIGN_REPLY',
  'API_KEY_INVALID',
  'JOBHUNTER_TOKEN_MISSING',
  'API_KEY_NOT_FOUND',
  'AI_KEY_MISSING',
  'AI_SCORE_NEEDS_OTHER_AI',
  'AI_SCORE_OFF',
  'AI_BACKUP_INVALID',
  'RESUME_BUILD_INVALID',
  'RESUME_REPLY_EMPTY',
  'SECTION_NOT_FOUND',
  'AI_CALL_FAILED',
  'SUGGESTION_UNREADABLE',
  'COVER_LETTER_EMPTY',
  'REWRITE_OTHER_LANGUAGE',
  'REWRITE_REPLY_UNREADABLE',
  'REWRITE_MISSING',
  'LINE_LENGTH',
  'LINE_MISSING',
  'QUESTION_LENGTH',
  'ANSWER_EMPTY',
  'ACCOUNT_DISABLED',
  'USER_NOT_FOUND',
  'NOT_ON_YOURSELF',
  'CONFIRM_EMAIL_MISMATCH',
  'JOBHUNTER_TOKEN_REJECTED',
  'JOBHUNTER_NO_CREDITS',
  'SOURCE_DOWN',
  'JSEARCH_KEY_MISSING',
  'JSEARCH_KEY_REJECTED',
  'JSEARCH_LIMIT_REACHED',
  'JSEARCH_BUSY',
  'ADZUNA_KEY_MISSING',
  'ADZUNA_KEY_REJECTED',
  'ADZUNA_BUSY',
  'THEJOBSAPI_KEY_MISSING',
  'THEJOBSAPI_KEY_REJECTED',
  'THEJOBSAPI_LIMIT_REACHED',
  'THEJOBSAPI_BUSY',
  'THEJOBSAPI_COUNTRY_NOT_IN_PLAN',
  'JOB_ALREADY_LISTED',
  'MESSAGE_LENGTH',
  'MESSAGE_LIMIT',
  'CONVERSATION_NOT_FOUND',
  'NOTIFICATION_NOT_FOUND',
  'AUTOPILOT_LIMITS',
  'PUSH_TOKEN_INVALID',
  'KITS_NOTHING_TO_WRITE',
  'KITS_QUEUE_EMPTY',
  'KIT_PARTS_EMPTY',
  'UNKNOWN_ALERT_SENDER',
  'NO_CAREER_PAGE',
  'NO_SAVED_SEARCH',
  'LAST_ADMIN',
  'BAD_LINK',
  'BLOCKED_SITE',
  'PAGE_UNREACHABLE',
  'NOT_A_PAGE',
  'NO_JOB_INFO',
  'NO_JOB_FOUND',
  'TOO_MANY_PAGES',
  'DELETE_TOO_MANY',
  'CLEANUP_DAYS',
  'LIMITS_UNAVAILABLE',
  'TOO_MANY_JOBS',
  'NOT_ADDED_BY_HAND',
  'PEOPLE_DISABLED',
  'ROLLOUT_LOCKED',
  'ALLOWLIST_FULL',
  'GMAIL_SEND_OFF',
  'GMAIL_SEND_NOT_ALLOWED',
  'SEND_NOT_EMAIL',
  'SEND_OLD_VERSION',
  'CONTACT_NO_EMAIL',
  'CONTACT_BLOCKED',
  'SEND_NOT_ALLOWED',
  'SEND_TOO_EARLY',
  'SEND_DAILY_LIMIT',
  'SEND_NOT_UNKNOWN',
  'CONTACT_NOT_FOUND',
  'CONTACT_NAME_INVALID',
  'CONTACT_SUPPRESSED',
  'WEBSITE_INVALID',
  'CONTACT_MERGE_EMAILS',
  'AI_DAILY_LIMIT',
  'PEOPLE_SEARCH_LIMIT',
  'BRAVE_KEY_MISSING',
  'HUNTER_KEY_MISSING',
  'BRAVE_KEY_REJECTED',
  'BRAVE_NO_CREDITS',
  'BRAVE_BUSY',
  'WEB_SEARCH_DAILY_LIMIT',
  'CONTACT_BLOCK_IMPOSSIBLE',
  'CONTACT_EMAIL_INVALID',
  'OUTREACH_DISABLED',
  'OUTREACH_NOT_FOUND',
  'OUTREACH_PURPOSE_NOT_ALLOWED',
  'OUTREACH_CHANNEL_NOT_ALLOWED',
  'OUTREACH_BAD_STATUS_CHANGE',
  'OUTREACH_NOTHING_TO_UNDO',
  'OUTREACH_TOO_LONG',
  'OUTREACH_EMPTY',
  'OUTREACH_DATE_INVALID',
  'FOLLOW_UP_DATE_INVALID',
  'FOLLOW_UP_LIMIT',
  'OUTREACH_LIMIT',
  'AI_ANSWER_INVALID',
  'OFFER_AMOUNT_INVALID',
  'OFFER_NOTE_NOT_FOUND',
  'NOT_AN_OFFER',
  'CODE_EXPIRED',
  'CODE_WRONG',
  'CODE_WAIT',
  'TWO_STEP_ON',
  'TWO_STEP_NOT_STARTED',
  'GOOGLE_FAILED',
  'GOOGLE_DENIED',
  'GOOGLE_UNVERIFIED',
  'NO_AD_TEXT',
  'TRANSLATE_LIMIT',
  'LANGUAGE_INVALID',
  'VIDEO_LINK',
  'VIDEO_EXISTS',
  'VIDEO_TITLE',
  'VIDEO_NOT_FOUND',
  'VIDEO_LIST_FULL',
  'VIDEO_ORDER',
  'PHONE_APP_VERSION',
  'PHONE_APP_LINK',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Values a message can use, e.g. { max: 20000 } for "at most {max} characters". */
export type ApiErrorParams = Record<string, string | number>;

/**
 * Builds a Nest exception that carries a code (and its values) next to the English message:
 * `throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${id} not found`, { id })`.
 */
export function apiError<T extends HttpException>(
  Exception: new (body: object) => T,
  code: ApiErrorCode,
  message: string,
  params: ApiErrorParams = {},
): T {
  return new Exception({ message, code, params });
}

/**
 * Apollo's formatError: copies the code and values of an `apiError` into the error's
 * `extensions` (`apiCode`, `apiParams`), so the web app can pick the right sentence.
 */
export function withApiError(
  formatted: GraphQLFormattedError,
  error: unknown,
): GraphQLFormattedError {
  const thrown = (error as { originalError?: unknown } | undefined)?.originalError;
  const body = thrown instanceof HttpException ? thrown.getResponse() : undefined;
  if (typeof body !== 'object' || !('code' in body)) return formatted;
  const { code, params } = body as { code: string; params?: ApiErrorParams };
  return {
    ...formatted,
    extensions: { ...formatted.extensions, apiCode: code, apiParams: params ?? {} },
  };
}

/**
 * Takes out what callers don't need: Nest's copy of the thrown error (`originalError`) and any
 * stack trace. In production also the "Did you mean …?" hints, which would tell a stranger
 * the names in our API even though its full description (introspection) is switched off.
 */
export function withoutInternals(
  formatted: GraphQLFormattedError,
  production = process.env['NODE_ENV'] === 'production',
): GraphQLFormattedError {
  const extensions = { ...formatted.extensions };
  delete extensions['originalError'];
  delete extensions['stacktrace'];
  return {
    ...formatted,
    message: production ? formatted.message.replace(/ Did you mean .*\?$/, '') : formatted.message,
    ...(formatted.extensions ? { extensions } : {}),
  };
}

/** Apollo's formatError: the code for the web app, without the internals. */
export function formatApiError(formatted: GraphQLFormattedError, error: unknown) {
  return withoutInternals(withApiError(formatted, error));
}
