import { describe, expect, it, vi } from 'vitest';
import type { BatchPage } from './job-batches';
import { forEachBatch } from './job-batches';
import { buildCorpus, CorpusBuilder } from './terms';

const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));

/** A fake findMany: rows after the cursor, ordered by id. */
function load(page: BatchPage) {
  const start = page.cursor ? rows.findIndex((r) => r.id === page.cursor?.id) + 1 : 0;
  return Promise.resolve(rows.slice(start, start + page.take));
}

describe('forEachBatch', () => {
  it('goes through every row once, a batch at a time', async () => {
    const batches: string[][] = [];
    await forEachBatch(
      load,
      (batch) => {
        batches.push(batch.map((r) => r.id));
      },
      2,
    );
    expect(batches).toEqual([['a', 'b'], ['c', 'd'], ['e']]);
  });

  it('stops after an empty list without calling `use`', async () => {
    const use = vi.fn();
    await forEachBatch(() => Promise.resolve([]), use, 2);
    expect(use).not.toHaveBeenCalled();
  });
});

describe('CorpusBuilder', () => {
  it('counts the same in batches as all at once', () => {
    const jobs = [
      { description: 'React and TypeScript', language: 'en', city: 'Berlin', skills: ['React'] },
      { description: null, language: null, city: 'Munich', skills: ['Kafka'] },
      { description: 'Kafka streams and React', language: 'en', city: null, skills: [] },
    ];
    const builder = new CorpusBuilder();
    builder.add(jobs.slice(0, 2));
    builder.add(jobs.slice(2));
    expect(builder.build()).toEqual(buildCorpus(jobs));
    expect(builder.build().frequencies.documents).toBe(2);
  });
});
