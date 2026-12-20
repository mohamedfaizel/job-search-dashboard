import type { Profile } from '@jobsearch/data';
import { achievementIdeas, useSaveAchievements } from '@jobsearch/data';
import { Check, Trophy, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

/**
 * Right after a resume upload: "Save these to your achievements?" The resume lines with numbers
 * (found without AI), all ticked at first; you untick what isn't a real achievement and save.
 */
export function AchievementOffer({ profile }: { profile: Profile }) {
  const t = useTranslations('Profile.achievementOffer');
  const errorText = useErrorText();
  const save = useSaveAchievements();
  const [ideas] = useState(() => achievementIdeas(profile.resumeText, profile.achievements));
  const [ticked, setTicked] = useState(() => new Set(ideas));
  const [closed, setClosed] = useState(false);

  if (closed || !ideas.length) return null;
  if (save.isSuccess) {
    return (
      <p role="status" className="text-sm text-emerald-700">
        <Icon icon={Check} size="xs" inline />
        {t('saved', { count: save.variables.lines.length })}
      </p>
    );
  }
  const chosen = ideas.filter((idea) => ticked.has(idea));

  return (
    <section
      aria-labelledby="achievement-offer"
      className="space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-3"
    >
      <h3 id="achievement-offer" className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon icon={Trophy} className="text-amber-600" />
        {t('title')}
      </h3>
      <p className="text-xs text-slate-600">{t('hint')}</p>
      <ul className="space-y-1">
        {ideas.map((idea) => (
          <li key={idea}>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={ticked.has(idea)}
                onChange={() => {
                  setTicked((now) => {
                    const next = new Set(now);
                    if (next.has(idea)) next.delete(idea);
                    else next.add(idea);
                    return next;
                  });
                }}
                className="mt-0.5 accent-slate-900"
              />
              {idea}
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Tip text={t('saveTip')}>
          <button
            type="button"
            disabled={!chosen.length || save.isPending}
            onClick={() => {
              save.mutate({ profile, lines: chosen });
            }}
            className="inline-flex items-center gap-1 rounded-md border border-amber-500 bg-brand-400 px-3 py-1 text-xs font-semibold text-slate-900 disabled:opacity-50"
          >
            <Icon icon={Check} size="xs" />
            {t('save', { count: chosen.length })}
          </button>
        </Tip>
        <Tip text={t('notNowTip')}>
          <button
            type="button"
            onClick={() => {
              setClosed(true);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700"
          >
            <Icon icon={X} size="xs" />
            {t('notNow')}
          </button>
        </Tip>
      </div>
      {save.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(save.error)}
        </p>
      )}
    </section>
  );
}
