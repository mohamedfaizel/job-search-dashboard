import type { BuilderDoc } from '@jobsearch/data';
import { useResumeBuild } from '@jobsearch/data';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Card, TabState, tabStyles as s } from '../job/parts';

/** "3 entries", "4 points" or "1 paragraph": what a section holds, in short. */
function sizeOf(section: BuilderDoc['sections'][number]) {
  const entries = section.blocks.filter((b) => b.kind === 'entry').length;
  const points = section.blocks.reduce(
    (sum, b) =>
      sum + (b.kind === 'bullets' ? b.items.length : b.kind === 'entry' ? b.bullets.length : 0),
    0,
  );
  return { entries, points };
}

/**
 * Resume › Content: your master resume's sections as the builder has them, to check at a
 * glance. Changing the words section by section stays on the website, where there is room.
 */
export function ResumeSections() {
  const t = useTranslations('Resume.content');
  const build = useResumeBuild(null);
  if (!build.data) return <TabState error={build.error} loadingLabel={t('loading')} />;
  const doc = JSON.parse(build.data.doc) as BuilderDoc;
  return (
    <Card title={t('title')}>
      {doc.name !== '' && <Text style={s.text}>{doc.name}</Text>}
      {doc.headline !== '' && <Text style={s.muted}>{doc.headline}</Text>}
      {doc.sections.length === 0 && <Text style={s.muted}>{t('empty')}</Text>}
      {doc.sections.map((section) => {
        const size = sizeOf(section);
        return (
          <View key={section.id} style={s.row}>
            <Text style={[s.text, { flex: 1 }]}>{section.title}</Text>
            <Text style={s.muted}>{section.hidden ? t('hidden') : t('size', size)}</Text>
          </View>
        );
      })}
      {build.data.outOfDate && <Text style={s.muted}>{t('outOfDate')}</Text>}
      <Text style={s.muted}>{t('editOnWeb')}</Text>
    </Card>
  );
}
