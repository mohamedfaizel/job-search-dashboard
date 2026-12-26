import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { resetAiStatus } from '../../../lib/ai-status';
import {
  alertSkipped,
  applications,
  applyQueue,
  rewrite,
  chromeJobs,
  deletedIds,
  downloads,
  funnel,
  gmailAccounts,
  haveTerms,
  hiddenIds,
  interviewAt,
  interviewPrep,
  jobLanguages,
  jobResume,
  kitRun,
  kitRunChange,
  mailSuggestions,
  me,
  messageTemplates,
  offerNote,
  removedTerms,
  requests,
  salary,
  savedAnswers,
  savedSearches,
  server,
  skipRules,
  tableSettings,
  trust,
  watchSuggestions,
} from './server';

// The first render of the big jobs table can take over a second on a busy CI runner (turbo runs
// every package's tests at once), longer than findBy*'s 1 s default. Waiting longer only slows
// a test that is about to fail anyway.
configure({ asyncUtilTimeout: 5000 });

// jsdom doesn't lay out pages, so it has no scrollIntoView.
Element.prototype.scrollIntoView = () => undefined;

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  requests.length = 0;
  messageTemplates.length = 0;
  Object.assign(skipRules, { words: [], skipGerman: true });
  hiddenIds.clear();
  deletedIds.clear();
  alertSkipped.count = 0;
  chromeJobs.length = 0;
  watchSuggestions.length = 0;
  applications.length = 0;
  funnel.current = null;
  trust.clear();
  salary.current = null;
  offerNote.current = null;
  mailSuggestions.length = 0;
  Object.assign(gmailAccounts, { configured: false, count: 0, found: 0 });
  applyQueue.length = 0;
  Object.assign(rewrite, { current: null, next: null, error: null });
  savedSearches.length = 0;
  kitRun.current = null;
  kitRunChange.current = {};
  removedTerms.length = 0;
  haveTerms.length = 0;
  jobLanguages.current = null;
  Object.assign(me, { aiProvider: 'ANTHROPIC', keys: ['ANTHROPIC'] });
  savedAnswers.length = 0;
  jobResume.current = null;
  interviewPrep.current = null;
  interviewAt.current = null;
  tableSettings.current = null;
  downloads.length = 0;
  localStorage.clear();
  // What's new is seen, so it doesn't sit on top of every My Jobs test.
  localStorage.setItem('jsh.whatsNew.2026-11', '1');
  resetAiStatus();
});
afterAll(() => {
  server.close();
});

// jsdom doesn't implement <dialog> fully yet; give it the methods we use.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.open = true;
  },
  show(this: HTMLDialogElement) {
    this.open = true;
  },
  close(this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  },
});

// jsdom can't download files: record the links the app clicks to download instead.
const realClick = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'click')?.value as
  ((this: HTMLElement) => void) | undefined;
HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
  if (this.hasAttribute('download')) downloads.push(this.href);
  else realClick?.call(this);
};
