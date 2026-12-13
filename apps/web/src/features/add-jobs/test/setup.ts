import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import {
  kitRun,
  noPoolKey,
  poolKey,
  requests,
  resetApiKeys,
  searchTips,
  server,
  session,
} from './server';

// Turbo runs every package's tests at once, so on a busy CI runner a query can take longer than
// findBy*'s 1 s default. Same setting as the dashboard's tests.
configure({ asyncUtilTimeout: 5000 });

// jsdom doesn't lay out pages, so it has no scrollIntoView.
Element.prototype.scrollIntoView = () => undefined;

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  requests.length = 0;
  searchTips.length = 0;
  resetApiKeys();
  kitRun.current = null;
  poolKey.current = noPoolKey();
  session.user = { ...session.user, role: 'ADMIN' };
});
afterAll(() => {
  server.close();
});
