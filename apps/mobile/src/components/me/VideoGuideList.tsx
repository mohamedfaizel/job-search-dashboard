import { useVideoGuides, videoWatchUrl } from '@jobsearch/data';
import { Play } from 'lucide-react-native';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocale, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';

/**
 * "See how it works" on the Me tab: the same YouTube guides as About us on the website, in the
 * phone's language and the admins' order. A tap opens the video in the YouTube app or browser.
 * With no video, nothing shows.
 */
export function VideoGuideList() {
  const t = useTranslations('Me');
  const videos = useVideoGuides(useLocale());
  const list = videos.data ?? [];
  if (list.length === 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {t('videosTitle')}
      </Text>
      <Text style={styles.sub}>{t('videosSub')}</Text>
      {list.map((video, i) => (
        <Pressable
          key={video.id}
          accessibilityRole="link"
          accessibilityLabel={t('videoPlay', { number: i + 1, title: video.title })}
          onPress={() => {
            void Linking.openURL(videoWatchUrl(video.youtubeId));
          }}
          style={styles.row}
        >
          <Text style={styles.number}>{i + 1}</Text>
          <Text style={styles.name} numberOfLines={2}>
            {video.title}
          </Text>
          <View style={styles.play}>
            <Play size={14} color={colors.white} fill={colors.white} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 14, gap: 8 },
  title: { fontSize: 17, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  number: {
    width: 24,
    height: 24,
    borderRadius: 12,
    overflow: 'hidden',
    textAlign: 'center',
    lineHeight: 24,
    fontSize: 12,
    fontWeight: '900',
    backgroundColor: colors.gold,
    color: colors.black,
  },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  play: {
    width: 34,
    height: 24,
    borderRadius: 7,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
