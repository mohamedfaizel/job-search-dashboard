import '@testing-library/jest-dom/vitest';
import {
  alertJobs,
  apiKeys,
  gmail,
  me,
  messageTemplates,
  myDesign,
  otherResumes,
  poolKey,
  requests,
  savedAnswers,
  server,
  skipRules,
  stories,
  storyDrafts,
  syncs,
  wordTemplate,
} from './server';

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
  apiKeys.length = 0;
  Object.assign(poolKey, {
    state: 'NONE',
    used: 0,
    poolEmpty: false,
    readyAt: null,
    requestedAt: null,
    note: null,
    askAgainAt: null,
  });
  me.aiProvider = 'ANTHROPIC';
  me.aiBackup = null;
  syncs.length = 0;
  otherResumes.length = 0;
  savedAnswers.length = 0;
  stories.length = 0;
  storyDrafts.length = 0;
  Object.assign(gmail, {
    configured: true,
    accounts: [],
    found: 0,
    calendar: null,
    sending: false,
  });
  Object.assign(alertJobs, { on: false, skipped: 0, checkedAt: null, off: [] });
  window.history.replaceState(null, '', '/');
  wordTemplate.current = null;
  myDesign.current = null;
  // The profile page remembers its open tab; start each test on the first one.
  localStorage.clear();
});
afterAll(() => {
  server.close();
});
