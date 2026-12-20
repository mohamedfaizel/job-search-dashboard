import type { Metadata } from 'next';
import { GuidesPage } from '@/features/guides/GuidesPage';

export const metadata: Metadata = { title: 'All guides' };

/** Every guide in one list, with a search box. */
export default function Guides() {
  return <GuidesPage />;
}
