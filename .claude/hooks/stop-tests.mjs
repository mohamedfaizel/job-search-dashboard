// Stop hook: runs the unit tests of the packages this branch changed,
// before Claude is allowed to finish.
// Why: a line in CLAUDE.md is only a request. This hook makes the tests run.
// Exit 2 sends Claude back to fix the failing tests. Exit 0 lets it stop.
// Only unit tests run here. E2E tests need a real database, so they stay in CI.

import { execSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

// Run a git command. If git fails (for example, no origin/main), return nothing
// instead of stopping the hook.
function git(args) {
  try {
    return execSync(`git ${args}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

// Without installed packages we cannot run tests, so let Claude stop.
if (!existsSync('node_modules')) process.exit(0);

// Files changed on this branch: committed vs origin/main, uncommitted, and new files.
const changed = new Set(
  [
    ...git('diff --name-only origin/main...HEAD').split('\n'),
    ...git('diff --name-only HEAD').split('\n'),
    ...git('ls-files --others --exclude-standard').split('\n'),
  ].filter(Boolean),
);

const touches = (dir) => [...changed].some((file) => file.startsWith(`${dir}/`));

const packages = ['apps/api', 'apps/web', 'apps/mobile', 'packages/data'];
const toTest = packages.filter(touches);

// The web app uses packages/data, so a change there also tests the web app.
if (touches('packages/data') && !toTest.includes('apps/web')) toTest.push('apps/web');

// Nothing relevant changed, so there is nothing to test.
if (toTest.length === 0) process.exit(0);

let failed = false;
for (const dir of toTest) {
  console.error(`Running unit tests in ${dir} ...`);
  const run = spawnSync('pnpm', ['--filter', `./${dir}`, 'test'], {
    encoding: 'utf8',
    shell: true, // needed on Windows, where pnpm is pnpm.cmd
    env: { ...process.env, CI: 'true' }, // stops watch mode
  });
  if (run.status !== 0) {
    failed = true;
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
    // Claude reads stderr, so print the end of the output where the errors are.
    console.error(
      `Tests failed in ${dir}. Last lines of output:\n${output.split('\n').slice(-60).join('\n')}`,
    );
  }
}

if (failed) {
  console.error('Fix the failing tests above before finishing.');
  process.exit(2);
}
console.error('Unit tests passed in all changed packages.');
process.exit(0);
