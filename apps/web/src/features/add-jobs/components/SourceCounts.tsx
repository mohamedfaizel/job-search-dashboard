import type { SourceCount } from '@jobsearch/data';
import { useTranslations } from 'next-intl';

/** The names an "Errors" sentence needs filled in, such as "source" in "{source} isn't answering". */
function placeholdersOf(message: string): string[] {
  return [...message.matchAll(/\{(\w+)[,}]/g)].map((match) => match[1] ?? '');
}

/** After a run across many sources: what each one found, or why it was skipped. */
export function SourceCounts({ counts }: { counts: SourceCount[] }) {
  const t = useTranslations('AddJobs.sync');
  const errors = useTranslations('Errors');

  // A skipped source only sends its error code, not the error's details. We know the source's
  // name, so we fill in {source}. A sentence that needs anything else we can't fill in, so we
  // show the code instead of a broken sentence.
  const reason = (code: string, source: string) => {
    if (!errors.has(code)) return code;
    const values = { source };
    const needed = placeholdersOf(errors.raw(code) as string);
    if (needed.some((name) => !(name in values))) return code;
    return errors(code, values);
  };

  return (
    <ul className="space-y-0.5 text-xs">
      {counts.map((count) => {
        const name = t(`sources.${count.source}.name`);
        return (
          <li key={count.source}>
            <span className="font-semibold">{name}</span>:{' '}
            {count.skipped
              ? t('sourceSkipped', { reason: reason(count.skipped, name) })
              : t('sourceCount', { fetched: count.fetched, created: count.created })}
          </li>
        );
      })}
    </ul>
  );
}
