import { useMe } from '@jobsearch/data';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { LucideIcon } from 'lucide-react-native';
import {
  BriefcaseBusiness,
  CircleUserRound,
  FileText,
  Search,
  SquareKanban,
} from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { BellButton } from '../../components/BellButton';
import { HelpButton } from '../../components/HelpButton';
import { Icon } from '../../components/Icon';
import { QuickButton } from '../../components/QuickButton';
import { colors } from '../../lib/theme';

/** A tab's colour when it is not the open one. */
const OFF = '#BBBBBB';

/** A tab's icon: gold when open, grey otherwise. */
function TabIcon({ icon, focused }: { icon: LucideIcon; focused: boolean }) {
  return <Icon icon={icon} size="lg" color={focused ? colors.gold : OFF} />;
}

/** The Quick panel, the bell and ? on the right of every tab's black bar. */
function BarButtons() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
      <QuickButton />
      <BellButton />
      <HelpButton />
    </View>
  );
}

/**
 * The five tabs at the bottom, like the website's menu: My Jobs, Tracker, Job Market, Resume and
 * Me. The website's Quick panel is the gold button in the bar. Only for people who are logged in (everyone
 * else goes to the login) and have done or skipped the Welcome steps.
 */
export default function TabsLayout() {
  const t = useTranslations('Tabs');
  const me = useMe();
  if (me.isPending) {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }
  if (!me.data) return <Redirect href="/login" />;
  // A new account sets up first, like on the website. Skipping counts as done.
  if (!me.data.onboarded) return <Redirect href="/welcome" />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.black },
        headerTintColor: colors.gold,
        headerTitleStyle: { fontWeight: '700' },
        headerRight: () => <BarButtons />,
        tabBarStyle: { backgroundColor: colors.black, borderTopColor: '#333333' },
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: OFF,
        sceneStyle: { backgroundColor: colors.page },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('jobs'),
          tabBarAccessibilityLabel: t('jobsTip'),
          tabBarIcon: ({ focused }) => <TabIcon icon={BriefcaseBusiness} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="tracker"
        options={{
          title: t('tracker'),
          tabBarAccessibilityLabel: t('trackerTip'),
          tabBarIcon: ({ focused }) => <TabIcon icon={SquareKanban} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="find"
        options={{
          title: t('find'),
          tabBarAccessibilityLabel: t('findTip'),
          tabBarIcon: ({ focused }) => <TabIcon icon={Search} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="resume"
        options={{
          title: t('resume'),
          tabBarAccessibilityLabel: t('resumeTip'),
          tabBarIcon: ({ focused }) => <TabIcon icon={FileText} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: t('me'),
          tabBarAccessibilityLabel: t('meTip'),
          tabBarIcon: ({ focused }) => <TabIcon icon={CircleUserRound} focused={focused} />,
        }}
      />
    </Tabs>
  );
}
