'use client';

import type { SavedSearch } from '@jobsearch/data';
import { useMe } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorText } from '../../i18n/useErrorText';
import { AddJobForm } from './components/AddJobForm';
import { ImportHistory } from './components/ImportHistory';
import { SavedSearches } from './components/SavedSearches';
import { SyncPanel } from './components/SyncPanel';
import { Tabs } from './components/Tabs';

type TabId = 'import' | 'manual';

/**
 * "?tab=manual" opens Add a job by hand; "?for=<id>" also saves the form as the full ad of that
 * email job (the Claude in Chrome prompt links here).
 */
function addParams(): { manual: boolean; forJobId: string | null } {
  if (typeof window === 'undefined') return { manual: false, forJobId: null };
  const params = new URLSearchParams(window.location.search);
  const forJobId = params.get('for');
  return { manual: params.get('tab') === 'manual' || forJobId !== null, forJobId };
}

/**
 * Add jobs: imports (with your saved searches beside the form) and adding a job by hand. Anyone
 * can add jobs. Keys for the sources that need one are added right in the Job Market list.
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

  return (
    <section aria-labelledby="add-jobs-title" className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 id="add-jobs-title" className="text-xl font-semibold text-slate-900">
          {t('title')}
        </h1>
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
              // Saved searches sit beside the form on wide screens and above it on a phone. Import
              // history sits under the form, so a long saved-search list has the left side to itself.
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                <div className="lg:w-80 lg:flex-none">
                  <SavedSearches
                    loadedId={loaded?.id ?? null}
                    onLoad={(search) => {
                      setLoaded(search);
                      setFormKey((k) => k + 1);
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-6">
                  <SyncPanel key={formKey} loaded={loaded} />
                  <ImportHistory />
                </div>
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
