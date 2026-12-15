import { useApplyQueue, useChromeJobs, useSavedSearches } from '@jobsearch/data';
import { Bookmark, ListChecks, Zap } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useTranslations } from 'use-intl';
import { SavedSearchList } from '../find/SavedSearchList';
import { ApplyQueueCard } from '../today/ApplyQueueCard';
import { OneClickCard } from '../today/OneClickCard';
import type { MenuOption } from '../ui/MenuPicker';
import { MenuPicker } from '../ui/MenuPicker';

/** The Quick panel's parts, daily use first, like the website's side panel. */
export const QUICK_PANELS = ['oneClick', 'queue', 'searches'] as const;
export type QuickPanelKey = (typeof QUICK_PANELS)[number];

const ICONS = { oneClick: Zap, queue: ListChecks, searches: Bookmark } as const;

/**
 * The website's Quick panel on the phone: one menu button picks One click, Apply queue or Saved
 * searches (each with how many wait), and the part shows below.
 */
export function QuickPanel({ start = 'oneClick' }: { start?: QuickPanelKey }) {
  const t = useTranslations('Quick');
  const [panel, setPanel] = useState<QuickPanelKey>(start);
  const counts: Record<QuickPanelKey, number | undefined> = {
    oneClick: useChromeJobs().data?.total,
    queue: useApplyQueue().data?.length,
    searches: useSavedSearches().data?.length,
  };
  const options: MenuOption<QuickPanelKey>[] = QUICK_PANELS.map((key) => ({
    key,
    label: t(`panels.${key}`),
    icon: ICONS[key],
    ...(counts[key] ? { count: counts[key] } : {}),
  }));
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <MenuPicker
        title={t('title')}
        tip={t('menuTip')}
        value={panel}
        options={options}
        onChange={setPanel}
      />
      {panel === 'oneClick' && <OneClickCard />}
      {panel === 'queue' && <ApplyQueueCard />}
      {panel === 'searches' && <SavedSearchList />}
    </ScrollView>
  );
}
