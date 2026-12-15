import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/**
 * Which part of the app this process runs (approved design v4, PR 1):
 * - `api`: GraphQL and REST only. It saves background jobs but never runs them, and runs no
 *   timed tasks (crons).
 * - `worker`: runs background jobs and timed tasks, with no web port.
 * - `all`: both in one process. The default, so `pnpm dev` and a single server work as before.
 */
export type RunMode = 'all' | 'api' | 'worker';

const MODES: readonly RunMode[] = ['all', 'api', 'worker'];

/** The same .env files ConfigModule reads, in the same order (the first one that has it wins). */
const ENV_FILES = ['../../.env', '.env'];

/** A setting from a .env file, for when it isn't set in the environment itself. */
function fromEnvFiles(files: readonly string[], name: string): string | undefined {
  for (const file of files) {
    try {
      const value = parseEnv(readFileSync(file, 'utf8'))[name];
      if (value !== undefined) return value;
    } catch {
      // No such file: try the next one.
    }
  }
  return undefined;
}

/**
 * A setting before Nest starts, when ConfigModule hasn't read the .env file yet. The environment
 * wins over a .env file, as in ConfigModule.
 */
export function earlySetting(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
  files: readonly string[] = ENV_FILES,
): string | undefined {
  return env[name] ?? fromEnvFiles(files, name);
}

/**
 * Reads RUN_MODE before Nest starts (see earlySetting).
 * A wrong value stops the start, so a typo can't quietly run everything in the wrong place.
 */
export function resolveRunMode(
  env: NodeJS.ProcessEnv = process.env,
  files: readonly string[] = ENV_FILES,
): RunMode {
  const raw = (earlySetting('RUN_MODE', env, files) ?? 'all').trim().toLowerCase();
  if (raw === '') return 'all';
  if (!MODES.includes(raw as RunMode)) {
    throw new Error(`RUN_MODE must be all, api or worker (it is "${raw}")`);
  }
  return raw as RunMode;
}

/** Does this mode answer web and phone requests? */
export function servesRequests(mode: RunMode): boolean {
  return mode !== 'worker';
}

/** Does this mode run background jobs and timed tasks? */
export function runsBackground(mode: RunMode): boolean {
  return mode !== 'api';
}
