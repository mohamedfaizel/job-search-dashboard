import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveRunMode, runsBackground, servesRequests } from './run-mode';

function envFile(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'run-mode-')), '.env');
  writeFileSync(file, text);
  return file;
}

describe('resolveRunMode', () => {
  it('is all when nothing is set, so pnpm dev and one server work as before', () => {
    expect(resolveRunMode({}, [])).toBe('all');
    expect(resolveRunMode({ RUN_MODE: '' }, [])).toBe('all');
  });

  it('reads the environment, in any case and with spaces', () => {
    expect(resolveRunMode({ RUN_MODE: 'api' }, [])).toBe('api');
    expect(resolveRunMode({ RUN_MODE: ' Worker ' }, [])).toBe('worker');
  });

  it('reads a .env file when the environment has none, and the environment wins', () => {
    const file = envFile('RUN_MODE=worker\n');
    expect(resolveRunMode({}, ['/no/such/file', file])).toBe('worker');
    expect(resolveRunMode({ RUN_MODE: 'api' }, [file])).toBe('api');
  });

  it('stops on a wrong value instead of guessing', () => {
    expect(() => resolveRunMode({ RUN_MODE: 'wroker' }, [])).toThrow(/all, api or worker/);
  });
});

describe('what each mode runs', () => {
  it('splits requests from background work', () => {
    expect([servesRequests('all'), runsBackground('all')]).toEqual([true, true]);
    expect([servesRequests('api'), runsBackground('api')]).toEqual([true, false]);
    expect([servesRequests('worker'), runsBackground('worker')]).toEqual([false, true]);
  });
});
