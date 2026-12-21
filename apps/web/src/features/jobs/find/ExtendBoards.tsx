import type { ApiKeyKind, ImportSource, KeyedBoard } from '@jobsearch/data';
import { KEY_GUIDE, useSetApiKeyPaused } from '@jobsearch/data';
import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { KeyCheckBox } from '../../../components/KeyCheckBox';
import { Tip } from '../../../components/Tip';
import { AdzunaKey, JSearchKey } from '../../settings/components/ApiKeys';

/** The key box of one board, the same one Settings › API keys shows. */
function KeyBox({ source }: { source: ImportSource }) {
  if (source === 'JSEARCH') return <JSearchKey saved={null} nested />;
  if (source === 'ADZUNA') return <AdzunaKey saved={null} nested />;
  // JobsPipe: check the token once and show its credits, without the Key pool box.
  return <KeyCheckBox kind="JOBHUNTER" name="JobsPipe" />;
}

/**
 * "Extend job search": the job boards that need your own key, in one row of small cards. The
 * boards that need no key always run, so they are not shown. "+ Add key" opens the key box right
 * here; once a key is saved, Find jobs uses that board by itself, and its switch can pause it
 * without deleting the key.
 */
export function ExtendBoards({ boards }: { boards: readonly KeyedBoard[] }) {
  const t = useTranslations('Jobs.find');
  const names = useTranslations('Settings.keys.list.names');
  const pause = useSetApiKeyPaused();
  const [adding, setAdding] = useState<ImportSource | null>(null);
  const open = boards.find((b) => b.source === adding && b.status === 'off');

  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-700">{t('extendIntro')}</p>
      <ul className="grid gap-2 sm:grid-cols-3">
        {boards.map((board) => {
          const name = names(board.source);
          const on = !board.paused;
          return (
            <li
              key={board.source}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">{name}</span>
                <span className="block truncate text-xs text-slate-500">
                  {t(`boards.${board.source}`)}
                </span>
              </span>
              <span className="[&_button]:border-brand-400 [&_button]:ring-1 [&_button]:ring-brand-400">
                <GuideTip
                  id={KEY_GUIDE[board.source as ApiKeyKind]}
                  label={t('aboutBoard', { name })}
                />
              </span>
              {board.status === 'off' && (
                <Tip text={t('addKeyTip', { name })}>
                  <button
                    type="button"
                    aria-expanded={adding === board.source}
                    onClick={() => {
                      setAdding(adding === board.source ? null : board.source);
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-md bg-brand-400 px-2 text-xs font-semibold whitespace-nowrap text-black hover:bg-brand-300"
                  >
                    <Icon icon={Plus} size="xs" />
                    {t('addKey')}
                  </button>
                </Tip>
              )}
              {board.status === 'shared' && (
                <span className="text-xs whitespace-nowrap text-slate-600">{t('lent')}</span>
              )}
              {board.status === 'mine' && (
                <Tip text={t('switchTip', { name })}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={t('switchLabel', { name })}
                    disabled={pause.isPending}
                    onClick={() => {
                      pause.mutate({ kind: board.source as ApiKeyKind, paused: on });
                    }}
                    className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      on ? 'bg-slate-900' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-5 w-5 rounded-full transition-transform ${
                        on ? 'translate-x-5 bg-brand-400' : 'bg-white'
                      }`}
                    />
                  </button>
                </Tip>
              )}
            </li>
          );
        })}
      </ul>
      {open && (
        <div className="relative rounded-lg border border-brand-400 bg-white p-3">
          <Tip text={t('close')}>
            <button
              type="button"
              aria-label={t('close')}
              onClick={() => {
                setAdding(null);
              }}
              className="absolute top-2 right-2 rounded p-1 text-slate-500 hover:bg-slate-100"
            >
              <Icon icon={X} size="xs" />
            </button>
          </Tip>
          <KeyBox source={open.source} />
        </div>
      )}
    </div>
  );
}
