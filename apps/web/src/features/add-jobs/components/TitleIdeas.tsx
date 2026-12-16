import { MAX_TITLES, similarTitles, splitTitles } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { TipButton } from '../../../components/TipButton';

interface Props {
  /** The job titles field's text: "Backend Developer, Java Entwickler". */
  value: string;
  onChange: (text: string) => void;
}

/**
 * "Add similar titles": English and German names for the same job, from a built-in list. ✓ adds
 * one to the titles field, ✕ skips it. Stops offering ✓ at {@link MAX_TITLES} titles.
 */
export function TitleIdeas({ value, onChange }: Props) {
  const t = useTranslations('AddJobs.titleIdeas');
  const [open, setOpen] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const titles = splitTitles(value);
  const ideas = similarTitles(titles).filter((title) => !skipped.includes(title));
  const full = titles.length >= MAX_TITLES;

  if (!open) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          + {t('open')}
        </button>
        <InfoTip label={t('aboutLabel')} text={t('about')} />
      </div>
    );
  }

  return (
    <div className="space-y-1.5" role="group" aria-label={t('heading')}>
      {ideas.length === 0 ? (
        <p className="text-xs text-slate-600">{titles.length ? t('none') : t('typeFirst')}</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {ideas.map((title) => (
            <li
              key={title}
              className="inline-flex items-center gap-1 rounded-full border border-slate-300 py-0.5 pr-0.5 pl-2.5 text-xs"
            >
              {title}
              <TipButton
                tip={t('add', { title })}
                tone="yes"
                disabled={full}
                onClick={() => {
                  onChange([...titles, title].join(', '));
                }}
              >
                <Icon icon={Check} />
              </TipButton>
              <TipButton
                tip={t('skip', { title })}
                tone="no"
                onClick={() => {
                  setSkipped([...skipped, title]);
                }}
              >
                <Icon icon={X} />
              </TipButton>
            </li>
          ))}
        </ul>
      )}
      {full && ideas.length > 0 && (
        <p className="text-xs text-slate-600">{t('full', { max: MAX_TITLES })}</p>
      )}
    </div>
  );
}
