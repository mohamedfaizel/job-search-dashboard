'use client';

import type { SavedSearch } from '@jobsearch/data';
import { useMe, useSavedSearches } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { EDIT_SAVED_SEARCH, openQuickPanel } from '../../components/quickPanelEvents';
import { Tip } from '../../components/Tip';
import { useErrorText } from '../../i18n/useErrorText';
import { AddJobForm } from './components/AddJobForm';
import { ImportHistory } from './components/ImportHistory';
import { SyncPanel } from './components/SyncPanel';
import { Tabs } from './components/Tabs';

type TabId = 'import' | 'manual';

interface Opened {
  manual: boolean;
  forJobId: string | null;
  editId: number | null;
}

/**
 * "?tab=manual" opens Add a job by hand; "?for=<id>" also saves the form as the full ad of that
 * email job (the Claude in Chrome prompt links here). "?edit=<id>" puts that saved search into
 * the import form ("Edit" in the Quick panel on another page links here).
 */
function addParams(): Opened {
  if (typeof window === 'undefined') return { manual: false, forJobId: null, editId: null };
  const params = new URLSearchParams(window.location.search);
  const forJobId = params.get('for');
  const edit = Number(params.get('edit'));
  return {
    manual: params.get('tab') === 'manual' || forJobId !== null,
    forJobId,
    editId: Number.isInteger(edit) && edit > 0 ? edit : null,
  };
}

/**
 * Add jobs: imports and adding a job by hand. Anyone can add jobs. Keys for the sources that need
 * one are added right in the Job Market list. Your saved searches live in the Quick panel.
 */
export function AddJobsPage() {
  const errorText = useErrorText();
  const { isPending, error } = useMe();
  const t = useTranslations('AddJobs');
  if (isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (error) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(error)}
      </p>
    );
  }
  return <AddJobs />;
}

function AddJobs() {
  const t = useTranslations('AddJobs');
  const [opened] = useState(addParams);
  const [tab, setTab] = useState<TabId>(opened.manual ? 'manual' : 'import');
  // "Edit" on a saved search puts it into the import form. The key remounts the form with it.
  const [loaded, setLoaded] = useState<SavedSearch | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [waitingFor, setWaitingFor] = useState(opened.editId);
  const searches = useSavedSearches().data;
  const load = (search: SavedSearch) => {
    setLoaded(search);
    setFormKey((k) => k + 1);
    setTab('import');
  };

  // "Edit" in the Quick panel while this page is open.
  useEffect(() => {
    const onEdit = (event: Event) => {
      load((event as CustomEvent<SavedSearch>).detail);
    };
    window.addEventListener(EDIT_SAVED_SEARCH, onEdit);
    return () => {
      window.removeEventListener(EDIT_SAVED_SEARCH, onEdit);
    };
  }, []);

  // "?edit=<id>": load that search once the list has arrived (state set while rendering, once).
  if (waitingFor !== null && searches) {
    setWaitingFor(null);
    const search = searches.find((s) => s.id === waitingFor);
    if (search) load(search);
  }

  return (
    <section aria-labelledby="add-jobs-title" className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 id="add-jobs-title" className="text-xl font-semibold text-slate-900">
          {t('title')}
        </h1>
        <Tip text={t('saved.openHint')}>
          <button
            type="button"
            onClick={() => {
              openQuickPanel('saved');
            }}
            className="ml-auto flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 hover:border-brand-400 focus-visible:outline-2 focus-visible:outline-brand-400"
          >
            {t('saved.heading')}
            <span className="rounded-full bg-slate-900 px-1.5 text-xs text-brand-400 tabular-nums">
              {searches?.length ?? 0}
            </span>
          </button>
        </Tip>
      </div>
      <Tabs
        label={t('tabsLabel')}
        selected={tab}
        onSelect={setTab}
        tabs={[
          {
            id: 'import',
            label: t('tabs.import'),
            short: t('tabs.importShort'),
            panel: (
              <div className="space-y-6">
                <SyncPanel key={formKey} loaded={loaded} />
                <ImportHistory />
              </div>
            ),
          },
          {
            id: 'manual',
            label: t('tabs.manual'),
            short: t('tabs.manualShort'),
            panel: (
              <div className="space-y-6">
                <AddJobForm forJobId={opened.forJobId} />
                <ImportHistory />
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
