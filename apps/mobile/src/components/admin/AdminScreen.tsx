import {
  useAdminConversations,
  useAdminOverview,
  useAdminQueues,
  useKeyPool,
} from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react-native';
import {
  Gauge,
  KeyRound,
  LayoutDashboard,
  MessagesSquare,
  Network,
  UserPlus,
  Users,
  UsersRound,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { useTranslations } from 'use-intl';
import { MenuPicker } from '../ui/MenuPicker';
import { AccessPanel } from './AccessPanel';
import { LimitsPanel } from './LimitsPanel';
import { MessagesPanel } from './MessagesPanel';
import { OverviewPanel } from './OverviewPanel';
import { PeoplePanel } from './PeoplePanel';
import { PoolPanel } from './PoolPanel';
import { QueuesPanel } from './QueuesPanel';
import { UsersPanel } from './UsersPanel';

/** The website's 8 Admin panels, daily use first. */
export const ADMIN_PANELS = [
  'overview',
  'keys',
  'users',
  'access',
  'messages',
  'queues',
  'limits',
  'people',
] as const;
export type AdminPanel = (typeof ADMIN_PANELS)[number];

const ICONS: Record<AdminPanel, LucideIcon> = {
  overview: LayoutDashboard,
  keys: KeyRound,
  users: Users,
  access: UserPlus,
  messages: MessagesSquare,
  queues: Network,
  limits: Gauge,
  people: UsersRound,
};

const PANELS: Record<AdminPanel, () => ReactNode> = {
  overview: () => <OverviewPanel />,
  keys: () => <PoolPanel />,
  users: () => <UsersPanel />,
  access: () => <AccessPanel />,
  messages: () => <MessagesPanel />,
  queues: () => <QueuesPanel />,
  limits: () => <LimitsPanel />,
  people: () => <PeoplePanel />,
};

/**
 * Me › Admin (admins only): all 8 of the website's Admin panels, picked from one menu. The menu
 * shows what waits: key requests, unread messages and given-up jobs. Pull down to refresh.
 */
export function AdminScreen() {
  const t = useTranslations('AdminPanels.tabs');
  const tAdmin = useTranslations('Admin');
  const [panel, setPanel] = useState<AdminPanel>('overview');
  const overview = useAdminOverview();
  const pool = useKeyPool();
  const queues = useAdminQueues();
  const messages = useAdminConversations();
  const unread = (messages.data ?? []).reduce((sum, c) => sum + c.unread, 0);
  const failed = queues.data?.failed.length ?? 0;
  const counts: Partial<Record<AdminPanel, number>> = {
    keys: pool.data?.requests.length ?? 0,
    messages: unread,
    queues: failed,
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={overview.isRefetching || pool.isRefetching}
          onRefresh={() => {
            void overview.refetch();
            void pool.refetch();
            void queues.refetch();
            void messages.refetch();
          }}
        />
      }
    >
      <MenuPicker
        title={tAdmin('title')}
        tip={tAdmin('menuTip')}
        value={panel}
        options={ADMIN_PANELS.map((key) => ({
          key,
          label: t(key),
          icon: ICONS[key],
          ...(counts[key] ? { count: counts[key] } : {}),
        }))}
        onChange={setPanel}
      />
      {PANELS[panel]()}
    </ScrollView>
  );
}
