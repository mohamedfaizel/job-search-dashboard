/** How many jobs are read from the database at a time when going through a whole list. */
export const JOB_BATCH = 500;

/** One page of a `findMany` ordered by id, starting after `after`. */
export interface BatchPage {
  orderBy: { id: 'asc' };
  take: number;
  skip?: number;
  cursor?: { id: string };
}

/**
 * Reads rows a batch at a time (ordered by id) and hands each batch to `use`, so a long list of
 * jobs with their ad texts never sits in memory all at once.
 */
export async function forEachBatch<T extends { id: string }>(
  load: (page: BatchPage) => Promise<T[]>,
  use: (rows: T[]) => void | Promise<void>,
  size = JOB_BATCH,
): Promise<void> {
  let after: string | undefined;
  for (;;) {
    const rows = await load({
      orderBy: { id: 'asc' },
      take: size,
      ...(after === undefined ? {} : { skip: 1, cursor: { id: after } }),
    });
    if (rows.length > 0) await use(rows);
    if (rows.length < size) return;
    after = rows[rows.length - 1]?.id;
  }
}
